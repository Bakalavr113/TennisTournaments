import type { Content, ContentTable, TableCell } from 'pdfmake/interfaces'
import { describe, expect, it } from 'vitest'
import type { NameMap } from '../../pages/tournaments/Bracket'
import type { MatchRow } from '../bracket'
import {
	buildScheduleDoc,
	buildTournamentDoc,
	type PdfLabels,
	type PdfPlayer,
	type PdfScheduleLabels,
} from '../pdf'

const L: PdfLabels = {
	groupWord: 'ГРУПА',
	referee: 'Головний суддя',
	playerCol: "Прізвище, Ім'я",
	pointsCol: 'ОЧКИ',
	placeCol: 'МІСЦЕ',
	byes: 'Плюс',
	upper: 'Верхня сітка',
	lower: 'Нижня сітка',
	placement: (n) => `За ${n} місце`,
	roundLabel: (round, total) => `R${round}/${total}`,
	walkover: 'w/o',
}

const player = (id: string, group: number | null): PdfPlayer => ({
	id,
	seed: null,
	group_no: group,
	is_reserve: false,
})

const match = (over: Partial<MatchRow> & { id: string }): MatchRow =>
	({
		tournament_id: 'T',
		stage: 'group',
		round: 1,
		position: 0,
		status: 'scheduled',
		side1_id: null,
		side2_id: null,
		winner_side_id: null,
		score: null,
		group_no: null,
		placement_from: null,
		next_match_id: null,
		loser_to_match_id: null,
		...over,
	}) as MatchRow

const names: NameMap = Object.fromEntries(
	['a', 'b', 'c', 'd'].map((id) => [id, { name: id.toUpperCase(), avatar: null }]),
)

const tournament = { title: 'Кубок', starts_at: null, location: null }

/** the cross-table bodies in the document, in print order */
function grids(content: Content | Content[]): TableCell[][][] {
	const out: TableCell[][][] = []
	const walk = (node: unknown): void => {
		if (Array.isArray(node)) {
			node.forEach(walk)
			return
		}
		if (!node || typeof node !== 'object') return
		const n = node as Record<string, unknown>
		const table = (n as unknown as ContentTable).table
		if (table?.body && (table.widths?.length ?? 0) > 3) out.push(table.body)
		for (const key of ['stack', 'columns', 'body', 'table', 'content']) {
			if (n[key]) walk(n[key])
		}
	}
	walk(content)
	return out
}

/** flatten the doc into the text it prints, so assertions don't depend on the layout tree */
function texts(content: Content | Content[]): string[] {
	const out: string[] = []
	const walk = (node: unknown): void => {
		if (Array.isArray(node)) {
			node.forEach(walk)
			return
		}
		if (!node || typeof node !== 'object') return
		const n = node as Record<string, unknown>
		if (typeof n.text === 'string') out.push(n.text)
		for (const key of ['stack', 'columns', 'body', 'table', 'content']) {
			if (n[key]) walk(n[key])
		}
	}
	walk(content)
	return out
}

describe('buildTournamentDoc', () => {
	it('prints one cross-table per group with the players in it', () => {
		const doc = buildTournamentDoc(
			tournament,
			[player('a', 1), player('b', 1), player('c', 2), player('d', 2)],
			[],
			names,
			L,
		)
		const printed = texts(doc.content)
		expect(printed).toContain('A')
		expect(printed).toContain('D')
		expect(printed.filter((s) => s === 'ГРУПА')).toHaveLength(2)
		expect(printed.filter((s) => s === 'МІСЦЕ')).toHaveLength(2)
	})

	it('fills a played group match into both players’ rows, from their own side', () => {
		const doc = buildTournamentDoc(
			tournament,
			[player('a', 1), player('b', 1)],
			[
				match({
					id: 'm1',
					group_no: 1,
					side1_id: 'a',
					side2_id: 'b',
					winner_side_id: 'a',
					score: '6:4 3:6 7:5',
					status: 'finished',
				}),
			],
			names,
			L,
		)
		const printed = texts(doc.content)
		expect(printed).toContain('6:4') // winner's row
		expect(printed).toContain('4:6') // loser's row, mirrored
		expect(printed).toContain('3:6')
		expect(printed).toContain('6:3')
	})

	it('keeps the score side1:side2 when side 1 is the one who lost', () => {
		const doc = buildTournamentDoc(
			tournament,
			[player('a', 1), player('b', 1)],
			[
				match({
					id: 'm1',
					group_no: 1,
					side1_id: 'a',
					side2_id: 'b',
					winner_side_id: 'b',
					score: '1:6',
					status: 'finished',
				}),
			],
			names,
			L,
		)
		// row 1 = A (side 1, who lost), its column 2 is B; row 3 = B, its column 1 is A
		const body = grids(doc.content)[0]
		expect((body[1][2] as { text?: string }).text).toBe('1:6')
		expect((body[3][1] as { text?: string }).text).toBe('6:1')
	})

	it('gives each bracket a page heading and puts the entrants on the first column', () => {
		const doc = buildTournamentDoc(
			tournament,
			[player('a', null), player('b', null)],
			[
				match({ id: 'f', stage: 'main', round: 1, side1_id: 'a', side2_id: 'b' }),
				match({ id: 'p3', stage: 'lower', round: 1, placement_from: 3, status: 'pending' }),
			],
			names,
			L,
		)
		const printed = texts(doc.content)
		expect(printed).toContain('Верхня сітка')
		expect(printed).toContain('За 3 місце')
		expect(printed).toContain('A')
		expect(printed).toContain('B')
	})

	it('shows the winner and the score on the line the winner advances to', () => {
		const doc = buildTournamentDoc(
			tournament,
			[player('a', null), player('b', null)],
			[
				match({
					id: 'f',
					stage: 'main',
					round: 1,
					side1_id: 'a',
					side2_id: 'b',
					winner_side_id: 'a',
					score: '6:0',
					status: 'finished',
				}),
			],
			names,
			L,
		)
		expect(texts(doc.content)).toContain('A  6:0')
	})

	it('starts a bye on the round-2 line, with its seed and without a «w/o»', () => {
		const doc = buildTournamentDoc(
			tournament,
			[{ ...player('a', null), seed: 1 }, player('b', null), player('c', null)],
			[
				match({
					id: 'bye',
					stage: 'main',
					round: 1,
					position: 0,
					side1_id: 'a',
					winner_side_id: 'a',
					status: 'walkover',
					next_match_id: 'f',
				}),
				match({ id: 'r1', stage: 'main', round: 1, position: 1, side1_id: 'b', side2_id: 'c' }),
				match({ id: 'f', stage: 'main', round: 2, side1_id: 'a', status: 'pending' }),
			],
			names,
			L,
		)
		const printed = texts(doc.content)
		expect(printed).toContain('A (1)')
		expect(printed.some((t) => t.includes('w/o'))).toBe(false)
		// a real round-1 match is still drawn with both players
		expect(printed).toEqual(expect.arrayContaining(['B', 'C']))
	})

	it('prints a 64 draw as two halves and the final, so names stay readable', () => {
		const ms: MatchRow[] = []
		for (let r = 1; r <= 6; r++)
			for (let p = 0; p < 2 ** (6 - r); p++)
				ms.push(
					match({ id: `m${r}-${p}`, stage: 'main', round: r, position: p, status: 'pending' }),
				)
		const printed = texts(
			buildTournamentDoc(tournament, [], ms, names, {
				...L,
				topHalf: 'Верх',
				bottomHalf: 'Низ',
				finalStage: 'Фінал',
			}).content,
		)
		expect(printed).toEqual(
			expect.arrayContaining(['Верхня сітка · Верх', 'Верхня сітка · Низ', 'Верхня сітка · Фінал']),
		)
		// round names still count from the whole draw, not from the half
		expect(printed).toContain('R1/6')
	})

	it('marks the diagonal of the cross-table so nobody plays themselves', () => {
		const doc = buildTournamentDoc(tournament, [player('a', 1), player('b', 1)], [], names, L)
		const grids: TableCell[][][] = []
		const walk = (node: unknown): void => {
			if (Array.isArray(node)) {
				node.forEach(walk)
				return
			}
			if (!node || typeof node !== 'object') return
			const n = node as Record<string, unknown>
			const table = (n as unknown as ContentTable).table
			if (table?.body && (table.widths?.length ?? 0) > 3) grids.push(table.body)
			for (const key of ['stack', 'columns', 'body', 'table', 'content']) {
				if (n[key]) walk(n[key])
			}
		}
		walk(doc.content)
		expect(grids).toHaveLength(1)
		// row 1 = first player, its own column (1) is the shaded one; row 3 = second player, column 2
		expect((grids[0][1][1] as { fillColor?: string }).fillColor).toBeDefined()
		expect((grids[0][3][2] as { fillColor?: string }).fillColor).toBeDefined()
		expect((grids[0][1][2] as { fillColor?: string }).fillColor).toBeUndefined()
	})
})

const SL: PdfScheduleLabels = {
	...L,
	scheduleTitle: 'РОЗКЛАД',
	timeCol: 'Час',
	court: (n) => `Корт ${n}`,
	unscheduled: 'Без часу',
}

describe('buildScheduleDoc', () => {
	const timed = (id: string, iso: string, court: number, over: Partial<MatchRow> = {}) =>
		match({ id, scheduled_at: iso, court, side1_id: 'a', side2_id: 'b', group_no: 1, ...over })

	it('lays the day out as time rows × court columns', () => {
		const doc = buildScheduleDoc(
			tournament,
			[
				timed('m1', '2026-09-12T06:00:00.000Z', 1),
				timed('m2', '2026-09-12T06:00:00.000Z', 2, { side1_id: 'c', side2_id: 'd', group_no: 2 }),
				timed('m3', '2026-09-12T06:45:00.000Z', 1),
			],
			names,
			SL,
		)
		const printed = texts(doc.content)
		expect(printed).toContain('Корт 1')
		expect(printed).toContain('Корт 2')
		expect(printed).toContain('A — B')
		expect(printed).toContain('C — D')
		// one row per start time, plus the header
		expect(printed.filter((s) => /^\d\d:\d\d$/.test(s))).toHaveLength(2)
		expect(printed).toContain('ГРУПА 2')
	})

	it('labels bracket matches by bracket and round, and lists what has no slot yet', () => {
		const doc = buildScheduleDoc(
			tournament,
			[
				timed('m1', '2026-09-12T06:00:00.000Z', 1, {
					stage: 'main',
					group_no: null,
					round: 1,
					next_match_id: 'm2',
				}),
				match({
					id: 'm2',
					stage: 'main',
					round: 2,
					group_no: null,
					side1_id: 'c',
					side2_id: 'd',
				}),
			],
			names,
			SL,
		)
		const printed = texts(doc.content)
		expect(printed.some((s) => s.startsWith('Верхня сітка · '))).toBe(true)
		expect(printed).toContain('Без часу')
		expect(printed.join(' ')).toContain('• Верхня сітка · R2/2: C — D')
	})
})
