import { useMutation } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate } from 'react-router'
import {
	Badge,
	BorderLoader,
	Button,
	Card,
	EmptyState,
	Input,
	Select,
	Spinner,
	Tabs,
} from '../../components/ui'
import { useAuth } from '../../lib/auth'
import type { MatchRow } from '../../lib/bracket'
import { CLUBS } from '../../lib/clubs'
import { useRespondResult } from '../../lib/notifications'
import { supabase } from '../../lib/supabase'
import { BoardCard } from './BoardCard'
import { FriendlyResultModal } from './FriendlyResultModal'
import {
	fmtDuration,
	fmtWhen,
	useBoard,
	useInvalidateFriendly,
	useMyFriendly,
} from './friendlyData'

type Tab = 'board' | 'mine'

/** Мої товариські матчі: запрошення, запити до моїх івентів, рахунок. */
function MyMatches() {
	const { t } = useTranslation()
	const { session, isAdmin } = useAuth()
	const myId = session?.user.id
	const { data } = useMyFriendly(myId)
	const respond = useRespondResult()
	const invalidate = useInvalidateFriendly()
	const [resultMatch, setResultMatch] = useState<{
		match: MatchRow
		opponentName: string
		needsConfirm: boolean
	} | null>(null)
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
	const isDone = (m: MatchRow) => m.status === 'finished' || m.status === 'walkover'
	const groups = [
		[t('friendly.groupActive'), matches.filter((m) => !isDone(m))] as const,
		[t('friendly.groupDone'), matches.filter(isDone)] as const,
	].filter(([, list]) => list.length > 0)

	return (
		<div className="flex flex-col gap-5">
			{groups.map(([label, list]) => (
				<div key={label} className="flex flex-col gap-2">
					<div className="flex items-center gap-2">
						<h3 className="text-xs font-semibold uppercase tracking-wider text-text-muted">
							{label}
						</h3>
						<span className="text-xs text-text-muted">· {list.length}</span>
						<span className="h-px flex-1 bg-border" />
					</div>
					<ul className="flex flex-col gap-2">
						{list.map((m) => {
							const seek = !m.side2_id
							const anon = !!m.side2_id && guests.has(m.side2_id)
							const sideName = (sid: string | null) =>
								sid && guests.has(sid) ? t('friendly.guest') : (names[sid ?? '']?.name ?? '—')
							const myInvite = requests.find(
								(r) => r.match_id === m.id && r.kind === 'invite' && r.user_id === myId,
							)
							const hasInvites = requests.some((r) => r.match_id === m.id && r.kind === 'invite')
							const joinRequests = requests.filter((r) => r.match_id === m.id && r.kind === 'join')
							const done = isDone(m)
							const pr = proposals[m.id]
							const pending = pr?.status === 'pending'
							const mineProposed = pending && pr.proposed_by === myId
							const meta = [
								done ? (m.score ?? 'w/o') : null,
								[fmtWhen(m.scheduled_at), fmtDuration(m.duration_minutes)]
									.filter(Boolean)
									.join(' · ') || null,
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
												<span className="min-w-36 flex-1 truncate font-medium">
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
												{done && <Badge tone="neutral">{t('friendly.finished')}</Badge>}
												{!done && m.is_open !== null && (
													<Badge tone={m.is_open ? 'primary' : 'neutral'}>
														{m.is_open ? t('friendly.openBadge') : t('friendly.private')}
													</Badge>
												)}
												{m.status === 'pending' && !seek && !myInvite && hasInvites && (
													<Badge tone="accent">{t('friendly.awaitingAccept')}</Badge>
												)}
												{mineProposed && (
													<Badge tone="accent">{t('result.awaitingOpponent')}</Badge>
												)}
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
												{m.status === 'scheduled' && pending && (!mineProposed || isAdmin) && (
													<>
														<span className="min-w-0 flex-1 truncate text-xs text-text-muted">
															{t('result.playerProposed', {
																by: userNames[pr.proposed_by]?.name ?? '—',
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
												{!done && !pending && (
													<Button
														size="sm"
														variant="secondary"
														onClick={() =>
															setResultMatch({
																match: m,
																opponentName:
																	anon || seek ? t('friendly.guest') : sideName(m.side2_id),
																needsConfirm: !anon && !seek,
															})
														}
													>
														{t('result.propose')}
													</Button>
												)}
												{!myInvite && !done && (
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
				</div>
			))}
			{anyError && <p className="text-xs text-danger">{t('common.error')}</p>}
			{resultMatch && (
				<FriendlyResultModal
					matchId={resultMatch.match.id}
					myName={t('friendly.you')}
					opponentName={resultMatch.opponentName}
					needsConfirm={resultMatch.needsConfirm}
					onClose={() => {
						setResultMatch(null)
						invalidate()
					}}
				/>
			)}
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
	const [query, setQuery] = useState('')
	const [clubFilter, setClubFilter] = useState('all')
	const [formatFilter, setFormatFilter] = useState('all')
	const [levelFilter, setLevelFilter] = useState('all')

	const join = useMutation({
		mutationFn: async (matchId: string) => {
			const { error } = await supabase.rpc('request_join_friendly', { p_match_id: matchId })
			if (error) throw error
		},
		onSuccess: invalidate,
	})

	const rows = data?.rows ?? []
	const hosts = data?.hosts ?? {}
	const sideNames = data?.sideNames ?? {}
	const capacityOf = data?.capacityOf ?? {}
	const mineSides = data?.mineSides ?? new Set<string>()
	const requested = data?.requested ?? new Set<string>()
	const myLevel = profile?.level_singles ?? null
	const levelGated = (m: MatchRow) =>
		(m.level_min !== null || m.level_max !== null) &&
		(myLevel === null || myLevel < (m.level_min ?? 1) || myLevel > (m.level_max ?? 7))

	const needle = query.trim().toLowerCase()
	const filtered = rows.filter((m) => {
		const slots = capacityOf[m.id]
		if (formatFilter !== 'all') {
			const isDoubles = slots?.capacity === 2
			if ((formatFilter === 'doubles') !== isDoubles) return false
		}
		if (clubFilter !== 'all' && m.location !== clubFilter) return false
		if (levelFilter === 'fits' && levelGated(m)) return false
		if (levelFilter !== 'all' && levelFilter !== 'fits') {
			const lvl = Number(levelFilter)
			if (lvl < (m.level_min ?? 1) || lvl > (m.level_max ?? 7)) return false
		}
		if (needle) {
			const names = [
				...(m.side1_id ? (sideNames[m.side1_id] ?? []) : []),
				...(m.side2_id ? (sideNames[m.side2_id] ?? []) : []),
			]
			const haystack = [...names, m.location ?? '', m.note ?? ''].join(' ').toLowerCase()
			if (!haystack.includes(needle)) return false
		}
		return true
	})

	// групування за днем, щоб дошка читалася як розклад
	const dayKey = (m: MatchRow) => {
		if (!m.scheduled_at) return 'none'
		const d = new Date(m.scheduled_at)
		const today = new Date()
		const diff = Math.round(
			(new Date(d.toDateString()).getTime() - new Date(today.toDateString()).getTime()) /
				86_400_000,
		)
		if (diff <= 0) return 'today'
		if (diff === 1) return 'tomorrow'
		return 'later'
	}
	const order = ['today', 'tomorrow', 'later', 'none'] as const
	const labels: Record<(typeof order)[number], string> = {
		today: t('friendly.today'),
		tomorrow: t('friendly.tomorrow'),
		later: t('friendly.later'),
		none: t('friendly.noTime'),
	}
	const groups = order
		.map((key) => [labels[key], filtered.filter((m) => dayKey(m) === key)] as const)
		.filter(([, list]) => list.length > 0)
	const mineCount = (mine?.matches ?? []).length
	const openRequests = (mine?.requests ?? []).filter(
		(r) => r.user_id === myId && r.status === 'pending',
	).length

	return (
		<section className="flex flex-col gap-4">
			<div className="flex flex-wrap items-center gap-2">
				<h2 className="text-xl font-semibold">{t('friendly.title')}</h2>
				{canAct && (
					<Button size="sm" className="ml-auto" onClick={() => navigate('/friendly/new')}>
						{t('friendly.create')}
					</Button>
				)}
			</div>
			<p className="text-sm text-text-muted">{t('friendly.hint')}</p>
			{join.isError && <p className="text-sm text-danger">{t('common.error')}</p>}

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
			) : (
				<>
					{/* фільтри: пошук, клуб, рівень, формат */}
					<div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
						<div className="col-span-2 sm:min-w-52 sm:flex-1">
							<Input
								placeholder={t('friendly.searchPlaceholder')}
								value={query}
								onChange={(e) => setQuery(e.target.value)}
							/>
						</div>
						<Select<string>
							aria-label={t('friendly.filterClub')}
							value={clubFilter}
							onChange={setClubFilter}
							options={[
								{ value: 'all', label: `${t('friendly.filterClub')}: ${t('filters.all')}` },
								...CLUBS.map((c) => ({ value: c, label: c.replace(/^Ужгород,\s*/, '') })),
							]}
						/>
						<Select<string>
							aria-label={t('friendly.filterFormat')}
							value={formatFilter}
							onChange={setFormatFilter}
							options={[
								{ value: 'all', label: `${t('friendly.filterFormat')}: ${t('filters.all')}` },
								{ value: 'singles', label: t('adminT.singles') },
								{ value: 'doubles', label: t('adminT.doubles') },
							]}
						/>
						<Select<string>
							aria-label={t('friendly.filterLevel')}
							value={levelFilter}
							onChange={setLevelFilter}
							options={[
								{ value: 'all', label: `${t('friendly.filterLevel')}: ${t('filters.all')}` },
								{ value: 'fits', label: t('friendly.filterFits') },
								...Array.from({ length: 7 }, (_, i) => ({
									value: String(i + 1),
									label: `${t('filters.level')} ${i + 1}`,
								})),
							]}
						/>
					</div>

					{isLoading ? (
						<div className="flex min-h-[20dvh] items-center justify-center text-text-muted">
							<Spinner size={26} />
						</div>
					) : groups.length === 0 ? (
						<EmptyState
							title={rows.length === 0 ? t('friendly.boardEmpty') : t('friendly.nothingFound')}
						/>
					) : (
						<div className="flex flex-col gap-5">
							{groups.map(([label, list]) => (
								<div key={label} className="flex flex-col gap-2">
									<div className="flex items-center gap-2">
										<h3 className="text-xs font-semibold uppercase tracking-wider text-text-muted">
											{label}
										</h3>
										<span className="text-xs text-text-muted">· {list.length}</span>
										<span className="h-px flex-1 bg-border" />
									</div>
									{list.map((m) => {
										const slots = capacityOf[m.id] ?? { capacity: 1, mine: 1, theirs: 0 }
										const sides = m.side1_id ? (sideNames[m.side1_id] ?? []) : []
										return (
											<BoardCard
												key={m.id}
												match={m}
												host={m.side1_id ? hosts[m.side1_id] : undefined}
												partners={sides.slice(1)}
												opponents={m.side2_id ? (sideNames[m.side2_id] ?? []) : []}
												slots={slots}
												mine={
													(!!m.side1_id && mineSides.has(m.side1_id)) ||
													(!!m.side2_id && mineSides.has(m.side2_id))
												}
												requested={requested.has(m.id)}
												gated={levelGated(m)}
												canAct={canAct}
												joining={join.isPending && joiningId === m.id}
												onJoin={() => {
													setJoiningId(m.id)
													join.mutate(m.id)
												}}
											/>
										)
									})}
								</div>
							))}
						</div>
					)}
				</>
			)}
		</section>
	)
}
