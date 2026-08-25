import { describe, expect, it } from 'vitest'
import { emptySet, formatScore, maskGames, matchWinner, needsTiebreak, setWinner } from '../score'

const set = (games: string, tiebreak = '', superTiebreak = false) => ({
	games,
	tiebreak,
	superTiebreak,
})

describe('maskGames', () => {
	it('inserts ":" after the first digit and caps each side at games+1', () => {
		expect(maskGames('6', 6)).toBe('6:')
		expect(maskGames('64', 6)).toBe('6:4')
		expect(maskGames('99', 6)).toBe('7:7')
		expect(maskGames('', 6)).toBe('')
		expect(maskGames('4', 4)).toBe('4:')
		expect(maskGames('86', 8)).toBe('8:6')
	})
})

describe('setWinner', () => {
	it('valid set scores', () => {
		expect(setWinner(set('6:4'), 6)).toBe(0)
		expect(setWinner(set('4:6'), 6)).toBe(1)
		expect(setWinner(set('7:5'), 6)).toBe(0)
		expect(setWinner(set('7:6'), 6)).toBe(0)
		expect(setWinner(set('4:2'), 4)).toBe(0)
		expect(setWinner(set('8:6'), 8)).toBe(0)
	})
	it('rejects impossible or incomplete scores', () => {
		expect(setWinner(set('6:5'), 6)).toBeNull()
		expect(setWinner(set('7:3'), 6)).toBeNull()
		expect(setWinner(set('6:'), 6)).toBeNull()
		expect(setWinner(set('5:3'), 6)).toBeNull()
	})
	it('g:g needs a tiebreak; tiebreak decides', () => {
		expect(needsTiebreak(set('6:6'), 6)).toBe(true)
		expect(setWinner(set('6:6'), 6)).toBeNull()
		expect(setWinner(set('6:6', '7-5'), 6)).toBe(0)
		expect(setWinner(set('6:6', '5-7'), 6)).toBe(1)
		expect(needsTiebreak(set('4:4'), 4)).toBe(true)
		expect(needsTiebreak(set('8:8'), 8)).toBe(true)
	})
	it('super tiebreak decider needs 10+ and 2 clear', () => {
		expect(setWinner(set('10-7', '', true), 6)).toBe(0)
		expect(setWinner(set('9-7', '', true), 6)).toBeNull()
		expect(setWinner(set('10-9', '', true), 6)).toBeNull()
		expect(setWinner(set('11-9', '', true), 6)).toBe(0)
	})
})

describe('matchWinner / formatScore', () => {
	it('best of 3 with a super tiebreak', () => {
		const sets = [set('6:4'), set('3:6'), set('10-7', '', true)]
		expect(matchWinner(sets, 6, 2)).toBe(0)
		expect(formatScore(sets, 6)).toBe('6:4 3:6 10-7')
	})
	it('formats a tiebreak set as 7:6(7-5)', () => {
		const sets = [set('6:6', '7-5'), set('6:2')]
		expect(matchWinner(sets, 6, 2)).toBe(0)
		expect(formatScore(sets, 6)).toBe('7:6(7-5) 6:2')
	})
	it('no winner until sets_to_win is reached', () => {
		expect(matchWinner([set('6:4')], 6, 2)).toBeNull()
		expect(matchWinner([set('6:4')], 6, 1)).toBe(0)
		expect(matchWinner([emptySet()], 6, 1)).toBeNull()
	})
})
