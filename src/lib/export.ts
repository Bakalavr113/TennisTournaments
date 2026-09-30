import { utils, writeFile } from 'xlsx'
import type { NameMap } from '../pages/tournaments/Bracket'
import type { MatchRow } from './bracket'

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
	}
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

/**
 * Tournament as an Excel workbook: info sheet, participants (sorted by place) and every match.
 * Pure data → workbook; the caller decides on the file name / download.
 */
export function buildTournamentWorkbook(
	tournament: ExportTournament,
	players: ExportPlayer[],
	matches: MatchRow[],
	names: NameMap,
	L: ExportLabels,
) {
	const wb = utils.book_new()
	const name = (id: string | null) => (id ? (names[id]?.name ?? '—') : '')

	const info = [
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
	const infoSheet = utils.aoa_to_sheet(info)
	infoSheet['!cols'] = [{ wch: 22 }, { wch: 60 }]
	utils.book_append_sheet(wb, infoSheet, L.sheets.info)

	const sortedPlayers = [...players].sort(
		(a, b) =>
			(a.final_place ?? 9999) - (b.final_place ?? 9999) ||
			(a.seed ?? 9999) - (b.seed ?? 9999) ||
			name(a.id).localeCompare(name(b.id), 'uk'),
	)
	const playersSheet = utils.json_to_sheet(
		sortedPlayers.map((p) => ({
			[L.players.place]: p.final_place ?? '',
			[L.players.player]: name(p.id),
			[L.players.seed]: p.seed ?? '',
			[L.players.group]: p.group_no || '',
			[L.players.reserve]: p.is_reserve ? L.yes : '',
		})),
	)
	playersSheet['!cols'] = [{ wch: 8 }, { wch: 40 }, { wch: 7 }, { wch: 7 }, { wch: 8 }]
	utils.book_append_sheet(wb, playersSheet, L.sheets.players)

	const bracketKey = (m: MatchRow) => `${m.stage}:${m.placement_from ?? ''}`
	const totalRounds: Record<string, number> = {}
	for (const m of matches) {
		if (m.stage === 'group') continue
		totalRounds[bracketKey(m)] = Math.max(totalRounds[bracketKey(m)] ?? 0, m.round)
	}
	const stageOrder = (m: MatchRow) =>
		m.stage === 'group'
			? 0
			: m.stage === 'main' && !m.placement_from
				? 1
				: 2 + (m.placement_from ?? 0)
	const sortedMatches = [...matches]
		.filter((m) => m.side1_id || m.side2_id)
		.sort(
			(a, b) =>
				stageOrder(a) - stageOrder(b) ||
				(a.group_no ?? 0) - (b.group_no ?? 0) ||
				a.round - b.round ||
				a.position - b.position,
		)
	const matchesSheet = utils.json_to_sheet(
		sortedMatches.map((m) => ({
			[L.matches.stage]:
				m.stage === 'group'
					? L.stages.group
					: m.placement_from
						? L.placement(m.placement_from)
						: (L.stages[m.stage] ?? m.stage),
			[L.matches.group]: m.stage === 'group' ? (m.group_no ?? '') : '',
			[L.matches.round]:
				m.stage === 'group'
					? m.round
					: L.roundLabel(m.round, totalRounds[bracketKey(m)] ?? m.round),
			[L.matches.player1]: name(m.side1_id),
			[L.matches.player2]: name(m.side2_id),
			[L.matches.score]: m.score ?? (m.status === 'walkover' ? 'w/o' : ''),
			[L.matches.winner]: name(m.winner_side_id),
			[L.matches.court]: m.court ?? '',
			[L.matches.time]: fmtDate(m.scheduled_at),
		})),
	)
	matchesSheet['!cols'] = [
		{ wch: 16 },
		{ wch: 6 },
		{ wch: 14 },
		{ wch: 28 },
		{ wch: 28 },
		{ wch: 16 },
		{ wch: 28 },
		{ wch: 6 },
		{ wch: 18 },
	]
	utils.book_append_sheet(wb, matchesSheet, L.sheets.matches)

	// one sheet per bracket, drawn the way the printed draw is: rounds as columns, pairs joined
	const seeds = Object.fromEntries(
		players.flatMap((p) => (p.seed != null ? [[p.id, p.seed] as const] : [])),
	)
	const used = new Set(wb.SheetNames)
	for (const b of bracketsForSheets(matches, L)) {
		const sheet = utils.aoa_to_sheet(bracketGrid(b.matches, names, seeds, L))
		const R = new Set(b.matches.map((m) => m.round)).size
		sheet['!cols'] = Array.from({ length: 2 * R + 1 }, (_, c) => ({ wch: c % 2 === 0 ? 26 : 2 }))
		utils.book_append_sheet(wb, sheet, sheetName(b.label, used))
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
	const out: { label: string; matches: MatchRow[] }[] = []
	const main = matches.filter((m) => m.stage === 'main')
	if (main.length > 0) out.push({ label: L.stages.main ?? 'main', matches: main })
	const keys = Array.from(
		new Set(matches.filter((m) => m.stage === 'lower').map((m) => m.placement_from ?? -1)),
	).sort(
		(a, b) => (a === -1 ? Number.MAX_SAFE_INTEGER : a) - (b === -1 ? Number.MAX_SAFE_INTEGER : b),
	)
	for (const key of keys) {
		out.push({
			label: key === -1 ? (L.stages.lower ?? 'lower') : L.placement(key),
			matches: matches.filter((m) => m.stage === 'lower' && (m.placement_from ?? -1) === key),
		})
	}
	return out
}

/** round-1 «плюс»: one side walks through without a match (or nobody at all, in a placement draw) */
const isBye = (m: MatchRow | undefined) =>
	!!m && m.status === 'walkover' && (!m.side1_id || !m.side2_id)

/**
 * A bracket as a text grid. Column 2r holds round r+1's entrants (the last one the winner),
 * column 2r+1 the ┐ │ ├ ┘ joining each pair to the line it feeds. Slot k of column r sits on
 * row 2^r·(2k+1) − 1, so a winner lands exactly between the two lines it came from.
 */
export function bracketGrid(
	matches: MatchRow[],
	names: NameMap,
	seeds: Record<string, number>,
	L: Pick<ExportLabels, 'roundLabel'>,
): string[][] {
	const rounds = Array.from(new Set(matches.map((m) => m.round))).sort((a, b) => a - b)
	const R = rounds.length
	const size = 2 ** R
	const inRound = (r: number) =>
		matches.filter((m) => m.round === rounds[r]).sort((a, b) => a.position - b.position)
	const nameOf = (id: string) =>
		`${names[id]?.name ?? '—'}${seeds[id] != null ? ` (${seeds[id]})` : ''}`
	const HEAD = 2
	const grid: string[][] = Array.from({ length: HEAD + 2 * size - 1 }, () =>
		Array.from({ length: 2 * R + 1 }, () => ''),
	)
	const row = (r: number, k: number) => HEAD + 2 ** r * (2 * k + 1) - 1
	rounds.forEach((round, r) => {
		grid[0][2 * r] = L.roundLabel(round, R)
	})

	for (let r = 0; r <= R; r++) {
		const count = size / 2 ** r
		for (let k = 0; k < count; k++) {
			const bye = r === 0 && isBye(inRound(0)[Math.floor(k / 2)])
			if (bye) continue // the player starts on the round-2 line
			let text = ''
			if (r === 0) {
				const m = inRound(0)[Math.floor(k / 2)]
				const id = k % 2 === 0 ? m?.side1_id : m?.side2_id
				text = id ? nameOf(id) : '________'
			} else {
				const m = inRound(r - 1)[k]
				const score = isBye(m) ? '' : m?.status === 'walkover' ? 'w/o' : (m?.score ?? '')
				text = m?.winner_side_id
					? `${nameOf(m.winner_side_id)}${score ? `  ${score}` : ''}`
					: '________'
			}
			grid[row(r, k)][2 * r] = text
		}
		if (r === R) break
		for (let i = 0; i < count / 2; i++) {
			if (r === 0 && isBye(inRound(0)[i])) continue
			const a = row(r, 2 * i)
			const b = row(r, 2 * i + 1)
			const mid = row(r + 1, i)
			for (let y = a; y <= b; y++)
				grid[y][2 * r + 1] = y === a ? '┐' : y === b ? '┘' : y === mid ? '├' : '│'
		}
	}
	return grid
}

export function downloadWorkbook(wb: ReturnType<typeof utils.book_new>, fileName: string) {
	writeFile(wb, fileName.replace(/[\\/:*?"<>|]+/g, '-'))
}
