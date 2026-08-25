/**
 * Test-side mirror of the SQL RPC `submit_match_result` (placing, advancing, consolation drops,
 * tournament finish). Kept deliberately close to the plpgsql so scenario tests exercise the same rules.
 */
import type { MatchInsert } from '../bracket'

export type M = MatchInsert & { id: string }
export type State = { matches: M[]; places: Record<string, number>; finished: boolean }

const byId = (ms: M[], id: string | null | undefined) =>
	id ? ms.find((m) => m.id === id) : undefined

export function applyResult(state: State, matchId: string, winner: string): void {
	const ms = state.matches
	const m = byId(ms, matchId)
	if (!m) throw new Error('match not found')
	if (m.status !== 'scheduled') throw new Error(`match ${matchId} not open (${m.status})`)
	if (winner !== m.player1_id && winner !== m.player2_id)
		throw new Error('winner must play the match')
	m.winner_id = winner
	m.status = 'finished'
	if (m.stage === 'group') return

	const loser = winner === m.player1_id ? (m.player2_id as string) : (m.player1_id as string)
	const sameBracket = (x: M) =>
		x.stage === m.stage && (x.placement_from ?? null) === (m.placement_from ?? null)
	const totalRounds = Math.max(...ms.filter(sameBracket).map((x) => x.round ?? 1))
	const upperSize = ms.filter((x) => x.stage === 'main' && x.round === 1).length * 2
	const offset =
		m.stage === 'lower' ? (m.placement_from != null ? m.placement_from - 1 : upperSize) : 0

	if (m.loser_to_match_id) {
		const cur = byId(ms, m.loser_to_match_id)
		if (!cur) throw new Error('dangling loser_to')
		if (cur.status !== 'pending')
			throw new Error(`loser delivered into a closed match ${cur.id} (${cur.status})`)
		if (m.loser_to_slot === 0) cur.player1_id = loser
		else cur.player2_id = loser
		// who else will ever arrive here: direct drops + placement matches below that will deliver a winner
		const incoming =
			ms.filter((x) => x.loser_to_match_id === cur.id).length +
			ms.filter((x) => x.next_match_id === cur.id && (x.status !== 'walkover' || x.winner_id))
				.length
		if (incoming === 1) {
			cur.winner_id = loser
			cur.status = 'walkover'
			if (cur.next_match_id) {
				const nxt = byId(ms, cur.next_match_id) as M
				if (nxt.status !== 'pending')
					throw new Error(`walkover delivered into a closed match ${nxt.id}`)
				if ((cur.position ?? 0) % 2 === 0) nxt.player1_id = loser
				else nxt.player2_id = loser
				if (nxt.player1_id && nxt.player2_id) nxt.status = 'scheduled'
			} else {
				state.places[loser] = cur.placement_from as number
			}
		} else if (cur.player1_id && cur.player2_id) {
			cur.status = 'scheduled'
		}
	} else {
		state.places[loser] = offset + 2 ** (totalRounds - (m.round ?? 1)) + 1
	}

	if (m.next_match_id) {
		const nxt = byId(ms, m.next_match_id) as M
		if (nxt.status !== 'pending')
			throw new Error(`winner delivered into a closed match ${nxt.id} (${nxt.status})`)
		if ((m.position ?? 0) % 2 === 0) nxt.player1_id = winner
		else nxt.player2_id = winner
		if (nxt.player1_id && nxt.player2_id) nxt.status = 'scheduled'
		return
	}
	state.places[winner] = offset + 1
	const openFinals = ms.some(
		(x) => x.stage !== 'group' && !x.next_match_id && x.id !== m.id && !x.winner_id,
	)
	if (!openFinals) state.finished = true
}

/** Play every scheduled match with a deterministic-ish random winner until nothing is left. */
export function playOut(state: State, rnd: () => number = Math.random) {
	for (let guard = 0; guard < 10_000; guard++) {
		const open = state.matches.find((x) => x.status === 'scheduled' && x.player1_id && x.player2_id)
		if (!open) return
		applyResult(
			state,
			open.id,
			rnd() < 0.5 ? (open.player1_id as string) : (open.player2_id as string),
		)
	}
	throw new Error('playOut did not converge')
}

export function seeded(seed: number) {
	let s = seed >>> 0
	return () => {
		s = (s * 1664525 + 1013904223) >>> 0
		return s / 2 ** 32
	}
}
