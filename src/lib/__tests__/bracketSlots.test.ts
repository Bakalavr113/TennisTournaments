import { describe, expect, it } from 'vitest'
import type { MatchRow } from '../bracket'
import { fillableSlots, hasQualifier, isSlotKey, parseSlotKey, slotKey } from '../bracketSlots'

const group = (over: Partial<MatchRow> & { id: string }): MatchRow =>
	({
		stage: 'group',
		round: 1,
		position: 0,
		status: 'finished',
		winner_side_id: null,
		score: '6:2',
		placement_from: null,
		side1_from: null,
		side2_from: null,
		...over,
	}) as MatchRow

const slot = (over: Partial<MatchRow> & { id: string }): MatchRow =>
	({
		stage: 'main',
		round: 1,
		position: 0,
		status: 'pending',
		group_no: null,
		side1_id: null,
		side2_id: null,
		side1_from: null,
		side2_from: null,
		winner_side_id: null,
		score: null,
		placement_from: null,
		...over,
	}) as MatchRow

describe('place keys', () => {
	it('round-trips a group place', () => {
		expect(slotKey(3, 2)).toBe('g3p2')
		expect(parseSlotKey('g3p2')).toEqual({ group: 3, place: 2 })
		expect(isSlotKey('g3p2')).toBe(true)
		expect(isSlotKey('9f1e35f2-32b4-4fcd-89be-d19947cf0fe0')).toBe(false)
		expect(isSlotKey(null)).toBe(false)
	})
})

describe('fillableSlots', () => {
	// group 1: A beat B and C, so 1st is settled; B and C have not met yet
	const groupOne = [
		group({ id: 'g1', group_no: 1, side1_id: 'A', side2_id: 'B', winner_side_id: 'A' }),
		group({ id: 'g2', group_no: 1, side1_id: 'A', side2_id: 'C', winner_side_id: 'A' }),
		group({
			id: 'g3',
			group_no: 1,
			side1_id: 'B',
			side2_id: 'C',
			status: 'scheduled',
			score: null,
		}),
	]
	const ids = { 1: ['A', 'B', 'C'] }

	it('fills a slot whose place is settled and leaves the rest waiting', () => {
		const waiting = slot({ id: 'qf1', side1_from: 'g1p1', side2_from: 'g1p2' })
		expect(fillableSlots([...groupOne, waiting], ids)).toEqual([
			{ id: 'qf1', side1_id: 'A' }, // 2nd place still in play — no status change
		])
	})

	it('opens the match once the second side arrives too', () => {
		const done = [
			...groupOne.slice(0, 2),
			group({ id: 'g3', group_no: 1, side1_id: 'B', side2_id: 'C', winner_side_id: 'B' }),
		]
		const waiting = slot({ id: 'qf1', side1_id: 'X', side2_from: 'g1p2' })
		expect(fillableSlots([...done, waiting], ids)).toEqual([
			{ id: 'qf1', side2_id: 'B', status: 'scheduled' },
		])
	})

	it('leaves alone a slot that is already filled, and group matches', () => {
		const filled = slot({ id: 'qf1', side1_id: 'A', side2_id: 'B', status: 'scheduled' })
		expect(fillableSlots([...groupOne, filled], ids)).toEqual([])
	})
})

describe('hasQualifier', () => {
	const played = (a: string, b: string, w: string) =>
		group({ id: `${a}${b}`, group_no: 1, side1_id: a, side2_id: b, winner_side_id: w })
	const open = (a: string, b: string) =>
		group({
			id: `${a}${b}`,
			group_no: 1,
			side1_id: a,
			side2_id: b,
			status: 'scheduled',
			score: null,
		})
	const ids = { 1: ['A', 'B', 'C'] }

	it('is false while every place that advances can still change', () => {
		expect(hasQualifier(ids, [open('A', 'B'), open('A', 'C'), open('B', 'C')])).toBe(false)
	})

	it('is true once a pair can no longer be caught', () => {
		// A won both of its matches — 1st place is theirs whatever B and C do
		expect(hasQualifier(ids, [played('A', 'B', 'A'), played('A', 'C', 'A'), open('B', 'C')])).toBe(
			true,
		)
	})

	it('ignores a place that is settled but does not advance', () => {
		// A lost both — last place is settled, but nobody has come out of the group yet
		expect(
			hasQualifier(ids, [played('A', 'B', 'B'), played('A', 'C', 'C'), open('B', 'C')], 2),
		).toBe(false)
	})
})
