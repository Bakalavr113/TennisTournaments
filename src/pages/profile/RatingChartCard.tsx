import { useQuery } from '@tanstack/react-query'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import {
	CartesianGrid,
	Line,
	LineChart,
	ResponsiveContainer,
	Tooltip,
	XAxis,
	YAxis,
} from 'recharts'
import { RatingScaleHint } from '../../components/RatingScaleHint'
import { Card, RangePicker } from '../../components/ui'
import { type DateRange, inRange, type RangeKey, rangeFor } from '../../lib/analytics'
import { supabase } from '../../lib/supabase'

const axisTick = { fontSize: 11, fill: 'var(--color-text-muted)' }
const tooltipStyle = {
	background: 'var(--color-surface)',
	border: '1px solid var(--color-border)',
	borderRadius: 8,
	fontSize: 12,
}

/** Динаміка рейтингу (rating_history): одна точка на перерахунок, лінії singles/doubles. */
export function RatingChartCard({ userId }: { userId: string }) {
	const { t } = useTranslation()
	const { data } = useQuery({
		queryKey: ['rating-history', userId],
		queryFn: async () => {
			const { data, error } = await supabase
				.from('rating_history')
				.select('discipline, rating_after, created_at')
				.eq('user_id', userId)
				.order('created_at')
				.limit(200)
			if (error) throw error
			return data ?? []
		},
	})
	const [rangeKey, setRangeKey] = useState<RangeKey>('year')
	const [custom, setCustom] = useState<DateRange>({ from: null, to: null })
	const range = useMemo(() => rangeFor(rangeKey, new Date(), custom), [rangeKey, custom])
	const rows = (data ?? []).filter((r) => inRange(r.created_at, range))
	if ((data ?? []).length < 2) return null

	// one chart row per timestamp; carry the last known value of the other line forward
	const points: { name: string; singles?: number; doubles?: number }[] = []
	let s: number | undefined
	let d: number | undefined
	for (const r of rows) {
		if (r.discipline === 'singles') s = r.rating_after
		else d = r.rating_after
		points.push({
			name: new Date(r.created_at).toLocaleDateString('uk-UA', { day: 'numeric', month: 'short' }),
			singles: s,
			doubles: d,
		})
	}

	return (
		<Card className="flex flex-col gap-2 p-5">
			<div className="flex flex-wrap items-center justify-between gap-2">
				<span className="flex items-center gap-2 text-sm font-medium">
					{t('rating.chart')}
					<RatingScaleHint />
					<Link
						to="/faq#rating"
						className="text-xs font-normal text-text-muted underline-offset-2 hover:text-primary hover:underline"
					>
						{t('rating.how')}
					</Link>
				</span>
				<RangePicker
					value={rangeKey}
					custom={custom}
					onChange={(key, c) => {
						setRangeKey(key)
						setCustom(c)
					}}
				/>
			</div>
			<div className="h-44">
				<ResponsiveContainer width="100%" height="100%">
					<LineChart data={points}>
						<CartesianGrid vertical={false} stroke="var(--color-border)" strokeOpacity={0.5} />
						<XAxis
							dataKey="name"
							tickLine={false}
							axisLine={false}
							tick={axisTick}
							minTickGap={24}
						/>
						<YAxis domain={[1, 7]} width={28} tickLine={false} axisLine={false} tick={axisTick} />
						<Tooltip contentStyle={tooltipStyle} />
						<Line
							type="monotone"
							dataKey="singles"
							name={t('settings.singles')}
							stroke="var(--chart-win)"
							strokeWidth={2}
							dot={false}
							connectNulls
						/>
						<Line
							type="monotone"
							dataKey="doubles"
							name={t('settings.doubles')}
							stroke="var(--chart-loss)"
							strokeWidth={2}
							dot={false}
							connectNulls
						/>
					</LineChart>
				</ResponsiveContainer>
			</div>
		</Card>
	)
}
