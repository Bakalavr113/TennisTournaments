import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Badge, Button, Card, Tooltip, UserIcon } from '../../components/ui'
import { supabase } from '../../lib/supabase'
import { AddPlayerModal } from './AddPlayerModal'
import type { NameMap } from './Bracket'
import type { Participant } from './ParticipantsPanel'

export type Pair = {
	id: string
	members: Participant[]
	/** first registered member — represents the pair in matches */
	captain: Participant
	sum: number | null
	final_place: number | null
	group_no: number | null
}

/** Group participants into pairs (captain = earliest registration). */
export function buildPairs(
	players: Participant[],
	order: string[],
	levels: Record<string, number | null | undefined>,
): Pair[] {
	const byPair = new Map<string, Participant[]>()
	for (const p of players) {
		if (!p.pair_id) continue
		const list = byPair.get(p.pair_id) ?? []
		list.push(p)
		byPair.set(p.pair_id, list)
	}
	const rank = (id: string) => order.indexOf(id)
	return Array.from(byPair.entries())
		.map(([id, members]) => {
			const sorted = [...members].sort((a, b) => rank(a.user_id) - rank(b.user_id))
			const lv = sorted.map((m) => levels[m.user_id])
			const sum =
				sorted.length === 2 && lv.every((x) => x != null)
					? lv.reduce((a, b) => (a ?? 0) + (b ?? 0), 0)
					: null
			return {
				id,
				members: sorted,
				captain: sorted[0],
				sum,
				final_place: sorted[0].final_place,
				group_no: sorted[0].group_no,
			}
		})
		.sort((a, b) => rank(a.captain.user_id) - rank(b.captain.user_id))
}

export function PairsPanel({
	tournamentId,
	pairs,
	names,
	myId,
	isAdmin,
	registrationOpen,
	pairLevelMin,
	maxPairs,
	canRegister,
}: {
	tournamentId: string
	pairs: Pair[]
	names: NameMap
	myId?: string
	isAdmin: boolean
	registrationOpen: boolean
	pairLevelMin: number | null
	maxPairs: number | null
	/** signed in, onboarded, not banned */
	canRegister: boolean
}) {
	const { t } = useTranslation()
	const queryClient = useQueryClient()
	const [adding, setAdding] = useState(false)
	const invalidate = () =>
		queryClient.invalidateQueries({ queryKey: ['tournaments'], exact: false })

	const myPair = pairs.find((p) => p.members.some((m) => m.user_id === myId))
	const complete = pairs.filter((p) => p.members.length === 2).length
	const isFull = maxPairs !== null && complete >= maxPairs

	const newPair = useMutation({
		mutationFn: async () => {
			const { data: pair, error: e1 } = await supabase
				.from('tournament_pairs')
				.insert({ tournament_id: tournamentId })
				.select('id')
				.single()
			if (e1) throw e1
			const { error: e2 } = await supabase
				.from('tournament_players')
				.insert({ tournament_id: tournamentId, user_id: myId as string, pair_id: pair.id })
			if (e2) throw e2
		},
		onSuccess: invalidate,
	})
	const join = useMutation({
		mutationFn: async (pairId: string) => {
			const { error } = await supabase
				.from('tournament_players')
				.insert({ tournament_id: tournamentId, user_id: myId as string, pair_id: pairId })
			if (error) throw error
		},
		onSuccess: invalidate,
	})
	const leave = useMutation({
		mutationFn: async () => {
			const { error } = await supabase
				.from('tournament_players')
				.delete()
				.eq('tournament_id', tournamentId)
				.eq('user_id', myId as string)
			if (error) throw error
		},
		onSuccess: invalidate,
	})
	const removePair = useMutation({
		mutationFn: async (pairId: string) => {
			const { error } = await supabase
				.from('tournament_players')
				.delete()
				.eq('tournament_id', tournamentId)
				.eq('pair_id', pairId)
			if (error) throw error
		},
		onSuccess: invalidate,
	})

	const busy = newPair.isPending || join.isPending || leave.isPending

	return (
		<>
			<Card className="flex flex-col gap-4 p-5 md:p-6">
				<div className="flex flex-wrap items-center gap-3">
					<h3 className="text-sm font-semibold">
						{t('pairs.title')} ({complete}
						{maxPairs ? ` / ${maxPairs}` : ''})
					</h3>
					{pairLevelMin && <Badge tone="neutral">{t('pairs.minSum', { n: pairLevelMin })}</Badge>}
					<span className="ml-auto flex flex-wrap gap-2">
						{registrationOpen && canRegister && !myPair && !isFull && (
							<Button size="sm" loading={busy} onClick={() => newPair.mutate()}>
								{t('pairs.registerNew')}
							</Button>
						)}
						{registrationOpen && myPair && (
							<Button size="sm" variant="secondary" loading={busy} onClick={() => leave.mutate()}>
								{t('pairs.leave')}
							</Button>
						)}
						{isAdmin && registrationOpen && (
							<Button size="sm" variant="secondary" onClick={() => setAdding(true)}>
								{t('pairs.addPair')}
							</Button>
						)}
					</span>
				</div>
				{pairs.length === 0 ? (
					<p className="text-sm text-text-muted">{t('common.empty')}</p>
				) : (
					<ul className="flex flex-col gap-2">
						{[...pairs]
							.sort((a, b) => (a.final_place ?? 999) - (b.final_place ?? 999))
							.map((pair, index) => {
								const conflict =
									pairLevelMin !== null && pair.sum !== null && pair.sum < pairLevelMin
								const mine = pair.members.some((m) => m.user_id === myId)
								return (
									<li
										key={pair.id}
										className={`flex items-center gap-3 rounded-(--radius-md) border px-3 py-2 text-sm ${
											conflict ? 'border-danger/60 bg-danger/5' : 'border-border'
										} ${mine ? 'bg-primary/5' : ''}`}
									>
										<span className="flex w-10 shrink-0 items-center gap-1 text-xs tabular-nums text-text-muted">
											#{index + 1}
											{conflict && (
												<Tooltip text={t('pairs.conflict', { sum: pair.sum, min: pairLevelMin })} />
											)}
										</span>
										<span className="flex min-w-0 flex-1 flex-col divide-y divide-border sm:flex-row sm:flex-wrap sm:items-center sm:gap-x-2 sm:gap-y-1 sm:divide-y-0">
											{pair.members.map((m, i) => (
												<span
													key={m.user_id}
													className="flex min-w-0 items-center gap-1.5 py-1 sm:py-0"
												>
													{i > 0 && <span className="hidden text-text-muted sm:inline">/</span>}
													{names[m.user_id]?.avatar ? (
														<img
															src={names[m.user_id]?.avatar ?? ''}
															alt=""
															className="size-6 rounded-full object-cover"
														/>
													) : (
														<span className="flex size-6 items-center justify-center rounded-full bg-surface-2 text-text-muted">
															<UserIcon size={12} />
														</span>
													)}
													<span className="truncate font-medium">
														{names[m.user_id]?.name ?? '—'}
													</span>
												</span>
											))}
											{pair.members.length < 2 && (
												<span className="text-xs text-text-muted italic">
													{t('pairs.needsPartner')}
												</span>
											)}
										</span>
										{pair.sum !== null && (
											<Badge tone={conflict ? 'danger' : 'primary'}>Σ {pair.sum}</Badge>
										)}
										{pair.final_place !== null && (
											<Badge tone={pair.final_place <= 3 ? 'gold' : 'neutral'}>
												{t('bracket.place', { n: pair.final_place })}
											</Badge>
										)}
										{pair.group_no !== null && pair.group_no > 0 && (
											<Badge tone="neutral">{t('groups.group', { n: pair.group_no })}</Badge>
										)}
										{mine && <Badge tone="primary">{t('tournament.you')}</Badge>}
										{registrationOpen && canRegister && !myPair && pair.members.length < 2 && (
											<Button
												size="sm"
												variant="secondary"
												loading={busy}
												onClick={() => join.mutate(pair.id)}
											>
												+ {t('pairs.join')}
											</Button>
										)}
										{isAdmin && registrationOpen && (
											<button
												type="button"
												aria-label={t('participants.remove')}
												title={t('participants.remove')}
												onClick={() => removePair.mutate(pair.id)}
												className="flex size-8 items-center justify-center rounded-(--radius-sm) text-text-muted transition-colors hover:bg-danger/10 hover:text-danger"
											>
												✕
											</button>
										)}
									</li>
								)
							})}
					</ul>
				)}
				{(newPair.isError || join.isError || leave.isError || removePair.isError) && (
					<p className="text-xs text-danger">{t('common.error')}</p>
				)}
			</Card>
			{adding && (
				<AddPlayerModal
					tournamentId={tournamentId}
					excludeIds={pairs.flatMap((p) => p.members.map((m) => m.user_id))}
					doubles
					onClose={() => setAdding(false)}
				/>
			)}
		</>
	)
}
