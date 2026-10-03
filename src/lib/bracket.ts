import type { Database } from './database.types'

export type MatchRow = Database['public']['Tables']['matches']['Row']
export type MatchInsert = Database['public']['Tables']['matches']['Insert']
export type DrawSide = {
	id: string
	seed: number | null
	/** player «кошик» (1 = strongest) — used as implicit seeding when no/few seeds are set */
	level?: number | null
}

export function nextPow2(n: number) {
	let size = 2
	while (size < n) size *= 2
	return size
}

/**
 * Standard bracket seed placement: returns `order` where order[slot] = seed number (1-based).
 * Seeds 1 & 2 land in opposite halves, 3 & 4 in opposite quarters, etc.
 */
export function seedOrder(size: number): number[] {
	let order = [1, 2]
	while (order.length < size) {
		const mirror = order.length * 2 + 1
		const next: number[] = []
		for (const s of order) next.push(s, mirror - s)
		order = next
	}
	return order
}

function shuffle<T>(items: T[]): T[] {
	const arr = [...items]
	for (let i = arr.length - 1; i > 0; i--) {
		const j = Math.floor(Math.random() * (i + 1))
		;[arr[i], arr[j]] = [arr[j], arr[i]]
	}
	return arr
}

/** Number of rounds in a single-elimination draw of `size` slots. */
export function roundsFor(size: number) {
	return Math.log2(size)
}

/** Place shared by players eliminated in `round` of a draw with `totalRounds` rounds. */
export function loserPlace(round: number, totalRounds: number) {
	return 2 ** (totalRounds - round) + 1
}

/**
 * Strict ranking (no lot between tiers):
 * 1. explicit seeds by seed number;
 * 2. everyone else sorted by level («кошик», 1 = strongest) with a random tie-break.
 * Used where a deterministic «who is stronger» order matters (byes, group split).
 */
export function rankOrder(players: DrawSide[]): DrawSide[] {
	const seeded = players
		.filter((p) => p.seed !== null)
		.sort((a, b) => (a.seed ?? 0) - (b.seed ?? 0))
	const rest = shuffle(players.filter((p) => p.seed === null)).sort(
		(a, b) => (a.level ?? 99) - (b.level ?? 99),
	)
	return [...seeded, ...rest]
}

/**
 * Effective seeding order for a draw (ITF-style + club fairness):
 * 1. strict ranking (`rankOrder`) decides the tier of every player — seeds 1 & 2 are fixed,
 *    the rest fall into tiers [3–4], [5–8], [9–16] … so the strongest are spread apart even
 *    when no seeds are marked;
 * 2. positions INSIDE a tier are drawn by lot (ITF rule): seeds 3 and 4 swap quarters at random,
 *    5–8 their eighths, etc. Seeds always stay ahead of unseeded players within a tier.
 * The first `byes` places of the order get a bye. When that boundary cuts through a tier, the lot
 * runs on each side of it separately — a bye goes to the stronger by rank (seed 18 before 25),
 * never to whoever the lot happened to lift.
 */
export function seedingOrder(players: DrawSide[], byes = 0): DrawSide[] {
	const order = rankOrder(players)
	const lot = (start: number, end: number) => {
		const part = order.slice(start, end)
		const seeds = shuffle(part.filter((p) => p.seed !== null))
		const rest = shuffle(part.filter((p) => p.seed === null))
		order.splice(start, part.length, ...seeds, ...rest)
	}
	for (
		let tierStart = 2, tierSize = 2;
		tierStart < order.length;
		tierStart += tierSize, tierSize *= 2
	) {
		const tierEnd = Math.min(tierStart + tierSize, order.length)
		if (byes > tierStart && byes < tierEnd) {
			lot(tierStart, byes)
			lot(byes, tierEnd)
		} else lot(tierStart, tierEnd)
	}
	return order
}

/**
 * Single elimination draw: effective seeding order placed on standard slots
 * (1 & 2 opposite halves, 3–4 opposite quarters …), byes («плюс») paired against the
 * top of the order = seeds first, then the strongest by level. Round-1 byes auto-advance.
 */
export type DrawOptions = {
	stage?: 'main' | 'lower'
	/** group of each player — round-1 pairs from the same group get swapped apart */
	groupOf?: Record<string, number | null | undefined>
}

/** Tier of a place in the seeding order: 1, 2, [3–4], [5–8], [9–16] … — positions inside are a lot. */
const tierOf = (index: number) => (index < 2 ? index : Math.floor(Math.log2(index)) + 1)

/**
 * How badly a slot layout breaks the two group rules, worst first:
 * meeting a group-mate in round 1 (10) and sharing a half with one (1) — sharing a half means
 * the two could meet in the semi-final, when they should only be able to meet in the final.
 */
function groupPenalty(slots: (string | null)[], groupOf: NonNullable<DrawOptions['groupOf']>) {
	const g = (id: string | null) => (id ? (groupOf[id] ?? null) : null)
	let penalty = 0
	for (let i = 0; i < slots.length; i += 2) {
		if (slots[i] && slots[i + 1] && g(slots[i]) !== null && g(slots[i]) === g(slots[i + 1])) {
			penalty += 10
		}
	}
	const half = slots.length / 2
	const seen: Record<string, number[]> = {}
	slots.forEach((id, slot) => {
		const group = g(id)
		if (group === null) return
		const key = String(group)
		seen[key] = [...(seen[key] ?? []), slot < half ? 0 : 1]
	})
	for (const halves of Object.values(seen)) {
		const top = halves.filter((h) => h === 0).length
		penalty += Math.max(0, top - 1) + Math.max(0, halves.length - top - 1)
	}
	return penalty
}

/**
 * Spread each group across the two halves, so players out of the same group can only meet again
 * in the final. Only players of the same seeding tier are exchanged — inside a tier the position
 * is drawn by lot anyway (ITF), so this is just a lot that also respects the group rule. A layout
 * is only accepted when it is strictly better, so an impossible field simply keeps what it had.
 */
function separateGroupsAcrossHalves(
	slots: (string | null)[],
	ranked: DrawSide[],
	groupOf: NonNullable<DrawOptions['groupOf']>,
) {
	const tier = new Map(ranked.map((p, i) => [p.id, tierOf(i)]))
	const pairs: [number, number][] = []
	for (let i = 0; i < slots.length; i++) {
		for (let j = i + 1; j < slots.length; j++) pairs.push([i, j])
	}
	for (let pass = 0; pass < 4; pass++) {
		let penalty = groupPenalty(slots, groupOf)
		if (penalty === 0) return
		let improved = false
		for (const [i, j] of shuffle(pairs)) {
			const a = slots[i]
			const b = slots[j]
			if (!a || !b || tier.get(a) !== tier.get(b)) continue
			;[slots[i], slots[j]] = [b, a]
			const next = groupPenalty(slots, groupOf)
			if (next < penalty) {
				penalty = next
				improved = true
				if (penalty === 0) return
			} else {
				;[slots[i], slots[j]] = [a, b] // no better — put them back
			}
		}
		if (!improved) return
	}
}

export function generateSingleElimDraw(
	tournamentId: string,
	players: DrawSide[],
	options: DrawOptions = {},
): MatchInsert[] {
	const stage = options.stage ?? 'main'
	const size = nextPow2(Math.max(players.length, 2))
	const order = seedOrder(size)
	const ranked = seedingOrder(players, size - players.length)

	// slot → player (null = bye)
	const slots: (string | null)[] = order.map((seedNo) =>
		seedNo <= ranked.length ? ranked[seedNo - 1].id : null,
	)

	// avoid same-group opponents in round 1: swap the lower-ranked player with one from another pair
	if (options.groupOf) {
		const g = (id: string | null) => (id ? (options.groupOf?.[id] ?? null) : null)
		for (let i = 0; i < size; i += 2) {
			if (slots[i] && slots[i + 1] && g(slots[i]) !== null && g(slots[i]) === g(slots[i + 1])) {
				for (let j = 0; j < size; j += 2) {
					if (j === i) continue
					const candidate = slots[j + 1]
					if (candidate && g(candidate) !== g(slots[i]) && g(slots[j]) !== g(slots[i + 1])) {
						;[slots[i + 1], slots[j + 1]] = [slots[j + 1], slots[i + 1]]
						break
					}
				}
			}
		}
		separateGroupsAcrossHalves(slots, ranked, options.groupOf)
	}

	return drawFromSlots(tournamentId, slots, stage)
}

/**
 * Matches for a draw whose round-1 slots are already decided (null = bye): every round linked to
 * the next, round-1 byes resolved as walkovers that carry their player straight into round 2.
 */
function drawFromSlots(
	tournamentId: string,
	slots: (string | null)[],
	stage: NonNullable<DrawOptions['stage']>,
): MatchInsert[] {
	const size = slots.length
	const totalRounds = roundsFor(size)
	// pre-generate ids so next_match_id links can be set in one insert
	const ids: string[][] = []
	for (let r = 1; r <= totalRounds; r++) {
		ids[r] = Array.from({ length: size / 2 ** r }, () => crypto.randomUUID())
	}

	const matches: MatchInsert[] = []
	const playersOf: Record<string, [string | null, string | null]> = {}

	for (let r = 1; r <= totalRounds; r++) {
		for (let pos = 0; pos < ids[r].length; pos++) {
			const id = ids[r][pos]
			const nextId = r < totalRounds ? ids[r + 1][Math.floor(pos / 2)] : null
			let p1: string | null = null
			let p2: string | null = null
			if (r === 1) {
				p1 = slots[pos * 2]
				p2 = slots[pos * 2 + 1]
			} else {
				;[p1, p2] = playersOf[id] ?? [null, null]
			}
			const bye = r === 1 && (p1 === null || p2 === null)
			const winner = bye ? (p1 ?? p2) : null
			matches.push({
				id,
				tournament_id: tournamentId,
				stage,
				round: r,
				position: pos,
				side1_id: p1,
				side2_id: p2,
				winner_side_id: winner,
				status: bye ? 'walkover' : p1 && p2 ? 'scheduled' : 'pending',
				next_match_id: nextId,
			})
			if (winner && nextId) {
				const slot = playersOf[nextId] ?? [null, null]
				slot[pos % 2] = winner
				playersOf[nextId] = slot
			}
		}
	}
	for (const m of matches) {
		if (m.round && m.round > 1 && m.side1_id && m.side2_id && m.status === 'pending') {
			m.status = 'scheduled'
		}
	}
	return matches
}

/** Human label for a round given how many matches it has. */
export function roundLabelKey(matchesInRound: number) {
	if (matchesInRound === 1) return 'final'
	if (matchesInRound === 2) return 'semi'
	if (matchesInRound === 4) return 'quarter'
	return 'of'
}

export type FormatKey = Database['public']['Enums']['tournament_format']

/**
 * Places contested («призові»), per format:
 * - classic: full ladder of the draw (24 → 1, 2, 3, 5, 9, 17)
 * - groups → brackets: ladder of the UPPER bracket only (24, groups of 3 → 16 → 1, 2, 3, 5, 9);
 *   the lower bracket plays for places from upper+1 on (17+), which are not «призові»
 * - consolation: every place 1..N is contested
 */
export function placeLadder(n: number, format: FormatKey, groupSize = 3) {
	if (n < 2) return null
	if (format === 'elim_consolation') return { tiers: [] as number[], all: n, lowerFrom: null }
	const upper = format === 'groups_knockout' ? nextPow2(2 * Math.ceil(n / groupSize)) : nextPow2(n)
	const tiers = [1, 2]
	for (let m = 2; m <= upper / 2; m *= 2) tiers.push(m + 1)
	const lowerFrom = format === 'groups_knockout' && n > upper ? upper + 1 : null
	return { tiers, all: null as number | null, lowerFrom }
}

/** Last contested place → stored as tournaments.prize_places (final_place <= this = призер). */
export function prizeCutoff(n: number, format: FormatKey, groupSize = 3) {
	const ladder = placeLadder(n, format, groupSize)
	if (!ladder) return 3
	if (ladder.all) return ladder.all
	return ladder.tiers[ladder.tiers.length - 1]
}

export type PlacementOptions = DrawOptions & {
	/** places in this bracket start after `placeOffset` (lower bracket of the groups format: upper size) */
	placeOffset?: number
	/**
	 * how many rounds (counted from the final) get a placement bracket:
	 * 1 = only the 3rd-place match (always played), Infinity = every place («всі місця»)
	 */
	depth?: number
}

/**
 * Bracket where places are contested: the draw itself plus one placement bracket per round —
 * losers of the semis play «за 3 місце», quarterfinal losers a bracket «за 5», R16 losers «за 9» …
 * With every place in play (`depth: Infinity`) the same is done inside each placement bracket,
 * so «за 33» feeds «за 35», «за 37», «за 41» and every place 1…N is decided by a match.
 * A placement bracket is generated like a normal draw whose "players" are the feeder matches, so
 * byes are resolved structurally: a feeder may point straight into round 2 (`loser_to_*`), and
 * bye-only slots never wait for anyone. Placement matches carry `placement_from` (= the place the
 * bracket's winner takes, shifted by `placeOffset`).
 */
export function generateConsolationDraw(
	tournamentId: string,
	players: DrawSide[],
	options: PlacementOptions = {},
): MatchInsert[] {
	const depth = options.depth ?? Number.POSITIVE_INFINITY
	const main = generateSingleElimDraw(tournamentId, players, {
		stage: options.stage ?? 'main',
		groupOf: options.groupOf,
	})
	return [
		...main,
		...placementBrackets(
			tournamentId,
			main,
			options.placeOffset ?? 0,
			depth,
			!Number.isFinite(depth),
		),
	]
}

/**
 * The placement brackets fed by `source` (a draw whose winner takes place `offset + 1`), linking
 * every feeder's loser into them; with `nested` the brackets get their own, all the way down.
 * Inside a placement bracket the players keep the order of the draw they dropped from — the loser
 * of the top match stays on top, neighbours stay neighbours — and only who gets a bye is drawn by
 * lot. Everyone there lost in the same round of the same draw, so none of them can have met before.
 */
export function placementBrackets(
	tournamentId: string,
	source: MatchInsert[],
	offset: number,
	depth: number,
	nested: boolean,
): MatchInsert[] {
	const totalRounds = Math.max(...source.map((m) => m.round ?? 1))
	const out: MatchInsert[] = []
	for (let r = 1; r < totalRounds; r++) {
		if (totalRounds - r > depth) continue
		const feeders = source
			.filter((m) => m.round === r && m.status !== 'walkover')
			.sort((a, b) => (a.position ?? 0) - (b.position ?? 0))
		// a single loser takes the place directly (RPC: offset + 2^(R−r) + 1), nothing to play
		if (feeders.length < 2) continue
		const placementFrom = offset + 2 ** (totalRounds - r) + 1 // R-1 → 3, R-2 → 5, R-3 → 9 …
		const bracket = drawFromSlots(
			tournamentId,
			placementSlots(feeders.map((m) => `feeder:${m.id}`)),
			'lower',
		)
		for (const pm of bracket) {
			pm.placement_from = placementFrom
			for (const slot of ['side1_id', 'side2_id'] as const) {
				const ref = pm[slot]
				if (ref?.startsWith('feeder:')) {
					const feederId = ref.slice('feeder:'.length)
					const feeder = feeders.find((m) => m.id === feederId)
					// a feeder placed in round 1 (real match) or in round 2 (arrived via a bye)
					if (
						feeder &&
						(pm.round === 1 ||
							feeder.loser_to_match_id === undefined ||
							feeder.loser_to_match_id === null)
					) {
						feeder.loser_to_match_id = pm.id
						feeder.loser_to_slot = slot === 'side1_id' ? 0 : 1
					}
					pm[slot] = null
				}
			}
			// winners of walkovers are placeholders too → clear; the match stays a bye marker
			if (pm.winner_side_id?.startsWith('feeder:')) pm.winner_side_id = null
			if (pm.status === 'scheduled') pm.status = 'pending'
		}
		// a bye-walkover in round 1 must not be the link target: point that feeder at round 2 instead
		for (const feeder of feeders) {
			const target = bracket.find((pm) => pm.id === feeder.loser_to_match_id)
			if (target?.status === 'walkover' && target.next_match_id) {
				feeder.loser_to_match_id = target.next_match_id
				feeder.loser_to_slot = (target.position ?? 0) % 2
			}
		}
		out.push(...bracket)
		if (nested)
			out.push(...placementBrackets(tournamentId, bracket, placementFrom - 1, depth, nested))
	}
	return out
}

/** Key of a non-group bracket: 'main', or the lower bracket's placement_from (-1 = the plain lower draw). */
export const bracketKeyOf = (m: Pick<MatchRow, 'stage' | 'placement_from'>) =>
	m.stage === 'main' ? 'main' : `lower:${m.placement_from ?? -1}`

/**
 * Which placement bracket feeds each nested one its players: «за 35» is fed by the semi-final
 * losers of «за 33». Brackets fed by the main draw («за 3 / 5 / 9 / 17 / 33»), the main draw itself
 * and the groups' lower draw have no parent — they are the first-level tabs. Child key → parent key.
 */
export function bracketParents(matches: MatchRow[]): Map<string, string> {
	const byId = new Map(matches.map((m) => [m.id, m]))
	const parent = new Map<string, string>()
	for (const m of matches) {
		const target = m.loser_to_match_id ? byId.get(m.loser_to_match_id) : undefined
		// only a placement bracket can be a parent: the ones the main draw feeds are first-level tabs
		if (target && target.stage === 'lower' && m.stage === 'lower')
			parent.set(bracketKeyOf(target), bracketKeyOf(m))
	}
	return parent
}

/** Every bracket nested under `key`, nearest place first («за 35», «за 37», «за 39» …). */
export function nestedBrackets(matches: MatchRow[], key: string): string[] {
	const parent = bracketParents(matches)
	const out: string[] = []
	const walk = (k: string) => {
		for (const [child, p] of parent) if (p === k) out.push(child)
	}
	walk(key)
	for (let i = 0; i < out.length; i++) walk(out[i])
	const place = (k: string) => Number(k.split(':')[1] ?? 0)
	return out.sort((a, b) => place(a) - place(b))
}

/**
 * The deadline a match will get once its players are known: the latest deadline among the matches
 * feeding it plus `days` — the same rule the database applies (one deadline per round). Lets a
 * match still waiting for its opponents already say «до 18 жовт.».
 */
export function plannedDeadlines(matches: MatchRow[], days: number): Map<string, string> {
	const feeders = new Map<string, MatchRow[]>()
	for (const m of matches) {
		for (const to of [m.next_match_id, m.loser_to_match_id]) {
			if (!to) continue
			const list = feeders.get(to) ?? []
			list.push(m)
			feeders.set(to, list)
		}
	}
	const memo = new Map<string, number | null>()
	const at = (m: MatchRow): number | null => {
		if (memo.has(m.id)) return memo.get(m.id) ?? null
		memo.set(m.id, null) // guard against a malformed cycle
		let value: number | null = m.deadline_at ? new Date(m.deadline_at).getTime() : null
		if (value === null && !(m.status === 'walkover' && !m.winner_side_id)) {
			const from = (feeders.get(m.id) ?? []).map(at).filter((x): x is number => x !== null)
			if (from.length > 0) {
				const d = new Date(Math.max(...from))
				d.setDate(d.getDate() + days) // calendar days: keeps 23:59 across a DST switch
				value = d.getTime()
			}
		}
		memo.set(m.id, value)
		return value
	}
	const out = new Map<string, string>()
	for (const m of matches) {
		if (m.deadline_at || m.status === 'finished' || m.status === 'walkover') continue
		const v = at(m)
		if (v !== null) out.set(m.id, new Date(v).toISOString())
	}
	return out
}

/**
 * Round-1 slots of a placement bracket: `feeders` in the order of the draw they come from, top to
 * bottom. Which pairs of the bracket hold a bye is drawn by lot; the feeders then fill the pairs in
 * order — one into a bye pair, two into any other — so the bracket reads like its source and only
 * who rests in round 1 is chance.
 */
export function placementSlots(feeders: string[]): (string | null)[] {
	const size = nextPow2(Math.max(feeders.length, 2))
	const pairCount = size / 2
	const byePairs = new Set(
		shuffle(Array.from({ length: pairCount }, (_, i) => i)).slice(0, size - feeders.length),
	)
	const slots: (string | null)[] = []
	let next = 0
	for (let p = 0; p < pairCount; p++) {
		if (byePairs.has(p)) slots.push(feeders[next++], null)
		else slots.push(feeders[next++], feeders[next++])
	}
	return slots
}
