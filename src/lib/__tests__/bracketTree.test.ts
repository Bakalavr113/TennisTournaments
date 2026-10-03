import { describe, expect, it } from 'vitest'
import {
	bracketKeyOf,
	bracketParents,
	generateConsolationDraw,
	type MatchRow,
	nestedBrackets,
	placementSlots,
	plannedDeadlines,
} from '../bracket'
import { seeded } from './engine'

const players = (n: number) =>
	Array.from({ length: n }, (_, i) => ({ id: `p${i + 1}`, seed: null }))
const draw43 = () => {
	Math.random = seeded(7)
	return generateConsolationDraw('T', players(43)).map((m) => ({
		deadline_at: null,
		...m,
	})) as unknown as MatchRow[]
}

describe('placement bracket tree', () => {
	it('hangs «за 35», «за 37» … under «за 33», and «за 33» under the main draw', () => {
		const parents = bracketParents(draw43())
		// fed by the main draw → a first-level tab, not nested under anything
		for (const k of ['lower:3', 'lower:5', 'lower:9', 'lower:17', 'lower:33'])
			expect(parents.has(k)).toBe(false)
		expect(parents.get('lower:35')).toBe('lower:33')
		expect(parents.get('lower:37')).toBe('lower:33')
		expect(parents.get('lower:39')).toBe('lower:37')
		expect(parents.has('main')).toBe(false)
	})

	it('lists everything nested under a bracket, nearest place first', () => {
		expect(nestedBrackets(draw43(), 'lower:33')).toEqual([
			'lower:35',
			'lower:37',
			'lower:39',
			'lower:41',
		])
	})
})

describe('plannedDeadlines', () => {
	it('gives a waiting match its round deadline: the latest feeder deadline + the round days', () => {
		const ms = draw43()
		const r1 = ms.filter((m) => m.stage === 'main' && m.round === 1 && m.status !== 'walkover')
		for (const m of r1) m.deadline_at = '2026-10-11T20:59:59.000Z'
		const planned = plannedDeadlines(ms, 7)
		const day = (id: string) => planned.get(id)?.slice(0, 10)
		const someIn = (k: string, round: number) =>
			ms.find(
				(m) => bracketKeyOf(m) === k && m.round === round && m.status !== 'walkover',
			) as MatchRow
		expect(day(someIn('main', 2).id)).toBe('2026-10-18')
		expect(day(someIn('main', 3).id)).toBe('2026-10-25')
		// round-1 losers' bracket plays on the same rhythm: its round 1 to the 18th, and a round-2
		// match that waits for a lower round-1 winner to the 25th
		expect(day(someIn('lower:33', 1).id)).toBe('2026-10-18')
		const afterLowerR1 = ms.find(
			(m) =>
				bracketKeyOf(m) === 'lower:33' &&
				m.round === 2 &&
				ms.some((f) => f.next_match_id === m.id && f.status !== 'walkover'),
		) as MatchRow
		expect(day(afterLowerR1.id)).toBe('2026-10-25')
		// a match that already has its own deadline is left alone
		expect(planned.has(r1[0].id)).toBe(false)
	})
})

describe('placementSlots — order from the main draw, byes by lot', () => {
	const feeders = Array.from({ length: 11 }, (_, i) => `M${i + 1}`)

	it('keeps the feeders in the order of the draw they came from', () => {
		for (let k = 0; k < 50; k++) {
			Math.random = seeded(100 + k)
			const slots = placementSlots(feeders)
			expect(slots).toHaveLength(16)
			expect(slots.filter(Boolean)).toEqual(feeders)
		}
	})

	it('gives the 5 byes to a random 5, and pairs everyone else with the next one down', () => {
		const byeHolders = new Set<string>()
		for (let k = 0; k < 50; k++) {
			Math.random = seeded(300 + k)
			const slots = placementSlots(feeders)
			const players = feeders.filter((f) => {
				const i = slots.indexOf(f)
				const mate = slots[i % 2 === 0 ? i + 1 : i - 1]
				if (mate === null) byeHolders.add(f)
				return mate !== null
			})
			expect(players).toHaveLength(6)
			// the six who play round 1 are paired 1st with 2nd, 3rd with 4th … in draw order
			for (let i = 0; i < players.length; i += 2) {
				const a = slots.indexOf(players[i])
				expect(slots[a + 1]).toBe(players[i + 1])
			}
		}
		// any feeder can be lucky — not just the top of the draw
		expect(byeHolders.size).toBeGreaterThan(8)
	})
})
