import { useQuery } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { Link, Navigate, useParams } from 'react-router'
import { Card, EmptyState, Spinner } from '../../components/ui'
import type { MatchRecord } from '../../lib/analytics'
import { useAuth } from '../../lib/auth'
import { FEATURES } from '../../lib/features'
import { supabase } from '../../lib/supabase'
import { ChallengeButton } from '../friendly/FriendlyPage'
import { ProfileHeader } from './ProfileHeader'
import { RatingChartCard } from './RatingChartCard'
import { StatsTab } from './StatsTab'
import { fmtDate, LOSS, WIN } from './useProfileData'

/** Head-to-head between the viewer and this player (all-time). */
function HeadToHead({ me, other, otherName }: { me: string; other: string; otherName: string }) {
	const { t } = useTranslation()
	const { data } = useQuery({
		queryKey: ['h2h', me, other],
		queryFn: async () => {
			const { data, error } = await supabase
				.from('user_recent_matches')
				.select('*')
				.eq('user_id', me)
				.eq('opponent_id', other)
				.order('created_at', { ascending: false })
			if (error) throw error
			return (data ?? []) as unknown as MatchRecord[]
		},
	})
	const wins = data?.filter((m) => m.won).length ?? 0
	const losses = (data?.length ?? 0) - wins
	return (
		<Card className="flex flex-col gap-3">
			<span className="text-sm font-medium">{t('profile.h2h')}</span>
			{!data || data.length === 0 ? (
				<span className="text-sm text-text-muted">{t('profile.h2hEmpty')}</span>
			) : (
				<div className="grid gap-4 sm:grid-cols-[auto_1fr]">
					{/* score panel */}
					<div className="flex items-center justify-center gap-5 rounded-(--radius-md) bg-surface-2 px-6 py-4 sm:min-w-56">
						<div className="flex flex-col items-center">
							<span className="text-4xl font-bold leading-none" style={{ color: WIN }}>
								{wins}
							</span>
							<span className="mt-1.5 text-xs text-text-muted">{t('profile.h2hYou')}</span>
						</div>
						<span className="text-2xl text-border">:</span>
						<div className="flex flex-col items-center">
							<span className="text-4xl font-bold leading-none" style={{ color: LOSS }}>
								{losses}
							</span>
							<span className="mt-1.5 max-w-24 truncate text-xs text-text-muted">{otherName}</span>
						</div>
					</div>
					{/* last matches */}
					<div className="flex min-w-0 flex-col sm:border-l sm:border-border sm:pl-4">
						<span className="pb-1 text-xs text-text-muted">{t('profile.h2hLast')}</span>
						<ul className="flex flex-col divide-y divide-border text-sm">
							{data.slice(0, 4).map((m) => (
								<li key={m.match_id} className="flex items-center gap-3 py-2">
									<span
										className="inline-flex size-6 shrink-0 items-center justify-center rounded-full text-[11px] font-bold text-white"
										style={{ background: m.won ? WIN : LOSS }}
									>
										{m.won ? 'В' : 'П'}
									</span>
									<span className="w-28 shrink-0 font-mono">{m.score ?? 'w/o'}</span>
									{m.tournament_id ? (
										<Link
											to={`/tournaments/${m.tournament_id}`}
											className="min-w-0 flex-1 truncate text-text-muted hover:underline"
										>
											{m.tournament_title}
										</Link>
									) : (
										<span className="min-w-0 flex-1 truncate text-text-muted">
											{t('profile.friendlyMatch')}
										</span>
									)}
									<span className="shrink-0 text-xs text-text-muted">{fmtDate(m.created_at)}</span>
								</li>
							))}
						</ul>
					</div>
				</div>
			)}
		</Card>
	)
}

/** Public profile of another club member (members only): same header and analytics as «Мій профіль». */
export function PlayerProfilePage() {
	const { t } = useTranslation()
	const { id = '' } = useParams()
	const { session } = useAuth()
	const { data: profile, isLoading } = useQuery({
		queryKey: ['players', 'profile', id],
		enabled: !!id,
		queryFn: async () => {
			const { data, error } = await supabase.from('profiles').select('*').eq('id', id).maybeSingle()
			if (error) throw error
			return data
		},
	})

	if (session && id === session.user.id) return <Navigate to="/me" replace />

	if (isLoading) {
		return (
			<div className="flex min-h-[40dvh] items-center justify-center text-text-muted">
				<Spinner size={26} />
			</div>
		)
	}
	if (!profile) {
		return (
			<EmptyState
				title={t('profile.playerNotFound')}
				action={
					<Link to="/players" className="text-primary hover:underline">
						{t('nav.players')}
					</Link>
				}
			/>
		)
	}

	return (
		<section className="flex flex-col gap-5">
			<Link to="/players" className="w-fit text-sm text-text-muted hover:text-text">
				← {t('nav.players')}
			</Link>
			<ProfileHeader
				profile={profile}
				actions={!profile.is_banned ? <ChallengeButton opponentId={id} /> : undefined}
			/>
			{session && (
				<HeadToHead me={session.user.id} other={id} otherName={profile.first_name ?? '—'} />
			)}
			{FEATURES.rating && <RatingChartCard userId={id} />}
			<StatsTab profile={profile} basePath={`/players/${id}`} />
		</section>
	)
}
