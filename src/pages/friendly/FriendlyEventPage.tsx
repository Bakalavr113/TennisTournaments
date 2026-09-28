import { useMutation, useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate, useParams } from 'react-router'
import {
	BackLink,
	Badge,
	BorderLoader,
	Button,
	Card,
	ClockIcon,
	EmptyState,
	LocationIcon,
	Modal,
	Select,
	Spinner,
} from '../../components/ui'
import { useAuth } from '../../lib/auth'
import { useRespondResult } from '../../lib/notifications'
import { supabase } from '../../lib/supabase'
import { FriendlyResultModal } from './FriendlyResultModal'
import { fmtDuration, fmtWhen, useFriendlyEvent, useInvalidateFriendly } from './friendlyData'
import { SidesBlock, SlotAvatar } from './PlayerSlots'

/** /friendly/:id — повні деталі івенту: сторони, умови, запити, дії. */
export function FriendlyEventPage() {
	const { t } = useTranslation()
	const { id = '' } = useParams()
	const navigate = useNavigate()
	const { session, profile, profileComplete, isAdmin } = useAuth()
	const myId = session?.user.id
	const { data, isLoading } = useFriendlyEvent(id)
	const invalidate = useInvalidateFriendly()
	const respond = useRespondResult()
	const [resultOpen, setResultOpen] = useState(false)
	const [assignId, setAssignId] = useState('')
	const [picking, setPicking] = useState<1 | 2 | null>(null)

	// список гравців для inline-піків (запросити / вказати суперника)
	const { data: candidates } = useQuery({
		queryKey: ['players'],
		queryFn: async () => {
			const { data, error } = await supabase.from('profiles').select('*')
			if (error) throw error
			return data
		},
	})

	const join = useMutation({
		mutationFn: async () => {
			const { error } = await supabase.rpc('request_join_friendly', { p_match_id: id })
			if (error) throw error
		},
		onSuccess: invalidate,
	})
	const respondJoin = useMutation({
		mutationFn: async ({ requestId, accept }: { requestId: string; accept: boolean }) => {
			const { error } = await supabase.rpc('respond_friendly_join', {
				p_request_id: requestId,
				p_accept: accept,
			})
			if (error) throw error
		},
		onSuccess: invalidate,
	})
	const respondInvite = useMutation({
		mutationFn: async (accept: boolean) => {
			const { error } = await supabase.rpc('respond_friendly_invite', {
				p_match_id: id,
				p_accept: accept,
			})
			if (error) throw error
		},
		onSuccess: invalidate,
	})
	const assignGuest = useMutation({
		mutationFn: async () => {
			const { error } = await supabase.rpc('assign_guest_opponent', {
				p_match_id: id,
				p_user: assignId,
			})
			if (error) throw error
		},
		onSuccess: async () => {
			setAssignId('')
			await invalidate()
		},
	})
	const addPlayer = useMutation({
		mutationFn: async ({ userId, side }: { userId: string; side: 1 | 2 }) => {
			const { error } = await supabase.rpc('add_friendly_player', {
				p_match_id: id,
				p_user: userId,
				p_side: side,
			})
			if (error) throw error
		},
		onSuccess: async () => {
			setPicking(null)
			await invalidate()
		},
	})
	const cancel = useMutation({
		mutationFn: async () => {
			const { error } = await supabase.rpc('cancel_friendly_match', { p_match_id: id })
			if (error) throw error
		},
		onSuccess: async () => {
			await invalidate()
			navigate('/friendly', { replace: true })
		},
	})

	if (isLoading) {
		return (
			<div className="flex min-h-[40dvh] items-center justify-center text-text-muted">
				<Spinner size={26} />
			</div>
		)
	}
	if (!data) {
		return (
			<EmptyState
				title={t('friendly.eventGone')}
				action={
					<Link to="/friendly" className="text-primary hover:underline">
						{t('friendly.title')}
					</Link>
				}
			/>
		)
	}

	const { match, side1, side2, requests, userNames, stats, capacity, proposal } = data
	// я завжди ліворуч: якщо я у другій стороні — сторони міняються місцями
	const iAmSide2 = side2.some((p) => p.user_id === myId)
	const mineSide = iAmSide2 ? side2 : side1
	const theirSide = iAmSide2 ? side1 : side2
	const hostId = side1[0]?.user_id
	const ratingNote = (userId: string) => {
		const r = stats[userId]
		if (!r?.rating) return undefined
		return r.matches
			? `${r.rating.toFixed(2)} · ${t('friendly.gamesShort', { n: r.matches })}`
			: r.rating.toFixed(2)
	}
	const isHost = side1.some((p) => p.user_id === myId)
	const isOpponent = side2.some((p) => p.user_id === myId)
	const myInvite = requests.find((r) => r.kind === 'invite' && r.user_id === myId)
	const myJoin = requests.find((r) => r.kind === 'join' && r.requested_by === myId)
	const joinRequests = requests.filter((r) => r.kind === 'join')
	const seeking = !match.side2_id
	// рахунок уже внесено однією стороною і він чекає на відповідь
	const pending = match.status === 'scheduled' && proposal?.status === 'pending' ? proposal : null
	const mineProposed = !!pending && pending.proposed_by === myId
	const proposedByMySide =
		!!pending && (iAmSide2 ? side2 : side1).some((p) => p.user_id === pending.proposed_by)
	const canAct = !!session && profileComplete && !profile?.is_banned
	const myLevel = profile?.level_singles ?? null
	const gated =
		(match.level_min !== null || match.level_max !== null) &&
		(myLevel === null || myLevel < (match.level_min ?? 1) || myLevel > (match.level_max ?? 7))
	const finished = match.status === 'finished' || match.status === 'walkover'
	// вікно, поки можна доповнити матч (вказати суперника): 72 год від згоди
	const windowOpen = !match.deadline_at || new Date(match.deadline_at).getTime() > Date.now()
	const busy =
		join.isPending ||
		respondJoin.isPending ||
		respondInvite.isPending ||
		cancel.isPending ||
		respond.isPending
	// гостьова сторона = сторона без учасників
	const anonSide = !!match.side2_id && side2.length === 0
	const inMatch = new Set([...side1, ...side2].map((p) => p.user_id))
	const playerOptions = (candidates ?? [])
		.filter((p) => p.id !== myId && !inMatch.has(p.id) && !p.is_banned && p.is_onboarding_finished)
		.map((p) => ({ value: p.id, label: `${p.first_name ?? ''} ${p.last_name ?? ''}`.trim() }))
		.sort((a, b) => a.label.localeCompare(b.label, 'uk'))

	return (
		<section className="mx-auto flex w-full max-w-xl flex-col gap-4">
			<BackLink to="/friendly" />

			<BorderLoader loading={busy}>
				<Card className="flex flex-col gap-5 p-5 md:p-6">
					{/* гравці: зліва ти, справа суперник — той самий блок, що при створенні */}
					<SidesBlock
						mine={mineSide.map((p) => ({
							...p,
							note: p.user_id === hostId ? t('friendly.hostNote') : ratingNote(p.user_id),
						}))}
						theirs={theirSide.map((p) => ({ ...p, note: ratingNote(p.user_id) }))}
						capacity={capacity}
						guest={anonSide}
						onAddMine={isHost && mineSide.length < capacity ? () => setPicking(1) : undefined}
						onAddTheirs={
							isHost && !anonSide && theirSide.length < capacity ? () => setPicking(2) : undefined
						}
					/>

					<div className="flex flex-wrap items-center justify-center gap-2">
						{match.is_open !== null && (
							<Badge tone={match.is_open ? 'primary' : 'neutral'}>
								{match.is_open ? t('friendly.openBadge') : t('friendly.closedBadge')}
							</Badge>
						)}
						{(match.level_min !== null || match.level_max !== null) && (
							<Badge tone="neutral">
								{t('friendly.levelBadge', {
									range: `${match.level_min ?? 1}–${match.level_max ?? 7}`,
								})}
							</Badge>
						)}
						<Badge tone="neutral">
							{match.rated ? t('friendly.ratedBadge') : t('friendly.unrated')}
						</Badge>
						{match.status === 'scheduled' && <Badge tone="accent">{t('friendly.agreed')}</Badge>}
						{finished && <Badge tone="neutral">{t('friendly.finished')}</Badge>}
						{match.status === 'pending' &&
							!seeking &&
							requests.some((r) => r.kind === 'invite') && (
								<Badge tone="clay">
									{myInvite ? t('friendly.needsYourAnswer') : t('friendly.awaitingAccept')}
								</Badge>
							)}
					</div>

					{finished && (
						<div className="flex flex-col items-center gap-1 border-t border-border pt-4">
							<span className="font-mono text-lg tabular-nums">{match.score ?? 'w/o'}</span>
							<span className="text-xs text-text-muted">
								{t('friendly.winnerIs', {
									name:
										match.winner_side_id === match.side1_id
											? (side1[0]?.name ?? t('friendly.guest'))
											: (side2[0]?.name ?? t('friendly.guest')),
								})}
							</span>
						</div>
					)}
					{(match.scheduled_at ||
						match.duration_minutes ||
						match.location ||
						match.court ||
						match.note) && (
						<div className="flex flex-col gap-2 border-t border-border pt-4 text-sm">
							{(match.scheduled_at || match.duration_minutes) && (
								<span className="flex items-center gap-2">
									<ClockIcon size={15} className="text-text-muted" />
									{[fmtWhen(match.scheduled_at), fmtDuration(match.duration_minutes)]
										.filter(Boolean)
										.join(' · ')}
								</span>
							)}
							{(match.location || match.court) && (
								<span className="flex items-center gap-2">
									<LocationIcon size={15} className="text-text-muted" />
									{[match.location, match.court ? t('groups.court', { n: match.court }) : null]
										.filter(Boolean)
										.join(' · ')}
								</span>
							)}
							{match.note && <p className="text-text-muted">{match.note}</p>}
							{match.status === 'scheduled' && match.deadline_at && (
								<p className="text-xs text-text-muted">
									{t('friendly.scoreUntil', { date: fmtWhen(match.deadline_at) })}
								</p>
							)}
						</div>
					)}

					{/* дії */}
					<div className="flex flex-wrap justify-end gap-2 border-t border-border pt-4">
						{myInvite && (
							<>
								<Button
									loading={respondInvite.isPending}
									onClick={() => respondInvite.mutate(true)}
								>
									{t('friendly.accept')}
								</Button>
								<Button
									variant="secondary"
									loading={respondInvite.isPending}
									onClick={() => respondInvite.mutate(false)}
								>
									{t('friendly.decline')}
								</Button>
							</>
						)}
						{pending && (
							<div className="flex w-full flex-col gap-2 text-sm">
								<span className="text-text-muted">
									{t('result.playerProposed', {
										by: userNames[pending.proposed_by]?.name ?? '—',
										winner:
											pending.winner_side_id === match.side1_id
												? (side1[0]?.name ?? t('friendly.guest'))
												: (side2[0]?.name ?? t('friendly.guest')),
										score: pending.score ?? 'w/o',
									})}
								</span>
								{/* суперник відповідає як гравець; адмін — за будь-яку сторону */}
								{(isAdmin || ((isHost || isOpponent) && !proposedByMySide)) && !mineProposed ? (
									<div className="flex gap-2">
										<Button
											loading={respond.isPending}
											onClick={() =>
												respond.mutate({ matchId: id, accept: true }, { onSuccess: invalidate })
											}
										>
											{t('result.confirm')}
										</Button>
										<Button
											variant="secondary"
											loading={respond.isPending}
											onClick={() =>
												respond.mutate({ matchId: id, accept: false }, { onSuccess: invalidate })
											}
										>
											{t('result.reject')}
										</Button>
									</div>
								) : (
									<Badge tone="accent">{t('result.awaitingOpponent')}</Badge>
								)}
								{respond.isError && (
									<span className="text-xs text-danger">{t('common.error')}</span>
								)}
							</div>
						)}
						{(isHost || isOpponent) && !finished && !pending && (
							<Button size="lg" onClick={() => setResultOpen(true)}>
								{t('result.propose')}
							</Button>
						)}
						{(isHost || isOpponent) && !finished && (
							<Button variant="ghost" loading={cancel.isPending} onClick={() => cancel.mutate()}>
								{t('friendly.cancel')}
							</Button>
						)}
						{!isHost &&
							!isOpponent &&
							seeking &&
							canAct &&
							(myJoin ? (
								<Badge tone="accent">{t('friendly.joinRequested')}</Badge>
							) : gated ? (
								<span className="text-sm text-text-muted">{t('friendly.levelBlocked')}</span>
							) : (
								<Button size="lg" loading={join.isPending} onClick={() => join.mutate()}>
									{match.is_open ? t('friendly.join') : t('friendly.askJoin')}
								</Button>
							))}
					</div>
					{(join.isError || respondJoin.isError || respondInvite.isError || cancel.isError) && (
						<p className="text-xs text-danger">{t('common.error')}</p>
					)}
				</Card>
			</BorderLoader>

			{/* матч із гостем → вказати, хто то насправді був */}
			{isHost && anonSide && windowOpen && (
				<Card className="flex flex-col gap-3 p-5">
					<h3 className="text-sm font-semibold">{t('friendly.assign')}</h3>
					<p className="text-xs text-text-muted">{t('friendly.assignHint')}</p>
					<div className="flex flex-wrap items-end gap-2">
						<span className="min-w-40 flex-1">
							<Select<string>
								aria-label={t('friendly.assign')}
								value={assignId}
								onChange={setAssignId}
								options={[{ value: '', label: t('participants.choosePlayer') }, ...playerOptions]}
							/>
						</span>
						<Button
							loading={assignGuest.isPending}
							disabled={!assignId}
							onClick={() => assignGuest.mutate()}
						>
							{t('auth.save')}
						</Button>
					</div>
					{assignGuest.isError && <p className="text-xs text-danger">{t('common.error')}</p>}
				</Card>
			)}

			{/* хто проситься — хост підтверджує */}
			{isHost && joinRequests.length > 0 && (
				<Card className="flex flex-col gap-3 p-5">
					<h3 className="text-[11px] font-semibold uppercase tracking-wider text-text-muted">
						{t('friendly.requests')} · {joinRequests.length}
					</h3>
					<ul className="flex flex-col gap-2">
						{joinRequests.map((r) => {
							const who = userNames[r.requested_by]
							const st = stats[r.requested_by]
							const meta = [
								st?.rating ? t('friendly.levelValue', { v: st.rating.toFixed(2) }) : null,
								st?.matches ? t('friendly.gamesShort', { n: st.matches }) : null,
							].filter(Boolean)
							return (
								<li key={r.id} className="flex flex-wrap items-center gap-2">
									<SlotAvatar
										player={{
											user_id: r.requested_by,
											name: who?.name ?? '—',
											avatar: who?.avatar ?? null,
										}}
									/>
									<Link
										to={`/players/${r.requested_by}`}
										className="flex min-w-0 flex-1 basis-32 flex-col hover:underline"
									>
										<span className="truncate text-sm font-medium">{who?.name ?? '—'}</span>
										{meta.length > 0 && (
											<span className="truncate text-xs text-text-muted">{meta.join(' · ')}</span>
										)}
									</Link>
									<span className="ml-auto flex shrink-0 items-center gap-2">
										<Button
											variant="ghost"
											size="sm"
											aria-label={t('friendly.decline')}
											loading={respondJoin.isPending}
											onClick={() => respondJoin.mutate({ requestId: r.id, accept: false })}
										>
											✕
										</Button>
										<Button
											size="sm"
											loading={respondJoin.isPending}
											onClick={() => respondJoin.mutate({ requestId: r.id, accept: true })}
										>
											{t('friendly.approve')}
										</Button>
									</span>
								</li>
							)
						})}
					</ul>
				</Card>
			)}

			<Modal
				open={picking !== null}
				onClose={() => setPicking(null)}
				title={picking === 1 ? t('friendly.partner') : t('friendly.opponentPick')}
			>
				<ul className="flex max-h-72 flex-col divide-y divide-border overflow-y-auto">
					{playerOptions.length === 0 && (
						<li className="py-3 text-sm text-text-muted">{t('common.empty')}</li>
					)}
					{playerOptions.map((o) => (
						<li key={o.value}>
							<button
								type="button"
								disabled={addPlayer.isPending}
								onClick={() => picking && addPlayer.mutate({ userId: o.value, side: picking })}
								className="flex w-full items-center gap-3 py-2.5 text-left hover:text-primary disabled:opacity-60"
							>
								<span className="min-w-0 flex-1 truncate text-sm font-medium">{o.label}</span>
							</button>
						</li>
					))}
				</ul>
				{addPlayer.isError && <p className="text-xs text-danger">{t('common.error')}</p>}
			</Modal>
			{resultOpen && (
				<FriendlyResultModal
					matchId={id}
					myName={t('friendly.you')}
					opponentName={theirSide[0]?.name ?? t('friendly.guest')}
					needsConfirm={theirSide.length > 0}
					onClose={() => {
						setResultOpen(false)
						invalidate()
					}}
				/>
			)}
		</section>
	)
}
