import { describe, expect, it } from 'vitest'
import type { NameMap } from '../../pages/tournaments/Bracket'
import type { MatchRow } from '../bracket'
import { bracketGrid } from '../export'

const match = (over: Partial<MatchRow> & { id: string }): MatchRow =>
	({
		tournament_id: 'T',
		stage: 'main',
		round: 1,
		position: 0,
		status: 'scheduled',
		side1_id: null,
		side2_id: null,
		winner_side_id: null,
		score: null,
		placement_from: null,
		...over,
	}) as MatchRow

const names: NameMap = Object.fromEntries(
	['a', 'b', 'c'].map((id) => [id, { name: id.toUpperCase(), avatar: null }]),
)
const L = { roundLabel: (round: number, total: number) => `R${round}/${total}` }

describe('bracketGrid (Excel draw sheet)', () => {
	// 3 players in a 4 draw: A (seed 1) has a bye, B plays C
	const draw = [
		match({ id: 'bye', position: 0, side1_id: 'a', winner_side_id: 'a', status: 'walkover' }),
		match({
			id: 'r1',
			position: 1,
			side1_id: 'b',
			side2_id: 'c',
			winner_side_id: 'c',
			score: '6:4 6:3',
			status: 'finished',
		}),
		match({ id: 'f', round: 2, side1_id: 'a', side2_id: 'c' }),
	]
	const grid = bracketGrid(draw, names, { a: 1 }, L)
	const at = (text: string) => {
		const r = grid.findIndex((row) => row.includes(text))
		return [r, grid[r]?.indexOf(text)]
	}

	it('names the rounds over their columns', () => {
		expect(grid[0][0]).toBe('R1/2')
		expect(grid[0][2]).toBe('R2/2')
	})

	it('starts a bye on the round-2 column, with its seed and no «w/o»', () => {
		expect(grid.flat()).not.toContain('A (1)  w/o')
		expect(at('A (1)')[1]).toBe(2)
		// the bye pair is not drawn in round 1
		expect(grid.slice(2, 5).map((row) => row[0])).toEqual(['', '', ''])
	})

	it('puts the winner with the score between the two lines it came from, joined by a bracket', () => {
		const [b] = at('B')
		const [c] = at('C')
		const [w, col] = at('C  6:4 6:3')
		expect(col).toBe(2)
		expect(w).toBe((b + c) / 2)
		expect(grid[b][1]).toBe('┐')
		expect(grid[w][1]).toBe('├')
		expect(grid[c][1]).toBe('┘')
	})
})
