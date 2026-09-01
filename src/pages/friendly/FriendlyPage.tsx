import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
	Badge,
	Button,
	Card,
	ClockIcon,
	DateTimePicker,
	EmptyState,
	Input,
	LocationIcon,
	Modal,
	Select,
	Spinner,
	Tabs,
	UserIcon,
} from '../../components/ui'
import { useAuth } from '../../lib/auth'
import type { MatchRow } from '../../lib/bracket'
import type { Database } from '../../lib/database.types'
import { useRespondResult } from '../../lib/notifications'
import { supabase } from '../../lib/supabase'
import type { NameMap } from '../tournaments/Bracket'
import type { ProposalMap } from '../tournaments/matchState'
import { ResultModal } from '../tournaments/ResultModal'

const KEY = ['friendly']
type FriendlyRequest = Database['public']['Tables']['friendly_requests']['Row']
type Tab = 'board' | 'mine'

const displayName = (n: { first_name: string | null; last_name: string | null } | undefined) =>
	n ? `${n.first_name ?? ''} ${n.last_name ?? ''}`.trim() || '—' : '—'
const fmtWhen = (iso: string | null) =>
	iso
		? new Date(iso).toLocaleString('uk-UA', {
				day: 'numeric',
				month: 'short',
				hour: '2-digit',
				minute: '2-digit',
			})
		: null

const useInvalidateFriendly = () => {
	const queryClient = useQueryClient()
	return () =>
		Promise.all([
			queryClient.invalidateQueries({ queryKey: KEY }),
			queryClient.invalidateQueries({ queryKey: ['notifications'] }),
		])
}

/** Мої товариські: запрошення в обидва боки, мої івенти із запитами, заплановані матчі. */
function useMyFriendly(myId: string | undefined) {
	return useQuery({
		queryKey: [...KEY, 'mine', myId],
		enabled: !!myId,
		queryFn: async () => {
			const empty = {
				matches: [] as MatchRow[],
				names: {} as NameMap,
				proposals: {} as ProposalMap,
				requests: [] as FriendlyRequest[],
				userNames: {} as NameMap,
				guests: new Set<string>(),
			}
			const { data: mine, error: e1 } = await supabase
				.from('participant_members')
				.select('participant_id')
				.is('tournament_id', null)
				.eq('user_id', myId as string)
			if (e1) throw e1
			const pids = (mine ?? []).map((m) => m.participant_id)
			if (pids.length === 0) return empty
			const list = pids.join(',')
			const { data: matches, error: e2 } = await supabase
				.from('matches')
				.select('*')
				.is('tournament_id', null)
				.in('status', ['pending', 'scheduled'])
				.or(`side1_id.in.(${list}),side2_id.in.(${list})`)
				.order('created_at', { ascending: false })
			if (e2) throw e2
			const rows = matches ?? []
			if (rows.length === 0) return empty
			const matchIds = rows.map((m) => m.id)
			const sideIds = Array.from(
				new Set(rows.flatMap((m) => [m.side1_id, m.side2_id]).filter((x): x is string => !!x)),
			)
			const [membersRes, proposalsRes, requestsRes] = await Promise.all([
				supabase
					.from('participant_members')
					.select('participant_id, user_id')
					.in('participant_id', sideIds),
				supabase.from('match_result_proposals').select('*').in('match_id', matchIds),
				supabase
					.from('friendly_requests')
					.select('*')
					.eq('status', 'pending')
					.in('match_id', matchIds),
			])
			if (membersRes.error) throw membersRes.error
			if (requestsRes.error) throw requestsRes.error
			const members = membersRes.data ?? []
			const requests = requestsRes.data ?? []
			const userIds = Array.from(
				new Set([...members.map((m) => m.user_id), ...requests.map((r) => r.requested_by)]),
			)
			const { data: nameRows } = await supabase
				.from('public_player_names')
				.select('*')
				.in('id', userIds)
			const userNames: NameMap = Object.fromEntries(
				(nameRows ?? []).map((n) => [
					n.id as string,
					{ name: displayName(n), avatar: n.avatar_url },
				]),
			)
			const names: NameMap = Object.fromEntries(
				sideIds.map((sid) => [
					sid,
					{
						name:
							members
								.filter((m) => m.participant_id === sid)
								.map((m) => userNames[m.user_id]?.name ?? '—')
								.join(' / ') || '—',
						avatar: null,
					},
				]),
			)
			const guests = new Set(
				sideIds.filter((sid) => !members.some((m) => m.participant_id === sid)),
			)
			return {
				matches: rows,
				names,
				proposals: Object.fromEntries(
					(proposalsRes.data ?? []).map((pr) => [pr.match_id, pr]),
				) as ProposalMap,
				requests,
				userNames,
				guests,
			}
		},
	})
}

/** Дошка івентів: товариські матчі, що чекають суперника. */
function useBoard(myId: string | undefined) {
	return useQuery({
		queryKey: [...KEY, 'board'],
		enabled: !!myId,
		queryFn: async () => {
			const { data: matches, error } = await supabase
				.from('matches')
				.select('*')
				.is('tournament_id', null)
				.is('side2_id', null)
				.eq('status', 'pending')
				.order('scheduled_at', { ascending: true, nullsFirst: false })
			if (error) throw error
			const rows = matches ?? []
			const sideIds = rows.map((m) => m.side1_id).filter((x): x is string => !!x)
			let hosts: Record<string, { user_id: string; name: string; avatar: string | null }> = {}
			if (sideIds.length > 0) {
				const { data: members } = await supabase
					.from('participant_members')
					.select('participant_id, user_id')
					.in('participant_id', sideIds)
				const userIds = Array.from(new Set((members ?? []).map((m) => m.user_id)))
				const { data: nameRows } = await supabase
					.from('public_player_names')
					.select('*')
					.in('id', userIds)
				const byUser = Object.fromEntries((nameRows ?? []).map((n) => [n.id as string, n]))
				hosts = Object.fromEntries(
					(members ?? []).map((m) => [
						m.participant_id,
						{
							user_id: m.user_id,
							name: displayName(byUser[m.user_id]),
							avatar: byUser[m.user_id]?.avatar_url ?? null,
						},
					]),
				)
			}
			const { data: myRequests } = await supabase
				.from('friendly_requests')
				.select('match_id')
				.eq('requested_by', myId as string)
				.eq('status', 'pending')
			return { rows, hosts, requested: new Set((myRequests ?? []).map((r) => r.match_id)) }
		},
	})
}

/** Створення івенту: відкритий / за запитом, рейтинговий, опис, місце, час, рівні. */
function CreateEventModal({ onClose }: { onClose: () => void }) {
	const { t } = useTranslation()
	const invalidate = useInvalidateFriendly()
	const [isOpen, setIsOpen] = useState(true)
	const [rated, setRated] = useState(true)
	const [note, setNote] = useState('')
	const [location, setLocation] = useState('')
	const [when, setWhen] = useState<Date | null>(null)
	const [levelMin, setLevelMin] = useState('')
	const [levelMax, setLevelMax] = useState('')

	const create = useMutation({
		mutationFn: async () => {
			const { error } = await supabase.rpc('create_friendly_event', {
				p_open: isOpen,
				p_rated: rated,
				p_note: note.trim() || undefined,
				p_location: location.trim() || undefined,
				p_scheduled_at: when ? when.toISOString() : undefined,
				p_level_min: levelMin ? Number(levelMin) : undefined,
				p_level_max: levelMax ? Number(levelMax) : undefined,
			})
			if (error) throw error
		},
		onSuccess: async () => {
			await invalidate()
			onClose()
		},
	})
	const levelOptions = [
		{ value: '', label: t('friendly.levelAny') },
		...Array.from({ length: 7 }, (_, i) => ({
			value: String(i + 1),
			label: `${t('filters.level')} ${i + 1}`,
		})),
	]

	return (
		<Modal
			open
			onClose={onClose}
			title={t('friendly.create')}
			footer={
				<>
					<Button variant="secondary" onClick={onClose}>
						{t('settings.cancel')}
					</Button>
					<Button loading={create.isPending} onClick={() => create.mutate()}>
						{t('friendly.create')}
					</Button>
				</>
			}
		>
			<div className="flex flex-col gap-4">
				<Tabs<'open' | 'closed'>
					tabs={[
						{ value: 'open', label: t('friendly.openBadge') },
						{ value: 'closed', label: t('friendly.closedBadge') },
					]}
					value={isOpen ? 'open' : 'closed'}
					onChange={(v) => setIsOpen(v === 'open')}
				/>
				<p className="text-xs text-text-muted">
					{isOpen ? t('friendly.openLabel') : t('friendly.closedLabel')}
				</p>
				<DateTimePicker
					label={t('friendly.whenLabel')}
					value={when}
					onChange={setWhen}
					futureOnly
					placeholder={t('schedule.noTime')}
				/>
				<Input
					label={t('friendly.locationLabel')}
					value={location}
					maxLength={120}
					onChange={(e) => setLocation(e.target.value)}
				/>
				<Input
					label={t('friendly.noteLabel')}
					value={note}
					maxLength={500}
					onChange={(e) => setNote(e.target.value)}
				/>
				<div className="flex flex-col gap-1.5">
					<span className="text-xs text-text-muted">{t('friendly.levelRange')}</span>
					<div className="grid grid-cols-2 gap-3">
						<Select<string>
							aria-label="min"
							value={levelMin}
							onChange={setLevelMin}
							options={levelOptions}
						/>
						<Select<string>
							aria-label="max"
							value={levelMax}
							onChange={setLevelMax}
							options={levelOptions}
						/>
					</div>
				</div>
				<label className="flex items-center gap-2 text-sm">
					<input
						type="checkbox"
						checked={rated}
						onChange={(e) => setRated(e.target.checked)}
						className="size-4 accent-primary"
					/>
					{t('friendly.ratedLabel')}
				</label>
				{create.isError && <p className="text-xs text-danger">{t('common.error')}</p>}
			</div>
		</Modal>
	)
}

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
						m.location,
						m.rated ? null : t('friendly.unrated'),
					].filter(Boolean)
					return (
						<li
							key={m.id}
							className="flex flex-col gap-2 rounded-(--radius-md) border border-border/60 px-3 py-2.5 text-sm"
						>
							<div className="flex flex-wrap items-center gap-x-3 gap-y-2">
								<span className="min-w-0 flex-1 truncate">
									{sideName(m.side1_id)}
									<span className="text-text-muted"> vs </span>
									{seek ? (
										<span className="text-text-muted italic">{t('friendly.seeking')}</span>
									) : (
										sideName(m.side2_id)
									)}
								</span>
								{seek && (
									<Badge tone={m.is_open ? 'primary' : 'neutral'}>
										{m.is_open ? t('friendly.openBadge') : t('friendly.closedBadge')}
									</Badge>
								)}
								{m.status === 'pending' && !seek && myInvite && (
									<span className="flex items-center gap-2">
										<Button
											size="sm"
											loading={respondInvite.isPending}
											onClick={() => respondInvite.mutate({ matchId: m.id, accept: true })}
										>
											{t('friendly.accept')}
										</Button>
										<Button
											size="sm"
											variant="secondary"
											loading={respondInvite.isPending}
											onClick={() => respondInvite.mutate({ matchId: m.id, accept: false })}
										>
											{t('friendly.decline')}
										</Button>
									</span>
								)}
								{m.status === 'pending' && !seek && !myInvite && hasInvites && (
									<Badge tone="accent">{t('friendly.awaitingAccept')}</Badge>
								)}
								{m.status === 'scheduled' && m.deadline_at && (
									<span className="text-xs text-text-muted">
										{t('friendly.scoreUntil', { date: fmtWhen(m.deadline_at) })}
									</span>
								)}
								{m.status === 'scheduled' && mineProposed && (
									<Badge tone="accent">{t('result.awaitingOpponent')}</Badge>
								)}
								{m.status === 'scheduled' && pending && !mineProposed && (
									<span className="flex flex-wrap items-center gap-2">
										<span className="text-xs text-text-muted">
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
									</span>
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
										onClick={() => setResultMatch({ match: m, mode: guest ? 'submit' : 'propose' })}
									>
										{t('result.propose')}
									</Button>
								)}
								{!(m.status === 'pending' && myInvite) && (
									<button
										type="button"
										aria-label={t('friendly.cancel')}
										title={t('friendly.cancel')}
										onClick={() => cancel.mutate(m.id)}
										className="flex size-8 items-center justify-center rounded-(--radius-sm) text-text-muted transition-colors hover:bg-danger/10 hover:text-danger"
									>
										✕
									</button>
								)}
							</div>
							{(meta.length > 0 || m.note) && (
								<div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-text-muted">
									{meta.length > 0 && <span>{meta.join(' · ')}</span>}
									{m.note && <span className="truncate italic">{m.note}</span>}
								</div>
							)}
							{seek &&
								joinRequests.map((r) => (
									<div
										key={r.id}
										className="flex flex-wrap items-center gap-2 border-t border-border/60 pt-2"
									>
										<span className="min-w-0 flex-1 truncate text-xs">
											{t('friendly.wantsToJoin', {
												name: userNames[r.requested_by]?.name ?? '—',
											})}
										</span>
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
									</div>
								))}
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
	const { session, profile, profileComplete } = useAuth()
	const myId = session?.user.id
	const { data, isLoading } = useBoard(myId)
	const { data: mine } = useMyFriendly(myId)
	const invalidate = useInvalidateFriendly()
	const canAct = !!session && profileComplete && !profile?.is_banned
	const [tab, setTab] = useState<Tab>('board')
	const [createOpen, setCreateOpen] = useState(false)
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
					<span className="ml-auto flex flex-wrap gap-2">
						<Button
							size="sm"
							variant="secondary"
							loading={guest.isPending}
							onClick={() => guest.mutate()}
						>
							{t('friendly.guestMatch')}
						</Button>
						<Button size="sm" variant="secondary" onClick={() => setDoublesOpen(true)}>
							{t('friendly.doubles')}
						</Button>
						<Button size="sm" onClick={() => setCreateOpen(true)}>
							{t('friendly.create')}
						</Button>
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
						return (
							<li key={m.id}>
								<Card className="flex flex-col gap-2 p-4 text-sm">
									<div className="flex flex-wrap items-center gap-2">
										{host?.avatar ? (
											<img src={host.avatar} alt="" className="size-8 rounded-full object-cover" />
										) : (
											<span className="flex size-8 items-center justify-center rounded-full bg-surface-2 text-text-muted">
												<UserIcon size={16} />
											</span>
										)}
										<span className="min-w-0 flex-1 truncate font-medium">{host?.name ?? '—'}</span>
										<Badge tone={m.is_open ? 'primary' : 'neutral'}>
											{m.is_open ? t('friendly.openBadge') : t('friendly.closedBadge')}
										</Badge>
										{(m.level_min !== null || m.level_max !== null) && (
											<Badge tone="neutral">
												{t('friendly.levelBadge', {
													range: `${m.level_min ?? 1}–${m.level_max ?? 7}`,
												})}
											</Badge>
										)}
										{!m.rated && <Badge tone="neutral">{t('friendly.unrated')}</Badge>}
									</div>
									{(m.scheduled_at || m.location || m.note) && (
										<div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-text-muted">
											{m.scheduled_at && (
												<span className="flex items-center gap-1">
													<ClockIcon size={13} />
													{fmtWhen(m.scheduled_at)}
												</span>
											)}
											{m.location && (
												<span className="flex items-center gap-1">
													<LocationIcon size={13} />
													{m.location}
												</span>
											)}
											{m.note && <span className="italic">{m.note}</span>}
										</div>
									)}
									<div className="flex justify-end">
										{mineSeek ? (
											<Badge tone="primary">{t('friendly.yourSeek')}</Badge>
										) : requested.has(m.id) ? (
											<Badge tone="accent">{t('friendly.joinRequested')}</Badge>
										) : gated ? (
											<span className="text-xs text-text-muted">{t('friendly.levelBlocked')}</span>
										) : canAct ? (
											<Button
												size="sm"
												variant="secondary"
												loading={join.isPending}
												onClick={() => join.mutate(m.id)}
											>
												{m.is_open ? t('friendly.join') : t('friendly.askJoin')}
											</Button>
										) : null}
									</div>
								</Card>
							</li>
						)
					})}
				</ul>
			)}

			{createOpen && <CreateEventModal onClose={() => setCreateOpen(false)} />}
			{doublesOpen && <DoublesModal onClose={() => setDoublesOpen(false)} />}
		</section>
	)
}
