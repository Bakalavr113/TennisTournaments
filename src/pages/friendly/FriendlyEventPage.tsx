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
	Select,
	Spinner,
	UserIcon,
} from '../../components/ui'
import { useAuth } from '../../lib/auth'
import { supabase } from '../../lib/supabase'
import { ResultModal } from '../tournaments/ResultModal'
import { fmtWhen, useFriendlyEvent, useInvalidateFriendly } from './friendlyData'

type SidePlayer = { user_id: string; name: string; avatar: string | null }

/** [аватар] імʼя — або плейсхолдер, поки суперника немає. */
function SideBlock({ player, placeholder }: { player?: SidePlayer; placeholder: string }) {
	return (
		<div className="flex min-w-0 flex-1 flex-col items-center gap-2 text-center">
			{player?.avatar ? (
				<img src={player.avatar} alt="" className="size-14 rounded-full object-cover" />
			) : (
				<span
					className={`flex size-14 items-center justify-center rounded-full ${
						player
							? 'bg-surface-2 text-text-muted'
							: 'border border-dashed border-border text-text-muted/70'
					}`}
				>
					<UserIcon size={26} />
				</span>
			)}
			{player ? (
				<Link
					to={`/players/${player.user_id}`}
					className="max-w-full truncate text-sm font-medium hover:underline"
				>
					{player.name}
				</Link>
			) : (
				<span className="max-w-full truncate text-sm text-text-muted italic">{placeholder}</span>
			)}
		</div>
	)
}

/** /friendly/:id — повні деталі івенту: сторони, умови, запити, дії. */
export function FriendlyEventPage() {
	const { t } = useTranslation()
	const { id = '' } = useParams()
	const navigate = useNavigate()
	const { session, profile, profileComplete } = useAuth()
	const myId = session?.user.id
	const { data, isLoading } = useFriendlyEvent(id)
	const invalidate = useInvalidateFriendly()
	const [resultOpen, setResultOpen] = useState(false)
	const [inviteId, setInviteId] = useState('')
	const [assignId, setAssignId] = useState('')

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
	const invite = useMutation({
		mutationFn: async () => {
			const { error } = await supabase.rpc('invite_to_friendly', {
				p_match_id: id,
				p_user: inviteId,
			})
			if (error) throw error
		},
		onSuccess: async () => {
			setInviteId('')
			await invalidate()
		},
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

	const { match, side1, side2, requests, userNames } = data
	const isHost = side1.some((p) => p.user_id === myId)
	const isOpponent = side2.some((p) => p.user_id === myId)
	const myInvite = requests.find((r) => r.kind === 'invite' && r.user_id === myId)
	const myJoin = requests.find((r) => r.kind === 'join' && r.requested_by === myId)
	const joinRequests = requests.filter((r) => r.kind === 'join')
	const seeking = !match.side2_id
	const canAct = !!session && profileComplete && !profile?.is_banned
	const myLevel = profile?.level_singles ?? null
	const gated =
		(match.level_min !== null || match.level_max !== null) &&
		(myLevel === null || myLevel < (match.level_min ?? 1) || myLevel > (match.level_max ?? 7))
	const busy =
		join.isPending || respondJoin.isPending || respondInvite.isPending || cancel.isPending
	// гостьова сторона = сторона без учасників
	const guestSide = !!match.side2_id && side2.length === 0
	const playerOptions = (candidates ?? [])
		.filter((p) => p.id !== myId && !p.is_banned && p.is_onboarding_finished)
		.map((p) => ({ value: p.id, label: `${p.first_name ?? ''} ${p.last_name ?? ''}`.trim() }))
		.sort((a, b) => a.label.localeCompare(b.label, 'uk'))

	return (
		<section className="mx-auto flex w-full max-w-xl flex-col gap-4">
			<BackLink to="/friendly" />

			<BorderLoader loading={busy}>
				<Card className="flex flex-col gap-5 p-5 md:p-6">
					{/* сторони: [аватар] імʼя vs [аватар] імʼя (або плейсхолдер) */}
					<div className="flex items-start gap-3">
						<SideBlock player={side1[0]} placeholder="—" />
						<span className="pt-5 text-sm font-medium text-text-muted">vs</span>
						<SideBlock
							player={side2[0]}
							placeholder={seeking ? t('friendly.seeking') : t('friendly.guest')}
						/>
					</div>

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
						{match.status === 'pending' &&
							!seeking &&
							requests.some((r) => r.kind === 'invite') && (
								<Badge tone="clay">
									{myInvite ? t('friendly.needsYourAnswer') : t('friendly.awaitingAccept')}
								</Badge>
							)}
					</div>

					{(match.scheduled_at || match.location || match.court || match.note) && (
						<div className="flex flex-col gap-2 border-t border-border pt-4 text-sm">
							{match.scheduled_at && (
								<span className="flex items-center gap-2">
									<ClockIcon size={15} className="text-text-muted" />
									{fmtWhen(match.scheduled_at)}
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
						{(isHost || isOpponent) && match.status === 'scheduled' && (
							<Button size="lg" onClick={() => setResultOpen(true)}>
								{t('result.propose')}
							</Button>
						)}
						{(isHost || isOpponent) && match.status !== 'finished' && (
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

			{/* хост шукає суперника → може покликати конкретного гравця (та сама форма, що при створенні) */}
			{isHost && seeking && (
				<Card className="flex flex-col gap-3 p-5">
					<h3 className="text-sm font-semibold">{t('friendly.invite')}</h3>
					<p className="text-xs text-text-muted">{t('friendly.inviteHint')}</p>
					<div className="flex flex-wrap items-end gap-2">
						<span className="min-w-40 flex-1">
							<Select<string>
								aria-label={t('friendly.invite')}
								value={inviteId}
								onChange={setInviteId}
								options={[{ value: '', label: t('participants.choosePlayer') }, ...playerOptions]}
							/>
						</span>
						<Button loading={invite.isPending} disabled={!inviteId} onClick={() => invite.mutate()}>
							{t('friendly.sendInvite')}
						</Button>
					</div>
					{invite.isError && <p className="text-xs text-danger">{t('common.error')}</p>}
				</Card>
			)}

			{/* матч із гостем → вказати, хто то насправді був */}
			{isHost && guestSide && match.status === 'scheduled' && (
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

			{/* хто проситься (бачить лише хост закритого івенту) */}
			{isHost && joinRequests.length > 0 && (
				<Card className="flex flex-col gap-3 p-5">
					<h3 className="text-sm font-semibold">
						{t('friendly.requests')} · {joinRequests.length}
					</h3>
					<ul className="flex flex-col divide-y divide-border">
						{joinRequests.map((r) => {
							const who = userNames[r.requested_by]
							return (
								<li key={r.id} className="flex flex-wrap items-center gap-2 py-2.5 sm:gap-3">
									{who?.avatar ? (
										<img src={who.avatar} alt="" className="size-9 rounded-full object-cover" />
									) : (
										<span className="flex size-9 items-center justify-center rounded-full bg-surface-2 text-text-muted">
											<UserIcon size={17} />
										</span>
									)}
									<Link
										to={`/players/${r.requested_by}`}
										className="min-w-0 flex-1 basis-32 truncate text-sm font-medium hover:underline"
									>
										{who?.name ?? '—'}
									</Link>
									<span className="ml-auto flex shrink-0 gap-2">
										<Button
											size="sm"
											loading={respondJoin.isPending}
											onClick={() => respondJoin.mutate({ requestId: r.id, accept: true })}
										>
											{t('friendly.accept')}
										</Button>
										<Button
											size="sm"
											variant="secondary"
											loading={respondJoin.isPending}
											onClick={() => respondJoin.mutate({ requestId: r.id, accept: false })}
										>
											{t('friendly.decline')}
										</Button>
									</span>
								</li>
							)
						})}
					</ul>
				</Card>
			)}

			{resultOpen && (
				<ResultModal
					match={match}
					names={{
						...(match.side1_id
							? { [match.side1_id]: { name: side1[0]?.name ?? '—', avatar: null } }
							: {}),
						...(match.side2_id
							? {
									[match.side2_id]: {
										name: side2[0]?.name ?? t('friendly.guest'),
										avatar: null,
									},
								}
							: {}),
					}}
					gamesPerSet={6}
					setsToWin={2}
					mode={side2.length === 0 ? 'submit' : 'propose'}
					onClose={() => {
						setResultOpen(false)
						invalidate()
					}}
				/>
			)}
		</section>
	)
}
