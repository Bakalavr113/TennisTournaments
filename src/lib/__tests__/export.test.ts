import { describe, expect, it } from 'vitest'
import type { NameMap } from '../../pages/tournaments/Bracket'
import type { MatchRow } from '../bracket'
import { bracketGrid, buildTournamentWorkbook, type ExportLabels } from '../export'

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
		group_no: null,
		court: null,
		scheduled_at: null,
		deadline_at: null,
		...over,
	}) as MatchRow

const names: NameMap = Object.fromEntries(
	['a', 'b', 'c'].map((id) => [id, { name: id.toUpperCase(), avatar: null }]),
)
const roundLabel = (round: number, total: number) => `R${round}/${total}`

// 3 players in a 4 draw: A (seed 1) has a bye, C beat B, the final is still to play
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
	match({ id: 'f', round: 2, side1_id: 'a', side2_id: 'c', deadline_at: '2000-01-01T00:00:00Z' }),
]

describe('bracketGrid (Excel draw sheet)', () => {
	const grid = bracketGrid(draw, names, { a: 1 }, { roundLabel })
	const find = (text: string) => {
		const y = grid.findIndex((row) => row.some((c) => c.text === text))
		return {
			y,
			x: grid[y]?.findIndex((c) => c.text === text),
			cell: grid[y]?.find((c) => c.text === text),
		}
	}

	it('names the rounds over their columns', () => {
		expect(grid[0].map((c) => c.text)).toEqual(['R1/2', 'R2/2', ''])
	})

	it('starts a bye in the round-2 column, with its seed and without «w/o»', () => {
		expect(find('A (1)').x).toBe(1)
		expect(grid.flat().some((c) => c.text.includes('w/o'))).toBe(false)
		// the bye pair has no lines in round 1
		expect(grid.slice(2, 5).some((row) => row[0].line)).toBe(false)
	})

	it('puts the winner with the score between the two lines it came from, joined by a stroke', () => {
		const b = find('B')
		const c = find('C')
		const w = find('C   6:4 6:3')
		expect(w.x).toBe(1)
		expect(w.y).toBe((b.y + c.y) / 2)
		for (let y = b.y + 1; y <= c.y; y++) expect(grid[y][0].join).toBe(true)
		expect(b.cell?.lost).toBe(true)
		expect(c.cell?.won).toBe(true)
	})

	it('leaves the winner column empty until there is a champion', () => {
		expect(grid.every((row) => !row[2].text && !row[2].line)).toBe(true)
	})
})

const L: ExportLabels = {
	sheets: { info: 'Турнір', players: 'Учасники', matches: 'Матчі' },
	info: {
		title: 'Назва',
		status: 'Статус',
		starts_at: 'Дата',
		location: 'Місце',
		discipline: 'Розряд',
		format: 'Формат',
		sets_to_win: 'Сети',
		games_per_set: 'Гейми',
		courts: 'Корти',
		rules: 'Регламент',
	},
	players: { place: 'Місце', player: 'Гравець', seed: 'Посів', group: 'Група', reserve: 'Резерв' },
	matches: {
		stage: 'Етап',
		round: 'Коло',
		group: 'Група',
		player1: 'Гравець 1',
		player2: 'Гравець 2',
		score: 'Рахунок',
		winner: 'Переможець',
		court: 'Корт',
		time: 'Час',
		status: 'Статус',
		deadline: 'Дедлайн',
	},
	statuses: {
		finished: 'Зіграно',
		walkover: 'Неявка',
		scheduled: 'Можна грати',
		pending: 'Чекає',
	},
	yes: 'Так',
	stages: { main: 'Основна сітка', lower: 'Нижня сітка', group: 'Групи' },
	placement: (n) => `за ${n} місце`,
	format: () => '',
	discipline: () => '',
	status: (s) => s,
	roundLabel,
}

describe('buildTournamentWorkbook', () => {
	const tournament = {
		title: 'Кубок',
		status: 'active',
		starts_at: null,
		location: null,
		discipline: null,
		format: null,
		sets_to_win: null,
		games_per_set: null,
		courts: null,
		rules: null,
	}
	const players = ['a', 'b', 'c'].map((id) => ({
		id,
		seed: id === 'a' ? 1 : null,
		final_place: null,
		is_reserve: false,
		group_no: null,
	}))

	it('opens on the draw, then matches, roster, placement draws and details', async () => {
		const withPlacement = [
			...draw,
			match({ id: 'p3', stage: 'lower', placement_from: 3, status: 'pending' }),
		]
		const wb = await buildTournamentWorkbook(tournament, players, withPlacement, names, L)
		expect(wb.worksheets.map((ws) => ws.name)).toEqual([
			'Основна сітка',
			'Матчі',
			'Учасники',
			'за 3 місце',
			'Турнір',
		])
	})

	it('lists real matches only, with their state, and flags an overdue deadline', async () => {
		const wb = await buildTournamentWorkbook(tournament, players, draw, names, L)
		const ws = wb.getWorksheet('Матчі')
		const rows = (ws?.getSheetValues() ?? []).slice(2) as unknown[][]
		// the bye is not a match to look up
		expect(rows).toHaveLength(2)
		expect(rows.map((r) => r[7])).toEqual(['Зіграно', 'Можна грати'])
		expect(ws?.getRow(3).getCell(8).font?.color?.argb).toBe('FFC0392B')
		expect(ws?.autoFilter).toBeTruthy()
	})
})
