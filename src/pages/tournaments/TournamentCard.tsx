import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { Badge, CalendarPlusIcon, Card, LocationIcon, UsersIcon } from '../../components/ui'
import { type Tournament, TournamentAdminMenu } from './TournamentAdminMenu'

/** i18n key for a tournament format chip */
export function formatLabelKey(format: Tournament['format']) {
	switch (format) {
		case 'single_elim':
			return 'adminT.formatSingleElim'
		case 'elim_consolation':
			return 'adminT.format_elim_consolation'
		case 'groups_knockout':
			return 'adminT.format_groups_knockout'
		default:
			return 'adminT.format_other'
	}
}

export const statusTone = {
	draft: 'neutral',
	registration: 'primary',
	active: 'accent',
	finished: 'neutral',
	cancelled: 'danger',
} as const

export function TournamentCard({
	tournament,
	participants,
}: {
	tournament: Tournament
	/** main (non-reserve) participants count */
	participants?: number
}) {
	const { t } = useTranslation()
	return (
		<Card className="relative p-0 transition-colors hover:border-primary/40">
			{/* whole card is the link; the admin menu sits above it */}
			<Link
				to={`/tournaments/${tournament.id}`}
				aria-label={tournament.title}
				className="absolute inset-0 z-0 rounded-(--radius-lg)"
			/>
			<div className="pointer-events-none relative z-10 flex items-start gap-2 p-5">
				<div className="flex min-w-0 flex-1 flex-col gap-2">
					<div className="flex flex-wrap items-center gap-2">
						<h3 className="text-base font-semibold text-text">{tournament.title}</h3>
						<Badge tone={statusTone[tournament.status]}>
							{t(`tournament.status.${tournament.status}`)}
						</Badge>
						<Badge tone="neutral">
							{tournament.discipline === 'singles' ? t('adminT.singles') : t('adminT.doubles')}
						</Badge>
						<Badge tone="neutral">{t(formatLabelKey(tournament.format))}</Badge>
						{participants !== undefined && (
							<Badge
								tone={
									tournament.max_participants && participants >= tournament.max_participants
										? 'accent'
										: 'primary'
								}
							>
								<UsersIcon size={12} />
								{participants}
								{tournament.max_participants ? ` / ${tournament.max_participants}` : ''}
							</Badge>
						)}
					</div>
					<div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-text-muted">
						<span className="flex items-center gap-1">
							<CalendarPlusIcon size={13} />
							{tournament.starts_at
								? new Date(tournament.starts_at).toLocaleString('uk-UA', {
										dateStyle: 'medium',
										timeStyle: 'short',
									})
								: t('tournament.multiDay')}
						</span>
						{tournament.location && (
							<span className="flex items-center gap-1">
								<LocationIcon size={13} />
								{tournament.location}
							</span>
						)}
						{(tournament.level_min || tournament.level_max) && (
							<span>
								{t('filters.level')}: {tournament.level_min ?? 1}–{tournament.level_max ?? 7}
							</span>
						)}
					</div>
					{tournament.description && (
						<p className="line-clamp-2 text-sm text-text-muted">{tournament.description}</p>
					)}
				</div>
				<div className="pointer-events-auto">
					<TournamentAdminMenu tournament={tournament} />
				</div>
			</div>
		</Card>
	)
}
