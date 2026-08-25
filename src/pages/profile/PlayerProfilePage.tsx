import { useQuery } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { Link, Navigate, useParams } from 'react-router'
import { Card, EmptyState, Spinner } from '../../components/ui'
import type { MatchRecord } from '../../lib/analytics'
import { useAuth } from '../../lib/auth'
import { supabase } from '../../lib/supabase'
import { ProfileHeader } from './ProfileHeader'
import { StatsTab } from './StatsTab'
import { fmtDate, LOSS, WIN } from './useProfileData'

/** Head-to-head between the viewer and this player (all-time). */
function HeadToHead({ me, other }: { me: string; other: string }) {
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
				<div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-8">
					<div className="flex items-baseline gap-2">
						<span className="text-3xl font-bold" style={{ color: WIN }}>
							{wins}
						</span>
						<span className="text-text-muted">:</span>
						<span className="text-3xl font-bold" style={{ color: LOSS }}>
							{losses}
						</span>
						<span className="ml-1 text-xs text-text-muted">
							({t('profile.h2hYou')} : {t('profile.opponent').toLowerCase()})
						</span>
					</div>
					<ul className="flex flex-1 flex-col text-sm">
						{data.slice(0, 4).map((m) => (
							<li key={m.match_id} className="flex items-center gap-3 py-1">
								<span
									className="inline-flex size-5 items-center justify-center rounded-full text-[10px] font-bold text-white"
									style={{ background: m.won ? WIN : LOSS }}
								>
									{m.won ? 'В' : 'П'}
								</span>
								<span className="font-mono">{m.score ?? 'w/o'}</span>
								<Link
									to={`/tournaments/${m.tournament_id}`}
									className="min-w-0 flex-1 truncate text-text-muted hover:underline"
								>
									{m.tournament_title}
								</Link>
								<span className="text-xs text-text-muted">{fmtDate(m.created_at)}</span>
							</li>
						))}
					</ul>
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
			<ProfileHeader profile={profile} />
			{session && <HeadToHead me={session.user.id} other={id} />}
			<StatsTab profile={profile} basePath={`/players/${id}`} />
		</section>
	)
}
