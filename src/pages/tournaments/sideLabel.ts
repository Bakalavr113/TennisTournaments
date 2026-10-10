import type { TFunction } from 'i18next'
import type { MatchRow } from '../../lib/bracket'
import { parseSlotKey } from '../../lib/bracketSlots'
import type { NameMap } from './Bracket'

/**
 * What to print for a side of a match: the pair when it is known; while a group is still playing,
 * the place it waits for — «Група 1 · 2 місце» — so everyone sees who meets whom; otherwise «—».
 */
export function sideLabel(
	m: Pick<MatchRow, 'side1_id' | 'side2_id' | 'side1_from' | 'side2_from'>,
	side: 1 | 2,
	names: NameMap,
	t: TFunction,
	fallback: string,
): string {
	const id = side === 1 ? m.side1_id : m.side2_id
	if (id) return names[id]?.name ?? '—'
	return fromLabel(side === 1 ? m.side1_from : m.side2_from, t) ?? fallback
}

/** «g3p2» → «Група 3 · 2 місце»; null for anything that is not a group place */
export function fromLabel(from: string | null | undefined, t: TFunction): string | null {
	const slot = from ? parseSlotKey(from) : null
	return slot ? t('bracket.fromGroup', { group: slot.group, place: slot.place }) : null
}
