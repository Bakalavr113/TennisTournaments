import { useTranslation } from 'react-i18next'
import { Badge, Button, ClockIcon } from '../../components/ui'
import type { MatchRow } from '../../lib/bracket'
import type { NameMap } from './Bracket'
import type { ProposalMap } from './matchState'
import { sideLabel } from './sideLabel'

/**
 * Timeline of a tournament: matches with a time, grouped by day (then time, then court),
 * plus — for admins — the open matches still waiting for a slot. Multi-day: deadlines instead of slots.
 */
export function ScheduleView({
	matches,
	names,
	myId,
	isAdmin,
	onSchedule,
	onResult,
	proposals,
	deadlines,
}: {
	matches: MatchRow[]
	names: NameMap
	myId?: string
	isAdmin: boolean
	onSchedule?: (m: MatchRow) => void
	onResult?: (m: MatchRow) => void
	proposals: ProposalMap
	/** multi-day mode: show deadlines instead of time slots */
	deadlines: boolean
}) {
	const { t } = useTranslation()
	const playable = matches.filter(
		(m) => m.side1_id && m.side2_id && (m.status === 'scheduled' || m.status === 'pending'),
	)
	const keyOf = (m: MatchRow) => (deadlines ? m.deadline_at : m.scheduled_at)
	const withTime = playable
		.filter((m) => keyOf(m))
		.sort(
			(a, b) =>
				(keyOf(a) as string).localeCompare(keyOf(b) as string) || (a.court ?? 0) - (b.court ?? 0),
		)
	const withoutTime = playable.filter((m) => !keyOf(m))
	const days = Array.from(new Set(withTime.map((m) => new Date(keyOf(m) as string).toDateString())))
	const now = Date.now()

	const fmtDay = (d: string) =>
		new Date(d).toLocaleDateString('uk-UA', { weekday: 'long', day: 'numeric', month: 'long' })
	const fmtTime = (iso: string) =>
		new Date(iso).toLocaleTimeString('uk-UA', { hour: '2-digit', minute: '2-digit' })

	const row = (m: MatchRow) => {
		const mine = !!myId && (m.side1_id === myId || m.side2_id === myId)
		const pending = proposals[m.id]?.status === 'pending'
		const overdue = deadlines && !!m.deadline_at && new Date(m.deadline_at).getTime() < now
		const clickable = m.status === 'scheduled' && !!onResult
		return (
			<li
				key={m.id}
				className={`flex flex-wrap items-center gap-x-3 gap-y-1 rounded-(--radius-md) border px-3 py-2 text-sm ${
					mine ? 'border-primary/40 bg-primary/5' : 'border-border/60'
				}`}
			>
				<span className="w-14 shrink-0 font-mono text-xs text-text-muted tabular-nums">
					{keyOf(m) ? (deadlines ? t('schedule.until') : fmtTime(keyOf(m) as string)) : '—'}
				</span>
				{!deadlines && m.court && <Badge tone="neutral">{t('groups.court', { n: m.court })}</Badge>}
				<span className="min-w-0 flex-1 truncate">
					{sideLabel(m, 1, names, t, '—', matches)}
					<span className="text-text-muted"> vs </span>
					{sideLabel(m, 2, names, t, '—', matches)}
				</span>
				{m.stage === 'lower' && (
					<span className="text-xs text-text-muted">
						{m.placement_from ? t('bracket.forPlace', { n: m.placement_from }) : t('groups.lower')}
					</span>
				)}
				{pending && <Badge tone="accent">{t('result.pending')}</Badge>}
				{overdue && <Badge tone="danger">{t('schedule.overdue')}</Badge>}
				{m.status === 'pending' && <Badge tone="neutral">{t('bracket.tbd')}</Badge>}
				{isAdmin && onSchedule && !deadlines && (
					<Button
						size="sm"
						variant="ghost"
						icon={<ClockIcon size={14} />}
						onClick={() => onSchedule(m)}
					>
						{keyOf(m) ? t('schedule.change') : t('schedule.set')}
					</Button>
				)}
				{clickable && (isAdmin || mine) && (
					<Button size="sm" variant="secondary" onClick={() => onResult?.(m)}>
						{t('groups.enterResult')}
					</Button>
				)}
			</li>
		)
	}

	if (playable.length === 0) return <p className="text-sm text-text-muted">{t('schedule.empty')}</p>

	return (
		<div className="flex flex-col gap-5">
			{days.map((d) => (
				<div key={d} className="flex flex-col gap-2">
					<h4 className="text-xs font-semibold uppercase tracking-wider text-text-muted">
						{deadlines ? t('schedule.deadlineDay', { day: fmtDay(d) }) : fmtDay(d)}
					</h4>
					<ul className="flex flex-col gap-1.5">
						{withTime.filter((m) => new Date(keyOf(m) as string).toDateString() === d).map(row)}
					</ul>
				</div>
			))}
			{withoutTime.length > 0 && (isAdmin || deadlines) && (
				<div className="flex flex-col gap-2">
					<h4 className="text-xs font-semibold uppercase tracking-wider text-text-muted">
						{deadlines ? t('schedule.noDeadline') : t('schedule.unscheduled')}
					</h4>
					<ul className="flex flex-col gap-1.5">{withoutTime.map(row)}</ul>
				</div>
			)}
		</div>
	)
}
