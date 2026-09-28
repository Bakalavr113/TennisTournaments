import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { Badge, Button, Card, EmptyState, Spinner, Tabs } from '../components/ui'
import { useAuth } from '../lib/auth'
import {
	fmtDateTime,
	isOpenRequest,
	type NotificationKind,
	type NotificationPayload,
	type NotificationRow,
	useMarkRead,
	useNotifications,
	useRespondResult,
	useRespondSchedule,
} from '../lib/notifications'
import { supabase } from '../lib/supabase'

type Tab = 'requests' | 'info'

/** Two tabs: requests that need my action, and informational history. */
export function NotificationsPage() {
	const { t } = useTranslation()
	const { session } = useAuth()
	const [tab, setTab] = useState<Tab>('requests')
	const { data, isLoading } = useNotifications(!!session)
	const markRead = useMarkRead()
	const respond = useRespondResult()
	const respondSchedule = useRespondSchedule()
	const queryClient = useQueryClient()
	/** accept / decline a friendly invite (id = match) or join request (id = request) */
	const friendly = useMutation({
		mutationFn: async ({
			kind,
			id,
			accept,
		}: {
			kind: 'friendly_invite' | 'friendly_join'
			id: string
			accept: boolean
		}) => {
			const { error } =
				kind === 'friendly_invite'
					? await supabase.rpc('respond_friendly_invite', { p_match_id: id, p_accept: accept })
					: await supabase.rpc('respond_friendly_join', { p_request_id: id, p_accept: accept })
			if (error) throw error
		},
		onSuccess: () =>
			Promise.all([
				queryClient.invalidateQueries({ queryKey: ['notifications'] }),
				queryClient.invalidateQueries({ queryKey: ['friendly'] }),
			]),
	})

	const rows = data?.rows ?? []
	const requests = useMemo(() => rows.filter((n) => n.type === 'request'), [rows])
	const info = useMemo(() => rows.filter((n) => n.type === 'info'), [rows])
	const openRequests = requests.filter(isOpenRequest).length

	// opening a tab marks its unread items as read (requests stay "open" until resolved)
	const { mutate: markReadNow } = markRead
	useEffect(() => {
		const unread = (tab === 'requests' ? requests : info).filter((n) => !n.read_at).map((n) => n.id)
		if (unread.length) markReadNow(unread)
	}, [tab, requests, info, markReadNow])

	if (isLoading) {
		return (
			<div className="flex min-h-[40dvh] items-center justify-center text-text-muted">
				<Spinner size={26} />
			</div>
		)
	}

	const list = tab === 'requests' ? requests : info
	const who = (id?: string | null) => (id ? (data?.names[id] ?? '—') : '—')
	const title = (n: NotificationRow) =>
		n.tournament_id
			? (data?.titles[n.tournament_id] ?? '')
			: n.match_id
				? t('profile.friendlyMatch')
				: ''

	const text = (n: NotificationRow) => {
		const p = n.payload as NotificationPayload
		const kind = n.kind as NotificationKind
		const vars = {
			tournament: title(n),
			winner: who(p.winner_id),
			by: who(p.proposed_by ?? p.requested_by ?? p.responded_by ?? p.rejected_by),
			score: p.score ?? 'w/o',
			when: fmtDateTime(p.scheduled_at ?? p.deadline_at),
			court: p.court ? `, ${t('groups.court', { n: p.court }).toLowerCase()}` : '',
			location: p.location ? `, ${p.location}` : '',
			place: p.final_place ?? '—',
		}
		return t(`notifications.kind.${kind}`, vars)
	}

	return (
		<section className="flex flex-col gap-4">
			<h2 className="text-xl font-semibold">{t('notifications.title')}</h2>
			<Tabs<Tab>
				tabs={[
					{
						value: 'requests',
						label: openRequests
							? `${t('notifications.requests')} · ${openRequests}`
							: t('notifications.requests'),
					},
					{ value: 'info', label: t('notifications.info') },
				]}
				value={tab}
				onChange={setTab}
			/>
			{list.length === 0 ? (
				<EmptyState
					title={t(tab === 'requests' ? 'notifications.noRequests' : 'notifications.noInfo')}
				/>
			) : (
				<ul className="flex flex-col gap-2">
					{list.map((n) => {
						const open = isOpenRequest(n)
						const kind = n.kind as NotificationKind
						const link = n.tournament_id ? `/tournaments/${n.tournament_id}` : null
						return (
							<li key={n.id}>
								<Card
									className={`flex flex-col gap-2 p-4 ${!n.read_at && n.type === 'info' ? 'border-primary/40' : ''} ${
										open ? 'border-clay/40' : ''
									}`}
								>
									<div className="flex items-start justify-between gap-3">
										<div className="flex min-w-0 flex-col gap-0.5">
											{link ? (
												<Link
													to={link}
													className="truncate text-xs font-medium text-primary hover:underline"
												>
													{title(n)}
												</Link>
											) : (
												<span className="text-xs text-text-muted">{title(n)}</span>
											)}
											<p className="text-sm">{text(n)}</p>
										</div>
										<div className="flex shrink-0 flex-col items-end gap-1">
											<span className="text-[11px] text-text-muted">
												{fmtDateTime(n.created_at)}
											</span>
											{n.type === 'request' && (
												<Badge tone={open ? 'clay' : 'neutral'}>
													{t(open ? 'notifications.open' : 'notifications.done')}
												</Badge>
											)}
										</div>
									</div>
									{open && kind === 'result_confirm' && n.match_id && (
										<div className="flex flex-wrap gap-2">
											<Button
												size="sm"
												loading={respond.isPending}
												onClick={() =>
													respond.mutate({ matchId: n.match_id as string, accept: true })
												}
											>
												{t('result.confirm')}
											</Button>
											<Button
												size="sm"
												variant="secondary"
												loading={respond.isPending}
												onClick={() =>
													respond.mutate({ matchId: n.match_id as string, accept: false })
												}
											>
												{t('result.reject')}
											</Button>
											{respond.isError && (
												<span className="text-xs text-danger">{t('common.error')}</span>
											)}
										</div>
									)}
									{open && kind === 'schedule_propose' && n.match_id && (
										<div className="flex flex-wrap gap-2">
											<Button
												size="sm"
												loading={respondSchedule.isPending}
												onClick={() =>
													respondSchedule.mutate({ matchId: n.match_id as string, accept: true })
												}
											>
												{t('schedule.fits')}
											</Button>
											<Button
												size="sm"
												variant="secondary"
												loading={respondSchedule.isPending}
												onClick={() =>
													respondSchedule.mutate({ matchId: n.match_id as string, accept: false })
												}
											>
												{t('schedule.notFits')}
											</Button>
											{link && (
												<Button
													size="sm"
													variant="ghost"
													onClick={() => window.location.assign(link)}
												>
													{t('notifications.openTournament')}
												</Button>
											)}
											{respondSchedule.isError && (
												<span className="text-xs text-danger">{t('common.error')}</span>
											)}
										</div>
									)}
									{open && kind === 'friendly_invite' && n.match_id && (
										<div className="flex flex-wrap gap-2">
											<Button
												size="sm"
												loading={friendly.isPending}
												onClick={() =>
													friendly.mutate({ kind, id: n.match_id as string, accept: true })
												}
											>
												{t('friendly.accept')}
											</Button>
											<Button
												size="sm"
												variant="secondary"
												loading={friendly.isPending}
												onClick={() =>
													friendly.mutate({ kind, id: n.match_id as string, accept: false })
												}
											>
												{t('friendly.decline')}
											</Button>
											{friendly.isError && (
												<span className="text-xs text-danger">{t('common.error')}</span>
											)}
										</div>
									)}
									{open &&
										kind === 'friendly_join' &&
										(n.payload as NotificationPayload).request_id && (
											<div className="flex flex-wrap gap-2">
												<Button
													size="sm"
													loading={friendly.isPending}
													onClick={() =>
														friendly.mutate({
															kind,
															id: (n.payload as NotificationPayload).request_id as string,
															accept: true,
														})
													}
												>
													{t('friendly.accept')}
												</Button>
												<Button
													size="sm"
													variant="secondary"
													loading={friendly.isPending}
													onClick={() =>
														friendly.mutate({
															kind,
															id: (n.payload as NotificationPayload).request_id as string,
															accept: false,
														})
													}
												>
													{t('friendly.decline')}
												</Button>
												{friendly.isError && (
													<span className="text-xs text-danger">{t('common.error')}</span>
												)}
											</div>
										)}
									{open && (kind === 'result_dispute' || kind === 'match_overdue') && link && (
										<div>
											<Button
												size="sm"
												variant="secondary"
												onClick={() => window.location.assign(link)}
											>
												{t('notifications.openTournament')}
											</Button>
										</div>
									)}
								</Card>
							</li>
						)
					})}
				</ul>
			)}
		</section>
	)
}
