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

describe('assignSlots — re-packing a day already under way', () => {
	const at = (h: number, m = 0) => new Date(Date.UTC(2026, 8, 12, h, m))
	const open = (id: string, over: Partial<Schedulable> = {}): Schedulable => ({
		id,
		stage: 'main',
		round: 1,
		position: Number(id.slice(1)),
		status: 'scheduled',
		side1_id: `${id}a`,
		side2_id: `${id}b`,
		...over,
	})

	it('«from» pulls the rest of the day up to the next free slot, never into the past', () => {
		const slots = assignSlots([open('m1'), open('m2'), open('m3')], {
			courts: 2,
			startsAt: at(9),
			slotMinutes: 45,
			from: at(12, 10),
		})
		// 12:10 falls inside the slot that began at 12:00 — the next one that can start is 12:45
		expect(slots.map((s) => s.scheduled_at)).toEqual([
			at(12, 45).toISOString(),
			at(12, 45).toISOString(),
			at(13, 30).toISOString(),
		])
	})

	it('«last» sends a match to the back so the others take the free courts', () => {
		const slots = assignSlots([open('m1'), open('m2'), open('m3')], {
			courts: 1,
			startsAt: at(9),
			slotMinutes: 45,
			last: ['m1'],
		})
		const when = Object.fromEntries(slots.map((s) => [s.id, s.scheduled_at]))
		expect(when.m2).toBe(at(9).toISOString())
		expect(when.m3).toBe(at(9, 45).toISOString())
		expect(when.m1).toBe(at(10, 30).toISOString()) // the pair that has not turned up plays last
	})

	it('still refuses to start a match before the one that feeds it', () => {
		const slots = assignSlots(
			[open('m1', { next_match_id: 'm3' }), open('m2', { next_match_id: 'm3' }), open('m3')],
			{ courts: 3, startsAt: at(9), slotMinutes: 45, last: ['m1'] },
		)
		const when = Object.fromEntries(slots.map((s) => [s.id, Date.parse(s.scheduled_at)]))
		expect(when.m3).toBeGreaterThan(when.m1)
		expect(when.m3).toBeGreaterThan(when.m2)
	})
})

describe('assignSlots — rest and fairness', () => {
	const rr = (ids: string[]) => {
		const out: Schedulable[] = []
		for (let i = 0; i < ids.length; i++) {
			for (let j = i + 1; j < ids.length; j++) {
				out.push(
					m({
						id: `${ids[i]}-${ids[j]}`,
						position: out.length,
						side1_id: ids[i],
						side2_id: ids[j],
					}),
				)
			}
		}
		return out
	}

	it('never asks anyone for a third match in a row', () => {
		// four groups of four on three courts — the shape of a club day
		const groups = [
			['a1', 'a2', 'a3', 'a4'],
			['b1', 'b2', 'b3', 'b4'],
			['c1', 'c2', 'c3', 'c4'],
			['d1', 'd2', 'd3', 'd4'],
		]
		const matches = groups.flatMap(rr)
		const slots = assignSlots(matches, opts(3))
		const byId = Object.fromEntries(slots.map((s) => [s.id, slotOf(s.scheduled_at)]))
		for (const player of groups.flat()) {
			const mine = matches
				.filter((x) => x.side1_id === player || x.side2_id === player)
				.map((x) => byId[x.id as string])
				.sort((x, y) => x - y)
			for (let i = 2; i < mine.length; i++) {
				expect(
					mine[i] - mine[i - 2],
					`${player} plays ${mine.join(',')} — three slots in a row`,
				).toBeGreaterThan(2)
			}
		}
	})

	it('packs the courts full and spreads the waiting evenly', () => {
		const matches = [
			...rr(['a1', 'a2', 'a3', 'a4']),
			...rr(['b1', 'b2', 'b3', 'b4']),
			...rr(['c1', 'c2', 'c3', 'c4']),
			...rr(['d1', 'd2', 'd3', 'd4']),
		]
		const slots = assignSlots(matches, opts(3))
		const used = new Map<number, number>()
		for (const s of slots) {
			const k = slotOf(s.scheduled_at)
			used.set(k, (used.get(k) ?? 0) + 1)
		}
		// 24 matches on 3 courts fit in exactly 8 slots — no court left standing
		expect(used.size).toBe(8)
		expect([...used.values()].every((n) => n === 3)).toBe(true)
	})

	it('gives the court to whoever has been sitting longest', () => {
		// «old» played in slot 0 and is free again; «fresh» has just come off court in slot 1
		const matches = [
			m({ id: 'first', position: 0, side1_id: 'old', side2_id: 'x' }),
			m({ id: 'second', position: 1, side1_id: 'fresh', side2_id: 'y' }),
			m({ id: 'oldAgain', position: 2, side1_id: 'old', side2_id: 'z' }),
			m({ id: 'freshAgain', position: 3, side1_id: 'fresh', side2_id: 'w' }),
		]
		const by = Object.fromEntries(
			assignSlots(matches, opts(1)).map((s) => [s.id, slotOf(s.scheduled_at)]),
		)
		// one court: first, second, then the pair that played earliest comes back first
		expect(by.first).toBe(0)
		expect(by.second).toBe(1)
		expect(by.oldAgain).toBeLessThan(by.freshAgain)
	})
})
