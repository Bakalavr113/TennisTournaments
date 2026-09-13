import { describe, expect, it } from 'vitest'
import type { DrawSide, MatchRow } from '../bracket'
import {
	assignGroups,
	buildGroupMatches,
	decidedOrder,
	groupStandings,
	parseScore,
	roundRobinPairs,
} from '../groups'

const players = (n: number, levels?: (i: number) => number): DrawSide[] =>
	Array.from({ length: n }, (_, i) => ({
		id: `p${i + 1}`,
		seed: null,
		level: levels ? levels(i) : 6,
	}))

const match = (a: string, b: string, winner: string, score: string): MatchRow =>
	({
		id: `${a}-${b}`,
		side1_id: a,
		side2_id: b,
		winner_side_id: winner,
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
				.map((a) => a.id)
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
			.filter((a) => a.id <= 'p8' && a.id.length === 2)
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
			const ids = list.flatMap((m) => [m.side1_id, m.side2_id])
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
	it('reads sets and games as side1:side2, incl. tiebreak detail', () => {
		expect(parseScore('6:4 3:6 10-7')).toEqual({ sets: [2, 1], games: [19, 17] })
		expect(parseScore('7:6(7-4) 6:4')).toEqual({ sets: [2, 0], games: [13, 10] })
		expect(parseScore(null)).toEqual({ sets: [0, 0], games: [0, 0] })
	})
})

describe('groupStandings — ITF tie-break', () => {
	it('two tied → head-to-head', () => {
		const ms = [
			match('A', 'B', 'B', '4:6 4:6'),
			match('A', 'C', 'A', '6:0 6:0'),
			match('B', 'C', 'C', '0:6 0:6'),
		]
		// A 1 win, B 1 win, C 1 win → three-way, so use a clean two-way instead:
		const ms2 = [
			match('A', 'B', 'B', '4:6 4:6'),
			match('A', 'C', 'A', '6:0 6:0'),
			match('B', 'C', 'B', '6:0 6:0'),
			match('A', 'D', 'A', '6:1 6:1'),
			match('B', 'D', 'D', '1:6 1:6'),
			match('C', 'D', 'C', '6:1 6:1'),
		]
		// A: 2 wins, B: 2 wins (beat A), C: 1, D: 1 → B above A by head-to-head; C vs D: C beat D
		const order = groupStandings(['A', 'B', 'C', 'D'], ms2).map((r) => r.id)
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
		expect(groupStandings(['A', 'B', 'C'], ms).map((r) => r.id)).toEqual(['C', 'B', 'A'])
	})
	it('counts the score as side1:side2, not as winner:loser', () => {
		// side 1 lost 1:6 — the set and the games belong to side 2
		const st = groupStandings(['A', 'B'], [match('A', 'B', 'B', '1:6')])
		const a = st.find((r) => r.id === 'A') as (typeof st)[number]
		const b = st.find((r) => r.id === 'B') as (typeof st)[number]
		expect([b.wins, b.setsWon, b.setsLost, b.gamesWon, b.gamesLost]).toEqual([1, 1, 0, 6, 1])
		expect([a.wins, a.setsWon, a.setsLost, a.gamesWon, a.gamesLost]).toEqual([0, 0, 1, 1, 6])
	})

	it('walkovers without a score still count as wins', () => {
		const ms = [{ ...match('A', 'B', 'A', ''), score: null, status: 'walkover' } as MatchRow]
		const st = groupStandings(['A', 'B'], ms)
		expect(st[0].id).toBe('A')
		expect(st[0].wins).toBe(1)
	})
})

describe('decidedOrder — what the group already settled', () => {
	const open = (a: string, b: string): MatchRow =>
		({
			id: `${a}-${b}`,
			side1_id: a,
			side2_id: b,
			winner_side_id: null,
			score: null,
			status: 'scheduled',
			stage: 'group',
		}) as MatchRow

	it('a finished group is settled end to end, ties resolved on sets and games', () => {
		const ms = [
			match('A', 'B', 'A', '6:0'),
			match('A', 'C', 'A', '6:0'),
			match('B', 'C', 'B', '6:0'),
		]
		expect(decidedOrder(['A', 'B', 'C'], ms)).toEqual(['A', 'B', 'C'])
	})

	it('the winner is settled once nobody can catch them, the places below are not', () => {
		// A won all three; B, C and D can still finish in any order
		const ms = [
			match('A', 'B', 'A', '6:0'),
			match('A', 'C', 'A', '6:1'),
			match('A', 'D', 'A', '6:2'),
			open('B', 'C'),
			open('B', 'D'),
			open('C', 'D'),
		]
		expect(decidedOrder(['A', 'B', 'C', 'D'], ms)).toEqual(['A', null, null, null])
	})

	it('settles both ends when only the middle is open', () => {
		// A beat everyone, D lost to everyone, B vs C decides 2nd and 3rd
		const ms = [
			match('A', 'B', 'A', '6:0'),
			match('A', 'C', 'A', '6:0'),
			match('A', 'D', 'A', '6:0'),
			match('B', 'D', 'B', '6:0'),
			match('C', 'D', 'C', '6:0'),
			open('B', 'C'),
		]
		expect(decidedOrder(['A', 'B', 'C', 'D'], ms)).toEqual(['A', null, null, 'D'])
	})

	it('leaves a place open while a tie the scores must break is still possible', () => {
		// B and C both on 1 win and still to meet: 1st and 2nd stay open, but A lost both — A is last
		const ms = [match('A', 'B', 'B', '4:6'), match('A', 'C', 'C', '4:6'), open('B', 'C')]
		expect(decidedOrder(['A', 'B', 'C'], ms)).toEqual([null, null, 'A'])
	})
})
