import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { Badge, BorderLoader, Button, Card, ClockIcon, LocationIcon } from '../../components/ui'
import type { MatchRow } from '../../lib/bracket'
import { fmtDuration } from './friendlyData'
import { SlotAvatar } from './PlayerSlots'

export type BoardHost = { user_id: string; name: string; avatar: string | null }

/** Кружечки слотів: заповнені суцільні, вільні — пунктирні. */
function SlotDots({ filled, total }: { filled: number; total: number }) {
	return (
		<span className="flex items-center gap-1" aria-hidden>
			{Array.from({ length: total }, (_, i) => (
				<span
					// biome-ignore lint/suspicious/noArrayIndexKey: positional dots
					key={i}
					className={`size-2 rounded-full ${
						i < filled ? 'bg-primary' : 'border border-dashed border-text-muted/70'
					}`}
				/>
			))}
		</span>
	)
}

/** Картка матчу на дошці: хост, склад, умови, дія. */
export function BoardCard({
	match,
	host,
	partners,
	opponents,
	slots,
	mine,
	requested,
	gated,
	canAct,
	joining,
	onJoin,
}: {
	match: MatchRow
	host?: BoardHost
	partners: string[]
	opponents: string[]
	slots: { capacity: number; mine: number; theirs: number }
	mine: boolean
	requested: boolean
	gated: boolean
	canAct: boolean
	joining: boolean
	onJoin: () => void
}) {
	const { t } = useTranslation()
	const time = match.scheduled_at
		? new Date(match.scheduled_at).toLocaleTimeString('uk-UA', {
				hour: '2-digit',
				minute: '2-digit',
			})
		: null
	const isDoubles = slots.capacity === 2
	const chips = [
		match.location
			? {
					icon: <LocationIcon size={12} />,
					text: [match.location.replace(/^Ужгород,\s*/, ''), match.court ? `#${match.court}` : null]
						.filter(Boolean)
						.join(' '),
				}
			: null,
		match.duration_minutes
			? { icon: <ClockIcon size={12} />, text: fmtDuration(match.duration_minutes) }
			: null,
	].filter(Boolean) as { icon: React.ReactNode; text: string }[]

	return (
		<BorderLoader loading={joining}>
			<Card className="relative flex flex-col gap-3 p-4 transition-colors hover:border-primary/40">
				<Link
					to={`/friendly/${match.id}`}
					aria-label={t('friendly.openDetails')}
					className="absolute inset-0 z-0 rounded-(--radius-lg)"
				/>
				{/* час великим — дошка читається як розклад */}
				<div className="pointer-events-none relative z-10 flex items-start gap-3">
					<span className="flex w-14 shrink-0 flex-col items-center rounded-(--radius-md) bg-surface-2 px-1 py-1.5">
						<span className="font-mono text-sm font-semibold tabular-nums">{time ?? '···'}</span>
						<span className="text-[10px] uppercase text-text-muted">
							{t(isDoubles ? 'friendly.doublesShort' : 'friendly.singlesShort')}
						</span>
					</span>
					<span className="flex min-w-0 flex-1 flex-col gap-1">
						<span className="flex min-w-0 items-center gap-2">
							<SlotAvatar player={host ?? null} size={32} />
							<span className="min-w-0 flex-1 truncate text-sm font-semibold">
								{host?.name ?? '—'}
							</span>
							<SlotDots filled={slots.mine + slots.theirs} total={slots.capacity * 2} />
						</span>
						{(partners.length > 0 || opponents.length > 0) && (
							<span className="truncate text-xs text-text-muted">
								{[...partners, ...opponents].join(' · ')}
							</span>
						)}
					</span>
				</div>

				<div className="pointer-events-none relative z-10 flex flex-wrap items-center gap-1.5">
					{chips.map((c) => (
						<span
							key={c.text}
							className="inline-flex items-center gap-1 rounded-full bg-surface-2 px-2 py-0.5 text-[11px] text-text-muted"
						>
							{c.icon}
							{c.text}
						</span>
					))}
					{(match.level_min !== null || match.level_max !== null) && (
						<Badge tone="neutral">
							{t('friendly.levelBadge', {
								range: `${match.level_min ?? 1}–${match.level_max ?? 7}`,
							})}
						</Badge>
					)}
					{!match.rated && <Badge tone="neutral">{t('friendly.unrated')}</Badge>}
				</div>

				{match.note && (
					<p className="pointer-events-none relative z-10 line-clamp-2 text-xs text-text-muted italic">
						{match.note}
					</p>
				)}

				<div className="relative z-10 flex items-center justify-end gap-2">
					{mine ? (
						<Badge tone="primary">{t('friendly.yourSeek')}</Badge>
					) : requested ? (
						<Badge tone="accent">{t('friendly.joinRequested')}</Badge>
					) : gated ? (
						<span className="text-xs text-text-muted">{t('friendly.levelBlocked')}</span>
					) : canAct ? (
						<Button size="sm" variant="secondary" loading={joining} onClick={onJoin}>
							{t('friendly.askJoin')}
						</Button>
					) : null}
				</div>
			</Card>
		</BorderLoader>
	)
}
