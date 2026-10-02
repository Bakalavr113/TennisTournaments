/**
 * Structural invariants for every draw generator × every field size 2…64.
 * Complements bracket.test.ts (scenario tests) with exhaustive coverage:
 * the bugs that reach production are almost always at odd sizes (53, 37, 5…).
 */
import { describe, expect, it } from 'vitest'
import {
	type DrawSide,
	generateConsolationDraw,
	generateSingleElimDraw,
	nextPow2,
	prizeCutoff,
} from '../bracket'
import { assignGroups, buildGroupMatches, groupStandings } from '../groups'
import { type M, playOut, seeded } from './engine'

const players = (n: number, seeds = Math.min(16, Math.floor(n / 4)), levels = true): DrawSide[] =>
	Array.from({ length: n }, (_, i) => ({
		id: `p${i + 1}`,
		seed: i < seeds ? i + 1 : null,
		level: levels ? 3 + (i % 5) : null,
	}))

const SIZES = Array.from({ length: 63 }, (_, i) => i + 2) // 2…64

/** every non-bye R1 slot holds a distinct player; byes are walkovers with a winner */
function expectRoundOneCoversEveryone(draw: M[], ids: string[], stage: 'main' | 'lower' = 'main') {
	const r1 = draw.filter((m) => m.stage === stage && m.round === 1 && m.placement_from == null)
	const seen = r1.flatMap((m) => [m.side1_id, m.side2_id]).filter((x): x is string => !!x)
	expect(new Set(seen).size, 'no duplicates in round 1').toBe(seen.length)
	expect([...seen].sort(), 'everyone placed once').toEqual([...ids].sort())
	for (const m of r1) {
		expect(m.side1_id || m.side2_id, 'no empty R1 match').toBeTruthy()
		if (!m.side1_id || !m.side2_id) {
			expect(m.status).toBe('walkover')
			expect(m.winner_side_id).toBe(m.side1_id ?? m.side2_id)
		} else {
			expect(m.status).toBe('scheduled')
		}
	}
}

/** next_match_id / loser_to_match_id point inside the draw and to a later round of the right bracket */
function expectLinksConsistent(draw: M[]) {
	const byId = new Map(draw.map((m) => [m.id, m]))
	for (const m of draw) {
		if (m.next_match_id) {
			const nxt = byId.get(m.next_match_id)
			expect(nxt, `next of ${m.id} exists`).toBeTruthy()
			expect(nxt?.stage).toBe(m.stage)
			expect(nxt?.placement_from ?? null).toBe(m.placement_from ?? null)
			expect(nxt?.round).toBe((m.round ?? 0) + 1)
		}
		if (m.loser_to_match_id) {
			const to = byId.get(m.loser_to_match_id)
			expect(to, `loser_to of ${m.id} exists`).toBeTruthy()
			expect(to?.stage).toBe('lower')
			expect(to?.status).toBe('pending')
		}
	}
	// a slot may be fed by at most two sources (two winners, or winner + dropped loser, …);
	// bye markers in placement brackets (walkover without a winner) deliver nobody
	const inbound = new Map<string, number>()
	for (const m of draw) {
		if (m.status === 'walkover' && !m.winner_side_id) continue
		if (m.next_match_id) inbound.set(m.next_match_id, (inbound.get(m.next_match_id) ?? 0) + 1)
		if (m.loser_to_match_id)
			inbound.set(m.loser_to_match_id, (inbound.get(m.loser_to_match_id) ?? 0) + 1)
	}
	for (const [id, n] of inbound) expect(n, `inbound into ${id}`).toBeLessThanOrEqual(2)
}

describe('single elimination — sizes 2…64', () => {
	for (const n of SIZES) {
		it(`N=${n}: ${nextPow2(n)}-draw, ${nextPow2(n) - n} byes to the top of the order, links sound, plays out`, () => {
			Math.random = seeded(n)
			const ps = players(n)
			const draw = generateSingleElimDraw('T', ps) as M[]
			const size = nextPow2(n)
			expect(draw).toHaveLength(size - 1)
			expect(draw.filter((m) => m.round === 1)).toHaveLength(size / 2)
			expectRoundOneCoversEveryone(
				draw,
				ps.map((p) => p.id),
			)
			expectLinksConsistent(draw)
			// byes go to the top of the ranking: seeds stay ahead of unseeded inside a tier, so with
			// byes ≤ seeds every bye holder is a seed; with more byes than seeds every seed has one
			const byes = draw
				.filter((m) => m.round === 1 && m.status === 'walkover')
				.map((m) => m.winner_side_id as string)
			expect(byes).toHaveLength(size - n)
			const seedIds = ps.filter((p) => p.seed !== null).map((p) => p.id)
			if (byes.length <= seedIds.length) for (const b of byes) expect(seedIds).toContain(b)
			else for (const s of seedIds) expect(byes).toContain(s)
			// seeds 1 & 2 in opposite halves (n ≥ 4 ⇒ ≥ 1 seed; ≥ 8 ⇒ 2 seeds)
			if (seedIds.length >= 2) {
				const slot = (id: string) => {
					const m = draw.find((x) => x.round === 1 && (x.side1_id === id || x.side2_id === id))
					return m?.position ?? -1
				}
				const half = (pos: number) => Math.floor(pos / (size / 4))
				expect(half(slot('p1'))).not.toBe(half(slot('p2')))
			}
			// the whole thing plays out to a single champion
			const state = { matches: draw, places: {} as Record<string, number>, finished: false }
			playOut(state, seeded(n * 7))
			expect(state.finished).toBe(true)
			expect(Object.values(state.places).filter((p) => p === 1)).toHaveLength(1)
			expect(Object.values(state.places).filter((p) => p === 2)).toHaveLength(1)
		})
	}
})

describe('elimination + lower bracket (every place contested) — sizes 2…64', () => {
	for (const n of SIZES) {
		it(`N=${n}: places 1…${n} are all assigned exactly once`, () => {
			Math.random = seeded(1000 + n)
			const ps = players(n)
			const draw = generateConsolationDraw('T', ps) as M[]
			expectRoundOneCoversEveryone(
				draw,
				ps.map((p) => p.id),
			)
			expectLinksConsistent(draw)
			expect(prizeCutoff(n, 'elim_consolation')).toBe(n)
			const state = { matches: draw, places: {} as Record<string, number>, finished: false }
			playOut(state, seeded(n * 13))
			expect(state.finished).toBe(true)
			const places = Object.values(state.places).sort((a, b) => a - b)
			expect(places, 'every player got a place').toHaveLength(n)
			// placement brackets nest all the way down, so no place is shared
			expect(places, 'places 1…N, each exactly once').toEqual(
				Array.from({ length: n }, (_, i) => i + 1),
			)
			expect(places.filter((p) => p === 1)).toHaveLength(1)
			if (n >= 2) expect(places.filter((p) => p === 2)).toHaveLength(1)
			if (n >= 3) expect(places.filter((p) => p === 3)).toHaveLength(1)
			expect(places[places.length - 1]).toBeLessThanOrEqual(n)
			// a place value p held by k players occupies p…p+k−1 → the ladder never overlaps
			const distinct = [...new Set(places)]
			for (let i = 1; i < distinct.length; i++) {
				const held = places.filter((p) => p === distinct[i - 1]).length
				expect(distinct[i], `ladder from ${distinct[i - 1]}`).toBeGreaterThanOrEqual(
					distinct[i - 1] + held,
				)
			}
			// nobody is left in an open match
			expect(
				state.matches.filter((m) => m.status === 'scheduled' || m.status === 'pending'),
			).toHaveLength(0)
		})
	}
})

describe('groups + knockout — sizes 6…64, group size 3 and 4', () => {
	for (const groupSize of [3, 4]) {
		for (const n of SIZES.filter((n) => n >= 2 * groupSize)) {
			it(`N=${n}, groups of ${groupSize}: groups → standings → upper/lower draws cover everyone`, () => {
				Math.random = seeded(2000 + n * groupSize)
				const ps = players(n, 0)
				const { assignments, groupCount, byes } = assignGroups(ps, groupSize)
				expect(assignments).toHaveLength(n)
				expect(byes + groupCount * groupSize).toBeGreaterThanOrEqual(n)
				const groups: Record<number, string[]> = {}
				for (const a of assignments) {
					if (a.group_no > 0) {
						groups[a.group_no] = groups[a.group_no] ?? []
						groups[a.group_no].push(a.id)
					}
				}
				for (const g of Object.values(groups)) {
					expect(g.length).toBeGreaterThanOrEqual(2)
					expect(g.length).toBeLessThanOrEqual(groupSize)
				}
				// round robin: every pair once
				const gm = buildGroupMatches('T', groups, {
					courts: 2,
					startsAt: null,
					slotMinutes: 60,
				}) as M[]
				const expectedPairs = Object.values(groups).reduce(
					(s, g) => s + (g.length * (g.length - 1)) / 2,
					0,
				)
				expect(gm).toHaveLength(expectedPairs)
				// play the groups with random results, then split like the app does
				const rnd = seeded(n)
				for (const m of gm) {
					m.winner_side_id = rnd() < 0.5 ? m.side1_id : m.side2_id
					m.status = 'finished'
					m.score = m.winner_side_id === m.side1_id ? '6:3 6:4' : '3:6 4:6'
				}
				const upper: DrawSide[] = ps
					.filter((p) => assignments.find((a) => a.id === p.id)?.group_no === 0)
					.map((p) => ({ ...p, level: 0 }))
				const lower: DrawSide[] = []
				for (const [gNo, ids] of Object.entries(groups)) {
					const rows = groupStandings(ids, gm.filter((m) => m.group_no === Number(gNo)) as never)
					expect(rows.map((r) => r.id).sort()).toEqual([...ids].sort())
					rows.forEach((row, i) => {
						;(i < 2 ? upper : lower).push({ id: row.id, seed: null, level: i + 1 })
					})
				}
				expect(upper.length + lower.length).toBe(n)
				const groupOf = Object.fromEntries(assignments.map((a) => [a.id, a.group_no]))
				const draw = generateSingleElimDraw('T', upper, { stage: 'main', groupOf }) as M[]
				if (lower.length >= 2)
					draw.push(...(generateSingleElimDraw('T', lower, { stage: 'lower', groupOf }) as M[]))
				expectRoundOneCoversEveryone(
					draw,
					upper.map((p) => p.id),
					'main',
				)
				if (lower.length >= 2)
					expectRoundOneCoversEveryone(
						draw,
						lower.map((p) => p.id),
						'lower',
					)
				expectLinksConsistent(draw)
				// same-group players never meet in round 1 of the upper draw (when avoidable)
				const r1 = draw.filter(
					(m) => m.stage === 'main' && m.round === 1 && m.side1_id && m.side2_id,
				)
				const clashes = r1.filter(
					(m) =>
						groupOf[m.side1_id as string] !== 0 &&
						groupOf[m.side1_id as string] === groupOf[m.side2_id as string],
				)
				expect(clashes.length, 'same-group R1 clashes').toBeLessThanOrEqual(0)
				// upper draw is sized for 2 qualifiers per *planned* group (ceil(n / size)), byes included
				expect(prizeCutoff(n, 'groups_knockout', groupSize)).toBe(
					nextPow2(2 * Math.ceil(n / groupSize)) / 2 + 1,
				)
			})
		}
	}
})
