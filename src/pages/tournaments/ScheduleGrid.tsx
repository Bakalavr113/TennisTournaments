import { useTranslation } from 'react-i18next'
import { Badge } from '../../components/ui'
import type { MatchRow } from '../../lib/bracket'
import { roundLabelKey } from '../../lib/bracket'
import { stageLabelOf } from '../../lib/matchLabel'
import type { NameMap } from './Bracket'
import { sideLabel } from './sideLabel'

/**
 * The timetable as it hangs on the wall: a row per start time, a column per court. Answers
 * «who is on which court next» at a glance — the list view answers «when do I play».
 */
export function ScheduleGrid({
	matches,
	names,
	myId,
	now = Date.now(),
}: {
	matches: MatchRow[]
	names: NameMap
	myId?: string
	/** injected in tests so the «playing now» row is deterministic */
	now?: number
}) {
	const { t } = useTranslation()
	const labels = {
		groupWord: t('pdf.group'),
		upper: t('groups.upper'),
		lower: t('groups.lower'),
		placement: (n: number) => t('bracket.forPlace', { n }),
		roundLabel: (round: number, total: number) => {
			const key = roundLabelKey(2 ** (total - round))
			return key === 'of' ? t('bracket.roundOf', { n: 2 ** (total - round) }) : t(`bracket.${key}`)
		},
	}

	const timed = matches
		.filter((m) => m.scheduled_at && m.side1_id && m.side2_id)
		.sort(
			(a, b) =>
				(a.scheduled_at as string).localeCompare(b.scheduled_at as string) ||
				(a.court ?? 0) - (b.court ?? 0),
		)
	const waiting = matches.filter(
		(m) => m.status === 'pending' && !(m.side1_id && m.side2_id) && m.scheduled_at,
	)

	if (timed.length === 0 && waiting.length === 0) {
		return <p className="py-6 text-center text-sm text-text-muted">{t('schedule.empty')}</p>
	}

	const courts = Array.from(new Set(timed.map((m) => m.court ?? 1))).sort((a, b) => a - b)
	const slots = Array.from(new Set(timed.map((m) => m.scheduled_at as string))).sort()
	const fmtTime = (iso: string) =>
		new Date(iso).toLocaleTimeString('uk-UA', { hour: '2-digit', minute: '2-digit' })
	const sameDay = new Set(slots.map((s) => new Date(s).toDateString())).size <= 1
	const fmtDay = (iso: string) =>
		new Date(iso).toLocaleDateString('uk-UA', { day: 'numeric', month: 'short' })

	// the slot in play: the last one that has already started
	const current = slots.filter((s) => Date.parse(s) <= now).pop()

	const cell = (match: MatchRow | undefined) => {
		if (!match) return <span className="text-text-muted/50">—</span>
		const mine = !!myId && (match.side1_id === myId || match.side2_id === myId)
		const done = match.status === 'finished' || match.status === 'walkover'
		return (
			<div className={`flex flex-col gap-0.5 ${done ? 'opacity-60' : ''}`}>
				<span className="text-[10px] text-text-muted">{stageLabelOf(match, matches, labels)}</span>
				<span className={`text-xs leading-tight ${mine ? 'font-semibold text-primary' : ''}`}>
					{names[match.side1_id ?? '']?.name ?? '—'}
					<span className="text-text-muted"> — </span>
					{names[match.side2_id ?? '']?.name ?? '—'}
				</span>
				{done && match.score && (
					<span className="font-mono text-[10px] text-text-muted tabular-nums">{match.score}</span>
				)}
			</div>
		)
	}

	return (
		<div className="flex flex-col gap-3">
			<div className="-mx-1 overflow-x-auto px-1">
				<table className="w-full min-w-[20rem] border-separate border-spacing-1">
					<thead>
						<tr>
							<th className="w-12 text-left text-[10px] font-medium text-text-muted">
								{t('pdf.timeCol')}
							</th>
							{courts.map((c) => (
								<th
									key={c}
									className="text-left text-[10px] font-medium text-text-muted"
									style={{ width: `${90 / courts.length}%` }}
								>
									{t('groups.court', { n: c })}
								</th>
							))}
						</tr>
					</thead>
					<tbody>
						{slots.map((slot) => (
							<tr key={slot}>
								<td
									className={`align-top font-mono text-xs tabular-nums ${
										slot === current ? 'font-bold text-primary' : 'text-text-muted'
									}`}
								>
									{fmtTime(slot)}
									{!sameDay && (
										<span className="block text-[10px] text-text-muted">{fmtDay(slot)}</span>
									)}
								</td>
								{courts.map((c) => (
									<td
										key={c}
										className={`rounded-(--radius-md) border px-2 py-1.5 align-top ${
											slot === current ? 'border-primary/40 bg-primary/5' : 'border-border/60'
										}`}
									>
										{cell(timed.find((m) => m.scheduled_at === slot && (m.court ?? 1) === c))}
									</td>
								))}
							</tr>
						))}
					</tbody>
				</table>
			</div>

			{waiting.length > 0 && (
				<div className="flex flex-col gap-1 border-t border-border/60 pt-2">
					<span className="text-[10px] font-medium text-text-muted">{t('schedule.awaiting')}</span>
					{waiting.map((m) => (
						<div key={m.id} className="flex items-center gap-2 text-xs">
							<Badge tone="neutral">
								{m.scheduled_at ? fmtTime(m.scheduled_at) : '—'}
								{m.court ? ` · ${t('groups.court', { n: m.court })}` : ''}
							</Badge>
							<span className="text-text-muted">{stageLabelOf(m, matches, labels)}</span>
							<span className="min-w-0 truncate">
								{sideLabel(m, 1, names, t, t('bracket.tbd'))}
								<span className="text-text-muted"> — </span>
								{sideLabel(m, 2, names, t, t('bracket.tbd'))}
							</span>
						</div>
					))}
				</div>
			)}
		</div>
	)
}
