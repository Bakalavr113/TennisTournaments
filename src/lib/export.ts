import { utils, writeFile } from 'xlsx'
import type { NameMap } from '../pages/tournaments/Bracket'
import type { MatchRow } from './bracket'

export type ExportPlayer = {
	user_id: string
	seed: number | null
	final_place: number | null
	is_reserve: boolean | null
	group_no: number | null
	pair_id: string | null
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
		pair: string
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
	const pairLabel = (p: ExportPlayer) =>
		p.pair_id
			? players
					.filter((x) => x.pair_id === p.pair_id)
					.map((x) => name(x.user_id))
					.join(' / ')
			: ''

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
			name(a.user_id).localeCompare(name(b.user_id), 'uk'),
	)
	const playersSheet = utils.json_to_sheet(
		sortedPlayers.map((p) => ({
			[L.players.place]: p.final_place ?? '',
			[L.players.player]: name(p.user_id),
			[L.players.seed]: p.seed ?? '',
			[L.players.group]: p.group_no || '',
			[L.players.pair]: pairLabel(p),
			[L.players.reserve]: p.is_reserve ? L.yes : '',
		})),
	)
	playersSheet['!cols'] = [{ wch: 8 }, { wch: 28 }, { wch: 7 }, { wch: 7 }, { wch: 40 }, { wch: 8 }]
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
		.filter((m) => m.player1_id || m.player2_id)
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
			[L.matches.player1]: name(m.player1_id),
			[L.matches.player2]: name(m.player2_id),
			[L.matches.score]: m.score ?? (m.status === 'walkover' ? 'w/o' : ''),
			[L.matches.winner]: name(m.winner_id),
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
	return wb
}

export function downloadWorkbook(wb: ReturnType<typeof utils.book_new>, fileName: string) {
	writeFile(wb, fileName.replace(/[\\/:*?"<>|]+/g, '-'))
}
