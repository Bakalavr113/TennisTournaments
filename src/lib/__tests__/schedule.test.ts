import { describe, expect, it } from 'vitest'
import { assignSlots, type Schedulable } from '../schedule'

const START = new Date('2026-09-12T06:00:00Z')
const opts = (courts: number) => ({ courts, startsAt: START, slotMinutes: 60 })
const slotOf = (iso: string) => (Date.parse(iso) - START.getTime()) / 3_600_000

const m = (over: Partial<Schedulable> & { id: string }): Schedulable => ({
	stage: 'group',
	round: 1,
	position: 0,
	status: 'scheduled',
	...over,
})

describe('assignSlots', () => {
	it('fills the courts and never puts a side on two courts at once', () => {
		const matches = [
			m({ id: 'a', position: 0, side1_id: 'p1', side2_id: 'p2' }),
			m({ id: 'b', position: 1, side1_id: 'p1', side2_id: 'p3' }),
			m({ id: 'c', position: 2, side1_id: 'p4', side2_id: 'p5' }),
		]
		const slots = assignSlots(matches, opts(2))
		const by = Object.fromEntries(slots.map((s) => [s.id, s]))
		expect(slotOf(by.a.scheduled_at)).toBe(0)
		expect(slotOf(by.c.scheduled_at)).toBe(0) // free players, second court
		expect(slotOf(by.b.scheduled_at)).toBe(1) // p1 is busy in slot 0
		expect(by.a.court).not.toBe(by.c.court)
	})

	it('never runs more matches at once than there are courts', () => {
		const matches = Array.from({ length: 9 }, (_, i) =>
			m({ id: `m${i}`, position: i, side1_id: `x${i}`, side2_id: `y${i}` }),
		)
		const slots = assignSlots(matches, opts(4))
		const perSlot = new Map<number, number>()
		for (const s of slots) {
			const k = slotOf(s.scheduled_at)
			perSlot.set(k, (perSlot.get(k) ?? 0) + 1)
		}
		expect(Math.max(...perSlot.values())).toBe(4)
		expect(new Set(slots.map((s) => `${slotOf(s.scheduled_at)}:${s.court}`)).size).toBe(9)
	})

	it('starts a bracket match only after the matches that feed it', () => {
		const matches = [
			m({ id: 'sf1', stage: 'main', round: 1, position: 0, next_match_id: 'f' }),
			m({ id: 'sf2', stage: 'main', round: 1, position: 1, next_match_id: 'f' }),
			m({ id: 'f', stage: 'main', round: 2, position: 0, status: 'pending' }),
			m({ id: 'bronze', stage: 'lower', round: 1, position: 0, placement_from: 3 }),
		]
		// the 3rd-place match is fed by the losers of both semis
		matches[0].loser_to_match_id = 'bronze'
		matches[1].loser_to_match_id = 'bronze'
		const by = Object.fromEntries(assignSlots(matches, opts(4)).map((s) => [s.id, s]))
		const semis = Math.max(slotOf(by.sf1.scheduled_at), slotOf(by.sf2.scheduled_at))
		expect(slotOf(by.f.scheduled_at)).toBeGreaterThan(semis)
		expect(slotOf(by.bronze.scheduled_at)).toBeGreaterThan(semis)
	})

	it('leaves finished matches and byes out of the timetable', () => {
		const matches = [
			m({ id: 'done', status: 'finished', side1_id: 'p1', side2_id: 'p2' }),
			m({ id: 'bye', status: 'walkover', side1_id: 'p3' }),
			m({ id: 'open', position: 1, side1_id: 'p1', side2_id: 'p3' }),
		]
		const slots = assignSlots(matches, opts(1))
		expect(slots.map((s) => s.id)).toEqual(['open'])
		expect(slotOf(slots[0].scheduled_at)).toBe(0)
	})

	it('plays the group stage before the brackets', () => {
		const matches = [
			m({ id: 'g', stage: 'group', side1_id: 'p1', side2_id: 'p2' }),
			m({ id: 'b', stage: 'main', round: 1, side1_id: 'p3', side2_id: 'p4' }),
		]
		const by = Object.fromEntries(assignSlots(matches, opts(1)).map((s) => [s.id, s]))
		expect(slotOf(by.g.scheduled_at)).toBeLessThan(slotOf(by.b.scheduled_at))
	})
})

describe('assignSlots after part of the tournament has been played', () => {
	it('starts the open matches after the last match that was already played', () => {
		const matches = [
			m({
				id: 'g1',
				status: 'finished',
				scheduled_at: '2026-09-12T08:00:00Z', // slot 2
				side1_id: 'p1',
				side2_id: 'p2',
			}),
			m({ id: 'sf', stage: 'main', round: 1, side1_id: 'p1', side2_id: 'p3' }),
		]
		const slots = assignSlots(matches, opts(4))
		expect(slots.map((s) => s.id)).toEqual(['sf'])
		expect(slotOf(slots[0].scheduled_at)).toBe(3)
	})
})
