import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Badge, Button, Card, Tooltip, UserIcon } from '../../components/ui'
import { type MemberRow, membersOf, type ParticipantRow } from '../../lib/participants'
import { supabase } from '../../lib/supabase'
import { AddPlayerModal } from './AddPlayerModal'
import type { NameMap } from './Bracket'

export type Pair = {
	/** participant (side) id */
	id: string
	/** tournament_pairs id — pair writes still target the legacy tables until M5 */
	legacyPairId: string | null
	/** member user ids, captain first */
	members: string[]
	sum: number | null
	seed: number | null
	final_place: number | null
	group_no: number | null
	is_reserve: boolean
}

/** Pairs = participants of the doubles roster (kind «pair»), with the pair level sum. */
export function buildPairs(
	participants: ParticipantRow[],
	members: MemberRow[],
	levels: Record<string, number | null | undefined>,
): Pair[] {
	return participants
		.filter((p) => p.kind === 'pair')
		.map((p) => {
			const ms = membersOf(members, p.id).map((m) => m.user_id)
			const lv = ms.map((u) => levels[u])
			const sum =
				ms.length === 2 && lv.every((x) => x != null)
					? lv.reduce((a, b) => (a ?? 0) + (b ?? 0), 0)
					: null
			return {
				id: p.id,
				legacyPairId: p.legacy_pair_id,
				members: ms,
				sum,
				seed: p.seed,
				final_place: p.final_place,
				group_no: p.group_no,
				is_reserve: p.is_reserve,
			}
		})
		.sort((a, b) => (a.final_place ?? 999) - (b.final_place ?? 999))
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

	const myPair = pairs.find((p) => p.members.includes(myId ?? ''))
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
						{pairs.map((pair, index) => {
							const conflict = pairLevelMin !== null && pair.sum !== null && pair.sum < pairLevelMin
							const mine = pair.members.includes(myId ?? '')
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
										{pair.members.map((uid, i) => (
											<span key={uid} className="flex min-w-0 items-center gap-1.5 py-1 sm:py-0">
												{i > 0 && <span className="hidden text-text-muted sm:inline">/</span>}
												{names[uid]?.avatar ? (
													<img
														src={names[uid]?.avatar ?? ''}
														alt=""
														className="size-6 rounded-full object-cover"
													/>
												) : (
													<span className="flex size-6 items-center justify-center rounded-full bg-surface-2 text-text-muted">
														<UserIcon size={12} />
													</span>
												)}
												<span className="truncate font-medium">{names[uid]?.name ?? '—'}</span>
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
											onClick={() => pair.legacyPairId && removePair.mutate(pair.legacyPairId)}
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
					excludeIds={pairs.flatMap((p) => p.members)}
					doubles
					onClose={() => setAdding(false)}
				/>
			)}
		</>
	)
}
