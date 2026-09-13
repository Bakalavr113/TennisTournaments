import type { MatchRow } from './bracket'
import { decidedOrder } from './groups'

/**
 * A bracket can be drawn while the groups that feed it are still playing: a slot whose pair is
 * not decided yet holds a **place key** instead — «g3p2» is «second in group 3». The key lives
 * in `matches.side1_from` / `side2_from` and is swapped for the real pair the moment that place
 * can no longer change, so the draw is made once and never redrawn.
 */
const SLOT = /^g(\d+)p(\d+)$/

export const slotKey = (group: number, place: number) => `g${group}p${place}`

export function isSlotKey(id: string | null | undefined): id is string {
	return !!id && SLOT.test(id)
}

export function parseSlotKey(key: string): { group: number; place: number } | null {
	const m = key.match(SLOT)
	return m ? { group: Number(m[1]), place: Number(m[2]) } : null
}

export type SlotFill = {
	id: string
	side1_id?: string
	side2_id?: string
	/** open the match once both pairs are known */
	status?: 'scheduled'
}

/**
 * Which waiting slots can be filled now. `groupIds` lists the pairs of every group in the order
 * they were drawn into it; group matches decide the places.
 */
export function fillableSlots(matches: MatchRow[], groupIds: Record<number, string[]>): SlotFill[] {
	const groupMatches = matches.filter((m) => m.stage === 'group')
	const settled = new Map<string, string>()
	for (const [g, ids] of Object.entries(groupIds)) {
		const group = Number(g)
		decidedOrder(
			ids,
			groupMatches.filter((m) => m.group_no === group),
		).forEach((id, index) => {
			if (id) settled.set(slotKey(group, index + 1), id)
		})
	}

	const out: SlotFill[] = []
	for (const m of matches) {
		if (m.stage === 'group') continue
		const first = !m.side1_id && m.side1_from ? settled.get(m.side1_from) : undefined
		const second = !m.side2_id && m.side2_from ? settled.get(m.side2_from) : undefined
		if (!first && !second) continue
		const fill: SlotFill = { id: m.id }
		if (first) fill.side1_id = first
		if (second) fill.side2_id = second
		const bothKnown = (m.side1_id ?? first) && (m.side2_id ?? second)
		if (bothKnown && m.status === 'pending') fill.status = 'scheduled'
		out.push(fill)
	}
	return out
}

/**
 * Has anyone come out of a group yet? True as soon as one place that advances can no longer
 * change — the moment the draw becomes worth making, even with the rest still being played for.
 */
export function hasQualifier(
	groupIds: Record<number, string[]>,
	matches: MatchRow[],
	advancePerGroup = 2,
): boolean {
	const groupMatches = matches.filter((m) => m.stage === 'group')
	return Object.entries(groupIds).some(([g, ids]) =>
		decidedOrder(
			ids,
			groupMatches.filter((m) => m.group_no === Number(g)),
		)
			.slice(0, advancePerGroup)
			.some(Boolean),
	)
}
