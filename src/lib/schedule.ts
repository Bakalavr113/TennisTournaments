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
	court?: number | null
	group_no?: number | null
	/** a bracket side still waiting for a group place («g3p2»): it is known once group 3 is over */
	side1_from?: string | null
	side2_from?: string | null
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
	/**
	 * open matches that keep their hour and court (the group timetable, a match already on court);
	 * everything else is fitted around them into the courts they leave free
	 */
	fixed?: string[]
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

	const occupied = new Map<number, Set<number>>()
	const slotOf = new Map<string, number>()
	const keep = new Set(options.fixed ?? [])

	// a bracket side waiting for a group place can only play once that group has finished
	const groupOpen = new Map<number, Schedulable[]>()
	for (const m of open) {
		if (m.stage !== 'group' || m.group_no == null) continue
		groupOpen.set(m.group_no, [...(groupOpen.get(m.group_no) ?? []), m])
	}
	const groupOfKey = (key: string | null | undefined) => {
		const g = key?.match(/^g(\d+)p\d+$/)
		return g ? Number(g[1]) : null
	}
	const waitsFor = (m: Schedulable): Schedulable[] => {
		const out = [...(feeders.get(m.id as string) ?? [])]
		for (const [side, from] of [
			[m.side1_id, m.side1_from],
			[m.side2_id, m.side2_from],
		] as const) {
			const g = side ? null : groupOfKey(from)
			if (g !== null) out.push(...(groupOpen.get(g) ?? []))
		}
		return out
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

	// matches kept where they are hold their court and their players; one whose hour is already
	// behind us but has no result is still being played, so it holds its court right now
	for (const m of open) {
		if (!keep.has(m.id as string) || !m.scheduled_at) continue
		const planned = Math.floor((Date.parse(m.scheduled_at) - options.startsAt.getTime()) / slotMs)
		const at = Math.max(planned, floor)
		slotOf.set(m.id as string, at)
		const taken = occupied.get(at) ?? new Set<number>()
		taken.add(m.court ?? taken.size + 1)
		occupied.set(at, taken)
	}

	const out: SlotAssignment[] = []
	const left = open.filter((m) => !slotOf.has(m.id as string))
	for (const m of open) {
		const at = slotOf.get(m.id as string)
		if (at === undefined) continue
		note(m.side1_id, at)
		note(m.side2_id, at)
	}

	// slot by slot: everything that may start takes a court, longest wait first
	for (let slot = floor; left.length > 0 && slot < floor + 4 * open.length + 8; slot++) {
		const ready = left.filter((m) =>
			waitsFor(m).every((f) => {
				if (!f.id || !stillOpen.has(f.id)) return true // already played — no wait
				const s = slotOf.get(f.id)
				return s !== undefined && s < slot
			}),
		)
		ready.sort(
			(a, b) =>
				Number(held.has(a.id as string)) - Number(held.has(b.id as string)) ||
				// a group match first: its result is what opens the bracket matches waiting on it
				stageRank(a) - stageRank(b) ||
				waiting(a) - waiting(b) ||
				(a.round ?? 0) - (b.round ?? 0) ||
				(a.position ?? 0) - (b.position ?? 0),
		)

		const taken = occupied.get(slot) ?? new Set<number>()
		const busy = new Set<string>()
		for (const m of open) {
			if (slotOf.get(m.id as string) !== slot || !keep.has(m.id as string)) continue
			if (m.side1_id) busy.add(m.side1_id)
			if (m.side2_id) busy.add(m.side2_id)
		}
		const freeCourt = () => {
			for (let c = 1; c <= courts; c++) if (!taken.has(c)) return c
			return null
		}
		for (const m of ready) {
			const court = freeCourt()
			if (court === null) break
			const sides = [m.side1_id, m.side2_id]
			if (sides.some((side) => !!side && busy.has(side))) continue
			if (sides.some((side) => !rested(side, slot))) continue
			for (const side of sides) {
				if (side) busy.add(side)
				note(side, slot)
			}
			taken.add(court)
			slotOf.set(m.id as string, slot)
			left.splice(left.indexOf(m), 1)
			out.push({
				id: m.id as string,
				scheduled_at: new Date(options.startsAt.getTime() + slot * slotMs).toISOString(),
				court,
			})
		}
	}
	return out
}
