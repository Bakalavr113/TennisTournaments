import { describe, expect, it } from 'vitest'
import type { DrawPlayer, MatchRow } from '../bracket'
import {
	assignGroups,
	buildGroupMatches,
	groupStandings,
	parseScore,
	roundRobinPairs,
} from '../groups'

const players = (n: number, levels?: (i: number) => number): DrawPlayer[] =>
	Array.from({ length: n }, (_, i) => ({
		user_id: `p${i + 1}`,
		seed: null,
		level: levels ? levels(i) : 6,
	}))

const match = (a: string, b: string, winner: string, score: string): MatchRow =>
	({
		id: `${a}-${b}`,
		player1_id: a,
		player2_id: b,
		winner_id: winner,
		score,
		status: 'finished',
		stage: 'group',
	}) as MatchRow

describe('assignGroups', () => {
	it('splits evenly and gives the remainder («плюс») to the strongest', () => {
		const { assignments, groupCount, byes } = assignGroups(
			players(26, (i) => (i < 2 ? 4 : 6)),
			3,
		)
		expect(groupCount).toBe(8)
		expect(byes).toBe(2)
		expect(
			assignments
				.filter((a) => a.group_no === 0)
				.map((a) => a.user_id)
				.sort(),
		).toEqual(['p1', 'p2'])
		const sizes = Array.from(
			{ length: 8 },
			(_, g) => assignments.filter((a) => a.group_no === g + 1).length,
		)
		expect(sizes.every((s) => s === 3)).toBe(true)
	})
	it('snake keeps the strongest apart (one per group)', () => {
		const { assignments } = assignGroups(
			players(24, (i) => (i < 8 ? 3 : 6)),
			3,
		)
		const strongGroups = assignments
			.filter((a) => a.user_id <= 'p8' && a.user_id.length === 2)
			.map((a) => a.group_no)
		expect(new Set(strongGroups).size).toBe(8)
	})
})

describe('roundRobinPairs', () => {
	it('every pair meets exactly once', () => {
		for (const n of [3, 4, 5, 6]) {
			const rounds = roundRobinPairs(Array.from({ length: n }, (_, i) => `p${i}`))
			const pairs = rounds.flat().map(([a, b]) => [a, b].sort().join('-'))
			expect(pairs).toHaveLength((n * (n - 1)) / 2)
			expect(new Set(pairs).size).toBe(pairs.length)
			for (const r of rounds) {
				const ids = r.flat()
				expect(new Set(ids).size).toBe(ids.length)
			}
		}
	})
})

describe('buildGroupMatches (scheduler)', () => {
	it('respects courts and never double-books a player in a slot', () => {
		const groups: Record<number, string[]> = {}
		for (let g = 1; g <= 8; g++) groups[g] = [`g${g}a`, `g${g}b`, `g${g}c`]
		const ms = buildGroupMatches('T', groups, {
			courts: 5,
			startsAt: new Date('2026-08-26T08:00:00Z'),
			slotMinutes: 75,
		})
		expect(ms).toHaveLength(24)
		const slots = new Map<string, typeof ms>()
		for (const m of ms)
			slots.set(m.scheduled_at as string, [...(slots.get(m.scheduled_at as string) ?? []), m])
		for (const list of slots.values()) {
			expect(list.length).toBeLessThanOrEqual(5)
			const ids = list.flatMap((m) => [m.player1_id, m.player2_id])
			expect(new Set(ids).size).toBe(ids.length)
			expect(new Set(list.map((m) => m.court)).size).toBe(list.length)
		}
		expect(ms.every((m) => m.stage === 'group' && m.status === 'scheduled')).toBe(true)
	})
	it('works without a start time (multi-day)', () => {
		const ms = buildGroupMatches('T', { 1: ['a', 'b', 'c'] }, { courts: 1, startsAt: null })
		expect(ms.every((m) => m.scheduled_at === null && m.court === 1)).toBe(true)
	})
})

describe('parseScore', () => {
	it('reads sets and games from the winner perspective, incl. tiebreak detail', () => {
		expect(parseScore('6:4 3:6 10-7')).toEqual({ sets: [2, 1], games: [19, 17] })
		expect(parseScore('7:6(7-4) 6:4')).toEqual({ sets: [2, 0], games: [13, 10] })
		expect(parseScore(null)).toEqual({ sets: [0, 0], games: [0, 0] })
	})
})

describe('groupStandings — ITF tie-break', () => {
	it('two tied → head-to-head', () => {
		const ms = [
			match('A', 'B', 'B', '6:4 6:4'),
			match('A', 'C', 'A', '6:0 6:0'),
			match('B', 'C', 'C', '6:0 6:0'),
		]
		// A 1 win, B 1 win, C 1 win → three-way, so use a clean two-way instead:
		const ms2 = [
			match('A', 'B', 'B', '6:4 6:4'),
			match('A', 'C', 'A', '6:0 6:0'),
			match('B', 'C', 'B', '6:0 6:0'),
			match('A', 'D', 'A', '6:1 6:1'),
			match('B', 'D', 'D', '6:1 6:1'),
			match('C', 'D', 'C', '6:1 6:1'),
		]
		// A: 2 wins, B: 2 wins (beat A), C: 1, D: 1 → B above A by head-to-head; C vs D: C beat D
		const order = groupStandings(['A', 'B', 'C', 'D'], ms2).map((r) => r.user_id)
		expect(order).toEqual(['B', 'A', 'C', 'D'])
		expect(groupStandings(['A', 'B', 'C'], ms).map((r) => r.wins)).toEqual([1, 1, 1])
	})
	it('three tied → % sets, then % games, then head-to-head', () => {
		// circle: A>B, B>C, C>A; sets all 2:2 except C wins more convincingly in games
		const ms = [
			match('A', 'B', 'A', '6:4 6:4'),
			match('B', 'C', 'B', '6:4 6:4'),
			match('C', 'A', 'C', '6:0 6:0'),
		]
		// sets: all 2 won / 2 lost → games: A 12+0 : 8+12 = 12:20, B 12+8 : 12+8 = 20:20, C 12+8 : 0+12 = 20:12
		expect(groupStandings(['A', 'B', 'C'], ms).map((r) => r.user_id)).toEqual(['C', 'B', 'A'])
	})
	it('walkovers without a score still count as wins', () => {
		const ms = [{ ...match('A', 'B', 'A', ''), score: null, status: 'walkover' } as MatchRow]
		const st = groupStandings(['A', 'B'], ms)
		expect(st[0].user_id).toBe('A')
		expect(st[0].wins).toBe(1)
	})
})
