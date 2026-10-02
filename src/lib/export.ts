import type { Borders, Workbook, Worksheet } from 'exceljs'
import type { NameMap } from '../pages/tournaments/Bracket'
import { bracketKeyOf, bracketParents, type MatchRow, nestedBrackets } from './bracket'

export type ExportPlayer = {
	/** participant (side) id — a player, a pair or a team */
	id: string
	seed: number | null
	final_place: number | null
	is_reserve: boolean | null
	group_no: number | null
}

export type ExportTournament = {
	title: string
	status: string
	starts_at: string | null
	location: string | null
	discipline: string | null
	format: string | null
	sets_to_win: number | null
	games_per_set: number | null
	courts: number | null
	rules: string | null
}

export type ExportLabels = {
	sheets: { info: string; players: string; matches: string }
	info: Record<keyof ExportTournament, string>
	players: {
		place: string
		player: string
		seed: string
		group: string
		reserve: string
	}
	matches: {
		stage: string
		round: string
		group: string
		player1: string
		player2: string
		score: string
		winner: string
		court: string
		time: string
		status: string
		deadline: string
	}
	/** what a match row says about where it stands */
	statuses: { finished: string; walkover: string; scheduled: string; pending: string }
	yes: string
	stages: Record<string, string>
	placement: (n: number) => string
	format: (f: string | null) => string
	discipline: (d: string | null) => string
	status: (s: string) => string
	roundLabel: (round: number, totalRounds: number) => string
}

const fmtDate = (iso: string | null) =>
	iso ? new Date(iso).toLocaleString('uk-UA', { dateStyle: 'medium', timeStyle: 'short' }) : ''
const fmtDay = (iso: string | null) =>
	iso ? new Date(iso).toLocaleDateString('uk-UA', { day: 'numeric', month: 'short' }) : ''

// palette — the app's court green for headers, quiet greys for everything already decided
const GREEN = 'FF317D44'
const GREEN_SOFT = 'FFE8F3EB'
const GREY = 'FF9CA3AF'
const LINE = 'FF4B5563'
const RED = 'FFC0392B'

/** round-1 «плюс»: one side walks through without a match (or nobody at all, in a placement draw) */
const isBye = (m: MatchRow | undefined) =>
	!!m && m.status === 'walkover' && (!m.side1_id || !m.side2_id)

export type GridCell = {
	text: string
	/** the line the name sits on */
	line?: boolean
	/** the vertical stroke joining a pair into the next round */
	join?: boolean
	/** decided in this cell's next match: won / lost */
	won?: boolean
	lost?: boolean
}

/**
 * A bracket as a grid of cells, one column per round plus the winner's. Slot k of column r sits
 * on row 2^r·(2k+1) − 1, so a winner lands exactly between the two lines it came from; the rows
 * in between carry the vertical «join». Round-1 byes are left out: that player starts in round 2.
 * Row 0 holds the round names.
 */
export function bracketGrid(
	matches: MatchRow[],
	names: NameMap,
	seeds: Record<string, number>,
	L: Pick<ExportLabels, 'roundLabel'>,
): GridCell[][] {
	const rounds = Array.from(new Set(matches.map((m) => m.round))).sort((a, b) => a - b)
	const R = rounds.length
	const size = 2 ** R
	const inRound = (r: number) =>
		matches.filter((m) => m.round === rounds[r]).sort((a, b) => a.position - b.position)
	const nameOf = (id: string) =>
		`${names[id]?.name ?? '—'}${seeds[id] != null ? ` (${seeds[id]})` : ''}`
	const HEAD = 2
	const grid: GridCell[][] = Array.from({ length: HEAD + 2 * size - 1 }, () =>
		Array.from({ length: R + 1 }, () => ({ text: '' })),
	)
	const row = (r: number, k: number) => HEAD + 2 ** r * (2 * k + 1) - 1
	rounds.forEach((round, r) => {
		grid[0][r] = { text: L.roundLabel(round, R) }
	})

	for (let r = 0; r <= R; r++) {
		const count = size / 2 ** r
		for (let k = 0; k < count; k++) {
			if (r === 0 && isBye(inRound(0)[Math.floor(k / 2)])) continue
			let id: string | null | undefined
			let score = ''
			if (r === 0) {
				const m = inRound(0)[Math.floor(k / 2)]
				id = k % 2 === 0 ? m?.side1_id : m?.side2_id
			} else {
				const m = inRound(r - 1)[k]
				id = m?.winner_side_id
				// a bye is not a walkover: nobody gave the match up, there was none
				score = isBye(m) ? '' : m?.status === 'walkover' ? 'w/o' : (m?.score ?? '')
			}
			// how this name fared in the match it plays next
			const next = r < R ? inRound(r)[Math.floor(k / 2)] : undefined
			const decided = !!next?.winner_side_id && next.status !== 'walkover'
			grid[row(r, k)][r] = {
				text: id ? `${nameOf(id)}${score ? `   ${score}` : ''}` : '',
				line: true,
				won: r === R || (decided && next?.winner_side_id === id),
				lost: decided && !!id && next?.winner_side_id !== id,
			}
		}
		if (r === R) break
		for (let i = 0; i < count / 2; i++) {
			if (r === 0 && isBye(inRound(0)[i])) continue
			for (let y = row(r, 2 * i) + 1; y <= row(r, 2 * i + 1); y++) grid[y][r].join = true
		}
	}
	// the winner's column only matters once there is a winner
	if (!grid.some((cells) => cells[R].text)) for (const cells of grid) cells[R] = { text: '' }
	return grid
}

const thin = { style: 'thin' as const, color: { argb: LINE } }

function styleHeader(ws: Worksheet, rowNo: number, cols: number) {
	const row = ws.getRow(rowNo)
	for (let c = 1; c <= cols; c++) {
		const cell = row.getCell(c)
		cell.font = { bold: true, color: { argb: 'FFFFFFFF' } }
		cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: GREEN } }
		cell.alignment = { vertical: 'middle' }
	}
	row.height = 20
}

function titleRows(ws: Worksheet, title: string, subtitle: string) {
	ws.getCell('A1').value = title
	ws.getCell('A1').font = { bold: true, size: 14 }
	ws.getCell('A2').value = subtitle
	ws.getCell('A2').font = { color: { argb: 'FF6B7280' } }
}

function drawGrid(
	ws: Worksheet,
	top: number,
	indent: number,
	matches: MatchRow[],
	names: NameMap,
	seeds: Record<string, number>,
	L: ExportLabels,
): number {
	const grid = bracketGrid(matches, names, seeds, L)
	grid.forEach((cells, y) => {
		const row = ws.getRow(top + y)
		row.height = 15
		cells.forEach((cellDef, x) => {
			const cell = row.getCell(indent + x + 1)
			if (cellDef.text) cell.value = cellDef.text
			const border: Partial<Borders> = {}
			if (cellDef.line) border.bottom = thin
			if (cellDef.join) border.right = thin
			if (Object.keys(border).length) cell.border = border
			cell.alignment = { vertical: 'bottom', indent: 1 }
			if (cellDef.won) cell.font = { bold: true }
			else if (cellDef.lost) cell.font = { color: { argb: GREY } }
		})
	})
	// round names over the columns (the winner's column has none)
	const head = ws.getRow(top)
	for (let c = indent + 1; c <= indent + grid[0].length; c++) {
		if (!head.getCell(c).value) continue
		head.getCell(c).font = { bold: true, color: { argb: 'FFFFFFFF' } }
		head.getCell(c).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: GREEN } }
		head.getCell(c).border = {}
	}
	head.height = 20
	return grid.length
}

/**
 * One sheet per first-level bracket. A placement bracket fed by another one («за 35» by the
 * semi-final losers of «за 33») goes under its parent on the same sheet, shifted right so its
 * final sits under the parent's final — the way the app draws it.
 */
function bracketSheet(
	wb: Workbook,
	name: string,
	title: string,
	key: string,
	all: MatchRow[],
	names: NameMap,
	seeds: Record<string, number>,
	L: ExportLabels,
) {
	const of = (k: string) => all.filter((m) => bracketKeyOf(m) === k)
	const rounds = (k: string) => new Set(of(k).map((m) => m.round)).size
	const ws = wb.addWorksheet(name, {
		views: [{ state: 'frozen', ySplit: 3, showGridLines: false }],
		pageSetup: { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0 },
	})
	titleRows(ws, title, name)
	ws.columns = Array.from({ length: rounds(key) + 1 }, () => ({ width: 30 }))
	let row = 3 // sheet row of the grid's round-name row
	row += drawGrid(ws, row, 0, of(key), names, seeds, L) + 2
	for (const child of nestedBrackets(all, key)) {
		const cell = ws.getCell(row, 1)
		cell.value = L.placement(Number(child.split(':')[1]))
		cell.font = { bold: true, size: 12 }
		row += 1
		row +=
			drawGrid(ws, row, Math.max(0, rounds(key) - rounds(child)), of(child), names, seeds, L) + 2
	}
}

/**
 * Tournament as an Excel workbook built for a quick read: the draw first, drawn with real lines;
 * then every match with its state and deadline (filters on, header frozen), the roster, each
 * placement draw, and the tournament details last. exceljs is loaded on demand.
 */
export async function buildTournamentWorkbook(
	tournament: ExportTournament,
	players: ExportPlayer[],
	matches: MatchRow[],
	names: NameMap,
	L: ExportLabels,
): Promise<Workbook> {
	const { default: ExcelJS } = await import('exceljs')
	const wb = new ExcelJS.Workbook()
	wb.creator = tournament.title
	const name = (id: string | null) => (id ? (names[id]?.name ?? '—') : '')
	const seeds = Object.fromEntries(
		players.flatMap((p) => (p.seed != null ? [[p.id, p.seed] as const] : [])),
	)
	const used = new Set<string>()
	const brackets = bracketsForSheets(matches, L)

	// 1. the main draw
	const [main, ...placementDraws] = brackets
	if (main) {
		bracketSheet(
			wb,
			sheetName(main.label, used),
			tournament.title,
			main.key,
			matches,
			names,
			seeds,
			L,
		)
	}

	// 2. matches — the list to filter by player, round or state
	const bracketKey = (m: MatchRow) => `${m.stage}:${m.placement_from ?? ''}`
	const totalRounds: Record<string, number> = {}
	for (const m of matches) {
		if (m.stage === 'group') continue
		totalRounds[bracketKey(m)] = Math.max(totalRounds[bracketKey(m)] ?? 0, m.round)
	}
	const stageOrder = (m: MatchRow) =>
		m.stage === 'group' ? 0 : m.stage === 'main' ? 1 : 2 + (m.placement_from ?? 0)
	const listed = matches
		.filter((m) => (m.side1_id || m.side2_id) && !isBye(m))
		.sort(
			(a, b) =>
				stageOrder(a) - stageOrder(b) ||
				(a.group_no ?? 0) - (b.group_no ?? 0) ||
				a.round - b.round ||
				a.position - b.position,
		)
	const ms = wb.addWorksheet(sheetName(L.sheets.matches, used), {
		views: [{ state: 'frozen', ySplit: 1 }],
	})
	ms.columns = [
		{ header: L.matches.stage, width: 16 },
		{ header: L.matches.round, width: 14 },
		{ header: L.matches.player1, width: 28 },
		{ header: L.matches.player2, width: 28 },
		{ header: L.matches.score, width: 16 },
		{ header: L.matches.winner, width: 28 },
		{ header: L.matches.status, width: 18 },
		{ header: L.matches.deadline, width: 12 },
		{ header: L.matches.time, width: 18 },
		{ header: L.matches.court, width: 7 },
	]
	styleHeader(ms, 1, 10)
	const now = Date.now()
	for (const m of listed) {
		const row = ms.addRow([
			m.stage === 'group'
				? `${L.stages.group ?? ''} ${m.group_no ?? ''}`.trim()
				: m.placement_from
					? L.placement(m.placement_from)
					: (L.stages[m.stage] ?? m.stage),
			m.stage === 'group' ? m.round : L.roundLabel(m.round, totalRounds[bracketKey(m)] ?? m.round),
			name(m.side1_id),
			name(m.side2_id),
			m.score ?? (m.status === 'walkover' ? 'w/o' : ''),
			name(m.winner_side_id),
			L.statuses[m.status as keyof ExportLabels['statuses']] ?? m.status,
			m.status === 'scheduled' ? fmtDay(m.deadline_at) : '',
			fmtDate(m.scheduled_at),
			m.court ?? '',
		])
		const done = m.status === 'finished' || m.status === 'walkover'
		if (done) {
			row.eachCell((c) => {
				c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: GREEN_SOFT } }
			})
			row.getCell(6).font = { bold: true }
		} else if (m.status === 'scheduled') {
			row.getCell(7).font = { bold: true }
			if (m.deadline_at && new Date(m.deadline_at).getTime() < now)
				row.getCell(8).font = { bold: true, color: { argb: RED } }
		} else {
			row.getCell(7).font = { color: { argb: GREY } }
		}
	}
	ms.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: 10 } }

	// 3. roster
	const ps = wb.addWorksheet(sheetName(L.sheets.players, used), {
		views: [{ state: 'frozen', ySplit: 1 }],
	})
	ps.columns = [
		{ header: L.players.place, width: 8 },
		{ header: L.players.player, width: 34 },
		{ header: L.players.seed, width: 8 },
		{ header: L.players.group, width: 8 },
		{ header: L.players.reserve, width: 9 },
	]
	styleHeader(ps, 1, 5)
	const sortedPlayers = [...players].sort(
		(a, b) =>
			(a.final_place ?? 9999) - (b.final_place ?? 9999) ||
			(a.seed ?? 9999) - (b.seed ?? 9999) ||
			name(a.id).localeCompare(name(b.id), 'uk'),
	)
	for (const p of sortedPlayers) {
		const row = ps.addRow([
			p.final_place ?? '',
			name(p.id),
			p.seed ?? '',
			p.group_no || '',
			p.is_reserve ? L.yes : '',
		])
		if (p.is_reserve) row.font = { color: { argb: GREY } }
	}
	ps.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: 5 } }

	// 4. placement draws
	for (const b of placementDraws) {
		bracketSheet(wb, sheetName(b.label, used), tournament.title, b.key, matches, names, seeds, L)
	}

	// 5. tournament details
	const is = wb.addWorksheet(sheetName(L.sheets.info, used))
	is.columns = [{ width: 22 }, { width: 70 }]
	const info: [string, string | number][] = [
		[L.info.title, tournament.title],
		[L.info.status, L.status(tournament.status)],
		[L.info.starts_at, fmtDate(tournament.starts_at)],
		[L.info.location, tournament.location ?? ''],
		[L.info.discipline, L.discipline(tournament.discipline)],
		[L.info.format, L.format(tournament.format)],
		[L.info.sets_to_win, tournament.sets_to_win ?? ''],
		[L.info.games_per_set, tournament.games_per_set ?? ''],
		[L.info.courts, tournament.courts ?? ''],
		[L.info.rules, tournament.rules ?? ''],
	]
	for (const pair of info) {
		const row = is.addRow(pair)
		row.getCell(1).font = { bold: true }
		row.getCell(2).alignment = { wrapText: true, vertical: 'top' }
	}
	return wb
}

/** Excel sheet names: at most 31 characters, none of : \ / ? * [ ], unique in the book. */
function sheetName(label: string, used: Set<string>) {
	const base =
		label
			.replace(/[:\\/?*[\]]/g, ' ')
			.slice(0, 31)
			.trim() || 'Sheet'
	let name = base
	for (let i = 2; used.has(name); i++) name = `${base.slice(0, 28)} ${i}`
	used.add(name)
	return name
}

function bracketsForSheets(matches: MatchRow[], L: ExportLabels) {
	const parents = bracketParents(matches)
	const out: { label: string; key: string }[] = []
	if (matches.some((m) => m.stage === 'main'))
		out.push({ label: L.stages.main ?? 'main', key: 'main' })
	const keys = Array.from(
		new Set(
			matches
				.filter((m) => m.stage === 'lower' && !parents.has(bracketKeyOf(m)))
				.map((m) => m.placement_from ?? -1),
		),
	).sort(
		(a, b) => (a === -1 ? Number.MAX_SAFE_INTEGER : a) - (b === -1 ? Number.MAX_SAFE_INTEGER : b),
	)
	for (const key of keys) {
		out.push({
			label: key === -1 ? (L.stages.lower ?? 'lower') : L.placement(key),
			key: `lower:${key}`,
		})
	}
	return out
}

/** Hand the browser the workbook as an .xlsx file. */
export async function downloadWorkbook(wb: Workbook, fileName: string) {
	const buffer = await wb.xlsx.writeBuffer()
	const blob = new Blob([buffer], {
		type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
	})
	const url = URL.createObjectURL(blob)
	const a = document.createElement('a')
	a.href = url
	a.download = fileName.replace(/[\\/:*?"<>|]+/g, '-')
	a.click()
	setTimeout(() => URL.revokeObjectURL(url), 1000)
}
