import { type DrawSide, type MatchInsert, type MatchRow, rankOrder } from './bracket'
import { assignSlots } from './schedule'

/**
 * Snake-distribute ranked players into groups; the first `remainder` (strongest) get a «плюс» (group 0).
 * Strict ranking (seeds → level) so that seeds land one per group and «плюс» goes to the seeds
 * in seed order (club rule: at most one seed per group, seeds ≤ number of groups — enforced in UI).
 */
export function assignGroups(players: DrawSide[], groupSize: number) {
	const ranked = rankOrder(players)
	const groupCount = Math.max(1, Math.floor(ranked.length / groupSize))
	const remainder = ranked.length - groupCount * groupSize
	const byes = ranked.slice(0, remainder).map((p) => ({ id: p.id, group_no: 0 }))
	const rest = ranked.slice(remainder)
	const assignments = rest.map((p, i) => {
		const row = Math.floor(i / groupCount)
		const col = i % groupCount
		const group = row % 2 === 0 ? col + 1 : groupCount - col // snake for balance
		return { id: p.id, group_no: group }
	})
	return { assignments: [...byes, ...assignments], groupCount, byes: byes.length }
}

/** Round-robin pairings (circle method) → list of matchdays, each a list of [a, b]. */
export function roundRobinPairs(ids: string[]): [string, string][][] {
	const players: (string | null)[] = [...ids]
	if (players.length % 2 === 1) players.push(null)
	const n = players.length
	const rounds: [string, string][][] = []
	for (let r = 0; r < n - 1; r++) {
		const pairs: [string, string][] = []
		for (let i = 0; i < n / 2; i++) {
			const a = players[i]
			const b = players[n - 1 - i]
			if (a && b) pairs.push([a, b])
		}
		rounds.push(pairs)
		// rotate all but the first
		players.splice(1, 0, players.pop() as string | null)
	}
	return rounds
}

export type ScheduleOptions = {
	courts: number
	startsAt: Date | null
	/** minutes per match slot */
	slotMinutes?: number
}

/**
 * Build all group matches and schedule them across courts:
 * matchday by matchday, greedy earliest slot where both players are free and a court is free.
 */
export function buildGroupMatches(
	tournamentId: string,
	groups: Record<number, string[]>,
	options: ScheduleOptions,
): MatchInsert[] {
	const matches: MatchInsert[] = []
	const groupNos = Object.keys(groups)
		.map(Number)
		.filter((g) => g > 0)
		.sort((a, b) => a - b)
	const schedules = groupNos.map((g) => ({ g, rounds: roundRobinPairs(groups[g]) }))
	const maxRounds = Math.max(0, ...schedules.map((s) => s.rounds.length))

	for (let round = 0; round < maxRounds; round++) {
		for (const { g, rounds } of schedules) {
			for (const [a, b] of rounds[round] ?? []) {
				matches.push({
					id: crypto.randomUUID(),
					tournament_id: tournamentId,
					stage: 'group',
					group_no: g,
					round: round + 1,
					position: matches.length,
					side1_id: a,
					side2_id: b,
					status: 'scheduled',
				})
			}
		}
	}

	// courts (and times, when the tournament has a start) come from the shared timetable pass
	const slots = assignSlots(matches, {
		courts: options.courts,
		startsAt: options.startsAt ?? new Date(0),
		slotMinutes: options.slotMinutes ?? 60,
	})
	const byId = new Map(slots.map((s) => [s.id, s]))
	for (const m of matches) {
		const slot = byId.get(m.id as string)
		m.court = slot?.court ?? null
		m.scheduled_at = options.startsAt ? (slot?.scheduled_at ?? null) : null
	}
	return matches
}

/**
 * Parse "6:4 3:6 10-7" → sets & games for [side1, side2].
 * A score is always stored the way it is entered — from **side 1's** point of view, the same
 * convention `private.score_games` reads in SQL — so the loser's row may well read "1:6".
 */
export function parseScore(score: string | null | undefined) {
	const result = { sets: [0, 0], games: [0, 0] }
	if (!score) return result
	for (const rawToken of score.trim().split(/\s+/)) {
		const token = rawToken.replace(/\(.*\)$/, '') // drop tiebreak detail "7:6(7-5)"
		const m = token.match(/^(\d+)[:\-–](\d+)$/)
		if (!m) continue
		const a = Number(m[1])
		const b = Number(m[2])
		result.games[0] += a
		result.games[1] += b
		if (a > b) result.sets[0] += 1
		else if (b > a) result.sets[1] += 1
	}
	return result
}

/**
 * The group order as far as it is already decided, place by place: the pair that will finish
 * there whatever happens in the matches still to play, or `null` while it can still change.
 *
 * Every remaining match is played out both ways; a place counts as settled only when the same
 * pair holds it in every one of those futures **and** no one ties it on wins — a tie is broken
 * by sets and games, which do not exist yet. Deliberately conservative: it would rather say
 * «not yet» than seed the wrong pair into a bracket.
 */
export function decidedOrder(ids: string[], matches: MatchRow[]): (string | null)[] {
	const finished = matches.filter(
		(m) => m.winner_side_id && (m.status === 'finished' || m.status === 'walkover'),
	)
	const remaining = matches.filter(
		(m) => !finished.includes(m) && m.side1_id && m.side2_id && m.status !== 'finished',
	)
	// the whole group is in: the real standings resolve ties on sets and games
	if (remaining.length === 0) {
		const rows = groupStandings(ids, matches)
		return ids.map((_, i) => rows[i]?.id ?? null)
	}
	if (remaining.length > 12) return ids.map(() => null) // 4096 futures is plenty; beyond that, wait

	const base: Record<string, number> = Object.fromEntries(ids.map((id) => [id, 0]))
	for (const m of finished) {
		const w = m.winner_side_id as string
		if (w in base) base[w] += 1
	}

	let settled: (string | null)[] | null = null
	for (let future = 0; future < 1 << remaining.length; future++) {
		const wins = { ...base }
		remaining.forEach((m, i) => {
			const w = (future >> i) & 1 ? m.side2_id : m.side1_id
			if (w && w in wins) wins[w] += 1
		})
		const order = [...ids].sort((a, b) => wins[b] - wins[a])
		const row = order.map((id) => (ids.some((o) => o !== id && wins[o] === wins[id]) ? null : id))
		settled = settled ? settled.map((id, i) => (id && id === row[i] ? id : null)) : row
		if (settled.every((id) => id === null)) return settled
	}
	return settled ?? ids.map(() => null)
}

export type Standing = {
	id: string
	played: number
	wins: number
	losses: number
	setsWon: number
	setsLost: number
	gamesWon: number
	gamesLost: number
	setDiff: number
	gameDiff: number
}

/**
 * ITF / ATP round-robin standings:
 * 1. most matches won;
 * 2. two players tied → head-to-head;
 * 3. three or more tied → highest % of sets won, then highest % of games won;
 *    if that leaves exactly two tied → head-to-head.
 */
export function groupStandings(ids: string[], matches: MatchRow[]): Standing[] {
	const table: Record<string, Standing> = Object.fromEntries(
		ids.map((id) => [
			id,
			{
				id: id,
				played: 0,
				wins: 0,
				losses: 0,
				setsWon: 0,
				setsLost: 0,
				gamesWon: 0,
				gamesLost: 0,
				setDiff: 0,
				gameDiff: 0,
			},
		]),
	)
	const finished = matches.filter(
		(m) => m.winner_side_id && (m.status === 'finished' || m.status === 'walkover'),
	)
	for (const m of finished) {
		const winner = m.winner_side_id as string
		const loser = m.side1_id === winner ? m.side2_id : m.side1_id
		if (!loser || !table[winner] || !table[loser]) continue
		// the score reads side1:side2, which is not the same as winner:loser — «1:6» is a win for side 2
		const { sets, games } = parseScore(m.score)
		const [first, second] = m.side1_id === winner ? [winner, loser] : [loser, winner]
		table[winner].played += 1
		table[loser].played += 1
		table[winner].wins += 1
		table[loser].losses += 1
		table[first].setsWon += sets[0]
		table[first].setsLost += sets[1]
		table[second].setsWon += sets[1]
		table[second].setsLost += sets[0]
		table[first].gamesWon += games[0]
		table[first].gamesLost += games[1]
		table[second].gamesWon += games[1]
		table[second].gamesLost += games[0]
	}
	for (const row of Object.values(table)) {
		row.setDiff = row.setsWon - row.setsLost
		row.gameDiff = row.gamesWon - row.gamesLost
	}

	const headToHead = (a: Standing, b: Standing) => {
		const m = finished.find(
			(x) =>
				(x.side1_id === a.id && x.side2_id === b.id) ||
				(x.side1_id === b.id && x.side2_id === a.id),
		)
		if (!m) return 0
		return m.winner_side_id === a.id ? -1 : 1
	}
	const pct = (won: number, lost: number) => (won + lost === 0 ? 0 : won / (won + lost))

	/** order a set of players tied on wins */
	const resolveTie = (tied: Standing[]): Standing[] => {
		if (tied.length <= 1) return tied
		if (tied.length === 2) {
			const h = headToHead(tied[0], tied[1])
			return h <= 0 ? tied : [tied[1], tied[0]]
		}
		// 3+: % sets won, then % games won — regroup after each criterion
		const bySets = [...tied].sort((a, b) => pct(b.setsWon, b.setsLost) - pct(a.setsWon, a.setsLost))
		return splitAndResolve(
			bySets,
			(r) => pct(r.setsWon, r.setsLost),
			(stillTied) => {
				if (stillTied.length === 2) return resolveTie(stillTied)
				const byGames = [...stillTied].sort(
					(a, b) => pct(b.gamesWon, b.gamesLost) - pct(a.gamesWon, a.gamesLost),
				)
				return splitAndResolve(
					byGames,
					(r) => pct(r.gamesWon, r.gamesLost),
					(rest) => (rest.length === 2 ? resolveTie(rest) : rest),
				)
			},
		)
	}

	const byWins = Object.values(table).sort((a, b) => b.wins - a.wins)
	return splitAndResolve(byWins, (r) => r.wins, resolveTie)
}

/** Walk a sorted list, group equal keys, and let `resolve` order each tied group. */
function splitAndResolve(
	sorted: Standing[],
	key: (r: Standing) => number,
	resolve: (tied: Standing[]) => Standing[],
): Standing[] {
	const out: Standing[] = []
	let i = 0
	while (i < sorted.length) {
		let j = i + 1
		while (j < sorted.length && key(sorted[j]) === key(sorted[i])) j++
		const tied = sorted.slice(i, j)
		out.push(...(tied.length > 1 ? resolve(tied) : tied))
		i = j
	}
	return out
}
