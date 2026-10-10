import type { TFunction } from 'i18next'
import { type MatchRow, roundLabelKey } from '../../lib/bracket'
import { parseSlotKey } from '../../lib/bracketSlots'
import { type StageLabels, stageLabelOf } from '../../lib/matchLabel'
import type { NameMap } from './Bracket'

type SideSource = Pick<MatchRow, 'id' | 'side1_id' | 'side2_id' | 'side1_from' | 'side2_from'>

/** The words a match's place in the tournament is described with — «Група 2», «за 5 місце · Півфінал». */
export function stageLabels(t: TFunction): StageLabels {
	return {
		groupWord: t('pdf.group'),
		upper: t('groups.upper'),
		lower: t('groups.lower'),
		placement: (n: number) => t('bracket.forPlace', { n }),
		roundLabel: (round: number, total: number) => {
			const key = roundLabelKey(2 ** (total - round))
			return key === 'of' ? t('bracket.roundOf', { n: 2 ** (total - round) }) : t(`bracket.${key}`)
		},
	}
}

/**
 * What to print for a side of a match: the pair when it is known; while a group is still playing,
 * the place it waits for — «Група 1 · 2 місце»; for a bracket match still to be played, whose
 * winner or loser comes here — «Програвший: Чвертьфінал · 13:20»; otherwise `fallback`.
 */
export function sideLabel(
	m: SideSource,
	side: 1 | 2,
	names: NameMap,
	t: TFunction,
	fallback: string,
	all?: MatchRow[],
): string {
	const id = side === 1 ? m.side1_id : m.side2_id
	if (id) return names[id]?.name ?? '—'
	return (
		fromLabel(side === 1 ? m.side1_from : m.side2_from, t) ??
		(all ? feederLabel(m, side, all, t) : null) ??
		fallback
	)
}

/** «g3p2» → «Група 3 · 2 місце»; null for anything that is not a group place */
export function fromLabel(from: string | null | undefined, t: TFunction): string | null {
	const slot = from ? parseSlotKey(from) : null
	return slot ? t('bracket.fromGroup', { group: slot.group, place: slot.place }) : null
}

/** The match whose winner (or loser) fills this side, described with its stage and hour. */
export function feederLabel(
	m: Pick<MatchRow, 'id'>,
	side: 1 | 2,
	all: MatchRow[],
	t: TFunction,
): string | null {
	const describe = (f: MatchRow) => {
		const stage =
			f.stage === 'main' && f.placement_from == null
				? stageLabels(t).roundLabel(
						f.round ?? 1,
						Math.max(
							1,
							...all
								.filter((x) => x.stage === 'main' && x.placement_from == null)
								.map((x) => x.round ?? 1),
						),
					)
				: stageLabelOf(f, all, stageLabels(t))
		const at = f.scheduled_at
			? new Date(f.scheduled_at).toLocaleTimeString('uk-UA', {
					hour: '2-digit',
					minute: '2-digit',
				})
			: null
		return at ? `${stage} · ${at}` : stage
	}
	// a structural bye passes nobody on — look past it to the match that really feeds this side
	const real = (f: MatchRow | undefined): MatchRow | undefined => {
		if (!f || !(f.status === 'walkover' && !f.side1_id && !f.side2_id)) return f
		return all.find((x) => x.next_match_id === f.id || x.loser_to_match_id === f.id)
	}
	const winnerFrom = all.find(
		(f) => f.next_match_id === m.id && ((f.position ?? 0) % 2 === 0 ? 1 : 2) === side,
	)
	if (winnerFrom) {
		const f = real(winnerFrom)
		if (f && f !== winnerFrom && f.loser_to_match_id === winnerFrom.id)
			return t('bracket.loserOf', { what: describe(f) })
		if (f) return t('bracket.winnerOf', { what: describe(f) })
	}
	const loserFrom = all.find(
		(f) => f.loser_to_match_id === m.id && ((f.loser_to_slot ?? 0) === 0 ? 1 : 2) === side,
	)
	return loserFrom ? t('bracket.loserOf', { what: describe(loserFrom) }) : null
}
