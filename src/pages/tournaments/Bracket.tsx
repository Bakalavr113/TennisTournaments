import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Tabs } from '../../components/ui'
import type { MatchRow } from '../../lib/bracket'
import { roundLabelKey } from '../../lib/bracket'

type Section = 'top' | 'bottom' | 'final'

export type NameMap = Record<string, { name: string; avatar: string | null }>

function PlayerLine({
	id,
	names,
	isWinner,
	isMe,
	finished,
	empty = false,
}: {
	id: string | null
	names: NameMap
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
				: t('bracket.tbd')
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
		</div>
	)
}

export function Bracket({
	matches,
	names,
	myId,
	onMatchClick,
	stage = 'main',
	placementFrom = null,
}: {
	matches: MatchRow[]
	names: NameMap
	myId?: string
	/** admin: open result entry for a scheduled match */
	onMatchClick?: (match: MatchRow) => void
	/** which bracket to draw */
	stage?: 'main' | 'lower'
	/** for lower brackets: the placement bracket («за N місце»); null = the single lower draw */
	placementFrom?: number | null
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
	// each round doubles the slot height so pair midpoints line up with the next round's card
	const BASE = 104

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
				<div className="flex min-w-max gap-6">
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
									{key === 'of'
										? t('bracket.roundOf', { n: fullRoundSize * 2 })
										: t(`bracket.${key}`)}
								</div>
								<div className="flex flex-col">
									{inRound.map((match) => {
										const clickable = !!onMatchClick && match.status === 'scheduled'
										const finished = match.status === 'finished' || match.status === 'walkover'
										// structural bye of a placement bracket: nobody plays here, nothing to show
										const emptyBye =
											match.status === 'walkover' &&
											!match.player1_id &&
											!match.player2_id &&
											!match.winner_id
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
														className="absolute top-1/2 -left-3 w-3 border-t border-border"
													/>
												)}
												{/* connector out to next round: horizontal + half vertical to the pair midpoint */}
												{!isLast && (
													<>
														<span
															aria-hidden
															className="absolute top-1/2 -right-3 w-3 border-t border-border"
														/>
														<span
															aria-hidden
															className={`absolute -right-3 w-px bg-border ${
																match.position % 2 === 0 ? 'top-1/2 bottom-0' : 'top-0 bottom-1/2'
															}`}
														/>
													</>
												)}
												<Wrapper
													type={clickable ? 'button' : undefined}
													onClick={clickable ? () => onMatchClick?.(match) : undefined}
													className={`glass flex w-full flex-col overflow-hidden rounded-(--radius-md) text-left shadow-soft ${
														clickable ? 'cursor-pointer transition-colors hover:border-primary' : ''
													} ${emptyBye ? 'opacity-40' : ''}`}
												>
													<PlayerLine
														id={match.player1_id}
														names={names}
														isWinner={!!match.winner_id && match.winner_id === match.player1_id}
														isMe={!!myId && match.player1_id === myId}
														finished={finished}
														empty={emptyBye}
													/>
													<div className="mx-3 border-t border-border" />
													<PlayerLine
														id={match.player2_id}
														names={names}
														isWinner={!!match.winner_id && match.winner_id === match.player2_id}
														isMe={!!myId && match.player2_id === myId}
														finished={finished}
														empty={emptyBye}
													/>
													{(match.score || (match.status === 'walkover' && !emptyBye)) && (
														<div className="border-t border-border px-3 py-1 text-[11px] text-text-muted">
															{match.status === 'walkover' ? t('bracket.walkover') : match.score}
														</div>
													)}
												</Wrapper>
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
