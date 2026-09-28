import { useQuery, useQueryClient } from '@tanstack/react-query'
import type { MatchRow } from '../../lib/bracket'
import type { Database } from '../../lib/database.types'
import { supabase } from '../../lib/supabase'
import type { NameMap } from '../tournaments/Bracket'

export const FRIENDLY_KEY = ['friendly']
export type FriendlyRequest = Database['public']['Tables']['friendly_requests']['Row']
export type SideMember = { participant_id: string; user_id: string; role: string }

export const displayName = (
	n: { first_name: string | null; last_name: string | null } | undefined,
) => (n ? `${n.first_name ?? ''} ${n.last_name ?? ''}`.trim() || '—' : '—')

export const fmtWhen = (iso: string | null) =>
	iso
		? new Date(iso).toLocaleString('uk-UA', {
				day: 'numeric',
				month: 'short',
				hour: '2-digit',
				minute: '2-digit',
			})
		: null

/** 60 → «1 год», 90 → «1.5 год», 120 → «2 год» */
export const fmtDuration = (minutes: number | null) =>
	minutes ? `${(minutes / 60).toString().replace('.5', '.5')} год` : null

export const useInvalidateFriendly = () => {
	const queryClient = useQueryClient()
	return () =>
		Promise.all([
			queryClient.invalidateQueries({ queryKey: FRIENDLY_KEY }),
			queryClient.invalidateQueries({ queryKey: ['notifications'] }),
		])
}

/** Names of every member of the given sides, keyed by user id, plus the side rosters. */
export async function loadSides(sideIds: string[]) {
	const ids = sideIds.filter(Boolean)
	if (ids.length === 0) return { members: [] as SideMember[], userNames: {} as NameMap }
	const { data: members, error } = await supabase
		.from('participant_members')
		.select('participant_id, user_id, role')
		.in('participant_id', ids)
	if (error) throw error
	const userIds = Array.from(new Set((members ?? []).map((m) => m.user_id)))
	const { data: nameRows } = await supabase
		.from('public_player_names')
		.select('*')
		.in('id', userIds.length ? userIds : ['00000000-0000-0000-0000-000000000000'])
	const userNames: NameMap = Object.fromEntries(
		(nameRows ?? []).map((n) => [n.id as string, { name: displayName(n), avatar: n.avatar_url }]),
	)
	return { members: (members ?? []) as SideMember[], userNames }
}

/** Дошка: усі публічні матчі у пошуку, де ще є вільні слоти. */
export function useBoard(myId: string | undefined) {
	return useQuery({
		queryKey: [...FRIENDLY_KEY, 'board'],
		enabled: !!myId,
		queryFn: async () => {
			const { data: matches, error } = await supabase
				.from('matches')
				.select('*')
				.is('tournament_id', null)
				.eq('status', 'pending')
				.eq('is_open', true)
				.order('scheduled_at', { ascending: true, nullsFirst: false })
			if (error) throw error
			const rows = matches ?? []
			const sideIds = rows.flatMap((m) => [m.side1_id, m.side2_id]).filter((x): x is string => !!x)
			const { members, userNames } = await loadSides(sideIds)

			// «pair» сторона → два слоти; матч показуємо, поки є вільне місце
			const { data: sideRows } = await supabase
				.from('participants')
				.select('id, kind')
				.in('id', sideIds.length ? sideIds : ['00000000-0000-0000-0000-000000000000'])
			const kindOf = Object.fromEntries((sideRows ?? []).map((p) => [p.id, p.kind]))
			const countOn = (sideId: string | null) =>
				sideId ? members.filter((m) => m.participant_id === sideId).length : 0
			const withFreeSlots = rows.filter((m) => {
				const capacity = m.side1_id && kindOf[m.side1_id] === 'pair' ? 2 : 1
				return capacity * 2 - countOn(m.side1_id) - countOn(m.side2_id) > 0
			})

			const sideNames = Object.fromEntries(
				sideIds.map((sid) => [
					sid,
					members
						.filter((m) => m.participant_id === sid)
						.map((m) => userNames[m.user_id]?.name ?? '—'),
				]),
			)
			const hosts = Object.fromEntries(
				members
					.filter((m) => m.role === 'captain')
					.map((m) => [
						m.participant_id,
						{ user_id: m.user_id, ...(userNames[m.user_id] ?? { name: '—', avatar: null }) },
					]),
			)
			const mineMatch = new Set(
				members.filter((m) => m.user_id === myId).map((m) => m.participant_id),
			)
			const { data: myRequests } = await supabase
				.from('friendly_requests')
				.select('match_id')
				.eq('requested_by', myId as string)
				.eq('status', 'pending')
			const capacityOf = Object.fromEntries(
				withFreeSlots.map((m) => [
					m.id,
					{
						capacity: m.side1_id && kindOf[m.side1_id] === 'pair' ? 2 : 1,
						mine: countOn(m.side1_id),
						theirs: countOn(m.side2_id),
					},
				]),
			)
			return {
				rows: withFreeSlots,
				hosts,
				sideNames,
				capacityOf,
				mineSides: mineMatch,
				requested: new Set((myRequests ?? []).map((r) => r.match_id)),
			}
		},
	})
}

export type MyFriendly = {
	matches: MatchRow[]
	names: NameMap
	userNames: NameMap
	proposals: Record<string, Database['public']['Tables']['match_result_proposals']['Row']>
	requests: FriendlyRequest[]
	guests: Set<string>
}

/** My friendly matches: invites both ways, my events with their requests, scheduled games. */
export function useMyFriendly(myId: string | undefined) {
	return useQuery<MyFriendly>({
		queryKey: [...FRIENDLY_KEY, 'mine', myId],
		enabled: !!myId,
		queryFn: async () => {
			const empty: MyFriendly = {
				matches: [],
				names: {},
				userNames: {},
				proposals: {},
				requests: [],
				guests: new Set(),
			}
			const { data: mine, error } = await supabase
				.from('participant_members')
				.select('participant_id')
				.is('tournament_id', null)
				.eq('user_id', myId as string)
			if (error) throw error
			const pids = (mine ?? []).map((m) => m.participant_id)
			if (pids.length === 0) return empty
			const { data: matches, error: e2 } = await supabase
				.from('matches')
				.select('*')
				.is('tournament_id', null)
				// активні + недавно завершені (щоб бачити рахунок і встигнути
				// вказати анонімного суперника у 72-годинному вікні)
				.in('status', ['pending', 'scheduled', 'finished', 'walkover'])
				.or(`side1_id.in.(${pids.join(',')}),side2_id.in.(${pids.join(',')})`)
				.gte('created_at', new Date(Date.now() - 30 * 86_400_000).toISOString())
				.order('created_at', { ascending: false })
			if (e2) throw e2
			const rows = matches ?? []
			if (rows.length === 0) return empty
			const sideIds = Array.from(
				new Set(rows.flatMap((m) => [m.side1_id, m.side2_id]).filter((x): x is string => !!x)),
			)
			const [{ members, userNames }, proposalsRes, requestsRes] = await Promise.all([
				loadSides(sideIds),
				supabase
					.from('match_result_proposals')
					.select('*')
					.in(
						'match_id',
						rows.map((m) => m.id),
					),
				supabase
					.from('friendly_requests')
					.select('*')
					.eq('status', 'pending')
					.in(
						'match_id',
						rows.map((m) => m.id),
					),
			])
			if (requestsRes.error) throw requestsRes.error
			const requesterIds = (requestsRes.data ?? []).map((r) => r.requested_by)
			const missing = requesterIds.filter((id) => !userNames[id])
			if (missing.length > 0) {
				const { data: extra } = await supabase
					.from('public_player_names')
					.select('*')
					.in('id', missing)
				for (const n of extra ?? []) {
					userNames[n.id as string] = { name: displayName(n), avatar: n.avatar_url }
				}
			}
			const names: NameMap = Object.fromEntries(
				sideIds.map((sid) => [
					sid,
					{
						name:
							members
								.filter((m) => m.participant_id === sid)
								.map((m) => userNames[m.user_id]?.name ?? '—')
								.join(' / ') || '—',
						avatar: null,
					},
				]),
			)
			return {
				matches: rows,
				names,
				userNames,
				proposals: Object.fromEntries((proposalsRes.data ?? []).map((pr) => [pr.match_id, pr])),
				requests: requestsRes.data ?? [],
				guests: new Set(sideIds.filter((sid) => !members.some((m) => m.participant_id === sid))),
			}
		},
	})
}

/** One friendly event with both side rosters and the pending requests on it. */
export function useFriendlyEvent(matchId: string) {
	return useQuery({
		queryKey: [...FRIENDLY_KEY, 'event', matchId],
		enabled: !!matchId,
		queryFn: async () => {
			const { data: match, error } = await supabase
				.from('matches')
				.select('*')
				.eq('id', matchId)
				.is('tournament_id', null)
				.maybeSingle()
			if (error) throw error
			if (!match) return null
			// «pair» сторона → два слоти на сторону
			const { data: sideRow } = await supabase
				.from('participants')
				.select('kind')
				.eq('id', match.side1_id as string)
				.maybeSingle()
			const capacity = sideRow?.kind === 'pair' ? 2 : 1

			const { members, userNames } = await loadSides(
				[match.side1_id, match.side2_id].filter((x): x is string => !!x),
			)
			const [{ data: requests }, { data: proposal }] = await Promise.all([
				supabase
					.from('friendly_requests')
					.select('*')
					.eq('match_id', matchId)
					.eq('status', 'pending'),
				supabase.from('match_result_proposals').select('*').eq('match_id', matchId).maybeSingle(),
			])
			const requesterIds = (requests ?? []).map((r) => r.requested_by)
			const missing = requesterIds.filter((id) => !userNames[id])
			if (missing.length > 0) {
				const { data: extra } = await supabase
					.from('public_player_names')
					.select('*')
					.in('id', missing)
				for (const n of extra ?? []) {
					userNames[n.id as string] = { name: displayName(n), avatar: n.avatar_url }
				}
			}

			// рейтинг і кількість матчів — підписи у слотах та в запитах
			const allIds = Array.from(new Set([...members.map((m) => m.user_id), ...requesterIds]))
			const stats: Record<string, { rating?: number; matches?: number }> = {}
			if (allIds.length > 0) {
				const [ratingsRes, statsRes] = await Promise.all([
					supabase
						.from('player_ratings')
						.select('user_id, rating')
						.eq('discipline', 'singles')
						.in('user_id', allIds),
					supabase.from('user_stats').select('user_id, matches_played').in('user_id', allIds),
				])
				for (const r of ratingsRes.data ?? []) {
					stats[r.user_id] = { ...stats[r.user_id], rating: r.rating }
				}
				for (const r of statsRes.data ?? []) {
					if (r.user_id) stats[r.user_id] = { ...stats[r.user_id], matches: r.matches_played ?? 0 }
				}
			}

			const pendingInvites = new Set(
				(requests ?? []).filter((r) => r.kind === 'invite').map((r) => r.user_id),
			)
			const side = (participantId: string | null) =>
				participantId
					? members
							.filter((m) => m.participant_id === participantId)
							.sort((a, b) => (a.role === 'captain' ? 0 : 1) - (b.role === 'captain' ? 0 : 1))
							.map((m) => ({
								user_id: m.user_id,
								...(userNames[m.user_id] ?? { name: '—', avatar: null }),
								pending: pendingInvites.has(m.user_id),
							}))
					: []
			return {
				match,
				capacity,
				side1: side(match.side1_id),
				side2: side(match.side2_id),
				requests: (requests ?? []) as FriendlyRequest[],
				/** a result one side entered, waiting for the other side (or an admin) */
				proposal: proposal ?? null,
				userNames,
				stats,
			}
		},
	})
}
