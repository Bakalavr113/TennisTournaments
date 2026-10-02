import { describe, expect, it } from 'vitest'
import {
	type DrawSide,
	generateConsolationDraw,
	generateSingleElimDraw,
	loserPlace,
	nextPow2,
	placeLadder,
	prizeCutoff,
	rankOrder,
	seedingOrder,
	seedOrder,
} from '../bracket'
import { type M, playOut, type State, seeded } from './engine'

const players = (n: number, seeds = 0, levels?: (i: number) => number): DrawSide[] =>
	Array.from({ length: n }, (_, i) => ({
		id: `p${i + 1}`,
		seed: i < seeds ? i + 1 : null,
		level: levels ? levels(i) : 6,
	}))

const r1Slots = (draw: M[]) =>
	draw
		.filter((m) => m.stage === 'main' && m.round === 1)
		.sort((a, b) => (a.position ?? 0) - (b.position ?? 0))
		.flatMap((m) => [m.side1_id, m.side2_id])

describe('seedOrder (ITF placement)', () => {
	it('puts seeds 1 and 2 in opposite halves and 3/4 in the other two quarters', () => {
		for (const size of [4, 8, 16, 32, 64]) {
			const order = seedOrder(size)
			expect(order).toHaveLength(size)
			expect(new Set(order).size).toBe(size)
			const slotOf = (seed: number) => order.indexOf(seed)
			expect(slotOf(1)).toBe(0)
			expect(slotOf(2)).toBe(size / 2) // top of the bottom half
			if (size >= 8) {
				const quarter = (slot: number) => Math.floor(slot / (size / 4))
				expect(new Set([1, 2, 3, 4].map((s) => quarter(slotOf(s)))).size).toBe(4)
			}
			// round-1 pairs: seed k meets seed size+1-k
			for (let i = 0; i < size; i += 2) expect(order[i] + order[i + 1]).toBe(size + 1)
		}
	})
})

describe('generateSingleElimDraw', () => {
	it('builds a complete linked bracket for any N', () => {
		for (let n = 2; n <= 40; n++) {
			const draw = generateSingleElimDraw('T', players(n, 2)) as M[]
			const size = nextPow2(n)
			expect(draw).toHaveLength(size - 1)
			const ids = new Set(draw.map((m) => m.id))
			for (const m of draw) if (m.next_match_id) expect(ids.has(m.next_match_id)).toBe(true)
			const slots = r1Slots(draw)
			expect(slots.filter(Boolean)).toHaveLength(n)
			expect(new Set(slots.filter(Boolean)).size).toBe(n)
			// byes never meet byes, and a bye auto-advances
			for (const m of draw.filter((x) => x.round === 1)) {
				expect(m.side1_id || m.side2_id).toBeTruthy()
				if (!m.side1_id || !m.side2_id) {
					expect(m.status).toBe('walkover')
					expect(m.winner_side_id).toBe(m.side1_id ?? m.side2_id)
				}
			}
		}
	})

	it('byes go to the seeds first, then the strongest by level', () => {
		const rnd = seeded(7)
		for (let k = 0; k < 20; k++) {
			Math.random = rnd
			const draw = generateSingleElimDraw(
				'T',
				players(12, 2, (i) => (i < 5 ? 5 : 6)),
			) as M[]
			const byes = draw
				.filter((m) => m.round === 1 && m.status === 'walkover')
				.map((m) => m.winner_side_id)
			expect(byes).toHaveLength(4)
			expect(byes).toContain('p1')
			expect(byes).toContain('p2')
			// remaining byes: level-5 players only
			for (const b of byes) expect(['p1', 'p2', 'p3', 'p4', 'p5']).toContain(b)
		}
	})

	it('spreads the strongest players across quarters even without seeds', () => {
		for (let k = 0; k < 30; k++) {
			const draw = generateSingleElimDraw(
				'T',
				players(16, 0, (i) => (i < 4 ? 4 : 6)),
			) as M[]
			const slots = r1Slots(draw)
			const quarters = ['p1', 'p2', 'p3', 'p4'].map((p) => Math.floor(slots.indexOf(p) / 4))
			expect(new Set(quarters).size).toBe(4)
		}
	})

	it('puts the two who came out of a group in opposite halves, so they can only meet in the final', () => {
		const groupOf: Record<string, number> = {}
		const ps = players(8, 0, (i) => (i % 2) + 1) // winners level 1, runners-up level 2
		ps.forEach((p, i) => {
			groupOf[p.id] = Math.floor(i / 2) + 1
		})
		const shapes = new Set<string>()
		for (let k = 0; k < 60; k++) {
			const r1 = (generateSingleElimDraw('T', ps, { groupOf }) as M[])
				.filter((m) => m.round === 1)
				.sort((a, b) => (a.position ?? 0) - (b.position ?? 0))
			const halves = [r1.slice(0, 2), r1.slice(2)].map((half) =>
				half.flatMap((m) => [m.side1_id, m.side2_id] as string[]),
			)
			for (const half of halves) {
				const groups = half.map((id) => groupOf[id])
				expect(new Set(groups).size, 'one player per group in each half').toBe(4)
			}
			// the winner of a group always plays a runner-up, never another winner
			for (const m of r1) {
				const levels = [m.side1_id, m.side2_id].map((id) => ps.find((p) => p.id === id)?.level)
				expect(levels[0]).not.toBe(levels[1])
			}
			shapes.add(r1.map((m) => [m.side1_id, m.side2_id].sort().join('-')).join(' '))
		}
		expect(shapes.size, 'the lot still moves').toBeGreaterThan(5)
	})

	it('keeps same-group players apart in round 1 when asked', () => {
		const groupOf: Record<string, number> = {}
		const ps = players(8, 0, (i) => (i % 2) + 1) // winners level 1, runners-up level 2
		ps.forEach((p, i) => {
			groupOf[p.id] = Math.floor(i / 2) + 1
		})
		for (let k = 0; k < 30; k++) {
			const draw = generateSingleElimDraw('T', ps, { groupOf }) as M[]
			for (const m of draw.filter((x) => x.round === 1)) {
				expect(groupOf[m.side1_id as string]).not.toBe(groupOf[m.side2_id as string])
			}
		}
	})
})

describe('seedingOrder', () => {
	it('rankOrder: explicit seeds first, then by level, lot only among equals', () => {
		const order = rankOrder(players(10, 3, (i) => 10 - i))
		expect(order.slice(0, 3).map((p) => p.id)).toEqual(['p1', 'p2', 'p3'])
		const rest = order.slice(3).map((p) => p.level as number)
		expect(rest).toEqual([...rest].sort((a, b) => a - b))
	})

	it('ITF lot inside tiers: seeds 3–4 and 5–8 swap positions, 1–2 never do', () => {
		const seen3 = new Set<string>()
		const seen5 = new Set<string>()
		for (let k = 0; k < 60; k++) {
			const order = seedingOrder(players(16, 8, (i) => i + 1)).map((p) => p.id)
			expect(order.slice(0, 2)).toEqual(['p1', 'p2'])
			expect(new Set(order.slice(2, 4))).toEqual(new Set(['p3', 'p4']))
			expect(new Set(order.slice(4, 8))).toEqual(new Set(['p5', 'p6', 'p7', 'p8']))
			// unseeded stay in their level tier
			expect(new Set(order.slice(8, 16))).toEqual(
				new Set(['p9', 'p10', 'p11', 'p12', 'p13', 'p14', 'p15', 'p16']),
			)
			seen3.add(order[2])
			seen5.add(order[4])
		}
		expect(seen3.size).toBe(2)
		expect(seen5.size).toBe(4)
	})

	it('inside a tier seeds stay ahead of unseeded players', () => {
		for (let k = 0; k < 30; k++) {
			const order = seedingOrder(players(8, 3, (i) => i + 1))
			expect(order[2].id).toBe('p3')
		}
	})

	it('byes follow seed numbers even when the bye line cuts through a tier', () => {
		// 43 players in a 64 draw → 21 byes; 25 seeds, so tier 17–32 holds seeds on both sides of the line
		const seen = new Set<string>()
		for (let k = 0; k < 60; k++) {
			const draw = generateSingleElimDraw('t', players(43, 25))
			const byes = draw
				.filter((m) => m.round === 1 && m.status === 'walkover')
				.map((m) => m.winner_side_id)
			expect(new Set(byes)).toEqual(new Set(Array.from({ length: 21 }, (_, i) => `p${i + 1}`)))
			// the lot still works inside each side of the line: seeds 17–21 swap positions
			const r1 = draw.filter((m) => m.round === 1)
			seen.add(String(r1.find((m) => m.winner_side_id === 'p17')?.position))
		}
		expect(seen.size).toBeGreaterThan(1)
	})
})

describe('places & ladders', () => {
	it('loserPlace follows the tied-place ladder', () => {
		expect([1, 2, 3, 4, 5].map((r) => loserPlace(r, 5))).toEqual([17, 9, 5, 3, 2])
	})
	it('placeLadder / prizeCutoff match the club examples', () => {
		expect(placeLadder(24, 'groups_knockout', 3)?.tiers).toEqual([1, 2, 3, 5, 9])
		expect(prizeCutoff(24, 'groups_knockout', 3)).toBe(9)
		expect(prizeCutoff(60, 'groups_knockout', 3)).toBe(33)
		expect(placeLadder(24, 'elim_consolation')?.all).toBe(24)
		expect(placeLadder(24, 'single_elim')?.tiers).toEqual([1, 2, 3, 5, 9, 17])
	})
})

describe('generateConsolationDraw — every place contested', () => {
	it('creates 3rd-place match only with depth 1', () => {
		const draw = generateConsolationDraw('T', players(16), { depth: 1 }) as M[]
		const placements = draw.filter((m) => m.stage === 'lower')
		expect(placements).toHaveLength(1)
		expect(placements[0].placement_from).toBe(3)
	})

	it('produces placement brackets with correct placement_from and links for every N', () => {
		for (let n = 4; n <= 40; n++) {
			const draw = generateConsolationDraw('T', players(n, 2)) as M[]
			const main = draw.filter((m) => m.stage === 'main')
			const R = Math.max(...main.map((m) => m.round ?? 1))
			const realInRound = (r: number) =>
				main.filter((x) => x.round === r && x.status !== 'walkover').length
			for (const m of main) {
				if ((m.round ?? 1) < R && m.status !== 'walkover' && realInRound(m.round ?? 1) >= 2) {
					expect(
						m.loser_to_match_id,
						`N=${n} round ${m.round} pos ${m.position} has a drop link`,
					).toBeTruthy()
					const target = draw.find((x) => x.id === m.loser_to_match_id)
					expect(target?.stage).toBe('lower')
					expect(target?.placement_from).toBe(2 ** (R - (m.round ?? 1)) + 1)
				} else {
					expect(m.loser_to_match_id ?? null).toBeNull()
				}
			}
		}
	})

	it('never deadlocks: after all results everyone has a place and no half-filled match remains', () => {
		const rnd = seeded(42)
		for (let n = 2; n <= 40; n++) {
			for (let rep = 0; rep < 3; rep++) {
				Math.random = rnd
				const draw = generateConsolationDraw('T', players(n, Math.min(4, n))) as M[]
				const state: State = { matches: draw, places: {}, finished: false }
				playOut(state, rnd)
				expect(state.finished, `N=${n} finished`).toBe(true)
				for (let i = 1; i <= n; i++)
					expect(state.places[`p${i}`], `N=${n} p${i} placed`).toBeGreaterThan(0)
				// nobody left waiting for an opponent who will never come
				const stuck = draw.filter(
					(m) =>
						m.status === 'pending' && (m.side1_id || m.side2_id) && !(m.side1_id && m.side2_id),
				)
				expect(stuck, `N=${n} stuck matches`).toHaveLength(0)
				// 1st, 2nd and 3rd are unique
				const holders = (p: number) => Object.values(state.places).filter((x) => x === p).length
				expect(holders(1)).toBe(1)
				expect(holders(2)).toBe(1)
				if (n >= 4) expect(holders(3)).toBe(1)
				// places never exceed N
				for (const pl of Object.values(state.places)) expect(pl).toBeLessThanOrEqual(n)
			}
		}
	})

	it('with «всі місця» on 16 players every place 1…16 is played for', () => {
		const rnd = seeded(3)
		Math.random = rnd
		const draw = generateConsolationDraw('T', players(16)) as M[]
		const state: State = { matches: draw, places: {}, finished: false }
		playOut(state, rnd)
		const all = Object.values(state.places).sort((a, b) => a - b)
		// placement brackets nest: «за 5» feeds «за 7», «за 9» feeds «за 11» and «за 13» → «за 15»
		expect(all).toEqual(Array.from({ length: 16 }, (_, i) => i + 1))
		expect(new Set(draw.map((m) => m.placement_from).filter(Boolean))).toEqual(
			new Set([3, 5, 7, 9, 11, 13, 15]),
		)
	})

	it('byes inside a placement bracket go by lot, not by position in the main draw', () => {
		// 43 players → 11 real round-1 matches → «за 33» has 16 slots and 5 byes
		const byeHolders = new Set<number>()
		for (let k = 0; k < 40; k++) {
			Math.random = seeded(500 + k)
			const draw = generateConsolationDraw('T', players(43)) as M[]
			const r1 = draw
				.filter((m) => m.stage === 'main' && m.round === 1 && m.status !== 'walkover')
				.sort((a, b) => (a.position ?? 0) - (b.position ?? 0))
			// a feeder that drops straight into round 2 of «за 33» holds a bye there
			r1.forEach((m, i) => {
				const target = draw.find((x) => x.id === m.loser_to_match_id)
				if (target?.placement_from === 33 && target.round === 2) byeHolders.add(i)
			})
		}
		// with the old feeder-order seeding only the first five matches (0…4) ever got one
		expect([...byeHolders].some((i) => i >= 5)).toBe(true)
	})

	it('groups lower draw with placeOffset shifts placement brackets', () => {
		const draw = generateConsolationDraw('T', players(8), { stage: 'lower', placeOffset: 8 }) as M[]
		const froms = draw.filter((m) => m.placement_from != null).map((m) => m.placement_from)
		expect(new Set(froms)).toEqual(new Set([11, 13, 15])) // 8 + 3, 8 + 5, and «за 13» feeds 15
		expect(draw.every((m) => m.stage === 'lower')).toBe(true)
	})
})
