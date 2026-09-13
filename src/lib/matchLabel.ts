import type { MatchRow } from './bracket'

/**
 * Where a match sits in the tournament, in words — shared by the printable timetable and the
 * on-screen one so a referee reading paper and a player reading the phone see the same thing.
 */
export type StageLabels = {
	groupWord: string
	upper: string
	lower: string
	placement: (n: number) => string
	roundLabel: (round: number, totalRounds: number) => string
}

/** «ГРУПА 2», «Верхня сітка · 1/4», «За 3 місце». */
export function stageLabelOf(match: MatchRow, all: MatchRow[], L: StageLabels): string {
	if (match.stage === 'group') return `${L.groupWord} ${match.group_no ?? ''}`.trim()
	const bracket = all.filter(
		(m) => m.stage === match.stage && (m.placement_from ?? null) === (match.placement_from ?? null),
	)
	const rounds = Math.max(1, ...bracket.map((m) => m.round ?? 1))
	const round = L.roundLabel(match.round ?? 1, rounds)
	if (match.placement_from != null) return `${L.placement(match.placement_from)} · ${round}`
	return `${match.stage === 'lower' ? L.lower : L.upper} · ${round}`
}
