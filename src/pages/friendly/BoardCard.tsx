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
					className={`size-1.5 rounded-full ${
						i < filled ? 'bg-primary' : 'border border-dashed border-text-muted/70'
					}`}
				/>
			))}
		</span>
	)
}

function Chip({ icon, children }: { icon?: React.ReactNode; children: React.ReactNode }) {
	return (
		<span className="inline-flex items-center gap-1 rounded-full bg-surface-2 px-2 py-0.5 text-[11px] whitespace-nowrap text-text-muted">
			{icon}
			{children}
		</span>
	)
}

/** Компактний рядок матчу: час · склад і умови · дія. */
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
	const at = match.scheduled_at ? new Date(match.scheduled_at) : null
	const time = at ? at.toLocaleTimeString('uk-UA', { hour: '2-digit', minute: '2-digit' }) : null
	const weekday = at ? at.toLocaleDateString('uk-UA', { weekday: 'short' }) : null
	const isDoubles = slots.capacity === 2
	const roster = [...partners, ...opponents]

	const action = mine ? (
		<Badge tone="primary">{t('friendly.yourSeek')}</Badge>
	) : requested ? (
		<Badge tone="accent">{t('friendly.joinRequested')}</Badge>
	) : gated ? (
		<span className="max-w-24 text-[11px] leading-tight text-text-muted">
			{t('friendly.levelBlockedShort')}
		</span>
	) : canAct ? (
		<Button size="sm" loading={joining} onClick={onJoin}>
			<span className="sm:hidden">{t('friendly.askJoinShort')}</span>
			<span className="hidden sm:inline">{t('friendly.askJoin')}</span>
		</Button>
	) : null

	return (
		<BorderLoader loading={joining}>
			<Card className="relative flex items-start gap-3 p-3 transition-colors hover:border-primary/40">
				<Link
					to={`/friendly/${match.id}`}
					aria-label={t('friendly.openDetails')}
					className="absolute inset-0 z-0 rounded-(--radius-lg)"
				/>

				{/* склад і умови */}
				<span className="pointer-events-none relative z-10 flex min-w-0 flex-1 flex-col gap-1.5">
					<span className="flex min-w-0 items-center gap-2">
						<SlotAvatar player={host ?? null} size={32} />
						<span className="min-w-0 truncate text-sm font-semibold">
							{host?.name ?? '—'}
							{roster.length > 0 && (
								<span className="font-normal text-text-muted"> · {roster.join(' · ')}</span>
							)}
						</span>
						<span
							className="shrink-0"
							title={t('friendly.slotsTitle', {
								free: slots.capacity * 2 - slots.mine - slots.theirs,
							})}
						>
							<SlotDots filled={slots.mine + slots.theirs} total={slots.capacity * 2} />
						</span>
					</span>
					<span className="flex flex-wrap items-center gap-1.5">
						<Chip>{t(isDoubles ? 'adminT.doubles' : 'adminT.singles')}</Chip>
						{match.location && (
							<Chip icon={<LocationIcon size={11} />}>
								{[
									match.location.replace(/^Ужгород,\s*/, ''),
									match.court ? `#${match.court}` : null,
								]
									.filter(Boolean)
									.join(' ')}
							</Chip>
						)}
						{match.duration_minutes && (
							<Chip icon={<ClockIcon size={11} />}>{fmtDuration(match.duration_minutes)}</Chip>
						)}
						{(match.level_min !== null || match.level_max !== null) && (
							<Chip>
								{t('friendly.levelBadge', {
									range: `${match.level_min ?? 1}–${match.level_max ?? 7}`,
								})}
							</Chip>
						)}
						{!match.rated && <Chip>{t('friendly.unrated')}</Chip>}
					</span>
					{match.note && (
						<span className="truncate text-xs text-text-muted italic">{match.note}</span>
					)}
				</span>

				{/* час, під ним — дія */}
				<span className="relative z-10 flex shrink-0 flex-col items-stretch gap-2 text-center">
					<span className="pointer-events-none flex flex-col items-center rounded-(--radius-md) bg-surface-2 px-2.5 py-1.5">
						<span className="font-mono text-sm font-semibold tabular-nums">{time ?? '···'}</span>
						<span className="text-[10px] uppercase text-text-muted">
							{weekday ?? t('friendly.anytime')}
						</span>
					</span>
					{action}
				</span>
			</Card>
		</BorderLoader>
	)
}
