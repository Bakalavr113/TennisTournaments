/**
 * Turning an order of matches into a timetable: consecutive slots of `slotMinutes`, `courts`
 * matches running at once. Used both when the draw is made and when an admin recalculates the
 * hours later; a match only tells you *roughly* when it starts — the admin can move any of them.
 */

/** Everything the scheduler needs — satisfied by both `MatchRow` and a freshly built `MatchInsert`. */
export type Schedulable = {
	id?: string | null
	stage?: string | null
	round?: number | null
	position?: number | null
	status?: string | null
	side1_id?: string | null
	side2_id?: string | null
	scheduled_at?: string | null
	next_match_id?: string | null
	loser_to_match_id?: string | null
	placement_from?: number | null
}

export type SlotOptions = {
	courts: number
	startsAt: Date
	/** minutes per match slot */
	slotMinutes: number
	/**
	 * Nothing may be given a slot before this moment — pass «now» to re-pack a day that is
	 * already under way, so the matches still to play move up into the courts standing empty.
	 */
	from?: Date
	/** matches to put at the back of the queue: a pair who has not turned up yet */
	last?: string[]
}

export type SlotAssignment = { id: string; scheduled_at: string; court: number }

/** group stage first, then the main draw, then the placement brackets in place order */
const stageRank = (m: Schedulable) =>
	m.stage === 'group' ? 0 : m.stage === 'main' ? 1 : 2 + (m.placement_from ?? 0)

/**
 * Greedy timetable: walk the matches in playing order and give each the earliest slot where
 * it is allowed to start — after every match that feeds it, with neither side already playing
 * and a court free. Matches that are over (or byes) are left alone and take no slot.
 */
export function assignSlots(matches: Schedulable[], options: SlotOptions): SlotAssignment[] {
	const courts = Math.max(1, options.courts)
	const held = new Set(options.last ?? [])
	const open = matches
		.filter((m) => !!m.id && (m.status === 'scheduled' || m.status === 'pending'))
		.sort(
			(a, b) =>
				Number(held.has(a.id as string)) - Number(held.has(b.id as string)) ||
				stageRank(a) - stageRank(b) ||
				(a.round ?? 0) - (b.round ?? 0) ||
				(a.position ?? 0) - (b.position ?? 0),
		)

	// match id → matches whose result fills one of its slots
	const feeders = new Map<string, Schedulable[]>()
	for (const m of matches) {
		for (const target of [m.next_match_id, m.loser_to_match_id]) {
			if (!target) continue
			feeders.set(target, [...(feeders.get(target) ?? []), m])
		}
	}

	// matches already played keep their time; whatever is left starts after the last of them
	const slotMs = options.slotMinutes * 60_000
	const afterPlayed = matches.reduce((acc, m) => {
		if (m.status !== 'finished' && m.status !== 'walkover') return acc
		if (!m.scheduled_at) return acc
		const played = Math.floor((Date.parse(m.scheduled_at) - options.startsAt.getTime()) / slotMs)
		return Math.max(acc, played + 1)
	}, 0)
	const notBefore = options.from
		? Math.ceil((options.from.getTime() - options.startsAt.getTime()) / slotMs)
		: 0
	const floor = Math.max(0, afterPlayed, notBefore)

	const busy: Set<string>[] = []
	const used: number[] = []
	const slotOf = new Map<string, number>()
	const out: SlotAssignment[] = []

	for (const m of open) {
		const id = m.id as string
		let slot = floor
		for (const f of feeders.get(id) ?? []) {
			const s = f.id ? slotOf.get(f.id) : undefined
			if (s !== undefined) slot = Math.max(slot, s + 1)
		}
		while (true) {
			busy[slot] ??= new Set()
			used[slot] ??= 0
			const clash =
				(!!m.side1_id && busy[slot].has(m.side1_id)) || (!!m.side2_id && busy[slot].has(m.side2_id))
			if (!clash && used[slot] < courts) break
			slot++
		}
		if (m.side1_id) busy[slot].add(m.side1_id)
		if (m.side2_id) busy[slot].add(m.side2_id)
		used[slot] += 1
		slotOf.set(id, slot)
		out.push({
			id,
			scheduled_at: new Date(options.startsAt.getTime() + slot * slotMs).toISOString(),
			court: used[slot],
		})
	}
	return out
}
