import { useTranslation } from 'react-i18next'
import { Badge, Card, ClockIcon, UserIcon } from '../../components/ui'
import type { MatchRow } from '../../lib/bracket'
import { groupStandings } from '../../lib/groups'
import type { NameMap } from './Bracket'
import type { ProposalMap } from './matchState'

type Player = { id: string; group_no: number | null }

export function GroupsView({
	players,
	matches,
	names,
	myId,
	onMatchClick,
	onSchedule,
	proposals = {},
}: {
	players: Player[]
	matches: MatchRow[]
	names: NameMap
	myId?: string
	onMatchClick?: (match: MatchRow) => void
	/** admin: set time / court for a single group match */
	onSchedule?: (match: MatchRow) => void
	proposals?: ProposalMap
}) {
	const { t } = useTranslation()
	const groupNos = Array.from(
		new Set(players.map((p) => p.group_no).filter((g): g is number => g !== null && g > 0)),
	).sort((a, b) => a - b)
	const byes = players.filter((p) => p.group_no === 0)

	const time = (iso: string | null) =>
		iso
			? `~${new Date(iso).toLocaleTimeString('uk-UA', { hour: '2-digit', minute: '2-digit' })}`
			: ''

	return (
		<div className="flex flex-col gap-4">
			{byes.length > 0 && (
				<Card className="flex flex-wrap items-center gap-2 p-4 text-sm">
					<span className="font-medium">{t('groups.byes')}:</span>
					{byes.map((p) => (
						<Badge key={p.id} tone="accent">
							{names[p.id]?.name ?? '—'}
						</Badge>
					))}
				</Card>
			)}

			<p className="text-xs text-text-muted">{t('groups.tiebreakHint')}</p>
			<div className="grid gap-5 lg:grid-cols-2">
				{groupNos.map((g) => {
					const ids = players.filter((p) => p.group_no === g).map((p) => p.id)
					const groupMatches = matches
						.filter((m) => m.stage === 'group' && m.group_no === g)
						.sort((a, b) => a.round - b.round || a.position - b.position)
					const standings = groupStandings(ids, groupMatches)
					const complete = groupMatches.length > 0 && groupMatches.every((m) => m.winner_side_id)
					return (
						<Card key={g} className="flex min-w-0 flex-col gap-4 p-5">
							<div className="flex items-center gap-2">
								<h3 className="text-sm font-semibold">{t('groups.group', { n: g })}</h3>
								{complete && <Badge tone="primary">{t('groups.complete')}</Badge>}
							</div>

							{/* standings */}
							<table className="w-full table-fixed text-sm [&_td]:truncate">
								<colgroup>
									<col />
									<col className="w-7 sm:w-10" />
									<col className="w-7 sm:w-10" />
									<col className="w-7 sm:w-10" />
									<col className="w-12 sm:w-16" />
								</colgroup>
								<thead>
									<tr className="text-[11px] uppercase tracking-wider text-text-muted">
										<th className="pb-2 text-left font-medium">{t('groups.player')}</th>
										<th className="pb-2 text-center font-medium">{t('groups.p')}</th>
										<th className="pb-2 text-center font-medium">{t('groups.w')}</th>
										<th className="pb-2 text-center font-medium">{t('groups.l')}</th>
										<th className="pb-2 text-center font-medium">{t('groups.sets')}</th>
									</tr>
								</thead>
								<tbody>
									{standings.map((row, index) => {
										const advancing = complete && index < 2
										return (
											<tr
												key={row.id}
												className={`border-t border-border ${row.id === myId ? 'bg-primary/10' : ''}`}
											>
												<td className="py-2.5 pr-2">
													<div className="flex min-w-0 items-center gap-2 sm:gap-2.5">
														<span className="w-4 shrink-0 text-xs text-text-muted">
															{index + 1}
														</span>
														{names[row.id]?.avatar ? (
															<img
																src={names[row.id]?.avatar ?? ''}
																alt=""
																className="hidden size-6 shrink-0 rounded-full object-cover sm:block"
															/>
														) : (
															<span className="hidden size-6 shrink-0 items-center justify-center rounded-full bg-surface-2 text-text-muted sm:flex">
																<UserIcon size={12} />
															</span>
														)}
														<span className={`truncate ${advancing ? 'font-semibold' : ''}`}>
															{names[row.id]?.name ?? '—'}
														</span>
														{advancing && (
															<span className="text-primary" title={t('groups.advances')}>
																↑
															</span>
														)}
													</div>
												</td>
												<td className="py-2.5 text-center tabular-nums">{row.played}</td>
												<td className="py-2.5 text-center font-semibold tabular-nums">
													{row.wins}
												</td>
												<td className="py-2.5 text-center tabular-nums">{row.losses}</td>
												<td className="py-2.5 text-center tabular-nums text-text-muted">
													{row.setsWon}:{row.setsLost}
												</td>
											</tr>
										)
									})}
								</tbody>
							</table>

							{/* matches */}
							<ul className="flex flex-col gap-1.5 border-t border-border pt-3">
								{groupMatches.map((m, index) => {
									const clickable = !!onMatchClick && m.status === 'scheduled'
									const Row = clickable ? 'button' : 'div'
									return (
										<li key={m.id} className="relative">
											<Row
												type={clickable ? 'button' : undefined}
												onClick={clickable ? () => onMatchClick?.(m) : undefined}
												className={`flex w-full items-center gap-3 rounded-(--radius-md) border border-border/60 px-3 py-2 text-left text-sm ${
													clickable ? 'hover:bg-surface-2' : ''
												}`}
											>
												<div className="flex min-w-0 flex-1 flex-col gap-1">
													<span className="text-[11px] font-medium uppercase tracking-wider text-text-muted">
														{[
															t('groups.matchNo', { n: index + 1 }),
															m.court ? t('groups.court', { n: m.court }) : '',
															time(m.scheduled_at),
														]
															.filter(Boolean)
															.join(' · ')}
														{proposals[m.id]?.status === 'pending' && (
															<Badge tone="accent" className="ml-2 normal-case tracking-normal">
																{t('result.pending')}
															</Badge>
														)}
													</span>
													<span
														className={`truncate ${m.winner_side_id === m.side1_id ? 'font-semibold' : m.winner_side_id ? 'text-text-muted' : ''}`}
													>
														{names[m.side1_id ?? '']?.name ?? '—'}
													</span>
													<span
														className={`truncate ${m.winner_side_id === m.side2_id ? 'font-semibold' : m.winner_side_id ? 'text-text-muted' : ''}`}
													>
														{names[m.side2_id ?? '']?.name ?? '—'}
													</span>
												</div>
												{m.score ? (
													<span className="shrink-0 rounded-(--radius-sm) bg-surface-2 px-2.5 py-1 font-mono text-sm tabular-nums">
														{m.score}
													</span>
												) : clickable ? (
													<span className="shrink-0 text-xs text-primary">
														{t('groups.enterResult')}
													</span>
												) : null}
											</Row>
											{onSchedule && m.status === 'scheduled' && (
												<button
													type="button"
													onClick={() => onSchedule(m)}
													title={t('schedule.setTitle')}
													className="absolute top-1 right-1 rounded-(--radius-sm) p-1 text-text-muted hover:bg-surface-2 hover:text-text"
												>
													<ClockIcon size={13} />
												</button>
											)}
										</li>
									)
								})}
							</ul>
						</Card>
					)
				})}
			</div>
		</div>
	)
}
