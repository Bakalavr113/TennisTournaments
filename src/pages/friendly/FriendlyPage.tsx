import { useMutation, useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate } from 'react-router'
import {
	Badge,
	BorderLoader,
	Button,
	Card,
	DropdownMenu,
	EmptyState,
	Modal,
	Select,
	Spinner,
	Tabs,
	UserIcon,
} from '../../components/ui'
import { useAuth } from '../../lib/auth'
import type { MatchRow } from '../../lib/bracket'
import { useRespondResult } from '../../lib/notifications'
import { supabase } from '../../lib/supabase'
import { ResultModal } from '../tournaments/ResultModal'
import { fmtWhen, useBoard, useInvalidateFriendly, useMyFriendly } from './friendlyData'

type Tab = 'board' | 'mine'

/** Парний товариський: партнер + двоє суперників, згода всіх трьох. */
function DoublesModal({ onClose }: { onClose: () => void }) {
	const { t } = useTranslation()
	const { session } = useAuth()
	const invalidate = useInvalidateFriendly()
	const [partner, setPartner] = useState('')
	const [opp1, setOpp1] = useState('')
	const [opp2, setOpp2] = useState('')
	const { data: candidates } = useQuery({
		queryKey: ['players'],
		queryFn: async () => {
			const { data, error } = await supabase.from('profiles').select('*')
			if (error) throw error
			return data
		},
	})
	const options = (candidates ?? [])
		.filter((p) => p.id !== session?.user.id && !p.is_banned && p.is_onboarding_finished)
		.map((p) => ({ value: p.id, label: `${p.first_name ?? ''} ${p.last_name ?? ''}`.trim() }))
		.sort((a, b) => a.label.localeCompare(b.label, 'uk'))
	const picked = [partner, opp1, opp2]
	const valid = picked.every(Boolean) && new Set(picked).size === 3
	const create = useMutation({
		mutationFn: async () => {
			const { error } = await supabase.rpc('create_friendly_doubles', {
				p_partner: partner,
				p_opp1: opp1,
				p_opp2: opp2,
			})
			if (error) throw error
		},
		onSuccess: async () => {
			await invalidate()
			onClose()
		},
	})
	const pick = (label: string, value: string, onChange: (v: string) => void) => (
		<Select<string>
			aria-label={label}
			value={value}
			onChange={onChange}
			options={[
				{ value: '', label },
				...options.filter((o) => !picked.includes(o.value) || o.value === value),
			]}
		/>
	)
	return (
		<Modal
			open
			onClose={onClose}
			title={t('friendly.doubles')}
			footer={
				<>
					<Button variant="secondary" onClick={onClose}>
						{t('settings.cancel')}
					</Button>
					<Button loading={create.isPending} disabled={!valid} onClick={() => create.mutate()}>
						{t('friendly.challenge')}
					</Button>
				</>
			}
		>
			<div className="flex flex-col gap-3">
				<p className="text-sm text-text-muted">{t('friendly.doublesHint')}</p>
				{pick(t('friendly.partner'), partner, setPartner)}
				{pick(t('friendly.opponentN', { n: 1 }), opp1, setOpp1)}
				{pick(t('friendly.opponentN', { n: 2 }), opp2, setOpp2)}
				{create.isError && <p className="text-xs text-danger">{t('common.error')}</p>}
			</div>
		</Modal>
	)
}

/** «Вказати, хто то був»: обрати реального суперника для гостьового матчу. */
function AssignGuestModal({ match, onClose }: { match: MatchRow; onClose: () => void }) {
	const { t } = useTranslation()
	const { session } = useAuth()
	const invalidate = useInvalidateFriendly()
	const [userId, setUserId] = useState('')
	const { data: candidates } = useQuery({
		queryKey: ['players'],
		queryFn: async () => {
			const { data, error } = await supabase.from('profiles').select('*')
			if (error) throw error
			return data
		},
	})
	const options = (candidates ?? [])
		.filter((p) => p.id !== session?.user.id && !p.is_banned && p.is_onboarding_finished)
		.map((p) => ({ value: p.id, label: `${p.first_name ?? ''} ${p.last_name ?? ''}`.trim() }))
		.sort((a, b) => a.label.localeCompare(b.label, 'uk'))
	const assign = useMutation({
		mutationFn: async () => {
			const { error } = await supabase.rpc('assign_guest_opponent', {
				p_match_id: match.id,
				p_user: userId,
			})
			if (error) throw error
		},
		onSuccess: async () => {
			await invalidate()
			onClose()
		},
	})
	return (
		<Modal
			open
			onClose={onClose}
			title={t('friendly.assign')}
			footer={
				<>
					<Button variant="secondary" onClick={onClose}>
						{t('settings.cancel')}
					</Button>
					<Button loading={assign.isPending} disabled={!userId} onClick={() => assign.mutate()}>
						{t('auth.save')}
					</Button>
				</>
			}
		>
			<div className="flex flex-col gap-3">
				<Select<string>
					value={userId}
					onChange={setUserId}
					options={[{ value: '', label: t('participants.choosePlayer') }, ...options]}
				/>
				{assign.isError && <p className="text-xs text-danger">{t('common.error')}</p>}
			</div>
		</Modal>
	)
}

/** Мої товариські матчі: запрошення, запити до моїх івентів, рахунок. */
function MyMatches() {
	const { t } = useTranslation()
	const { session } = useAuth()
	const myId = session?.user.id
	const { data } = useMyFriendly(myId)
	const respond = useRespondResult()
	const invalidate = useInvalidateFriendly()
	const [resultMatch, setResultMatch] = useState<{
		match: MatchRow
		mode: 'submit' | 'propose'
	} | null>(null)
	const [assignMatch, setAssignMatch] = useState<MatchRow | null>(null)
	const [actingId, setActingId] = useState<string | null>(null)

	const cancel = useMutation({
		mutationFn: async (matchId: string) => {
			const { error } = await supabase.rpc('cancel_friendly_match', { p_match_id: matchId })
			if (error) throw error
		},
		onSuccess: invalidate,
	})
	const respondInvite = useMutation({
		mutationFn: async ({ matchId, accept }: { matchId: string; accept: boolean }) => {
			const { error } = await supabase.rpc('respond_friendly_invite', {
				p_match_id: matchId,
				p_accept: accept,
			})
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

	const matches = data?.matches ?? []
	const guests = data?.guests ?? new Set<string>()
	if (!myId) return null
	if (matches.length === 0)
		return <p className="text-sm text-text-muted">{t('friendly.mineEmpty')}</p>
	const names = data?.names ?? {}
	const userNames = data?.userNames ?? {}
	const proposals = data?.proposals ?? {}
	const requests = data?.requests ?? []
	const anyError = cancel.isError || respond.isError || respondInvite.isError || respondJoin.isError

	return (
		<div className="flex flex-col gap-2">
			<ul className="flex flex-col gap-2">
				{matches.map((m) => {
					const seek = !m.side2_id
					const guest = !!m.side2_id && guests.has(m.side2_id)
					const sideName = (sid: string | null) =>
						sid && guests.has(sid) ? t('friendly.guest') : (names[sid ?? '']?.name ?? '—')
					const myInvite = requests.find(
						(r) => r.match_id === m.id && r.kind === 'invite' && r.user_id === myId,
					)
					const hasInvites = requests.some((r) => r.match_id === m.id && r.kind === 'invite')
					const joinRequests = requests.filter((r) => r.match_id === m.id && r.kind === 'join')
					const pr = proposals[m.id]
					const pending = pr?.status === 'pending'
					const mineProposed = pending && pr.proposed_by === myId
					const meta = [
						fmtWhen(m.scheduled_at),
						[m.location, m.court ? t('groups.court', { n: m.court }) : null]
							.filter(Boolean)
							.join(' · ') || null,
						m.rated ? null : t('friendly.unrated'),
						m.status === 'scheduled' && m.deadline_at
							? t('friendly.scoreUntil', { date: fmtWhen(m.deadline_at) })
							: null,
					].filter(Boolean)
					const busy =
						(respondInvite.isPending || respondJoin.isPending || cancel.isPending) &&
						actingId === m.id
					return (
						<li key={m.id}>
							<BorderLoader loading={busy}>
								<Card className="relative flex flex-col gap-2 p-4 text-sm transition-colors hover:border-primary/40">
									<Link
										to={`/friendly/${m.id}`}
										aria-label={t('friendly.openDetails')}
										className="absolute inset-0 z-0 rounded-(--radius-lg)"
									/>
									{/* сторони */}
									<div className="pointer-events-none relative z-10 flex flex-wrap items-center gap-2">
										<span className="min-w-0 flex-1 truncate font-medium">
											{sideName(m.side1_id)}
											<span className="text-text-muted"> vs </span>
											{seek ? (
												<span className="font-normal text-text-muted italic">
													{t('friendly.seeking')}
												</span>
											) : (
												sideName(m.side2_id)
											)}
										</span>
										{seek && m.is_open !== null && (
											<Badge tone={m.is_open ? 'primary' : 'neutral'}>
												{m.is_open ? t('friendly.openBadge') : t('friendly.closedBadge')}
											</Badge>
										)}
										{m.status === 'pending' && !seek && !myInvite && hasInvites && (
											<Badge tone="accent">{t('friendly.awaitingAccept')}</Badge>
										)}
										{mineProposed && <Badge tone="accent">{t('result.awaitingOpponent')}</Badge>}
									</div>
									{meta.length > 0 && (
										<div className="pointer-events-none relative z-10 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-text-muted">
											{meta.map((bit) => (
												<span key={bit as string}>{bit}</span>
											))}
										</div>
									)}
									{/* дії */}
									<div className="relative z-10 flex flex-wrap items-center justify-end gap-2">
										{myInvite && (
											<>
												<Button
													size="sm"
													loading={respondInvite.isPending && actingId === m.id}
													onClick={() => {
														setActingId(m.id)
														respondInvite.mutate({ matchId: m.id, accept: true })
													}}
												>
													{t('friendly.accept')}
												</Button>
												<Button
													size="sm"
													variant="secondary"
													loading={respondInvite.isPending && actingId === m.id}
													onClick={() => {
														setActingId(m.id)
														respondInvite.mutate({ matchId: m.id, accept: false })
													}}
												>
													{t('friendly.decline')}
												</Button>
											</>
										)}
										{m.status === 'scheduled' && pending && !mineProposed && (
											<>
												<span className="min-w-0 flex-1 truncate text-xs text-text-muted">
													{t('result.opponentProposed', {
														winner: names[pr.winner_side_id]?.name ?? '—',
														score: pr.score ?? 'w/o',
													})}
												</span>
												<Button
													size="sm"
													loading={respond.isPending}
													onClick={() =>
														respond.mutate(
															{ matchId: m.id, accept: true },
															{ onSuccess: () => invalidate() },
														)
													}
												>
													{t('result.confirm')}
												</Button>
												<Button
													size="sm"
													variant="secondary"
													loading={respond.isPending}
													onClick={() =>
														respond.mutate(
															{ matchId: m.id, accept: false },
															{ onSuccess: () => invalidate() },
														)
													}
												>
													{t('result.reject')}
												</Button>
											</>
										)}
										{m.status === 'scheduled' && guest && (
											<Button size="sm" variant="ghost" onClick={() => setAssignMatch(m)}>
												{t('friendly.assign')}
											</Button>
										)}
										{m.status === 'scheduled' && !pending && (
											<Button
												size="sm"
												variant="secondary"
												onClick={() =>
													setResultMatch({ match: m, mode: guest ? 'submit' : 'propose' })
												}
											>
												{t('result.propose')}
											</Button>
										)}
										{!myInvite && (
											<button
												type="button"
												aria-label={t('friendly.cancel')}
												title={t('friendly.cancel')}
												onClick={() => {
													setActingId(m.id)
													cancel.mutate(m.id)
												}}
												className="flex size-8 items-center justify-center rounded-(--radius-sm) text-text-muted transition-colors hover:bg-danger/10 hover:text-danger"
											>
												✕
											</button>
										)}
									</div>
									{/* хто проситься (закритий івент) */}
									{seek && joinRequests.length > 0 && (
										<div className="relative z-10 flex flex-col gap-2 border-t border-border/60 pt-2">
											{joinRequests.map((r) => (
												<div key={r.id} className="flex flex-wrap items-center gap-2">
													<span className="min-w-0 flex-1 truncate text-xs">
														{t('friendly.wantsToJoin', {
															name: userNames[r.requested_by]?.name ?? '—',
														})}
													</span>
													<Button
														size="sm"
														loading={respondJoin.isPending && actingId === m.id}
														onClick={() => {
															setActingId(m.id)
															respondJoin.mutate({ requestId: r.id, accept: true })
														}}
													>
														{t('friendly.accept')}
													</Button>
													<Button
														size="sm"
														variant="secondary"
														loading={respondJoin.isPending && actingId === m.id}
														onClick={() => {
															setActingId(m.id)
															respondJoin.mutate({ requestId: r.id, accept: false })
														}}
													>
														{t('friendly.decline')}
													</Button>
												</div>
											))}
										</div>
									)}
								</Card>
							</BorderLoader>
						</li>
					)
				})}
			</ul>
			{anyError && <p className="text-xs text-danger">{t('common.error')}</p>}
			{resultMatch && (
				<ResultModal
					match={resultMatch.match}
					names={{
						...names,
						...(resultMatch.match.side2_id && guests.has(resultMatch.match.side2_id)
							? { [resultMatch.match.side2_id]: { name: t('friendly.guest'), avatar: null } }
							: {}),
					}}
					gamesPerSet={6}
					setsToWin={2}
					mode={resultMatch.mode}
					onClose={() => {
						setResultMatch(null)
						invalidate()
					}}
				/>
			)}
			{assignMatch && <AssignGuestModal match={assignMatch} onClose={() => setAssignMatch(null)} />}
		</div>
	)
}

/** «Викликати на матч» на профілі іншого гравця — надсилає запрошення. */
export function ChallengeButton({ opponentId }: { opponentId: string }) {
	const { t } = useTranslation()
	const { session, profile, profileComplete } = useAuth()
	const invalidate = useInvalidateFriendly()
	const challenge = useMutation({
		mutationFn: async () => {
			const { error } = await supabase.rpc('create_friendly_match', { p_opponent: opponentId })
			if (error) throw error
		},
		onSuccess: invalidate,
	})
	if (!session || !profileComplete || profile?.is_banned) return null
	if (challenge.isSuccess) return <Badge tone="primary">{t('friendly.challenged')}</Badge>
	return (
		<span className="flex flex-col items-end gap-1">
			<Button
				size="sm"
				variant="secondary"
				loading={challenge.isPending}
				onClick={() => challenge.mutate()}
			>
				{t('friendly.challenge')}
			</Button>
			{challenge.isError && <span className="text-xs text-danger">{t('common.error')}</span>}
		</span>
	)
}

/** /friendly: дошка івентів + мої матчі. */
export function FriendlyPage() {
	const { t } = useTranslation()
	const navigate = useNavigate()
	const { session, profile, profileComplete } = useAuth()
	const myId = session?.user.id
	const { data, isLoading } = useBoard(myId)
	const { data: mine } = useMyFriendly(myId)
	const invalidate = useInvalidateFriendly()
	const canAct = !!session && profileComplete && !profile?.is_banned
	const [tab, setTab] = useState<Tab>('board')
	const [joiningId, setJoiningId] = useState<string | null>(null)
	const [doublesOpen, setDoublesOpen] = useState(false)

	const join = useMutation({
		mutationFn: async (matchId: string) => {
			const { error } = await supabase.rpc('request_join_friendly', { p_match_id: matchId })
			if (error) throw error
		},
		onSuccess: invalidate,
	})
	const guest = useMutation({
		mutationFn: async () => {
			const { error } = await supabase.rpc('create_guest_match')
			if (error) throw error
		},
		onSuccess: async () => {
			setTab('mine')
			await invalidate()
		},
	})

	const rows = data?.rows ?? []
	const hosts = data?.hosts ?? {}
	const requested = data?.requested ?? new Set<string>()
	const mineCount = (mine?.matches ?? []).length
	const openRequests = (mine?.requests ?? []).filter(
		(r) => r.user_id === myId && r.status === 'pending',
	).length

	return (
		<section className="flex flex-col gap-4">
			<div className="flex flex-wrap items-center gap-2">
				<h2 className="text-xl font-semibold">{t('friendly.title')}</h2>
				{canAct && (
					<span className="ml-auto flex items-center gap-2">
						<Button size="sm" onClick={() => navigate('/friendly/new')}>
							{t('friendly.create')}
						</Button>
						<DropdownMenu
							ariaLabel={t('friendly.moreWays')}
							items={[
								{ label: t('friendly.doubles'), onClick: () => setDoublesOpen(true) },
								{ label: t('friendly.guestMatch'), onClick: () => guest.mutate() },
							]}
						/>
					</span>
				)}
			</div>
			<p className="text-sm text-text-muted">{t('friendly.hint')}</p>
			{(join.isError || guest.isError) && (
				<p className="text-sm text-danger">{t('common.error')}</p>
			)}

			<Tabs<Tab>
				tabs={[
					{ value: 'board', label: t('friendly.board') },
					{
						value: 'mine',
						label: openRequests
							? `${t('friendly.mine')} · ${openRequests}`
							: mineCount
								? `${t('friendly.mine')} · ${mineCount}`
								: t('friendly.mine'),
					},
				]}
				value={tab}
				onChange={setTab}
			/>

			{tab === 'mine' ? (
				<MyMatches />
			) : isLoading ? (
				<div className="flex min-h-[20dvh] items-center justify-center text-text-muted">
					<Spinner size={26} />
				</div>
			) : rows.length === 0 ? (
				<EmptyState title={t('friendly.boardEmpty')} />
			) : (
				<ul className="flex flex-col gap-2">
					{rows.map((m) => {
						const host = m.side1_id ? hosts[m.side1_id] : undefined
						const mineSeek = host?.user_id === myId
						const myLevel = profile?.level_singles ?? null
						const gated =
							(m.level_min !== null || m.level_max !== null) &&
							(myLevel === null || myLevel < (m.level_min ?? 1) || myLevel > (m.level_max ?? 7))
						const joining = join.isPending && joiningId === m.id
						const meta = [
							fmtWhen(m.scheduled_at),
							[m.location, m.court ? t('groups.court', { n: m.court }) : null]
								.filter(Boolean)
								.join(' · ') || null,
						].filter(Boolean)
						return (
							<li key={m.id}>
								<BorderLoader loading={joining}>
									<Card className="relative flex flex-col gap-2 p-4 text-sm transition-colors hover:border-primary/40">
										{/* whole card opens the details; actions sit above it */}
										<Link
											to={`/friendly/${m.id}`}
											aria-label={t('friendly.openDetails')}
											className="absolute inset-0 z-0 rounded-(--radius-lg)"
										/>
										<div className="pointer-events-none relative z-10 flex flex-wrap items-center gap-2">
											{host?.avatar ? (
												<img
													src={host.avatar}
													alt=""
													className="size-8 rounded-full object-cover"
												/>
											) : (
												<span className="flex size-8 items-center justify-center rounded-full bg-surface-2 text-text-muted">
													<UserIcon size={16} />
												</span>
											)}
											<span className="min-w-0 flex-1 truncate font-medium">
												{host?.name ?? '—'}
											</span>
											{m.is_open !== null && (
												<Badge tone={m.is_open ? 'primary' : 'neutral'}>
													{m.is_open ? t('friendly.openBadge') : t('friendly.closedBadge')}
												</Badge>
											)}
											{(m.level_min !== null || m.level_max !== null) && (
												<Badge tone="neutral">
													{t('friendly.levelBadge', {
														range: `${m.level_min ?? 1}–${m.level_max ?? 7}`,
													})}
												</Badge>
											)}
											{!m.rated && <Badge tone="neutral">{t('friendly.unrated')}</Badge>}
										</div>
										{(meta.length > 0 || m.note) && (
											<div className="pointer-events-none relative z-10 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-text-muted">
												{meta.map((bit) => (
													<span key={bit as string}>{bit}</span>
												))}
												{m.note && <span className="truncate italic">{m.note}</span>}
											</div>
										)}
										<div className="relative z-10 flex items-center justify-end gap-2">
											{mineSeek ? (
												<Badge tone="primary">{t('friendly.yourSeek')}</Badge>
											) : requested.has(m.id) ? (
												<Badge tone="accent">{t('friendly.joinRequested')}</Badge>
											) : gated ? (
												<span className="text-xs text-text-muted">
													{t('friendly.levelBlocked')}
												</span>
											) : canAct ? (
												<Button
													size="sm"
													variant="secondary"
													loading={joining}
													onClick={() => {
														setJoiningId(m.id)
														join.mutate(m.id)
													}}
												>
													{m.is_open ? t('friendly.join') : t('friendly.askJoin')}
												</Button>
											) : null}
										</div>
									</Card>
								</BorderLoader>
							</li>
						)
					})}
				</ul>
			)}

			{doublesOpen && <DoublesModal onClose={() => setDoublesOpen(false)} />}
		</section>
	)
}
