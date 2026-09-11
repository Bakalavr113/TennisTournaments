/**
 * Scenario: 16 pairs, groups + brackets (4 groups of 4) — the shape of a club tournament day.
 * Mirrors what `TournamentPage` does: group stage → standings → upper/lower consolation draws,
 * then plays every match out and checks which places actually get contested.
 */
import { describe, expect, it } from 'vitest'
import { type DrawSide, generateConsolationDraw, nextPow2 } from '../bracket'
import { buildGroupMatches, groupStandings } from '../groups'
import { applyResult, type M, playOut, type State, seeded } from './engine'

const GROUPS: Record<number, string[]> = {
	1: ['p1', 'p8', 'p9', 'p16'],
	2: ['p2', 'p7', 'p10', 'p15'],
	3: ['p3', 'p6', 'p11', 'p14'],
	4: ['p4', 'p5', 'p12', 'p13'],
}
const ALL = Object.values(GROUPS).flat()

/** groups → played group stage → upper/lower draws → everything played out */
function runDay(allPlaces: boolean, seed: number) {
	const groupMatches = buildGroupMatches('t', GROUPS, {
		courts: 3,
		startsAt: new Date('2026-09-12T06:00:00Z'),
		slotMinutes: 45,
	}) as M[]
	const rnd = seeded(seed)
	const state: State = { matches: groupMatches, places: {}, finished: false }
	for (const m of groupMatches) {
		m.score = '6:4'
		applyResult(state, m.id, rnd() < 0.5 ? (m.side1_id as string) : (m.side2_id as string))
	}

	const groupOf: Record<string, number | null> = {}
	for (const [g, ids] of Object.entries(GROUPS)) for (const id of ids) groupOf[id] = Number(g)

	const upper: DrawSide[] = []
	const lower: DrawSide[] = []
	for (const g of [1, 2, 3, 4]) {
		groupStandings(GROUPS[g], groupMatches.filter((m) => m.group_no === g) as never).forEach(
			(row, index) => {
				const entry = { id: row.id, seed: null, level: index + 1 }
				if (index < 2) upper.push(entry)
				else lower.push(entry)
			},
		)
	}

	const draw = generateConsolationDraw('t', upper, {
		stage: 'main',
		groupOf,
		depth: allPlaces ? Number.POSITIVE_INFINITY : 1,
	}) as M[]
	draw.push(
		...(generateConsolationDraw('t', lower, {
			stage: 'lower',
			groupOf,
			placeOffset: nextPow2(Math.max(upper.length, 2)),
			depth: allPlaces ? Number.POSITIVE_INFINITY : 0,
		}) as M[]),
	)

	const bracket: State = { matches: draw, places: {}, finished: false }
	playOut(bracket, rnd)
	return { groupMatches, upper, lower, draw, places: bracket.places, finished: bracket.finished }
}

describe('16 pairs · 4 groups of 4 · groups + brackets', () => {
	it('group stage: 24 matches, everyone plays 3, 3 courts × 8 slots of 45 min', () => {
		const ms = buildGroupMatches('t', GROUPS, {
			courts: 3,
			startsAt: new Date('2026-09-12T06:00:00Z'),
			slotMinutes: 45,
		})
		expect(ms).toHaveLength(24)
		for (const id of ALL) {
			expect(ms.filter((m) => m.side1_id === id || m.side2_id === id)).toHaveLength(3)
		}
		const slots = new Set(ms.map((m) => m.scheduled_at))
		expect(slots.size).toBe(8)
		for (const s of slots)
			expect(ms.filter((m) => m.scheduled_at === s).length).toBeLessThanOrEqual(3)
	})

	it('8 pairs go up, 8 go down; the upper bracket always has a 3rd-place match', () => {
		const { upper, lower, draw } = runDay(false, 7)
		expect(upper).toHaveLength(8)
		expect(lower).toHaveLength(8)
		// a placement match is emitted into the `lower` stage carrying the place it plays for
		const third = draw.filter((m) => m.placement_from === 3)
		expect(third, 'матч за 3-тє місце').toHaveLength(1)
	})

	it('default regulation: places 1–4 played off, then 5th shared; lower bracket plays for 9th', () => {
		for (const seed of [1, 2, 3, 7, 42]) {
			const { places, finished } = runDay(false, seed)
			expect(finished).toBe(true)
			expect(Object.keys(places).sort()).toEqual([...ALL].sort())
			const list = Object.values(places).sort((a, b) => a - b)
			expect(list).toEqual([1, 2, 3, 4, 5, 5, 5, 5, 9, 10, 11, 11, 13, 13, 13, 13])
		}
	})

	/**
	 * «Всі місця» adds a placement bracket per round, but a placement bracket is a plain draw:
	 * it plays its own final (5–6, 13–14) while its semifinal losers still share a place (7, 15).
	 */
	it('«всі місця»: brackets for 3rd, 5th, 11th, 13th; 7th and 15th stay shared', () => {
		for (const seed of [1, 2, 3, 7, 42]) {
			const { places, draw, finished } = runDay(true, seed)
			expect(finished).toBe(true)
			expect(Object.values(places).sort((a, b) => a - b)).toEqual([
				1, 2, 3, 4, 5, 6, 7, 7, 9, 10, 11, 12, 13, 14, 15, 15,
			])
			for (const place of [3, 5, 11, 13]) {
				expect(
					draw.filter((m) => m.placement_from === place).length,
					`bracket for place ${place}`,
				).toBeGreaterThan(0)
			}
		}
	})
})
