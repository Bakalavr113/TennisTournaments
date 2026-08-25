import { useQuery } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import {
	Bar,
	BarChart,
	CartesianGrid,
	Cell,
	Pie,
	PieChart,
	ResponsiveContainer,
	Tooltip,
	XAxis,
	YAxis,
} from 'recharts'
import { Card, Spinner } from '../../components/ui'
import type { Profile } from '../../lib/auth'
import { supabase } from '../../lib/supabase'

const WIN = 'var(--chart-win)'
const LOSS = 'var(--chart-loss)'
const MONTH_LABELS = [
	'Січ',
	'Лют',
	'Бер',
	'Кві',
	'Тра',
	'Чер',
	'Лип',
	'Сер',
	'Вер',
	'Жов',
	'Лис',
	'Гру',
]

function useStats(userId: string) {
	return useQuery({
		queryKey: ['profile-stats', userId],
		queryFn: async () => {
			const [stats, awards, monthly, byLevel, recent] = await Promise.all([
				supabase.from('user_stats').select('*').eq('user_id', userId).maybeSingle(),
				supabase.from('user_awards').select('*').eq('user_id', userId).maybeSingle(),
				supabase.from('user_stats_monthly').select('*').eq('user_id', userId).order('month'),
				supabase.from('user_stats_by_level').select('*').eq('user_id', userId),
				supabase
					.from('user_recent_matches')
					.select('*')
					.eq('user_id', userId)
					.order('created_at', { ascending: false })
					.limit(10),
			])
			const firstError =
				stats.error ?? awards.error ?? monthly.error ?? byLevel.error ?? recent.error
			if (firstError) throw firstError
			return {
				stats: stats.data,
				awards: awards.data,
				monthly: monthly.data ?? [],
				byLevel: byLevel.data ?? [],
				recent: recent.data ?? [],
			}
		},
	})
}

function StatTile({ label, value, accent }: { label: string; value: string; accent?: string }) {
	return (
		<Card className="flex flex-col gap-1">
			<span className="text-xs text-text-muted">{label}</span>
			<span className="text-2xl font-bold" style={accent ? { color: accent } : undefined}>
				{value}
			</span>
		</Card>
	)
}

/** Trophy shelf: awards displayed on shelves, biggest first. */
function TrophyShelf({
	gold,
	silver,
	bronze,
	prizes,
}: {
	gold: number
	silver: number
	bronze: number
	prizes: number
}) {
	const { t } = useTranslation()
	const shelves = [
		{ icon: '🏆', label: t('profile.gold'), count: gold },
		{ icon: '🥈', label: t('profile.silver'), count: silver },
		{ icon: '🥉', label: t('profile.bronze'), count: bronze },
		{ icon: '🎖️', label: t('profile.prizePlaces'), count: prizes },
	]
	return (
		<Card className="flex h-full flex-col gap-1 p-5">
			<h3 className="text-sm font-semibold">{t('profile.awards')}</h3>
			<div className="flex flex-1 flex-col justify-around gap-2 py-2">
				{shelves.map((shelf) => (
					<div key={shelf.label} className="flex flex-col">
						<div className="flex min-h-12 items-end justify-center gap-1 pb-1">
							{shelf.count > 0 ? (
								<>
									{Array.from({ length: Math.min(shelf.count, 4) }, (_, i) => (
										<span
											// biome-ignore lint/suspicious/noArrayIndexKey: identical decorative items
											key={i}
											className="text-3xl drop-shadow-sm"
											aria-hidden
										>
											{shelf.icon}
										</span>
									))}
									{shelf.count > 4 && (
										<span className="pb-1 text-sm font-bold text-text-muted">
											+{shelf.count - 4}
										</span>
									)}
								</>
							) : (
								<span className="text-3xl opacity-20 grayscale" aria-hidden>
									{shelf.icon}
								</span>
							)}
						</div>
						{/* shelf plank */}
						<div className="h-2 rounded-full bg-gradient-to-b from-border to-surface-2 shadow-sm" />
						<div className="mt-1.5 flex items-center justify-between px-1 text-xs">
							<span className="text-text-muted">{shelf.label}</span>
							<span className="font-semibold text-text">{shelf.count}</span>
						</div>
					</div>
				))}
			</div>
		</Card>
	)
}

function ChartLegend() {
	const { t } = useTranslation()
	return (
		<div className="flex items-center gap-4 text-xs text-text-muted">
			<span className="flex items-center gap-1.5">
				<span className="size-2.5 rounded-full" style={{ background: WIN }} />
				{t('profile.wins')}
			</span>
			<span className="flex items-center gap-1.5">
				<span className="size-2.5 rounded-full" style={{ background: LOSS }} />
				{t('profile.losses')}
			</span>
		</div>
	)
}

const tooltipStyle = {
	background: 'var(--color-surface)',
	border: '1px solid var(--color-border)',
	borderRadius: 'var(--radius-md)',
	color: 'var(--color-text)',
	fontSize: 12,
}

const axisTick = { fill: 'var(--color-text-muted)', fontSize: 12 }

export function StatsTab({ profile }: { profile: Profile }) {
	const { t } = useTranslation()
	const { data, isLoading } = useStats(profile.id)

	if (isLoading) {
		return (
			<div className="flex min-h-[40dvh] items-center justify-center text-text-muted">
				<Spinner size={26} />
			</div>
		)
	}

	const matches = data?.stats?.matches_played ?? 0
	const hasMatches = matches > 0
	const wins = data?.stats?.wins ?? 0
	const losses = data?.stats?.losses ?? 0
	const winRate = matches ? Math.round((wins / matches) * 100) : 0
	const awards = data?.awards

	const monthlyData = (data?.monthly ?? []).map((m) => {
		const date = m.month ? new Date(m.month) : null
		return {
			name: date ? `${MONTH_LABELS[date.getMonth()]} ${String(date.getFullYear()).slice(2)}` : '',
			wins: m.wins ?? 0,
			losses: (m.matches ?? 0) - (m.wins ?? 0),
		}
	})

	const levelData = [1, 2, 3, 4, 5, 6, 7].map((level) => {
		const row = (data?.byLevel ?? []).find((r) => r.opponent_level === level)
		return { name: String(level), wins: row?.wins ?? 0, losses: row?.losses ?? 0 }
	})

	const pieData = [
		{ name: t('profile.wins'), value: wins, color: WIN },
		{ name: t('profile.losses'), value: losses, color: LOSS },
	]

	return (
		<div className="grid gap-4 xl:grid-cols-[1fr_280px]">
			{/* left: stats + charts */}
			<div className="flex min-w-0 flex-col gap-4">
				{/* stat modules */}
				<div className="grid grid-cols-2 gap-3 md:grid-cols-4">
					<StatTile label={t('profile.matchesPlayed')} value={String(matches)} />
					<StatTile label={t('profile.wins')} value={String(wins)} accent={WIN} />
					<StatTile label={t('profile.losses')} value={String(losses)} accent={LOSS} />
					<StatTile label={t('profile.winRate')} value={hasMatches ? `${winRate}%` : '—'} />
				</div>

				{!hasMatches && (
					<Card className="flex flex-col items-center gap-2 p-8 text-center">
						<span className="text-3xl" aria-hidden>
							🎾
						</span>
						<span className="text-sm font-medium text-text">{t('profile.noMatchesTitle')}</span>
						<span className="text-sm text-text-muted">{t('profile.noMatchesHint')}</span>
					</Card>
				)}

				{hasMatches && (
					<>
						{/* form guide */}
						{data && data.recent.length > 0 && (
							<Card className="flex flex-col gap-3">
								<span className="text-sm font-medium">{t('profile.formGuide')}</span>
								<div className="flex flex-wrap gap-1.5">
									{data.recent.map((m) => (
										<span
											key={m.match_id}
											title={`${m.opponent_first_name ?? ''} ${m.opponent_last_name ?? ''} · ${m.score ?? ''}`}
											className="flex size-8 items-center justify-center rounded-full text-xs font-bold text-white"
											style={{ background: m.won ? WIN : LOSS }}
										>
											{m.won ? 'В' : 'П'}
										</span>
									))}
								</div>
							</Card>
						)}

						<div className="grid gap-4 lg:grid-cols-2">
							{/* W/L donut */}
							<Card className="flex flex-col gap-3">
								<span className="text-sm font-medium">{t('profile.wlBalance')}</span>
								<div className="relative h-56">
									<ResponsiveContainer width="100%" height="100%">
										<PieChart>
											<Pie
												data={pieData}
												dataKey="value"
												innerRadius="62%"
												outerRadius="85%"
												paddingAngle={2}
												stroke="var(--color-surface)"
												strokeWidth={2}
											>
												{pieData.map((entry) => (
													<Cell key={entry.name} fill={entry.color} />
												))}
											</Pie>
											<Tooltip contentStyle={tooltipStyle} />
										</PieChart>
									</ResponsiveContainer>
									<div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
										<span className="text-2xl font-bold text-text">{winRate}%</span>
										<span className="text-xs text-text-muted">{t('profile.winRate')}</span>
									</div>
								</div>
								<ChartLegend />
							</Card>

							{/* by opponent level */}
							<Card className="flex flex-col gap-3">
								<span className="text-sm font-medium">{t('profile.byLevel')}</span>
								<div className="h-56">
									<ResponsiveContainer width="100%" height="100%">
										<BarChart data={levelData} barGap={2}>
											<CartesianGrid
												vertical={false}
												stroke="var(--color-border)"
												strokeOpacity={0.5}
											/>
											<XAxis dataKey="name" tickLine={false} axisLine={false} tick={axisTick} />
											<YAxis
												allowDecimals={false}
												width={28}
												tickLine={false}
												axisLine={false}
												tick={axisTick}
											/>
											<Tooltip
												cursor={{ fill: 'var(--color-surface-2)' }}
												contentStyle={tooltipStyle}
											/>
											<Bar
												dataKey="wins"
												name={t('profile.wins')}
												fill={WIN}
												radius={[4, 4, 0, 0]}
											/>
											<Bar
												dataKey="losses"
												name={t('profile.losses')}
												fill={LOSS}
												radius={[4, 4, 0, 0]}
											/>
										</BarChart>
									</ResponsiveContainer>
								</div>
								<ChartLegend />
							</Card>
						</div>

						{/* monthly trend */}
						<Card className="flex flex-col gap-3">
							<span className="text-sm font-medium">{t('profile.monthly')}</span>
							<div className="h-64">
								<ResponsiveContainer width="100%" height="100%">
									<BarChart data={monthlyData}>
										<CartesianGrid
											vertical={false}
											stroke="var(--color-border)"
											strokeOpacity={0.5}
										/>
										<XAxis dataKey="name" tickLine={false} axisLine={false} tick={axisTick} />
										<YAxis
											allowDecimals={false}
											width={28}
											tickLine={false}
											axisLine={false}
											tick={axisTick}
										/>
										<Tooltip
											cursor={{ fill: 'var(--color-surface-2)' }}
											contentStyle={tooltipStyle}
										/>
										<Bar
											dataKey="wins"
											name={t('profile.wins')}
											stackId="m"
											fill={WIN}
											stroke="var(--color-surface)"
											strokeWidth={2}
										/>
										<Bar
											dataKey="losses"
											name={t('profile.losses')}
											stackId="m"
											fill={LOSS}
											stroke="var(--color-surface)"
											strokeWidth={2}
											radius={[4, 4, 0, 0]}
										/>
									</BarChart>
								</ResponsiveContainer>
							</div>
							<ChartLegend />
						</Card>
					</>
				)}
			</div>

			{/* right: trophy shelf */}
			<TrophyShelf
				gold={awards?.gold ?? 0}
				silver={awards?.silver ?? 0}
				bronze={awards?.bronze ?? 0}
				prizes={awards?.other_prizes ?? 0}
			/>
		</div>
	)
}
