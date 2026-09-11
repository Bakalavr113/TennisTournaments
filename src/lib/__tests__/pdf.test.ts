import type { Content, ContentTable, TableCell } from 'pdfmake/interfaces'
import { describe, expect, it } from 'vitest'
import type { NameMap } from '../../pages/tournaments/Bracket'
import type { MatchRow } from '../bracket'
import { buildTournamentDoc, type PdfLabels, type PdfPlayer } from '../pdf'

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
