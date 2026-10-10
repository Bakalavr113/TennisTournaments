import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Badge, ClockIcon, Tabs } from '../../components/ui'
import type { MatchRow } from '../../lib/bracket'
import { roundLabelKey } from '../../lib/bracket'
import type { ProposalMap } from './matchState'
import { feederLabel, fromLabel } from './sideLabel'

type Section = 'top' | 'bottom' | 'final'

export type NameMap = Record<string, { name: string; avatar: string | null }>
/** seed number by side (participant) id; unseeded sides are absent */
export type SeedMap = Record<string, number>

function PlayerLine({
	id,
	from,
	hint,
	names,
	seeds,
	isWinner,
	isMe,
	finished,
	empty = false,
}: {
	id: string | null
	/** the group place this side waits for («g3p2»), shown instead of «визначається» */
	from?: string | null
	/** where an unknown side comes from when it is not a group place: «Програвший: Півфінал · 14:40» */
	hint?: string | null
	names: NameMap
	seeds: SeedMap
	isWinner: boolean
	isMe: boolean
	finished: boolean
	/** a slot nobody will ever fill (bye inside a placement bracket) */
	empty?: boolean
}) {
	const { t } = useTranslation()
	// empty side of a finished match = a bye («плюс»), not a pending opponent
	const label = id
		? (names[id]?.name ?? '—')
		: empty
			? '—'
			: finished
				? t('bracket.bye')
				: (fromLabel(from, t) ?? hint ?? t('bracket.tbd'))
	return (
		<div
			className={`flex min-h-8 items-center gap-2 px-3 text-sm ${
				isWinner
					? 'font-semibold text-text'
					: !id
						? 'text-text-muted italic'
						: finished
							? 'text-text-muted line-through decoration-border'
							: 'text-text'
			} ${isMe ? 'bg-primary/10' : ''}`}
		>
			<span className="truncate">{label}</span>
			{id && seeds[id] != null && (
				// inline-block keeps the loser's strike-through off the seed number
				<span
					className="inline-block shrink-0 text-[11px] font-normal not-italic text-text-muted tabular-nums"
					title={t('bracket.seed')}
				>
					⭐{seeds[id]}
				</span>
			)}
		</div>
	)
}

/** Footer of an open match card: awaiting confirmation · time & court · multi-day deadline. */
function MatchMeta({
	match,
	planned,
	pending,
	overdue,
	fmt,
}: {
	match: MatchRow
	/** the round's deadline for a match still waiting for its players */
	planned?: string
	pending: boolean
	overdue: boolean
	fmt: (iso: string) => string
}) {
	const { t } = useTranslation()
	const bits: string[] = []
	if (match.scheduled_at) bits.push(fmt(match.scheduled_at))
	if (match.court) bits.push(t('groups.court', { n: match.court }))
	const deadline = match.deadline_at ?? planned
	if (!pending && !deadline && bits.length === 0) return null
	return (
		<div className="flex flex-wrap items-center gap-1.5 border-t border-border px-3 py-1 text-[11px] text-text-muted">
			{bits.length > 0 && <span>{bits.join(' · ')}</span>}
			{deadline && (
				<span className={overdue ? 'font-medium text-danger' : ''}>
					{t(overdue ? 'schedule.overdue' : 'schedule.deadlineShort', {
						date: new Date(deadline).toLocaleDateString('uk-UA', {
							day: 'numeric',
							month: 'short',
						}),
					})}
				</span>
			)}
			{pending && <Badge tone="accent">{t('result.pending')}</Badge>}
		</div>
	)
}

export function Bracket({
	matches,
	names,
	seeds = {},
	myId,
	onMatchClick,
	onSchedule,
	proposals = {},
	stage = 'main',
	placementFrom = null,
	planned = new Map(),
	indent = 0,
}: {
	matches: MatchRow[]
	names: NameMap
	/** «⭐3» next to a seeded side's name */
	seeds?: SeedMap
	myId?: string
	/** admin: open result entry for a scheduled match */
	onMatchClick?: (match: MatchRow) => void
	/** admin: set time / court for a match that has both players */
	onSchedule?: (match: MatchRow) => void
	/** pending result proposals by match id (player entered, opponent has not confirmed yet) */
	proposals?: ProposalMap
	/** which bracket to draw */
	stage?: 'main' | 'lower'
	/** for lower brackets: the placement bracket («за N місце»); null = the single lower draw */
	placementFrom?: number | null
	/** round deadlines for matches whose players are not known yet (match id → ISO date) */
	planned?: Map<string, string>
	/** empty round columns in front, so a nested bracket's final sits under its parent's final */
	indent?: number
}) {
	const { t } = useTranslation()
	const [section, setSection] = useState<Section>('top')
	const all = matches.filter(
		(m) => m.stage === stage && (stage !== 'lower' || (m.placement_from ?? null) === placementFrom),
	)
	const allRounds = Array.from(new Set(all.map((m) => m.round))).sort((a, b) => a - b)
	const totalRounds = allRounds.length
	// big draws (32+ slots → 5+ rounds): split into top half / bottom half (through QF) + final stage
	const split = totalRounds >= 5
	const finalStageFrom = totalRounds - 1 // SF + F
	const main = !split
		? all
		: all.filter((m) => {
				if (section === 'final') return m.round >= finalStageFrom
				if (m.round >= finalStageFrom) return false
				const inRound = all.filter((x) => x.round === m.round).length
				return section === 'top' ? m.position < inRound / 2 : m.position >= inRound / 2
			})
	const rounds = Array.from(new Set(main.map((m) => m.round))).sort((a, b) => a - b)
	// each round doubles the slot height so pair midpoints line up with the next round's card;
	// the card is ~90px tall, the rest of the slot is the breathing room between matches
	const BASE = 128
	const now = Date.now()
	const fmt = (iso: string) =>
		new Date(iso).toLocaleString('uk-UA', {
			day: 'numeric',
			month: 'short',
			hour: '2-digit',
			minute: '2-digit',
		})

	return (
		<div className="flex flex-col gap-3">
			{split && (
				<Tabs<Section>
					tabs={[
						{ value: 'top', label: t('bracket.topHalf') },
						{ value: 'bottom', label: t('bracket.bottomHalf') },
						{ value: 'final', label: t('bracket.finalStage') },
					]}
					value={section}
					onChange={setSection}
				/>
			)}
			<div className="-mx-4 overflow-x-auto px-4 pb-2 md:-mx-6 md:px-6">
				<div className="flex min-w-max gap-10">
					{/* a column is w-56 (224px) + gap-10 (40px) */}
					{indent > 0 && !split && (
						<div aria-hidden className="shrink-0" style={{ width: indent * 264 - 40 }} />
					)}
					{rounds.map((round, roundIndex) => {
						const inRound = main
							.filter((m) => m.round === round)
							.sort((a, b) => a.position - b.position)
						const fullRoundSize = all.filter((m) => m.round === round).length
						const key = roundLabelKey(fullRoundSize)
						const slotHeight = BASE * 2 ** roundIndex
						const isLast = roundIndex === rounds.length - 1
						return (
							<div key={round} className="flex w-56 flex-col">
								<div className="mb-3 text-center text-[11px] font-semibold uppercase tracking-wider text-text-muted">
									{key === 'of' ? t('bracket.roundOf', { n: fullRoundSize }) : t(`bracket.${key}`)}
								</div>
								<div className="flex flex-col">
									{inRound.map((match) => {
										const clickable = !!onMatchClick && match.status === 'scheduled'
										const finished = match.status === 'finished' || match.status === 'walkover'
										// structural bye of a placement bracket: nobody plays here, nothing to show
										const emptyBye =
											match.status === 'walkover' &&
											!match.side1_id &&
											!match.side2_id &&
											!match.winner_side_id
										const Wrapper = clickable ? 'button' : 'div'
										return (
											<div
												key={match.id}
												className="relative flex items-center"
												style={{ height: slotHeight }}
											>
												{/* connector in from previous round */}
												{roundIndex > 0 && (
													<span
														aria-hidden
														className="absolute top-1/2 -left-5 w-5 border-t border-border"
													/>
												)}
												{/* connector out to next round: horizontal + half vertical to the pair midpoint */}
												{!isLast && (
													<>
														<span
															aria-hidden
															className="absolute top-1/2 -right-5 w-5 border-t border-border"
														/>
														<span
															aria-hidden
															className={`absolute -right-5 w-px bg-border ${
																match.position % 2 === 0 ? 'top-1/2 bottom-0' : 'top-0 bottom-1/2'
															}`}
														/>
													</>
												)}
												{/* the slot grows each round; the clock button belongs to the card, not the slot */}
												<div className="relative w-full">
													<Wrapper
														type={clickable ? 'button' : undefined}
														onClick={clickable ? () => onMatchClick?.(match) : undefined}
														className={`glass flex w-full flex-col overflow-hidden rounded-(--radius-md) text-left shadow-soft ${
															clickable
																? 'cursor-pointer transition-colors hover:border-primary'
																: ''
														} ${emptyBye ? 'opacity-40' : ''}`}
													>
														<PlayerLine
															id={match.side1_id}
															from={match.side1_from}
															hint={match.side1_id ? null : feederLabel(match, 1, matches, t)}
															names={names}
															seeds={seeds}
															isWinner={
																!!match.winner_side_id && match.winner_side_id === match.side1_id
															}
															isMe={!!myId && match.side1_id === myId}
															finished={finished}
															empty={emptyBye}
														/>
														<div className="mx-3 border-t border-border" />
														<PlayerLine
															id={match.side2_id}
															from={match.side2_from}
															hint={match.side2_id ? null : feederLabel(match, 2, matches, t)}
															names={names}
															seeds={seeds}
															isWinner={
																!!match.winner_side_id && match.winner_side_id === match.side2_id
															}
															isMe={!!myId && match.side2_id === myId}
															finished={finished}
															empty={emptyBye}
														/>
														{(match.score || (match.status === 'walkover' && !emptyBye)) && (
															<div className="border-t border-border px-3 py-1 text-[11px] text-text-muted">
																{match.status === 'walkover' ? t('bracket.walkover') : match.score}
															</div>
														)}
														{!finished &&
															((match.side1_id && match.side2_id) ||
																planned.has(match.id) ||
																!!match.scheduled_at) && (
																<MatchMeta
																	match={match}
																	planned={planned.get(match.id)}
																	pending={proposals[match.id]?.status === 'pending'}
																	overdue={
																		!!match.deadline_at &&
																		new Date(match.deadline_at).getTime() < now
																	}
																	fmt={fmt}
																/>
															)}
													</Wrapper>
													{onSchedule && !finished && match.side1_id && match.side2_id && (
														<button
															type="button"
															aria-label={t('schedule.set')}
															title={t('schedule.set')}
															onClick={() => onSchedule(match)}
															className="absolute -top-2 right-1 flex size-6 items-center justify-center rounded-full border border-border bg-surface text-text-muted shadow-sm hover:text-primary"
														>
															<ClockIcon size={12} />
														</button>
													)}
												</div>
											</div>
										)
									})}
								</div>
							</div>
						)
					})}
				</div>
			</div>
		</div>
	)
}
