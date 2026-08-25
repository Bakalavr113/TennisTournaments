import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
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
import { Card, RangePicker, Spinner } from '../../components/ui'
import { byLevel, byMonth, rivals, summarize } from '../../lib/analytics'
import type { Profile } from '../../lib/auth'
import {
	fmtDate,
	LOSS,
	MONTH_LABELS,
	placeIcon,
	useProfileData,
	useRangeFilter,
	WIN,
} from './useProfileData'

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

/** Trophy shelf (all-time). Clicking opens the awards page with the list of tournaments. */
function TrophyShelf({
	gold,
	silver,
	bronze,
	prizes,
	to,
}: {
	gold: number
	silver: number
	bronze: number
	prizes: number
	to: string
}) {
	const { t } = useTranslation()
	const shelves = [
		{ icon: '🏆', label: t('profile.gold'), count: gold },
		{ icon: '🥈', label: t('profile.silver'), count: silver },
		{ icon: '🥉', label: t('profile.bronze'), count: bronze },
		{ icon: '🎖️', label: t('profile.prizePlaces'), count: prizes },
	]
	return (
		<Link
			to={to}
			className="block h-full rounded-(--radius-lg) outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
		>
			<Card className="flex h-full flex-col gap-1 p-5 transition-colors hover:border-primary">
				<div className="flex items-center justify-between">
					<h3 className="text-sm font-semibold">{t('profile.awards')}</h3>
					<span className="text-xs text-primary">{t('profile.more')} →</span>
				</div>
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
							<div className="h-2 rounded-full bg-gradient-to-b from-border to-surface-2 shadow-sm" />
							<div className="mt-1.5 flex items-center justify-between px-1 text-xs">
								<span className="text-text-muted">{shelf.label}</span>
								<span className="font-semibold text-text">{shelf.count}</span>
							</div>
						</div>
					))}
				</div>
			</Card>
		</Link>
	)
}

/** «Сети 68% · 47–22» with a two-tone share bar. */
function RatioRow({ label, won, lost }: { label: string; won: number; lost: number }) {
	const total = won + lost
	const pct = total ? Math.round((won / total) * 100) : 0
	return (
		<div className="flex items-center gap-3 text-sm">
			<span className="w-28 shrink-0 text-text-muted">{label}</span>
			<span className="flex h-2 flex-1 overflow-hidden rounded-full bg-surface-2">
				{total > 0 && (
					<>
						<span className="h-full" style={{ width: `${pct}%`, background: WIN }} />
						<span className="h-full flex-1" style={{ background: LOSS, opacity: 0.8 }} />
					</>
				)}
			</span>
			<span className="w-9 shrink-0 text-right font-semibold tabular-nums">
				{total ? `${pct}%` : '—'}
			</span>
			<span className="w-16 shrink-0 text-right font-mono text-xs text-text-muted tabular-nums">
				{won}–{lost}
			</span>
		</div>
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

function CardTitle({ title, to, all }: { title: string; to?: string; all?: string }) {
	return (
		<div className="flex items-center justify-between">
			<span className="text-sm font-medium">{title}</span>
			{to && (
				<Link to={to} className="text-xs text-primary hover:underline">
					{all} →
				</Link>
			)}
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

export function StatsTab({ profile, basePath }: { profile: Profile; basePath: string }) {
	const { t } = useTranslation()
	const { data, isLoading } = useProfileData(profile.id)
	const { rangeKey, custom, setRange, matches, history } = useRangeFilter(data)

	if (isLoading) {
		return (
			<div className="flex min-h-[40dvh] items-center justify-center text-text-muted">
				<Spinner size={26} />
			</div>
		)
	}

	const s = summarize(matches)
	const awards = data?.awards
	const hasMatches = s.matches > 0
	const hasAny = (data?.matches.length ?? 0) > 0
	const recent = matches.slice(0, 10)
	const pieData = [
		{ name: t('profile.wins'), value: s.wins, color: WIN },
		{ name: t('profile.losses'), value: s.losses, color: LOSS },
	]
	const ratios = [
		{ label: t('profile.sets'), won: s.setsWon, lost: s.setsLost },
		{ label: t('profile.games'), won: s.gamesWon, lost: s.gamesLost },
		{ label: t('profile.tiebreaks'), won: s.tiebreaksWon, lost: s.tiebreaksLost },
		{ label: t('profile.deciders'), won: s.decidersWon, lost: s.decidersLost },
		{ label: t('adminT.singles'), won: s.singles.wins, lost: s.singles.losses },
		{ label: t('adminT.doubles'), won: s.doubles.wins, lost: s.doubles.losses },
	]

	return (
		<div className="flex flex-col gap-4">
			{/* title row with the period picker at the right */}
			<div className="flex items-center justify-between gap-3">
				<h3 className="text-base font-semibold">{t('profile.stats')}</h3>
				<RangePicker value={rangeKey} custom={custom} onChange={setRange} />
			</div>

			<div className="grid gap-4 xl:grid-cols-[1fr_260px]">
				<div className="flex min-w-0 flex-col gap-4">
					<div className="grid grid-cols-2 gap-3 md:grid-cols-4">
						<StatTile label={t('profile.matchesPlayed')} value={String(s.matches)} />
						<StatTile label={t('profile.wins')} value={String(s.wins)} accent={WIN} />
						<StatTile label={t('profile.losses')} value={String(s.losses)} accent={LOSS} />
						<StatTile label={t('profile.winRate')} value={hasMatches ? `${s.winRate}%` : '—'} />
					</div>

					{!hasMatches && (
						<Card className="flex flex-col items-center gap-2 p-8 text-center">
							<span className="text-3xl" aria-hidden>
								🎾
							</span>
							<span className="text-sm font-medium text-text">
								{hasAny ? t('profile.noMatchesInRange') : t('profile.noMatchesTitle')}
							</span>
							{!hasAny && (
								<span className="text-sm text-text-muted">{t('profile.noMatchesHint')}</span>
							)}
						</Card>
					)}

					{hasMatches && (
						<>
							<div className="grid gap-4 lg:grid-cols-[1fr_240px]">
								{/* form + streaks + ratio bars */}
								<Card className="flex flex-col gap-4">
									<CardTitle
										title={t('profile.form')}
										to={`${basePath}/matches`}
										all={t('profile.all')}
									/>
									<div className="flex flex-wrap items-center justify-between gap-3">
										<div className="flex flex-wrap gap-1.5">
											{recent.map((m) => (
												<span
													key={m.match_id}
													title={`${m.opponent_first_name ?? ''} ${m.opponent_last_name ?? ''} · ${m.score ?? ''} · ${m.tournament_title ?? ''}`}
													className="flex size-8 items-center justify-center rounded-full text-xs font-bold text-white"
													style={{ background: m.won ? WIN : LOSS }}
												>
													{m.won ? 'В' : 'П'}
												</span>
											))}
										</div>
										<div className="flex gap-2">
											<span className="flex flex-col rounded-(--radius-md) bg-surface-2 px-3 py-1.5">
												<span className="text-[11px] text-text-muted">{t('profile.streak')}</span>
												<span
													className="text-sm font-semibold"
													style={{
														color:
															s.currentStreak > 0 ? WIN : s.currentStreak < 0 ? LOSS : undefined,
													}}
												>
													{s.currentStreak > 0
														? `▲ ${s.currentStreak}`
														: s.currentStreak < 0
															? `▼ ${-s.currentStreak}`
															: '—'}
												</span>
											</span>
											<span className="flex flex-col rounded-(--radius-md) bg-surface-2 px-3 py-1.5">
												<span className="text-[11px] text-text-muted">
													{t('profile.bestStreak')}
												</span>
												<span className="text-sm font-semibold">▲ {s.bestWinStreak}</span>
											</span>
										</div>
									</div>

									<div className="flex flex-col gap-2.5 border-t border-border pt-4">
										{ratios.map((r) => (
											<RatioRow key={r.label} {...r} />
										))}
									</div>

									<div className="flex flex-wrap gap-x-6 gap-y-1 border-t border-border pt-3 text-sm">
										<span className="text-text-muted">
											{t('profile.tournaments')} <b className="text-text">{s.tournaments}</b>
										</span>
										<span className="text-text-muted">
											{t('profile.comebacks')} <b className="text-text">{s.comebacks}</b>
										</span>
										<span className="text-text-muted">
											{t('profile.straightSets')} <b className="text-text">{s.straightSetWins}</b>
										</span>
									</div>
								</Card>

								{/* W/L donut */}
								<Card className="flex flex-col gap-2">
									<span className="text-sm font-medium">{t('profile.wlBalance')}</span>
									<div className="relative h-40">
										<ResponsiveContainer width="100%" height="100%">
											<PieChart>
												<Pie
													data={pieData}
													dataKey="value"
													innerRadius="64%"
													outerRadius="88%"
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
											<span className="text-xl font-bold text-text">{s.winRate}%</span>
										</div>
									</div>
									<ChartLegend />
								</Card>
							</div>

							<div className="grid gap-4 lg:grid-cols-2">
								<Card className="flex flex-col gap-3">
									<span className="text-sm font-medium">{t('profile.byLevel')}</span>
									<div className="h-48">
										<ResponsiveContainer width="100%" height="100%">
											<BarChart data={byLevel(matches)} barGap={2}>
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
								<Card className="flex flex-col gap-3">
									<span className="text-sm font-medium">{t('profile.monthly')}</span>
									<div className="h-48">
										<ResponsiveContainer width="100%" height="100%">
											<BarChart data={byMonth(matches, MONTH_LABELS)}>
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
							</div>

							<div className="grid gap-4 lg:grid-cols-2">
								<Card className="flex flex-col gap-2">
									<CardTitle
										title={t('profile.rivals')}
										to={`${basePath}/rivals`}
										all={t('profile.all')}
									/>
									<ul className="flex flex-col divide-y divide-border">
										{rivals(matches, 5).map((r) => (
											<li key={r.opponent_id} className="flex items-center gap-3 py-2 text-sm">
												<Link
													to={`/players/${r.opponent_id}`}
													className="min-w-0 flex-1 truncate hover:underline"
												>
													{r.name}
												</Link>
												<span className="font-mono text-sm">
													<b style={{ color: WIN }}>{r.wins}</b>–
													<b style={{ color: LOSS }}>{r.losses}</b>
												</span>
											</li>
										))}
									</ul>
								</Card>
								<Card className="flex flex-col gap-2">
									<CardTitle
										title={t('profile.history')}
										to={`${basePath}/awards`}
										all={t('profile.all')}
									/>
									{history.length === 0 ? (
										<span className="text-sm text-text-muted">
											{t('profile.noTournamentsInRange')}
										</span>
									) : (
										<ul className="flex flex-col divide-y divide-border">
											{history.slice(0, 5).map((h) => (
												<li key={h.tournament_id} className="flex items-center gap-3 py-2 text-sm">
													<span className="w-6 text-center" aria-hidden>
														{placeIcon(h.final_place, h.tournaments?.prize_places ?? 3) ?? '·'}
													</span>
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
									)}
								</Card>
							</div>
						</>
					)}
				</div>

				<TrophyShelf
					gold={awards?.gold ?? 0}
					silver={awards?.silver ?? 0}
					bronze={awards?.bronze ?? 0}
					prizes={awards?.other_prizes ?? 0}
					to={`${basePath}/awards`}
				/>
			</div>
		</div>
	)
}
