import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Badge, Button, Card } from '../../components/ui'
import { useAuth } from '../../lib/auth'
import type { MatchRow } from '../../lib/bracket'
import { useRespondResult } from '../../lib/notifications'
import { supabase } from '../../lib/supabase'
import type { NameMap } from '../tournaments/Bracket'
import type { ProposalMap } from '../tournaments/matchState'
import { ResultModal } from '../tournaments/ResultModal'

const KEY = ['friendly']

/** My open friendly (standalone) matches with side names and pending proposals. */
function useFriendlyMatches(myId: string | undefined) {
	return useQuery({
		queryKey: [...KEY, myId],
		enabled: !!myId,
		queryFn: async () => {
			const { data: mine, error: e1 } = await supabase
				.from('participant_members')
				.select('participant_id')
				.is('tournament_id', null)
				.eq('user_id', myId as string)
			if (e1) throw e1
			const pids = (mine ?? []).map((m) => m.participant_id)
			if (pids.length === 0)
				return { matches: [] as MatchRow[], names: {} as NameMap, proposals: {} as ProposalMap }
			const list = pids.join(',')
			const { data: matches, error: e2 } = await supabase
				.from('matches')
				.select('*')
				.is('tournament_id', null)
				.eq('status', 'scheduled')
				.or(`side1_id.in.(${list}),side2_id.in.(${list})`)
				.order('created_at', { ascending: false })
			if (e2) throw e2
			const rows = matches ?? []
			const sideIds = Array.from(
				new Set(rows.flatMap((m) => [m.side1_id, m.side2_id]).filter((x): x is string => !!x)),
			)
			let names: NameMap = {}
			let proposals: ProposalMap = {}
			if (rows.length > 0) {
				const [membersRes, proposalsRes] = await Promise.all([
					supabase
						.from('participant_members')
						.select('participant_id, user_id')
						.in('participant_id', sideIds),
					supabase
						.from('match_result_proposals')
						.select('*')
						.in(
							'match_id',
							rows.map((m) => m.id),
						),
				])
				if (membersRes.error) throw membersRes.error
				const members = membersRes.data ?? []
				const userIds = Array.from(new Set(members.map((m) => m.user_id)))
				const { data: nameRows } = await supabase
					.from('public_player_names')
					.select('*')
					.in('id', userIds)
				const byUser = Object.fromEntries(
					(nameRows ?? []).map((n) => [
						n.id as string,
						{
							name: `${n.first_name ?? ''} ${n.last_name ?? ''}`.trim() || '—',
							avatar: n.avatar_url,
						},
					]),
				)
				names = Object.fromEntries(
					sideIds.map((sid) => [
						sid,
						{
							name:
								members
									.filter((m) => m.participant_id === sid)
									.map((m) => byUser[m.user_id]?.name ?? '—')
									.join(' / ') || '—',
							avatar: null,
						},
					]),
				)
				proposals = Object.fromEntries((proposalsRes.data ?? []).map((pr) => [pr.match_id, pr]))
			}
			return { matches: rows, names, proposals }
		},
	})
}

/** «Товариські матчі» on my profile: open challenges with result / confirm / cancel actions. */
export function FriendlyMatchesCard() {
	const { t } = useTranslation()
	const { session } = useAuth()
	const queryClient = useQueryClient()
	const myId = session?.user.id
	const { data } = useFriendlyMatches(myId)
	const respond = useRespondResult()
	const [resultMatch, setResultMatch] = useState<MatchRow | null>(null)

	const invalidate = () =>
		Promise.all([
			queryClient.invalidateQueries({ queryKey: KEY }),
			queryClient.invalidateQueries({ queryKey: ['notifications'] }),
		])
	const cancel = useMutation({
		mutationFn: async (matchId: string) => {
			const { error } = await supabase.rpc('cancel_friendly_match', { p_match_id: matchId })
			if (error) throw error
		},
		onSuccess: invalidate,
	})

	const matches = data?.matches ?? []
	if (!myId || matches.length === 0) return null
	const names = data?.names ?? {}
	const proposals = data?.proposals ?? {}

	return (
		<Card className="flex flex-col gap-3 p-5">
			<h3 className="text-sm font-semibold">{t('friendly.title')}</h3>
			<ul className="flex flex-col gap-2">
				{matches.map((m) => {
					const pr = proposals[m.id]
					const pending = pr?.status === 'pending'
					const mineProposed = pending && pr.proposed_by === myId
					return (
						<li
							key={m.id}
							className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-(--radius-md) border border-border/60 px-3 py-2 text-sm"
						>
							<span className="min-w-0 flex-1 truncate">
								{names[m.side1_id ?? '']?.name ?? '—'}
								<span className="text-text-muted"> vs </span>
								{names[m.side2_id ?? '']?.name ?? '—'}
							</span>
							{mineProposed && <Badge tone="accent">{t('result.awaitingOpponent')}</Badge>}
							{pending && !mineProposed && (
								<span className="flex items-center gap-2">
									<span className="text-xs text-text-muted">
										{t('result.opponentProposed', {
											winner: names[pr.winner_side_id]?.name ?? '—',
											score: pr.score ?? 'w/o',
										})}
									</span>
									<Button
										size="sm"
										loading={respond.isPending}
										onClick={() =>
											respond.mutate(
												{ matchId: m.id, accept: true },
												{ onSuccess: () => invalidate() },
											)
										}
									>
										{t('result.confirm')}
									</Button>
									<Button
										size="sm"
										variant="secondary"
										loading={respond.isPending}
										onClick={() =>
											respond.mutate(
												{ matchId: m.id, accept: false },
												{ onSuccess: () => invalidate() },
											)
										}
									>
										{t('result.reject')}
									</Button>
								</span>
							)}
							{!pending && (
								<Button size="sm" variant="secondary" onClick={() => setResultMatch(m)}>
									{t('result.propose')}
								</Button>
							)}
							<button
								type="button"
								aria-label={t('friendly.cancel')}
								title={t('friendly.cancel')}
								onClick={() => cancel.mutate(m.id)}
								className="flex size-8 items-center justify-center rounded-(--radius-sm) text-text-muted transition-colors hover:bg-danger/10 hover:text-danger"
							>
								✕
							</button>
						</li>
					)
				})}
			</ul>
			{(cancel.isError || respond.isError) && (
				<p className="text-xs text-danger">{t('common.error')}</p>
			)}
			{resultMatch && (
				<ResultModal
					match={resultMatch}
					names={names}
					gamesPerSet={6}
					setsToWin={2}
					mode="propose"
					onClose={() => {
						setResultMatch(null)
						invalidate()
					}}
				/>
			)}
		</Card>
	)
}

/** «Викликати на матч» on another player's profile. */
export function ChallengeButton({ opponentId }: { opponentId: string }) {
	const { t } = useTranslation()
	const { session, profile, profileComplete } = useAuth()
	const queryClient = useQueryClient()
	const challenge = useMutation({
		mutationFn: async () => {
			const { error } = await supabase.rpc('create_friendly_match', { p_opponent: opponentId })
			if (error) throw error
		},
		onSuccess: () => queryClient.invalidateQueries({ queryKey: KEY }),
	})
	if (!session || !profileComplete || profile?.is_banned) return null
	if (challenge.isSuccess) return <Badge tone="primary">{t('friendly.challenged')}</Badge>
	return (
		<span className="flex flex-col items-end gap-1">
			<Button
				size="sm"
				variant="secondary"
				loading={challenge.isPending}
				onClick={() => challenge.mutate()}
			>
				{t('friendly.challenge')}
			</Button>
			{challenge.isError && <span className="text-xs text-danger">{t('common.error')}</span>}
		</span>
	)
}
