import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect } from 'react'
import type { Database } from './database.types'
import { supabase } from './supabase'

export type NotificationRow = Database['public']['Tables']['notifications']['Row']
export type NotificationKind =
	| 'result_confirm'
	| 'result_confirmed'
	| 'result_rejected'
	| 'result_rejected_admin'
	| 'result_dispute'
	| 'reserve_promoted'
	| 'draw_generated'
	| 'match_scheduled'
	| 'tournament_finished'
	| 'deadline_soon'
	| 'match_overdue'
	| 'friendly_created'
	| 'friendly_invite'
	| 'friendly_join'
	| 'friendly_accepted'
	| 'friendly_declined'
	| 'removed_from_tournament'
	| 'friendly_expiring'
	| 'friendly_expired'
	| 'friendly_assigned'
	| 'schedule_propose'
	| 'schedule_accepted'
	| 'schedule_declined'

export type NotificationPayload = {
	winner_id?: string
	score?: string | null
	proposed_by?: string
	requested_by?: string
	request_id?: string
	responded_by?: string
	rejected_by?: string
	scheduled_at?: string | null
	court?: number | null
	location?: string | null
	final_place?: number | null
	prize_places?: number
	deadline_at?: string
	format?: string
}

const KEY = ['notifications']

/** All my notifications (newest first), with tournament titles; polls every minute while open. */
export function useNotifications(enabled: boolean) {
	return useQuery({
		queryKey: KEY,
		enabled,
		refetchInterval: 60_000,
		refetchOnWindowFocus: true,
		queryFn: async () => {
			const { data, error } = await supabase
				.from('notifications')
				.select('*')
				.order('created_at', { ascending: false })
				.limit(200)
			if (error) throw error
			const rows = data ?? []
			const tIds = Array.from(
				new Set(rows.map((r) => r.tournament_id).filter((x): x is string => !!x)),
			)
			let titles: Record<string, string> = {}
			if (tIds.length) {
				const { data: ts } = await supabase.from('tournaments').select('id, title').in('id', tIds)
				titles = Object.fromEntries((ts ?? []).map((x) => [x.id, x.title]))
			}
			const uIds = Array.from(
				new Set(
					rows.flatMap((r) => {
						const p = r.payload as NotificationPayload
						return [p.winner_id, p.proposed_by, p.responded_by, p.rejected_by].filter(
							(x): x is string => !!x,
						)
					}),
				),
			)
			let names: Record<string, string> = {}
			if (uIds.length) {
				const { data: ns } = await supabase
					.from('public_player_names')
					.select('id, first_name, last_name')
					.in('id', uIds)
				names = Object.fromEntries(
					(ns ?? []).map((n) => [
						n.id as string,
						`${n.first_name ?? ''} ${n.last_name ?? ''}`.trim() || '—',
					]),
				)
			}
			return { rows, titles, names }
		},
	})
}

/** WebSocket push: refetch the moment a notification row changes (RLS keeps it to own rows). */
export function useNotificationsLive(enabled: boolean) {
	const qc = useQueryClient()
	useEffect(() => {
		if (!enabled) return
		const channel = supabase
			.channel('notifications-live')
			.on(
				'postgres_changes',
				{ event: '*', schema: 'public', table: 'notifications' },
				() => void qc.invalidateQueries({ queryKey: KEY }),
			)
			.subscribe()
		return () => {
			supabase.removeChannel(channel)
		}
	}, [enabled, qc])
}

export const isOpenRequest = (n: NotificationRow) => n.type === 'request' && !n.resolved_at

/** Badge number: open requests + unread info. */
export function unreadCount(rows: NotificationRow[] | undefined) {
	if (!rows) return 0
	return rows.filter((n) => (n.type === 'request' ? !n.resolved_at : !n.read_at)).length
}

export function useMarkRead() {
	const qc = useQueryClient()
	return useMutation({
		mutationFn: async (ids: string[]) => {
			if (ids.length === 0) return
			const { error } = await supabase
				.from('notifications')
				.update({ read_at: new Date().toISOString() })
				.in('id', ids)
			if (error) throw error
		},
		onSuccess: () => qc.invalidateQueries({ queryKey: KEY }),
	})
}

/** Opponent's answer to a proposed result. */
export function useRespondResult() {
	const qc = useQueryClient()
	return useMutation({
		mutationFn: async ({ matchId, accept }: { matchId: string; accept: boolean }) => {
			const { error } = await supabase.rpc('respond_match_result', {
				p_match_id: matchId,
				p_accept: accept,
			})
			if (error) throw error
		},
		onSuccess: async () => {
			await Promise.all([
				qc.invalidateQueries({ queryKey: KEY }),
				qc.invalidateQueries({ queryKey: ['tournaments'], exact: false }),
			])
		},
	})
}

/** Opponent's (or an admin's) answer to a proposed match time. */
export function useRespondSchedule() {
	const qc = useQueryClient()
	return useMutation({
		mutationFn: async ({ matchId, accept }: { matchId: string; accept: boolean }) => {
			const { error } = await supabase.rpc('respond_match_schedule', {
				p_match_id: matchId,
				p_accept: accept,
			})
			if (error) throw error
		},
		onSuccess: async () => {
			await Promise.all([
				qc.invalidateQueries({ queryKey: KEY }),
				qc.invalidateQueries({ queryKey: ['tournaments'], exact: false }),
			])
		},
	})
}

export const fmtDateTime = (iso: string | null | undefined) =>
	iso
		? new Date(iso).toLocaleString('uk-UA', {
				day: 'numeric',
				month: 'short',
				hour: '2-digit',
				minute: '2-digit',
			})
		: ''
