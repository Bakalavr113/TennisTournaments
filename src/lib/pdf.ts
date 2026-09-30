import type { Content, TableCell, TDocumentDefinitions } from 'pdfmake/interfaces'
import type { NameMap } from '../pages/tournaments/Bracket'
import type { MatchRow } from './bracket'
import { groupStandings } from './groups'
import { stageLabelOf } from './matchLabel'

/**
 * Printable tournament sheets: the group cross-tables the referee fills in by hand,
 * then one page per bracket drawn in the classic «lines and names» style.
 * Pure layout — the caller hands in already-resolved names and labels, `downloadTournamentPdf`
 * lazy-loads pdfmake and turns the definition into a file.
 */

export type PdfPlayer = {
	/** participant (side) id */
	id: string
	seed: number | null
	group_no: number | null
	is_reserve: boolean | null
}

export type PdfTournament = {
	title: string
	starts_at: string | null
	location: string | null
}

export type PdfLabels = {
	groupWord: string
	referee: string
	playerCol: string
	pointsCol: string
	placeCol: string
	byes: string
	upper: string
	lower: string
	placement: (n: number) => string
	roundLabel: (round: number, totalRounds: number) => string
	walkover: string
	/** a draw too big for one sheet is printed as two halves and the final */
	topHalf?: string
	bottomHalf?: string
	finalStage?: string
}

// landscape A4, in points
const PAGE_W = 841.89
const PAGE_H = 595.28
const MARGIN = 24
const GROUPS_PER_PAGE = 4

const fmtDate = (iso: string | null) =>
	iso ? new Date(iso).toLocaleString('uk-UA', { dateStyle: 'long', timeStyle: 'short' }) : ''

/** Sets of a finished match from `side`'s point of view: ['6:4', '3:6', …]. */
function setsFor(match: MatchRow, side: string): string[] {
	if (match.status === 'walkover') return ['w/o']
	if (!match.score) return []
	// a score is stored side1:side2, so it only needs flipping for side 2
	const flip = match.side1_id !== side
	return match.score
		.trim()
		.split(/\s+/)
		.map((token) => {
			const m = token.match(/^(\d+)([:\-–])(\d+)(\(.*\))?$/)
			if (!m) return token
			return flip ? `${m[3]}:${m[1]}${m[4] ?? ''}` : `${m[1]}:${m[3]}${m[4] ?? ''}`
		})
}

/** One group: «ГРУПА n» plate, referee strip and the cross-table with a hatched diagonal. */
function groupBlock(
	no: number,
	ids: string[],
	matches: MatchRow[],
	names: NameMap,
	L: PdfLabels,
): Content {
	const standings = groupStandings(ids, matches)
	const complete = matches.length > 0 && matches.every((m) => m.winner_side_id)
	const rank = (id: string) => standings.findIndex((s) => s.id === id) + 1
	const wins = (id: string) => standings.find((s) => s.id === id)?.wins ?? 0
	const played = (id: string) => standings.find((s) => s.id === id)?.played ?? 0

	const between = (a: string, b: string) =>
		matches.find(
			(m) => (m.side1_id === a && m.side2_id === b) || (m.side1_id === b && m.side2_id === a),
		)

	const head: TableCell[] = [
		{ text: L.playerCol, bold: true, fontSize: 8, margin: [3, 3, 3, 3] },
		...ids.map((_, i) => ({
			text: String(i + 1),
			bold: true,
			fontSize: 8,
			alignment: 'center' as const,
			margin: [0, 3, 0, 3] as [number, number, number, number],
		})),
		{ text: L.pointsCol, bold: true, fontSize: 7, alignment: 'center', margin: [0, 4, 0, 3] },
		{ text: L.placeCol, bold: true, fontSize: 7, alignment: 'center', margin: [0, 4, 0, 3] },
	]

	const body: TableCell[][] = [head]
	ids.forEach((id, i) => {
		const top: TableCell[] = [
			{
				text: names[id]?.name ?? '—',
				rowSpan: 2,
				fontSize: 8,
				margin: [3, 4, 3, 0],
			},
		]
		const bottom: TableCell[] = [{}]
		ids.forEach((other, j) => {
			if (i === j) {
				top.push({ text: '', rowSpan: 2, fillColor: '#d4d4d4' })
				bottom.push({})
				return
			}
			const sets = between(id, other) ? setsFor(between(id, other) as MatchRow, id) : []
			const cell = (s: string | undefined): TableCell => ({
				text: s ?? '',
				fontSize: 7,
				alignment: 'center',
				margin: [0, 1.5, 0, 1.5],
			})
			top.push(cell(sets[0]))
			bottom.push(cell(sets[1]))
		})
		const stat = (text: string): TableCell => ({
			text,
			rowSpan: 2,
			fontSize: 9,
			bold: true,
			alignment: 'center',
			margin: [0, 6, 0, 0],
		})
		top.push(stat(played(id) > 0 ? String(wins(id)) : ''))
		top.push(stat(complete ? String(rank(id)) : ''))
		bottom.push({}, {})
		body.push(top, bottom)
	})

	return {
		stack: [
			{
				columns: [
					{ text: '', width: '*' },
					{
						text: L.groupWord,
						width: 'auto',
						fontSize: 7,
						bold: true,
						alignment: 'right',
						margin: [0, 13, 4, 0],
					},
					{
						width: 30,
						table: {
							widths: [26],
							heights: [22],
							body: [
								[
									{
										text: String(no),
										fontSize: 18,
										bold: true,
										alignment: 'center',
										margin: [0, 1, 0, 0],
									},
								],
							],
						},
						layout: {
							hLineWidth: () => 1.2,
							vLineWidth: () => 1.2,
							hLineColor: () => '#000000',
							vLineColor: () => '#000000',
						},
					},
				],
			},
			{
				table: {
					widths: ['*'],
					body: [
						[
							{
								text: L.referee,
								fontSize: 6,
								color: '#333333',
								alignment: 'right',
								fillColor: '#e6e6e6',
								margin: [0, 1, 4, 1],
							},
						],
					],
				},
				layout: 'noBorders',
				margin: [0, 0, 0, 0],
			},
			{
				table: {
					headerRows: 1,
					widths: ['*', ...ids.map(() => 20), 24, 26],
					// two writable lines per player; blocks shrink so four groups still fit a page
					heights: (row: number) => (row === 0 ? 14 : Math.min(20, 176 / (2 * ids.length))),
					body,
				},
				layout: {
					hLineWidth: (i: number, node) =>
						i === 0 || i === node.table.body.length ? 1.4 : i === 1 ? 1.2 : 0.6,
					vLineWidth: (i: number, node) =>
						i === 0 || i === (node.table.widths?.length ?? 0) ? 1.4 : 0.6,
					hLineColor: () => '#000000',
					vLineColor: () => '#000000',
					paddingLeft: () => 2,
					paddingRight: () => 2,
					paddingTop: () => 0,
					paddingBottom: () => 0,
				},
			},
		],
	}
}

type BracketDef = {
	label: string
	matches: MatchRow[]
	/** rounds of the whole draw when this is only a part of it (a half, the final) — for round names */
	totalRounds?: number
}

/** round-1 «плюс»: one side walks through without a match (or nobody at all, in a placement draw) */
const isBye = (m: MatchRow | undefined) =>
	!!m && m.status === 'walkover' && (!m.side1_id || !m.side2_id)

const BRACKET_TOP = MARGIN + 30
/** vertical room a bracket's title and round labels take above its first line */
const BRACKET_HEAD = 30
/** tallest a single «name line» slot gets — small brackets stay compact instead of stretching */
const MAX_LINE_PITCH = 40
/** shortest a slot may be squeezed to before the bracket moves to a fresh page */
const MIN_LINE_PITCH = 14

const slotCount = (b: BracketDef) => 2 ** new Set(b.matches.map((m) => m.round)).size

/**
 * A knockout bracket as columns of horizontal «name lines» joined by vertical connectors —
 * the shape a paper draw has. Drawn absolutely: the caller places it at `top` and says how
 * much room is left on the page, so a small bracket stays small and a big one fills the sheet.
 */
function bracketBlock(
	b: BracketDef,
	top: number,
	room: number,
	names: NameMap,
	seeds: Record<string, number>,
	L: PdfLabels,
): Content[] {
	const rounds = Array.from(new Set(b.matches.map((m) => m.round))).sort((a, b) => a - b)
	const R = rounds.length
	const size = 2 ** R
	const inRound = (r: number) =>
		b.matches.filter((m) => m.round === rounds[r]).sort((a, b) => a.position - b.position)

	const TOP = top + BRACKET_HEAD
	const H = Math.min(MAX_LINE_PITCH, (room - BRACKET_HEAD) / size)
	const colW = (PAGE_W - 2 * MARGIN) / (R + 1)
	const x = (r: number) => MARGIN + r * colW
	const y = (r: number, k: number) => TOP + (k + 0.5) * H * 2 ** r
	const font = H < 13 ? 6 : H < 18 ? 7 : 8
	const nameOf = (id: string) =>
		`${names[id]?.name ?? '—'}${seeds[id] != null ? ` (${seeds[id]})` : ''}`
	// a round-1 bye is not drawn as a pair at all: the player starts on the round-2 line
	const byeSlot = (r: number, k: number) => r === 0 && isBye(inRound(0)[Math.floor(k / 2)])

	// column 0 holds the entrants (round-1 slots), column r>0 the winners of round r
	const label = (r: number, k: number): string => {
		if (r === 0) {
			const m = inRound(0)[Math.floor(k / 2)]
			const id = k % 2 === 0 ? m?.side1_id : m?.side2_id
			return id ? nameOf(id) : ''
		}
		const m = inRound(r - 1)[k]
		if (!m?.winner_side_id) return ''
		// a bye is not a walkover: nobody gave the match up, there was none
		const score = isBye(m) ? '' : m.status === 'walkover' ? L.walkover : (m.score ?? '')
		return `${nameOf(m.winner_side_id)}${score ? `  ${score}` : ''}`
	}

	const lines: { type: 'line'; x1: number; y1: number; x2: number; y2: number }[] = []
	const texts: Content[] = []
	for (let r = 0; r <= R; r++) {
		const count = size / 2 ** r
		for (let k = 0; k < count; k++) {
			if (byeSlot(r, k)) continue
			const yy = y(r, k)
			lines.push({ type: 'line', x1: x(r), y1: yy, x2: x(r) + colW, y2: yy })
			const text = label(r, k)
			if (text)
				texts.push({
					text,
					fontSize: font,
					absolutePosition: { x: x(r) + 3, y: yy - font - 3.5 },
				})
		}
		// vertical connectors joining each pair of lines into the next round
		if (r < R) {
			for (let i = 0; i < count / 2; i++) {
				if (byeSlot(r, 2 * i)) continue
				lines.push({
					type: 'line',
					x1: x(r) + colW,
					y1: y(r, 2 * i),
					x2: x(r) + colW,
					y2: y(r, 2 * i + 1),
				})
			}
		}
	}

	const headers: Content[] = rounds.map((round, r) => ({
		text: L.roundLabel(round, b.totalRounds ?? R),
		fontSize: 6.5,
		bold: true,
		color: '#666666',
		absolutePosition: { x: x(r) + 3, y: TOP - 12 },
	}))

	return [
		{ text: b.label, fontSize: 11, bold: true, absolutePosition: { x: MARGIN, y: top } },
		{
			canvas: lines.map((l) => ({ ...l, lineWidth: 0.8, lineColor: '#000000' })),
			absolutePosition: { x: 0, y: 0 },
		},
		...headers,
		...texts,
	]
}

/** Which brackets exist, in the order they are printed. */
export function bracketsOf(matches: MatchRow[], L: PdfLabels): BracketDef[] {
	const out: BracketDef[] = []
	const main = matches.filter((m) => m.stage === 'main')
	if (main.length > 0) out.push({ label: L.upper, matches: main })
	const upperSize = main.filter((m) => m.round === 1).length * 2
	const keys = Array.from(
		new Set(matches.filter((m) => m.stage === 'lower').map((m) => m.placement_from ?? -1)),
	).sort((a, b) => (a === -1 ? upperSize + 1 : a) - (b === -1 ? upperSize + 1 : b))
	for (const key of keys) {
		out.push({
			label: key === -1 ? L.lower : L.placement(key),
			matches: matches.filter((m) => m.stage === 'lower' && (m.placement_from ?? -1) === key),
		})
	}
	return out
}

/** room a bracket gets on a sheet of its own */
const FRESH_ROOM = PAGE_H - MARGIN - BRACKET_TOP

/**
 * A draw that would squeeze below the smallest readable line on a whole sheet (a 64 draw)
 * is printed as its top half and bottom half up to the finalists, then the final on its own.
 */
function printableParts(b: BracketDef, L: PdfLabels): BracketDef[] {
	if ((FRESH_ROOM - BRACKET_HEAD) / slotCount(b) >= MIN_LINE_PITCH) return [b]
	const R = Math.max(...b.matches.map((m) => m.round))
	const inRound = (r: number) => b.matches.filter((m) => m.round === r).length
	const half = (top: boolean) =>
		b.matches.filter((m) => m.round < R && m.position < inRound(m.round) / 2 === top)
	return [
		{ label: `${b.label} · ${L.topHalf ?? '1/2'}`, matches: half(true), totalRounds: R },
		{ label: `${b.label} · ${L.bottomHalf ?? '2/2'}`, matches: half(false), totalRounds: R },
		{
			label: `${b.label} · ${L.finalStage ?? ''}`,
			matches: b.matches.filter((m) => m.round === R),
			totalRounds: R,
		},
	]
}

export type PdfScheduleLabels = PdfLabels & {
	scheduleTitle: string
	timeCol: string
	court: (n: number) => string
	unscheduled: string
}

/**
 * The timetable to print and pin on the wall: a table per day, one row per start time and
 * one column per court. Matches still without a slot are listed underneath.
 */
export function buildScheduleDoc(
	tournament: PdfTournament,
	matches: MatchRow[],
	names: NameMap,
	L: PdfScheduleLabels,
): TDocumentDefinitions {
	const playable = matches.filter((m) => m.side1_id && m.side2_id && m.status !== 'pending')
	const timed = playable
		.filter((m) => m.scheduled_at)
		.sort(
			(a, b) =>
				(a.scheduled_at as string).localeCompare(b.scheduled_at as string) ||
				(a.court ?? 0) - (b.court ?? 0),
		)
	const courts = Array.from(new Set(timed.map((m) => m.court ?? 1))).sort((a, b) => a - b)
	const days = Array.from(
		new Set(timed.map((m) => new Date(m.scheduled_at as string).toDateString())),
	)
	const fmtTime = (iso: string) =>
		new Date(iso).toLocaleTimeString('uk-UA', { hour: '2-digit', minute: '2-digit' })
	const fmtDay = (d: string) =>
		new Date(d).toLocaleDateString('uk-UA', { weekday: 'long', day: 'numeric', month: 'long' })

	const cell = (match: MatchRow | undefined): TableCell => {
		if (!match) return { text: '' }
		return {
			stack: [
				{ text: stageLabelOf(match, matches, L), fontSize: 6.5, color: '#666666' },
				{
					text: `${names[match.side1_id ?? '']?.name ?? '—'} — ${names[match.side2_id ?? '']?.name ?? '—'}`,
					fontSize: 8.5,
					margin: [0, 1, 0, 0],
				},
			],
			margin: [4, 4, 4, 4],
		}
	}

	const content: Content[] = [
		{ text: tournament.title, fontSize: 14, bold: true },
		{
			text: [L.scheduleTitle, fmtDate(tournament.starts_at), tournament.location]
				.filter(Boolean)
				.join(' · '),
			fontSize: 8,
			color: '#555555',
			margin: [0, 2, 0, 10],
		},
	]

	for (const day of days) {
		const ofDay = timed.filter((m) => new Date(m.scheduled_at as string).toDateString() === day)
		const slots = Array.from(new Set(ofDay.map((m) => m.scheduled_at as string))).sort()
		if (days.length > 1) {
			content.push({ text: fmtDay(day), fontSize: 10, bold: true, margin: [0, 6, 0, 4] })
		}
		content.push({
			table: {
				headerRows: 1,
				widths: ['auto', ...courts.map(() => '*')],
				body: [
					[
						{ text: L.timeCol, bold: true, fontSize: 8, margin: [4, 4, 4, 4] },
						...courts.map((c) => ({
							text: L.court(c),
							bold: true,
							fontSize: 8,
							margin: [4, 4, 4, 4] as [number, number, number, number],
						})),
					],
					...slots.map((slot) => [
						{
							text: fmtTime(slot),
							bold: true,
							fontSize: 9,
							margin: [4, 6, 4, 4] as [number, number, number, number],
						},
						...courts.map((c) =>
							cell(ofDay.find((m) => m.scheduled_at === slot && (m.court ?? 1) === c)),
						),
					]),
				],
			},
			layout: {
				hLineWidth: () => 0.5,
				vLineWidth: () => 0.5,
				hLineColor: () => '#999999',
				vLineColor: () => '#999999',
			},
		})
	}

	const rest = playable.filter((m) => !m.scheduled_at)
	if (rest.length > 0) {
		content.push({ text: L.unscheduled, fontSize: 9, bold: true, margin: [0, 10, 0, 4] })
		content.push({
			stack: rest.map((m) => ({
				text: `• ${stageLabelOf(m, matches, L)}: ${names[m.side1_id ?? '']?.name ?? '—'} — ${names[m.side2_id ?? '']?.name ?? '—'}`,
				fontSize: 8,
				margin: [0, 1, 0, 0] as [number, number, number, number],
			})),
		})
	}

	return {
		pageSize: 'A4',
		pageOrientation: 'portrait',
		pageMargins: [MARGIN, MARGIN, MARGIN, MARGIN],
		defaultStyle: { font: 'Roboto', fontSize: 8 },
		content,
	}
}

export function buildTournamentDoc(
	tournament: PdfTournament,
	players: PdfPlayer[],
	matches: MatchRow[],
	names: NameMap,
	L: PdfLabels,
): TDocumentDefinitions {
	const main = players.filter((p) => !p.is_reserve)
	const groupNos = Array.from(
		new Set(main.map((p) => p.group_no).filter((g): g is number => !!g && g > 0)),
	).sort((a, b) => a - b)
	const byes = main.filter((p) => p.group_no === 0)

	const content: Content[] = [
		{ text: tournament.title, fontSize: 14, bold: true },
		{
			text: [fmtDate(tournament.starts_at), tournament.location].filter(Boolean).join(' · '),
			fontSize: 8,
			color: '#555555',
			margin: [0, 2, 0, 10],
		},
	]

	for (let i = 0; i < groupNos.length; i += 2) {
		const pair = groupNos.slice(i, i + 2).map((g) =>
			groupBlock(
				g,
				main.filter((p) => p.group_no === g).map((p) => p.id),
				matches.filter((m) => m.stage === 'group' && m.group_no === g),
				names,
				L,
			),
		)
		content.push({
			columns: pair.length === 2 ? pair : [pair[0], { text: '' }],
			columnGap: 20,
			margin: [0, 0, 0, 14],
			...(i > 0 && i % GROUPS_PER_PAGE === 0 ? { pageBreak: 'before' as const } : {}),
		})
	}

	if (byes.length > 0) {
		content.push({
			text: `${L.byes}: ${byes.map((p) => names[p.id]?.name ?? '—').join(', ')}`,
			fontSize: 8,
			margin: [0, 4, 0, 0],
		})
	}

	// brackets are drawn at absolute coordinates, so pack them onto pages by hand:
	// a fresh page starts with an (invisible) flow element carrying the page break
	let cursor = groupNos.length > 0 ? Number.POSITIVE_INFINITY : MARGIN + 46
	const seeds = Object.fromEntries(
		players.flatMap((p) => (p.seed != null ? [[p.id, p.seed] as const] : [])),
	)
	for (const b of bracketsOf(matches, L).flatMap((whole) => printableParts(whole, L))) {
		const size = slotCount(b)
		if (PAGE_H - MARGIN - cursor < BRACKET_HEAD + MIN_LINE_PITCH * size) {
			content.push({ text: '', pageBreak: 'before', fontSize: 1 })
			cursor = BRACKET_TOP
		}
		const room = PAGE_H - MARGIN - cursor
		content.push(...bracketBlock(b, cursor, room, names, seeds, L))
		cursor += BRACKET_HEAD + Math.min(MAX_LINE_PITCH, (room - BRACKET_HEAD) / size) * size + 18
	}

	return {
		pageSize: 'A4',
		pageOrientation: 'landscape',
		pageMargins: [MARGIN, MARGIN, MARGIN, MARGIN],
		defaultStyle: { font: 'Roboto', fontSize: 8 },
		content,
	}
}

/** Build the document and hand the browser a .pdf file. pdfmake is loaded on demand (~1 MB). */
export async function downloadTournamentPdf(
	doc: TDocumentDefinitions,
	fileName: string,
): Promise<void> {
	const [pdfMakeModule, vfsModule] = await Promise.all([
		import('pdfmake/build/pdfmake'),
		import('pdfmake/build/vfs_fonts'),
	])
	const pdfMake = (pdfMakeModule as unknown as { default: PdfMakeStatic }).default
	const vfs = (vfsModule as unknown as { default: Record<string, string> }).default
	pdfMake.addVirtualFileSystem(vfs)
	pdfMake.createPdf(doc).download(fileName.replace(/[\\/:*?"<>|]+/g, '-'))
}

type PdfMakeStatic = {
	addVirtualFileSystem: (vfs: Record<string, string>) => void
	createPdf: (doc: TDocumentDefinitions) => { download: (name: string) => void }
}
