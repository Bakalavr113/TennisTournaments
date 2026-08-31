import { useQuery } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { Link, Navigate, useParams } from 'react-router'
import { Card, PlaceMark, RangePicker, Spinner, Trophy, type TrophyKind } from '../../components/ui'
import { rivals } from '../../lib/analytics'
import { useAuth } from '../../lib/auth'
import { supabase } from '../../lib/supabase'
import { ProfileHeader } from './ProfileHeader'
import {
	fmtDate,
	type HistoryRow,
	LOSS,
	useProfileData,
	useRangeFilter,
	WIN,
} from './useProfileData'

type Section = 'awards' | 'matches' | 'rivals'
const SECTIONS: Section[] = ['awards', 'matches', 'rivals']

function AwardsSection({ history }: { history: HistoryRow[] }) {
	const { t } = useTranslation()
	const groups: { kind: TrophyKind; label: string; rows: HistoryRow[] }[] = [
		{ kind: 1, label: t('profile.gold'), rows: history.filter((h) => h.final_place === 1) },
		{ kind: 2, label: t('profile.silver'), rows: history.filter((h) => h.final_place === 2) },
		{ kind: 3, label: t('profile.bronze'), rows: history.filter((h) => h.final_place === 3) },
		{
			kind: 'prize',
			label: t('profile.prizePlaces'),
			rows: history.filter(
				(h) =>
					h.final_place != null &&
					h.final_place > 3 &&
					h.final_place <= (h.tournaments?.prize_places ?? 3),
			),
		},
	]
	const rest = history.filter((h) => !groups.some((g) => g.rows.includes(h)))
	if (history.length === 0)
		return (
			<Card className="p-6 text-center text-sm text-text-muted">{t('profile.awardsEmpty')}</Card>
		)
	return (
		<div className="grid gap-4 lg:grid-cols-2">
			{groups.map((g) => (
				<Card key={g.label} className="flex flex-col gap-2">
					<div className="flex items-center justify-between">
						<span className="flex items-center gap-2 text-sm font-medium">
							<Trophy kind={g.kind} size={24} /> {g.label}
						</span>
						<span className="text-sm font-semibold">{g.rows.length}</span>
					</div>
					{g.rows.length === 0 ? (
						<span className="text-sm text-text-muted">—</span>
					) : (
						<ul className="flex flex-col divide-y divide-border">
							{g.rows.map((h) => (
								<li key={h.tournament_id} className="flex items-center gap-3 py-2 text-sm">
									<Link
										to={`/tournaments/${h.tournament_id}`}
										className="min-w-0 flex-1 truncate hover:underline"
									>
										{h.tournaments?.title}
									</Link>
									<span className="text-xs text-text-muted">
										{t(`adminT.${h.tournaments?.discipline ?? 'singles'}`)}
									</span>
									<span className="text-xs text-text-muted">
										{fmtDate(h.tournaments?.starts_at)}
									</span>
								</li>
							))}
						</ul>
					)}
				</Card>
			))}
			<Card className="flex flex-col gap-2 lg:col-span-2">
				<span className="text-sm font-medium">{t('profile.history')}</span>
				<ul className="flex flex-col divide-y divide-border">
					{history.map((h) => (
						<li key={h.tournament_id} className="flex items-center gap-3 py-2 text-sm">
							<PlaceMark place={h.final_place} prizePlaces={h.tournaments?.prize_places ?? 3} />
							<Link
								to={`/tournaments/${h.tournament_id}`}
								className="min-w-0 flex-1 truncate hover:underline"
							>
								{h.tournaments?.title}
							</Link>
							<span className="hidden text-xs text-text-muted sm:inline">
								{fmtDate(h.tournaments?.starts_at)}
							</span>
							<span className="shrink-0 font-medium">
								{h.final_place ? t('profile.place', { n: h.final_place }) : '—'}
							</span>
						</li>
					))}
				</ul>
				{rest.length === 0 && null}
			</Card>
		</div>
	)
}

export function ProfileSectionPage() {
	const { t } = useTranslation()
	const { id, section } = useParams()
	const { session, profile: me } = useAuth()
	const userId = id ?? session?.user.id ?? ''
	const basePath = id ? `/players/${id}` : '/me'

	const { data: fetched, isLoading: loadingProfile } = useQuery({
		queryKey: ['players', 'profile', userId],
		enabled: !!id,
		queryFn: async () => {
			const { data, error } = await supabase
				.from('profiles')
				.select('*')
				.eq('id', userId)
				.maybeSingle()
			if (error) throw error
			return data
		},
	})
	const profile = id ? fetched : me
	const { data, isLoading } = useProfileData(userId)
	const filter = useRangeFilter(data, 'all')

	if (!SECTIONS.includes(section as Section)) return <Navigate to={basePath} replace />
	if (isLoading || loadingProfile || !profile) {
		return (
			<div className="flex min-h-[40dvh] items-center justify-center text-text-muted">
				<Spinner size={26} />
			</div>
		)
	}

	const titles: Record<Section, string> = {
		awards: t('profile.awardsTitle'),
		matches: t('profile.matchesTitle'),
		rivals: t('profile.rivalsTitle'),
	}
	const sec = section as Section

	return (
		<section className="flex flex-col gap-5">
			<Link to={basePath} className="w-fit text-sm text-text-muted hover:text-text">
				← {t('profile.back')}
			</Link>
			<ProfileHeader profile={profile} />
			<div className="flex items-center justify-between gap-3">
				<h3 className="text-base font-semibold">{titles[sec]}</h3>
				{sec !== 'awards' && (
					<RangePicker value={filter.rangeKey} custom={filter.custom} onChange={filter.setRange} />
				)}
			</div>

			{sec === 'awards' && <AwardsSection history={data?.history ?? []} />}

			{sec === 'matches' && (
				<ul className="flex flex-col gap-2 sm:hidden">
					{filter.matches.map((m) => (
						<li key={m.match_id}>
							<Card className="flex items-center gap-3 p-3">
								<span
									className="inline-flex size-8 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white"
									style={{ background: m.won ? WIN : LOSS }}
								>
									{m.won ? 'В' : 'П'}
								</span>
								<div className="flex min-w-0 flex-1 flex-col">
									{m.opponent_id ? (
										<Link
											to={`/players/${m.opponent_id}`}
											className="truncate text-sm font-medium hover:underline"
										>
											{m.opponent_first_name} {m.opponent_last_name}
										</Link>
									) : (
										<span className="text-sm">—</span>
									)}
									{m.tournament_id ? (
										<Link
											to={`/tournaments/${m.tournament_id}`}
											className="truncate text-xs text-text-muted hover:underline"
										>
											{m.tournament_title} · {fmtDate(m.created_at)}
										</Link>
									) : (
										<span className="truncate text-xs text-text-muted">
											{t('profile.friendlyMatch')} · {fmtDate(m.created_at)}
										</span>
									)}
								</div>
								<span className="shrink-0 font-mono text-sm">{m.score ?? 'w/o'}</span>
							</Card>
						</li>
					))}
					{filter.matches.length === 0 && (
						<li className="py-6 text-center text-sm text-text-muted">
							{t('profile.noMatchesInRange')}
						</li>
					)}
				</ul>
			)}
			{sec === 'matches' && (
				<Card className="hidden min-w-0 overflow-x-auto p-0 sm:block">
					<table className="w-full text-sm">
						<thead className="text-left text-xs text-text-muted">
							<tr>
								<th className="px-4 py-3 font-medium">{t('profile.date')}</th>
								<th className="px-4 py-3 font-medium">{t('profile.opponent')}</th>
								<th className="px-4 py-3 font-medium">{t('profile.tournament')}</th>
								<th className="px-4 py-3 font-medium">{t('profile.score')}</th>
								<th className="px-4 py-3 font-medium">{t('profile.result')}</th>
							</tr>
						</thead>
						<tbody className="divide-y divide-border">
							{filter.matches.map((m) => (
								<tr key={m.match_id}>
									<td className="whitespace-nowrap px-4 py-2.5 text-text-muted">
										{fmtDate(m.created_at)}
									</td>
									<td className="px-4 py-2.5">
										{m.opponent_id ? (
											<Link to={`/players/${m.opponent_id}`} className="hover:underline">
												{m.opponent_first_name} {m.opponent_last_name}
											</Link>
										) : (
											'—'
										)}
									</td>
									<td className="max-w-56 truncate px-4 py-2.5">
										{m.tournament_id ? (
											<Link to={`/tournaments/${m.tournament_id}`} className="hover:underline">
												{m.tournament_title}
											</Link>
										) : (
											<span>{t('profile.friendlyMatch')}</span>
										)}
									</td>
									<td className="whitespace-nowrap px-4 py-2.5 font-mono">{m.score ?? 'w/o'}</td>
									<td className="px-4 py-2.5">
										<span
											className="inline-flex size-6 items-center justify-center rounded-full text-[11px] font-bold text-white"
											style={{ background: m.won ? WIN : LOSS }}
										>
											{m.won ? 'В' : 'П'}
										</span>
									</td>
								</tr>
							))}
							{filter.matches.length === 0 && (
								<tr>
									<td colSpan={5} className="px-4 py-6 text-center text-text-muted">
										{t('profile.noMatchesInRange')}
									</td>
								</tr>
							)}
						</tbody>
					</table>
				</Card>
			)}

			{sec === 'rivals' && (
				<Card className="flex flex-col gap-1">
					<ul className="flex flex-col divide-y divide-border">
						{rivals(filter.matches, 100).map((r) => {
							const total = r.wins + r.losses
							return (
								<li key={r.opponent_id} className="flex items-center gap-3 py-2.5 text-sm">
									<Link
										to={`/players/${r.opponent_id}`}
										className="min-w-0 flex-1 truncate hover:underline"
									>
										{r.name}
									</Link>
									{r.level && (
										<span className="text-xs text-text-muted">
											{t('profile.level')} {r.level}
										</span>
									)}
									<span className="text-xs text-text-muted">
										{t('profile.matchesCount', { n: total })}
									</span>
									<span className="h-2 w-24 overflow-hidden rounded-full bg-surface-2">
										<span
											className="block h-full"
											style={{ width: `${(r.wins / total) * 100}%`, background: WIN }}
										/>
									</span>
									<span className="w-12 text-right font-mono">
										<b style={{ color: WIN }}>{r.wins}</b>–<b style={{ color: LOSS }}>{r.losses}</b>
									</span>
								</li>
							)
						})}
						{filter.matches.length === 0 && (
							<li className="py-6 text-center text-sm text-text-muted">
								{t('profile.noMatchesInRange')}
							</li>
						)}
					</ul>
				</Card>
			)}
		</section>
	)
}
