import { describe, expect, it } from 'vitest'
import {
	byMonth,
	inRange,
	type MatchRecord,
	parseSets,
	rangeFor,
	rivals,
	summarize,
} from '../analytics'

const m = (over: Partial<MatchRecord>): MatchRecord => ({
	match_id: Math.random().toString(36),
	created_at: '2026-05-01T10:00:00Z',
	score: '6:4 6:3',
	won: true,
	opponent_id: 'o1',
	opponent_first_name: 'Іван',
	opponent_last_name: 'Петренко',
	opponent_level: 6,
	tournament_id: 't1',
	tournament_title: 'Кубок',
	discipline: 'singles',
	...over,
})

describe('parseSets', () => {
	it('reads the score from the player perspective when side 1 won', () => {
		expect(parseSets('6:4 3:6 10-7', true)).toEqual([
			{ me: 6, opp: 4, tiebreak: false, superTiebreak: false },
			{ me: 3, opp: 6, tiebreak: false, superTiebreak: false },
			{ me: 10, opp: 7, tiebreak: false, superTiebreak: true },
		])
		expect(parseSets('7:6(7-4) 6:4', false)).toEqual([
			{ me: 6, opp: 7, tiebreak: true, superTiebreak: false },
			{ me: 4, opp: 6, tiebreak: false, superTiebreak: false },
		])
		expect(parseSets(null, true)).toEqual([])
		expect(parseSets('w/o', true)).toEqual([])
	})

	it('reads it the same way when side 2 won: the score is stored side1:side2', () => {
		const mine = (score: string, won: boolean) => parseSets(score, won).map((s) => [s.me, s.opp])
		expect(mine('1:6 3:6', true)).toEqual([
			[6, 1],
			[6, 3],
		])
		expect(mine('1:6 3:6', false)).toEqual([
			[1, 6],
			[3, 6],
		])
		// side 2 lost the first set and took the super tie-break
		expect(mine('6:4 3:6 7-10', true)).toEqual([
			[4, 6],
			[6, 3],
			[10, 7],
		])
	})
})

describe('summarize', () => {
	it('gives the sets and games of a side 2 win to the winner', () => {
		const winner = summarize([m({ score: '1:6 3:6', won: true })])
		expect([winner.setsWon, winner.setsLost]).toEqual([2, 0])
		expect([winner.gamesWon, winner.gamesLost]).toEqual([12, 4])
		expect([winner.straightSetWins, winner.comebacks]).toEqual([1, 0])
		const loser = summarize([m({ score: '1:6 3:6', won: false })])
		expect([loser.setsWon, loser.setsLost]).toEqual([0, 2])
		expect([loser.gamesWon, loser.gamesLost]).toEqual([4, 12])
	})

	it('computes sets, games, tie-breaks, deciders, comebacks and streaks', () => {
		const s = summarize([
			m({ created_at: '2026-01-01', score: '6:4 6:3', won: true }),
			m({ created_at: '2026-01-02', score: '3:6 6:4 10-7', won: true }), // comeback + decider
			m({ created_at: '2026-01-03', score: '7:6(7-4) 6:4', won: false }), // lost a tie-break set
			m({
				created_at: '2026-01-04',
				score: '6:2 6:2',
				won: true,
				discipline: 'doubles',
				tournament_id: 't2',
			}),
			m({ created_at: '2026-01-05', score: '6:2 6:2', won: true }),
		])
		expect(s.matches).toBe(5)
		expect(s.wins).toBe(4)
		expect(s.winRate).toBe(80)
		expect(s.tournaments).toBe(2)
		expect(s.setsWon).toBe(8)
		expect(s.setsLost).toBe(3)
		// games (super tie-break excluded): 6+4 | 3+6 | 6+4 | 6+6 | 6+6 = 55 won; 4+3 | 6+4 | 7+6 | 2+2 | 2+2 = 38 lost
		expect(s.gamesWon).toBe(55)
		expect(s.gamesLost).toBe(38)
		expect(s.tiebreaksWon).toBe(0)
		expect(s.tiebreaksLost).toBe(1)
		expect(s.decidersWon).toBe(1)
		expect(s.comebacks).toBe(1)
		expect(s.straightSetWins).toBe(3)
		expect(s.currentStreak).toBe(2)
		expect(s.bestWinStreak).toBe(2)
		expect(s.doubles).toEqual({ wins: 1, losses: 0 })
		expect(s.singles).toEqual({ wins: 3, losses: 1 })
	})
	it('negative current streak after losses', () => {
		const s = summarize([
			m({ created_at: '2026-01-01', won: true }),
			m({ created_at: '2026-01-02', won: false }),
			m({ created_at: '2026-01-03', won: false }),
		])
		expect(s.currentStreak).toBe(-2)
		expect(s.bestWinStreak).toBe(1)
	})
})

describe('rivals / byMonth / ranges', () => {
	it('ranks opponents by matches played', () => {
		const r = rivals([
			m({ opponent_id: 'a' }),
			m({ opponent_id: 'a', won: false }),
			m({ opponent_id: 'b', opponent_first_name: 'Богдан' }),
		])
		expect(r[0]).toMatchObject({ opponent_id: 'a', wins: 1, losses: 1 })
		expect(r[1].name).toBe('Богдан Петренко')
	})
	it('fills empty months between the first and the last match', () => {
		const rows = byMonth(
			[m({ created_at: '2026-01-10' }), m({ created_at: '2026-03-10', won: false })],
			['Січ', 'Лют', 'Бер'],
		)
		expect(rows.map((r) => r.name)).toEqual(['Січ 26', 'Лют 26', 'Бер 26'])
		expect(rows[1]).toEqual({ name: 'Лют 26', wins: 0, losses: 0 })
	})
	it('presets count back from today; custom passes through', () => {
		const now = new Date('2026-08-25T12:00:00')
		const from = rangeFor('month', now).from as Date
		expect([from.getMonth(), from.getDate()]).toEqual([6, 25])
		expect(rangeFor('year', now).from?.getFullYear()).toBe(2025)
		expect(rangeFor('all', now)).toEqual({ from: null, to: null })
		expect(inRange('2026-08-01', rangeFor('month', now))).toBe(true)
		expect(inRange('2026-06-01', rangeFor('month', now))).toBe(false)
	})
})
