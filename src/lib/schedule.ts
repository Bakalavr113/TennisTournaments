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
	const slotMs = options.slotMinutes * 60_000
	const held = new Set(options.last ?? [])
	const open = matches.filter((m) => !!m.id && (m.status === 'scheduled' || m.status === 'pending'))
	const stillOpen = new Set(open.map((m) => m.id as string))

	// match id → matches whose result fills one of its slots
	const feeders = new Map<string, Schedulable[]>()
	for (const m of matches) {
		for (const target of [m.next_match_id, m.loser_to_match_id]) {
			if (!target) continue
			feeders.set(target, [...(feeders.get(target) ?? []), m])
		}
	}

	// when each side played, so nobody is asked for a third match in a row and the one who has
	// been sitting longest goes on first
	const played = new Map<string, Set<number>>()
	const note = (side: string | null | undefined, slot: number) => {
		if (!side) return
		played.set(side, (played.get(side) ?? new Set()).add(slot))
	}
	/** a side that has not played yet has waited longest of all */
	const NEVER = -1_000_000
	const lastPlayed = (side: string | null | undefined) => {
		const slots = side ? played.get(side) : undefined
		return slots && slots.size > 0 ? Math.max(...slots) : NEVER
	}
	/** how long the pair has been sitting: the one who played longest ago goes on first */
	const waiting = (m: Schedulable) => Math.max(lastPlayed(m.side1_id), lastPlayed(m.side2_id))
	/** two slots back to back are allowed, a third in a row is not */
	const rested = (side: string | null | undefined, slot: number) => {
		const slots = side ? played.get(side) : undefined
		return !slots || !(slots.has(slot - 1) && slots.has(slot - 2))
	}

	// matches already played keep their time; whatever is left starts after the last of them
	let afterPlayed = 0
	for (const m of matches) {
		if (m.status !== 'finished' && m.status !== 'walkover') continue
		if (!m.scheduled_at) continue
		const at = Math.floor((Date.parse(m.scheduled_at) - options.startsAt.getTime()) / slotMs)
		afterPlayed = Math.max(afterPlayed, at + 1)
		note(m.side1_id, at)
		note(m.side2_id, at)
	}
	const notBefore = options.from
		? Math.ceil((options.from.getTime() - options.startsAt.getTime()) / slotMs)
		: 0
	const floor = Math.max(0, afterPlayed, notBefore)

	const slotOf = new Map<string, number>()
	const out: SlotAssignment[] = []
	const left = [...open]

	// slot by slot: everything that may start takes a court, longest wait first
	for (let slot = floor; left.length > 0 && slot < floor + 4 * open.length + 8; slot++) {
		const ready = left.filter((m) =>
			(feeders.get(m.id as string) ?? []).every((f) => {
				if (!f.id || !stillOpen.has(f.id)) return true // already played — no wait
				const s = slotOf.get(f.id)
				return s !== undefined && s < slot
			}),
		)
		ready.sort(
			(a, b) =>
				Number(held.has(a.id as string)) - Number(held.has(b.id as string)) ||
				waiting(a) - waiting(b) ||
				stageRank(a) - stageRank(b) ||
				(a.round ?? 0) - (b.round ?? 0) ||
				(a.position ?? 0) - (b.position ?? 0),
		)

		const busy = new Set<string>()
		let used = 0
		for (const m of ready) {
			if (used >= courts) break
			const sides = [m.side1_id, m.side2_id]
			if (sides.some((side) => !!side && busy.has(side))) continue
			if (sides.some((side) => !rested(side, slot))) continue
			for (const side of sides) {
				if (side) busy.add(side)
				note(side, slot)
			}
			used += 1
			slotOf.set(m.id as string, slot)
			left.splice(left.indexOf(m), 1)
			out.push({
				id: m.id as string,
				scheduled_at: new Date(options.startsAt.getTime() + slot * slotMs).toISOString(),
				court: used,
			})
		}
	}
	return out
}
