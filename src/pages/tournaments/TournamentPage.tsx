import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate, useParams } from 'react-router'
import {
	Badge,
	Button,
	CalendarPlusIcon,
	Card,
	ClockIcon,
	DropdownMenu,
	EmptyState,
	LinkedText,
	LocationIcon,
	Modal,
	Spinner,
	Tabs,
} from '../../components/ui'
import { useAuth } from '../../lib/auth'
import {
	bracketKeyOf,
	bracketParents,
	type DrawSide,
	generateConsolationDraw,
	type MatchRow,
	nestedBrackets,
	nextPow2,
	placeLadder,
	plannedDeadlines,
	prizeCutoff,
	roundLabelKey,
} from '../../lib/bracket'
import { fillableSlots, hasQualifier, isSlotKey, slotKey } from '../../lib/bracketSlots'
import { downloadIcs, googleCalendarUrl } from '../../lib/calendar'
import { buildTournamentWorkbook, downloadWorkbook } from '../../lib/export'
import { assignGroups, buildGroupMatches, decidedOrder } from '../../lib/groups'
import { MESSENGERS, type Messenger, messengerLink } from '../../lib/messengers'
import { fmtDateTime, useRespondResult, useRespondSchedule } from '../../lib/notifications'
import { buildSideNames, membersOf, participantOfUser } from '../../lib/participants'
import {
	buildScheduleDoc,
	buildTournamentDoc,
	downloadTournamentPdf,
	type PdfScheduleLabels,
} from '../../lib/pdf'
import { assignSlots } from '../../lib/schedule'
import { supabase } from '../../lib/supabase'
import { Bracket, type NameMap, type SeedMap } from './Bracket'
import { GroupsView } from './GroupsView'
import type { ProposalMap, ScheduleProposalMap } from './matchState'
import { buildPairs, PairsPanel } from './PairsPanel'
import { type Participant, ParticipantsPanel } from './ParticipantsPanel'
import { Podium } from './Podium'
import { ProposeScheduleModal } from './ProposeScheduleModal'
import { ResultModal } from './ResultModal'
import { ScheduleGrid } from './ScheduleGrid'
import { ScheduleModal } from './ScheduleModal'
import { ScheduleView } from './ScheduleView'
import { TournamentAdminMenu } from './TournamentAdminMenu'
import { formatLabelKey, statusTone } from './TournamentCard'

const SLOT_MINUTES: Record<number, number> = { 1: 45, 2: 75, 3: 120 }

/**
 * Results are entered by the admin only. The propose → confirm flow between players stays in the
 * code (and in the RPC) — flip this to re-open it once the club is ready to let players score.
 */
const RESULTS_ADMIN_ONLY = true

/**
 * The draw cannot be made yet. Only when the bracket is bigger than the field: the strongest
 * would skip round 1, and the place they skip it from is still being played for. Nothing to do
 * with handing a settled first place its slot — that is the ordinary case and works.
 */
const BYE_WAITS = 'bye-waits-for-groups'

function useTournament(id: string, withLevels: boolean) {
	return useQuery({
		queryKey: ['tournaments', 'detail', id, withLevels],
		queryFn: async () => {
			const [
				tournamentRes,
				participantsRes,
				membersRes,
				matchesRes,
				proposalsRes,
				scheduleProposalsRes,
			] = await Promise.all([
				supabase.from('tournaments').select('*').eq('id', id).maybeSingle(),
				supabase
					.from('participants')
					.select('id, kind, name, seed, final_place, is_reserve, group_no, registered_at')
					.eq('tournament_id', id)
					.order('registered_at'),
				supabase
					.from('participant_members')
					.select('participant_id, user_id, role')
					.eq('tournament_id', id),
				supabase
					.from('matches')
					.select('*')
					.eq('tournament_id', id)
					.order('round')
					.order('position'),
				supabase.from('match_result_proposals').select('*').eq('tournament_id', id),
				supabase.from('match_schedule_proposals').select('*').eq('tournament_id', id),
			])
			if (tournamentRes.error) throw tournamentRes.error
			if (participantsRes.error) throw participantsRes.error
			if (membersRes.error) throw membersRes.error
			if (matchesRes.error) throw matchesRes.error
			const participants = participantsRes.data ?? []
			const members = membersRes.data ?? []
			const ids = Array.from(new Set(members.map((m) => m.user_id)))
			let userNames: NameMap = {}
			let levels: Record<string, { singles: number | null; doubles: number | null }> = {}
			if (ids.length > 0) {
				const { data: nameRows, error } = await supabase
					.from('public_player_names')
					.select('*')
					.in('id', ids)
				if (error) throw error
				userNames = Object.fromEntries(
					(nameRows ?? []).map((n) => [
						n.id as string,
						{
							name: `${n.first_name ?? ''} ${n.last_name ?? ''}`.trim() || '—',
							avatar: n.avatar_url,
						},
					]),
				)
				// levels are members-only (profiles RLS); guests simply don't get pair sums
				if (withLevels) {
					const { data: lv } = await supabase
						.from('profiles')
						.select('id, level_singles, level_doubles')
						.in('id', ids)
					levels = Object.fromEntries(
						(lv ?? []).map((l) => [l.id, { singles: l.level_singles, doubles: l.level_doubles }]),
					)
				}
			}
			const proposals: ProposalMap = Object.fromEntries(
				(proposalsRes.data ?? []).map((pr) => [pr.match_id, pr]),
			)
			const scheduleProposals: ScheduleProposalMap = Object.fromEntries(
				(scheduleProposalsRes.data ?? []).map((pr) => [pr.match_id, pr]),
			)
			return {
				tournament: tournamentRes.data,
				participants,
				members,
				matches: matchesRes.data ?? [],
				// names is keyed by SIDE (participant id) — what brackets and matches show
				names: buildSideNames(participants, members, userNames),
				userNames,
				levels,
				proposals,
				scheduleProposals,
			}
		},
	})
}

type Tournament = NonNullable<ReturnType<typeof useTournament>['data']>['tournament']

const MESSENGER_LABEL: Record<Messenger, string> = {
	telegram: 'Telegram',
	whatsapp: 'WhatsApp',
	viber: 'Viber',
}

/** pending proposal on my open match, if any (me = my participant id) */
function myNextMatchProposal(matches: MatchRow[], proposals: ProposalMap, me?: string) {
	if (!me) return null
	const m = matches.find(
		(x) => x.status === 'scheduled' && (x.side1_id === me || x.side2_id === me),
	)
	const pr = m ? proposals[m.id] : undefined
	return pr && pr.status === 'pending' ? { match: m as MatchRow, proposal: pr } : null
}

export function TournamentPage() {
	const { t } = useTranslation()
	const { id = '' } = useParams()
	const navigate = useNavigate()
	const queryClient = useQueryClient()
	const { session, profile, isAdmin, profileComplete } = useAuth()
	const [resultMatch, setResultMatch] = useState<MatchRow | null>(null)
	const [scheduleMatch, setScheduleMatch] = useState<MatchRow | null>(null)
	const [proposeMatch, setProposeMatch] = useState<MatchRow | null>(null)
	const respondSchedule = useRespondSchedule()
	const [mainTab, setMainTab] = useState<'bracket' | 'schedule'>('bracket')
	const respond = useRespondResult()
	const [contact, setContact] = useState<{ name: string; phone: string | null } | null>(null)
	const [confirmRegenerate, setConfirmRegenerate] = useState(false)
	const [confirmStart, setConfirmStart] = useState(false)
	const [showGrid, setShowGrid] = useState(false)
	const [stageTab, setStageTab] = useState<'groups' | 'bracket'>('groups')
	const [bracketView, setBracketView] = useState<string>('main')
	/** «проставити орієнтовні години» — off leaves matches without a time, just an order */
	const [withHours, setWithHours] = useState(true)
	/** «кошик як посів» — off: only explicit seeds rank players, the rest is a pure lot */
	const [byLevel, setByLevel] = useState(false)

	const { data, isLoading } = useTournament(id, !!session)
	const invalidate = () =>
		queryClient.invalidateQueries({ queryKey: ['tournaments'], exact: false })

	const register = useMutation({
		mutationFn: async () => {
			const { error } = await supabase.rpc('register_participant', { p_tournament: id })
			if (error) throw error
		},
		onSuccess: invalidate,
	})
	const unregister = useMutation({
		mutationFn: async () => {
			const { error } = await supabase.rpc('leave_tournament', { p_tournament: id })
			if (error) throw error
		},
		onSuccess: invalidate,
	})

	/** minutes per match slot: the organiser's own interval (format_config.slot_minutes) or a guess by sets */
	const slotMinutesOf = (tournament: Tournament) =>
		(tournament?.format_config as { slot_minutes?: number } | null)?.slot_minutes ??
		SLOT_MINUTES[tournament?.sets_to_win ?? 2] ??
		75

	const groupSizeOf = (tournament: Tournament) =>
		(tournament?.format_config as { group_size?: number } | null)?.group_size ?? 3
	/** «розігрувати всі місця»: placement brackets for classic / groups formats */
	const placementOn = (tournament: Tournament) =>
		tournament?.format === 'elim_consolation' ||
		!!(tournament?.format_config as { placement_matches?: boolean } | null)?.placement_matches

	/**
	 * Sides that play: singles players or complete pairs. With «кошик як посів» off, every
	 * unseeded side gets no level, so seeds alone rank the field and the rest is drawn by lot.
	 */
	const drawEntities = (): DrawSide[] => {
		const doubles = data?.tournament?.discipline === 'doubles'
		const members = data?.members ?? []
		const levels = data?.levels ?? {}
		return (data?.participants ?? [])
			.filter((p) => !p.is_reserve)
			.flatMap((p): DrawSide[] => {
				const ms = membersOf(members, p.id)
				if (doubles && ms.length !== 2) return [] // a pair still waiting for a partner does not play
				if (!byLevel) return [{ id: p.id, seed: p.seed, level: null }]
				if (doubles) {
					const lv = ms.map((m) => levels[m.user_id]?.doubles)
					return [
						{
							id: p.id,
							seed: p.seed,
							level: lv.every((x) => x != null)
								? lv.reduce((a, b) => (a ?? 0) + (b ?? 0), 0)
								: null,
						},
					]
				}
				return [{ id: p.id, seed: p.seed, level: levels[ms[0]?.user_id ?? '']?.singles }]
			})
	}

	/**
	 * Approximate hours for every open match: they show the order of play and the admin
	 * can move any single match afterwards from its card.
	 */
	/** the matches as the database has them right now — a result entered a moment ago is in */
	const freshMatches = async (): Promise<MatchRow[]> => {
		const { data: rows, error } = await supabase.from('matches').select('*').eq('tournament_id', id)
		if (error) throw error
		return rows ?? []
	}

	const writeSchedule = async (
		all: MatchRow[],
		options: { from?: Date; last?: string[]; fixed?: string[]; startsAt?: Date } = {},
	) => {
		const tournament = data?.tournament
		if (!tournament?.starts_at) return
		const slots = assignSlots(all, {
			courts: tournament.courts ?? 1,
			startsAt: new Date(tournament.starts_at),
			slotMinutes: slotMinutesOf(tournament),
			...options,
		})
		const before = new Map(all.map((m) => [m.id, m]))
		for (const slot of slots) {
			const was = before.get(slot.id)
			// every write wakes the notification trigger, so leave the matches that do not move
			if (was?.scheduled_at === slot.scheduled_at && (was?.court ?? null) === slot.court) continue
			const { error } = await supabase
				.from('matches')
				.update({ scheduled_at: slot.scheduled_at, court: slot.court })
				.eq('id', slot.id)
			if (error) throw error
		}
	}

	/**
	 * Hours for the bracket of a groups day, fitted around what is already set: group matches and
	 * any match already on court keep their hour and court, every other bracket match takes the
	 * earliest free court once its pairs can be known — courts never stand idle waiting for
	 * groups that have nothing to do with it.
	 */
	const packBracket = async (all: MatchRow[]) => {
		const now = Date.now()
		const fixed = all
			.filter(
				(m) =>
					(m.status === 'scheduled' || m.status === 'pending') &&
					!!m.scheduled_at &&
					(m.stage === 'group' || new Date(m.scheduled_at).getTime() <= now),
			)
			.map((m) => m.id)
		await writeSchedule(all, { from: new Date(now), fixed })
	}

	const rescheduleAll = useMutation({
		mutationFn: async () => writeSchedule(data?.matches ?? []),
		onSuccess: invalidate,
	})

	/**
	 * Re-pack the rest of the day from this moment: matches already played keep their hour, the
	 * ones still to come move up into whatever courts are standing empty. `last` pushes a match
	 * to the back of the queue — the pair who has not turned up yet.
	 */
	const optimise = useMutation({
		mutationFn: async (last?: string[]) => {
			const all = await freshMatches()
			const now = Date.now()
			// a match whose hour has come is on court (or about to be): it is not moved
			const onCourt = all
				.filter(
					(m) =>
						m.status === 'scheduled' &&
						!!m.scheduled_at &&
						new Date(m.scheduled_at).getTime() <= now &&
						!last?.includes(m.id),
				)
				.map((m) => m.id)
			// once the day is under way the rest of it counts from this moment (to the next 5 minutes),
			// not from the next whole slot: a court freed at 11:20 takes its next match at 11:20
			const dayStart = data?.tournament?.starts_at
				? new Date(data.tournament.starts_at).getTime()
				: 0
			const fiveMin = 5 * 60_000
			const from = new Date(Math.ceil(now / fiveMin) * fiveMin)
			await writeSchedule(all, {
				from,
				last,
				fixed: onCourt,
				...(now > dayStart ? { startsAt: from } : {}),
			})
		},
		onSuccess: invalidate,
	})

	const clearHours = useMutation({
		mutationFn: async () => {
			const { error } = await supabase
				.from('matches')
				.update({ scheduled_at: null })
				.eq('tournament_id', id)
				.in('status', ['scheduled', 'pending'])
			if (error) throw error
		},
		onSuccess: invalidate,
	})

	/** classic / consolation: one (or two) brackets straight away */
	const generateDraw = useMutation({
		mutationFn: async () => {
			const tournament = data?.tournament
			if (!tournament) return
			const entities = drawEntities()
			// 1–3 are always contested (3rd-place match); «всі місця» adds 5th, 9th, …
			const draw = generateConsolationDraw(id, entities, {
				depth: placementOn(tournament) ? Number.POSITIVE_INFINITY : 1,
			})
			const { error: e1 } = await supabase.from('matches').insert(draw)
			if (e1) throw e1
			if (withHours) await writeSchedule(draw as MatchRow[])
			const { error: e2 } = await supabase
				.from('tournaments')
				.update({
					status: 'active',
					prize_places: prizeCutoff(entities.length, tournament.format, groupSizeOf(tournament)),
				})
				.eq('id', id)
			if (e2) throw e2
		},
		onSuccess: invalidate,
	})

	/** groups format, step 1 */
	const generateGroups = useMutation({
		mutationFn: async () => {
			const tournament = data?.tournament
			if (!tournament) return
			const entities = drawEntities()
			const { assignments } = assignGroups(entities, groupSizeOf(tournament))
			for (const a of assignments) {
				const { error } = await supabase
					.from('participants')
					.update({ group_no: a.group_no })
					.eq('id', a.id)
				if (error) throw error
			}
			const groups: Record<number, string[]> = {}
			for (const a of assignments) {
				if (a.group_no > 0) {
					groups[a.group_no] = groups[a.group_no] ?? []
					groups[a.group_no].push(a.id)
				}
			}
			const matches = buildGroupMatches(id, groups, {
				courts: tournament.courts ?? 1,
				startsAt: withHours && tournament.starts_at ? new Date(tournament.starts_at) : null,
				slotMinutes: slotMinutesOf(tournament),
			})
			const { error: e1 } = await supabase.from('matches').insert(matches)
			if (e1) throw e1
			const { error: e2 } = await supabase
				.from('tournaments')
				.update({
					status: 'active',
					prize_places: prizeCutoff(entities.length, tournament.format, groupSizeOf(tournament)),
				})
				.eq('id', id)
			if (e2) throw e2
		},
		onSuccess: invalidate,
	})

	/** groups format, step 2 */
	const generateBrackets = useMutation({
		mutationFn: async (options: { onlyOnceSomeoneIsThrough?: boolean } = {}) => {
			const parts = (data?.participants ?? []).filter((p) => !p.is_reserve)
			const fresh = await freshMatches()
			// two results landing together must not draw the bracket twice
			if (fresh.some((m) => m.stage !== 'group')) return
			const groupMatches = fresh.filter((m) => m.stage === 'group')
			if (options.onlyOnceSomeoneIsThrough) {
				const byGroup: Record<number, string[]> = {}
				for (const p of parts) {
					if (!p.group_no || p.group_no < 1) continue
					byGroup[p.group_no] = [...(byGroup[p.group_no] ?? []), p.id]
				}
				if (!hasQualifier(byGroup, groupMatches)) return
			}
			const entities = drawEntities()
			const groupOf: Record<string, number | null> = Object.fromEntries(
				parts.map((p) => [p.id, p.group_no]),
			)
			const upper: DrawSide[] = []
			const lower: DrawSide[] = []
			for (const e of entities.filter((e) => groupOf[e.id] === 0)) upper.push({ ...e, level: 0 })
			const groupNos = Array.from(
				new Set(entities.map((e) => groupOf[e.id]).filter((g): g is number => !!g && g > 0)),
			)
			for (const g of groupNos) {
				const ids = entities.filter((e) => groupOf[e.id] === g).map((e) => e.id)
				// a place still in play enters the draw as «g3p2» and is filled in when it settles
				decidedOrder(
					ids,
					groupMatches.filter((m) => m.group_no === g),
				).forEach((settled, index) => {
					const slot = settled ?? slotKey(g, index + 1)
					groupOf[slot] = g
					const entry = { id: slot, seed: null, level: index + 1 }
					if (index < 2) upper.push(entry)
					else lower.push(entry)
				})
			}
			// 1–3 are always contested (3rd-place match); «всі місця» adds 5th, 9th, … — as in the classic draw
			const allPlaces = placementOn(data?.tournament as Tournament)
			const inserts = generateConsolationDraw(id, upper, {
				stage: 'main',
				groupOf,
				depth: allPlaces ? Number.POSITIVE_INFINITY : 1,
			})
			if (lower.length >= 2)
				inserts.push(
					...generateConsolationDraw(id, lower, {
						stage: 'lower',
						groupOf,
						// the lower bracket plays for places after the upper one (upper of 8 → lower from 9)
						placeOffset: nextPow2(Math.max(upper.length, 2)),
						depth: allPlaces ? Number.POSITIVE_INFINITY : 0,
					}),
				)
			// skipping round 1 from a place still being played for would advance a name nobody knows
			if (inserts.some((m) => m.status === 'walkover' && isSlotKey(m.winner_side_id))) {
				throw new Error(BYE_WAITS)
			}
			const rows = inserts.map((m) => ({
				...m,
				side1_id: isSlotKey(m.side1_id) ? null : m.side1_id,
				side2_id: isSlotKey(m.side2_id) ? null : m.side2_id,
				side1_from: isSlotKey(m.side1_id) ? m.side1_id : null,
				side2_from: isSlotKey(m.side2_id) ? m.side2_id : null,
				status: isSlotKey(m.side1_id) || isSlotKey(m.side2_id) ? ('pending' as const) : m.status,
			}))
			const { error } = await supabase.from('matches').insert(rows)
			if (error) throw error
			// the bracket is made mid-day, the moment the first pair is through: the group timetable stays
			// as it is and each new match takes the first free court once the groups it waits for are over
			if (withHours) await packBracket([...fresh, ...(rows as MatchRow[])])
		},
		onSuccess: async (_made, options) => {
			// made after a group result, it must not take the admin away from the other group matches
			if (!options.onlyOnceSomeoneIsThrough) setStageTab('bracket')
			await invalidate()
		},
	})

	/** groups format: hand the pairs a settled place to the bracket slots that were waiting */
	const fillSlots = useMutation({
		mutationFn: async () => {
			const parts = (data?.participants ?? []).filter((p) => !p.is_reserve)
			const groupIds: Record<number, string[]> = {}
			for (const p of parts) {
				if (!p.group_no || p.group_no < 1) continue
				groupIds[p.group_no] = [...(groupIds[p.group_no] ?? []), p.id]
			}
			const fills = fillableSlots(await freshMatches(), groupIds)
			for (const { id: matchId, ...patch } of fills) {
				const { error } = await supabase.from('matches').update(patch).eq('id', matchId)
				if (error) throw error
			}
			// the result that settled them is followed by `optimise`, which moves their next match up
			return fills.length
		},
		onSuccess: invalidate,
	})

	const regenerate = useMutation({
		mutationFn: async () => {
			const { error: e1 } = await supabase.from('matches').delete().eq('tournament_id', id)
			if (e1) throw e1
			const { error: e2 } = await supabase
				.from('participants')
				.update({ final_place: null, group_no: null })
				.eq('tournament_id', id)
			if (e2) throw e2
			if (data?.tournament?.format === 'groups_knockout') await generateGroups.mutateAsync()
			else await generateDraw.mutateAsync()
		},
		onSuccess: async () => {
			setConfirmRegenerate(false)
			setStageTab('groups')
			await invalidate()
		},
	})

	const revealContact = useMutation({
		mutationFn: async (matchId: string) => {
			const { data: rows, error } = await supabase.rpc('get_opponent_contact', {
				p_match_id: matchId,
			})
			if (error) throw error
			const row = rows?.[0]
			if (!row) throw new Error('no contact')
			return { name: `${row.first_name} ${row.last_name}`, phone: row.phone }
		},
		onSuccess: setContact,
	})

	if (isLoading) {
		return (
			<div className="flex min-h-[50dvh] items-center justify-center text-text-muted">
				<Spinner size={26} />
			</div>
		)
	}
	const tournament = data?.tournament
	if (!tournament) return <EmptyState title={t('common.empty')} />

	const allParticipants = data?.participants ?? []
	const members = data?.members ?? []
	const mainParticipants = allParticipants.filter((p) => !p.is_reserve)
	const reserveParticipants = allParticipants.filter((p) => p.is_reserve)
	const matches = data?.matches ?? []
	const myId = session?.user.id
	const isDoubles = tournament.discipline === 'doubles'
	const pairs = isDoubles
		? buildPairs(
				allParticipants,
				members,
				Object.fromEntries(members.map((m) => [m.user_id, data?.levels[m.user_id]?.doubles])),
			)
		: []
	// names of SIDES (participant ids) — brackets, matches, podium, export
	const names: NameMap = data?.names ?? {}
	const seeds: SeedMap = Object.fromEntries(
		(data?.participants ?? []).flatMap((p) => (p.seed != null ? [[p.id, p.seed]] : [])),
	)
	// names of USERS — roster panels, proposals
	const userNames: NameMap = data?.userNames ?? {}
	/** singles roster rows: a side + the user behind it */
	const rosterRow = (p: (typeof allParticipants)[number]): Participant => ({
		id: p.id,
		user_id: membersOf(members, p.id)[0]?.user_id ?? '',
		seed: p.seed,
		final_place: p.final_place,
		group_no: p.group_no,
		is_reserve: p.is_reserve,
	})
	const players = mainParticipants.map(rosterRow)
	const reserve = reserveParticipants.map(rosterRow)
	const myParticipantId = participantOfUser(members, myId)
	const isRegistered = !!myParticipantId
	const myReserveIndex = reserveParticipants.findIndex((p) => p.id === myParticipantId)
	const isFull =
		tournament.max_participants !== null && mainParticipants.length >= tournament.max_participants
	const registrationOpen = tournament.status === 'registration'
	const isGroups = tournament.format === 'groups_knockout'
	const groupMatches = matches.filter((m) => m.stage === 'group')
	const bracketMatches = matches.filter((m) => m.stage !== 'group')
	const hasLower = matches.some((m) => m.stage === 'lower')
	const anyResult = matches.some((m) => m.winner_side_id && m.status === 'finished')
	const proposals = data?.proposals ?? {}
	const scheduleProposals = data?.scheduleProposals ?? {}
	const multiDay = !tournament.starts_at
	const hasSchedule = matches.some((m) => m.scheduled_at || m.deadline_at)

	const exportXlsx = async () => {
		if (!tournament) return
		const wb = await buildTournamentWorkbook(tournament, [...players, ...reserve], matches, names, {
			sheets: {
				info: t('export.sheetInfo'),
				players: t('export.sheetPlayers'),
				matches: t('export.sheetMatches'),
			},
			info: {
				title: t('export.title'),
				status: t('export.status'),
				starts_at: t('export.startsAt'),
				location: t('export.location'),
				discipline: t('export.discipline'),
				format: t('export.format'),
				sets_to_win: t('export.setsToWin'),
				games_per_set: t('export.gamesPerSet'),
				courts: t('export.courts'),
				rules: t('export.rules'),
			},
			players: {
				place: t('export.place'),
				player: t('export.player'),
				seed: t('export.seed'),
				group: t('export.group'),
				reserve: t('export.reserve'),
			},
			matches: {
				stage: t('export.stage'),
				round: t('export.round'),
				group: t('export.group'),
				player1: t('export.player1'),
				player2: t('export.player2'),
				score: t('export.score'),
				winner: t('export.winner'),
				court: t('export.court'),
				time: t('export.time'),
				status: t('export.status'),
				deadline: t('export.deadline'),
			},
			statuses: {
				finished: t('export.statusFinished'),
				walkover: t('export.statusWalkover'),
				scheduled: t('export.statusScheduled'),
				pending: t('export.statusPending'),
			},
			yes: t('export.yes'),
			stages: {
				main: t('export.stageMain'),
				lower: t('export.stageLower'),
				group: t('export.stageGroup'),
			},
			placement: (n) => t('bracket.forPlace', { n }),
			format: (f) => (f ? t(formatLabelKey(f as NonNullable<Tournament>['format'])) : ''),
			discipline: (d) => (d ? t(`adminT.${d}`) : ''),
			status: (st) => t(`tournament.status.${st}`),
			roundLabel: (round, total) => {
				const key = roundLabelKey(2 ** (total - round))
				return key === 'of'
					? t('bracket.roundOf', { n: 2 ** (total - round) })
					: t(`bracket.${key}`)
			},
		})
		await downloadWorkbook(wb, `${tournament.title}.xlsx`)
	}

	const pdfLabels: PdfScheduleLabels = {
		groupWord: t('pdf.group'),
		referee: t('pdf.referee'),
		playerCol: t('pdf.player'),
		pointsCol: t('pdf.points'),
		placeCol: t('pdf.place'),
		byes: t('groups.byes'),
		upper: t('groups.upper'),
		lower: t('groups.lower'),
		placement: (n) => t('bracket.forPlace', { n }),
		roundLabel: (round, total) => {
			const key = roundLabelKey(2 ** (total - round))
			return key === 'of' ? t('bracket.roundOf', { n: 2 ** (total - round) }) : t(`bracket.${key}`)
		},
		walkover: 'w/o',
		topHalf: t('bracket.topHalf'),
		bottomHalf: t('bracket.bottomHalf'),
		finalStage: t('bracket.finalStage'),
		scheduleTitle: t('pdf.scheduleTitle'),
		timeCol: t('pdf.timeCol'),
		court: (n) => t('groups.court', { n }),
		unscheduled: t('pdf.unscheduled'),
	}

	/** printable sheets: group cross-tables to fill in by hand, then every bracket */
	const exportPdf = async () => {
		if (!tournament) return
		const doc = buildTournamentDoc(tournament, players, matches, names, pdfLabels)
		await downloadTournamentPdf(doc, `${tournament.title}.pdf`)
	}

	/** the timetable: a row per start time, a column per court */
	const exportSchedulePdf = async () => {
		if (!tournament) return
		const doc = buildScheduleDoc(tournament, matches, names, pdfLabels)
		await downloadTournamentPdf(doc, `${tournament.title} — ${t('pdf.scheduleTitle')}.pdf`)
	}
	const entityCount = isDoubles
		? pairs.filter((p) => p.members.length === 2 && !p.is_reserve).length
		: mainParticipants.length
	const canSeed = isAdmin && (registrationOpen || tournament.status === 'draft')
	// groups format: at most one seed per group → seeds ≤ number of groups
	const seedCap =
		tournament.format === 'groups_knockout'
			? Math.max(1, Math.floor(players.length / groupSizeOf(tournament)))
			: undefined
	const canStart = isAdmin && registrationOpen && entityCount >= 2 && matches.length === 0
	// the draw no longer waits for the last group match: places still in play enter as slots
	const canBuildBrackets =
		isAdmin && isGroups && groupMatches.length > 0 && bracketMatches.length === 0
	const canRegister = !!session && profileComplete && !profile?.is_banned
	const busy = generateDraw.isPending || generateGroups.isPending
	const canEnter = (m: MatchRow) =>
		tournament.status === 'active' &&
		m.status === 'scheduled' &&
		(isAdmin ||
			(!RESULTS_ADMIN_ONLY &&
				!!myParticipantId &&
				(m.side1_id === myParticipantId || m.side2_id === myParticipantId)))
	const canEnterAny = isAdmin || !RESULTS_ADMIN_ONLY
	const onMatchClick =
		tournament.status === 'active' && canEnterAny
			? (m: MatchRow) => canEnter(m) && setResultMatch(m)
			: undefined
	const onSchedule = isAdmin && tournament.status === 'active' ? setScheduleMatch : undefined
	const myProposal = myNextMatchProposal(matches, proposals, myParticipantId)
	const myNextMatch = myParticipantId
		? matches.find(
				(m) =>
					m.status === 'scheduled' &&
					(m.side1_id === myParticipantId || m.side2_id === myParticipantId),
			)
		: undefined
	// the time one of us proposed for my next match and the other has not answered yet
	const mySchedule = myNextMatch ? scheduleProposals[myNextMatch.id] : undefined
	const mySchedulePending = mySchedule?.status === 'pending' ? mySchedule : null
	const fmtProposal = (p: {
		scheduled_at: string
		court: number | null
		location: string | null
	}) =>
		[
			fmtDateTime(p.scheduled_at),
			p.court ? t('groups.court', { n: p.court }).toLowerCase() : null,
			p.location,
		]
			.filter(Boolean)
			.join(', ')
	const myOpponentId = myNextMatch
		? myNextMatch.side1_id === myParticipantId
			? myNextMatch.side2_id
			: myNextMatch.side1_id
		: null
	const ladderN = matches.length > 0 ? entityCount : (tournament.max_participants ?? entityCount)
	const ladder = placeLadder(ladderN, tournament.format, groupSizeOf(tournament))
	const placedEntities = mainParticipants.map((p) => ({ id: p.id, final_place: p.final_place }))

	const calendarEvent = tournament.starts_at
		? {
				title: tournament.title,
				start: new Date(tournament.starts_at),
				location: tournament.location,
				description: tournament.description,
				url: window.location.href,
			}
		: null

	// brackets: main + one tab per lower/placement bracket («за 3 / 5 / 9 місце» or a single lower draw)
	type BracketKey = {
		key: string
		label: string
		stage: 'main' | 'lower'
		placementFrom: number | null
	}
	const planned =
		multiDay && tournament.round_deadline_days
			? plannedDeadlines(matches, tournament.round_deadline_days)
			: new Map<string, string>()
	const upperSizeForKeys = matches.filter((m) => m.stage === 'main' && m.round === 1).length * 2
	// a placement bracket fed by another placement bracket («за 35» ← «за 33») has no tab of its own:
	// it is drawn under its parent, so the tab strip stays «за 3 / 5 / 9 / 17 / 33»
	const parents = bracketParents(matches)
	const rootOf = (key: string) => {
		let k = key
		for (let guard = 0; parents.has(k) && guard < 64; guard++) k = parents.get(k) as string
		return k
	}
	const lowerKeys = Array.from(
		new Set(
			matches
				.filter((m) => m.stage === 'lower' && !parents.has(bracketKeyOf(m)))
				.map((m) => m.placement_from ?? -1),
		),
	)
		// -1 = the lower draw itself (champion takes upperSize + 1) → sort it among the placements
		.sort((a, b) => (a === -1 ? upperSizeForKeys + 1 : a) - (b === -1 ? upperSizeForKeys + 1 : b))
	// every tab says which place it decides: main → 1st, lower draw → upperSize+1, placements → their place
	const brackets: BracketKey[] = [
		{
			key: 'main',
			label: t('groups.upper'),
			stage: 'main',
			placementFrom: null,
		},
		...lowerKeys.map((pf) => ({
			key: `lower:${pf}`,
			// the lower draw is just another «за N місце» bracket (N = upper size + 1)
			label: t('bracket.forPlace', { n: pf === -1 ? upperSizeForKeys + 1 : pf }),
			stage: 'lower' as const,
			placementFrom: pf === -1 ? null : pf,
		})),
	]
	const myOpen = myParticipantId
		? matches.find(
				(m) =>
					m.status === 'scheduled' &&
					(m.side1_id === myParticipantId || m.side2_id === myParticipantId),
			)
		: undefined
	const myBracketKey = myOpen ? rootOf(bracketKeyOf(myOpen)) : undefined
	const active = brackets.find((b) => b.key === bracketView) ?? brackets[0]
	const bracketSection = (
		<div className="flex flex-col gap-4">
			{brackets.length > 1 && (
				<Tabs<string>
					tabs={brackets.map((b) => ({
						value: b.key,
						label: b.label,
					}))}
					value={active.key}
					onChange={setBracketView}
					scrollable
				/>
			)}
			{myBracketKey && myBracketKey !== active.key && (
				<p className="text-xs text-text-muted">
					{t('bracket.yourMatchIn', {
						name: brackets.find((b) => b.key === myBracketKey)?.label ?? '',
					})}
				</p>
			)}
			<Bracket
				stage={active.stage}
				placementFrom={active.placementFrom}
				matches={matches}
				names={names}
				seeds={seeds}
				myId={myParticipantId}
				onMatchClick={onMatchClick}
				onSchedule={onSchedule}
				proposals={proposals}
				planned={planned}
			/>
			{active.stage === 'lower' &&
				nestedBrackets(matches, active.key).map((key) => {
					const pf = Number(key.split(':')[1])
					const roundsIn = (k: string) =>
						new Set(matches.filter((m) => bracketKeyOf(m) === k).map((m) => m.round)).size
					return (
						<div key={key} className="flex flex-col gap-2 border-t border-border pt-4">
							<h4 className="text-xs font-semibold uppercase tracking-wider text-text-muted">
								{t('bracket.forPlace', { n: pf })}
							</h4>
							<Bracket
								stage="lower"
								placementFrom={pf}
								matches={matches}
								names={names}
								seeds={seeds}
								myId={myParticipantId}
								onMatchClick={onMatchClick}
								onSchedule={onSchedule}
								proposals={proposals}
								planned={planned}
								indent={Math.max(0, roundsIn(active.key) - roundsIn(key))}
							/>
						</div>
					)
				})}
		</div>
	)
	const scheduleSection = (
		<ScheduleView
			matches={matches}
			names={names}
			myId={myParticipantId}
			isAdmin={isAdmin}
			onSchedule={onSchedule}
			onResult={onMatchClick}
			proposals={proposals}
			deadlines={multiDay && !!tournament.round_deadline_days}
		/>
	)

	return (
		<section className="flex flex-col gap-6">
			{/* header */}
			<div className="flex items-start gap-2">
				<div className="flex min-w-0 flex-1 flex-col gap-2">
					<h2 className="flex flex-wrap items-center gap-2 text-xl font-semibold">
						{tournament.title}
						<Badge tone={statusTone[tournament.status]}>
							{t(`tournament.status.${tournament.status}`)}
						</Badge>
						<Badge tone="neutral">{isDoubles ? t('adminT.doubles') : t('adminT.singles')}</Badge>
						<Badge tone="neutral">{t(formatLabelKey(tournament.format))}</Badge>
						<Badge tone="neutral">{t('tournament.setsChip', { n: tournament.sets_to_win })}</Badge>
					</h2>
					<div className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-text-muted">
						<span className="flex items-center gap-1">
							<CalendarPlusIcon size={14} />
							{tournament.starts_at
								? new Date(tournament.starts_at).toLocaleString('uk-UA', {
										dateStyle: 'long',
										timeStyle: 'short',
									})
								: t('tournament.multiDay')}
						</span>
						{tournament.location && (
							<span className="flex items-center gap-1">
								<LocationIcon size={14} />
								{tournament.location}
							</span>
						)}
						{ladder && (
							<span>
								{t('tournament.prizePlaces')}:{' '}
								{ladder.all ? `1–${ladder.all}` : ladder.tiers.join(', ')}
							</span>
						)}
						{(tournament.level_min || tournament.level_max) && (
							<span>
								{t('filters.level')}: {tournament.level_min ?? 1}–{tournament.level_max ?? 7}
							</span>
						)}
						{tournament.pair_level_min && (
							<span>
								{t('adminT.pairLevelMin')}: {tournament.pair_level_min}
							</span>
						)}
						{tournament.courts && (
							<span>
								{t('adminT.courts')}: {tournament.courts}
							</span>
						)}
						{multiDay && tournament.round_deadline_days && (
							<span className="flex items-center gap-1">
								<ClockIcon size={14} />
								{t('schedule.roundDeadline', { n: tournament.round_deadline_days })}
							</span>
						)}
					</div>
				</div>
				{hasSchedule && !multiDay && (
					<Button
						size="sm"
						variant="secondary"
						onClick={() => setShowGrid(true)}
						title={t('schedule.gridTitle')}
					>
						<ClockIcon size={16} />
						{t('schedule.gridTab')}
					</Button>
				)}
				{calendarEvent && (
					<DropdownMenu
						ariaLabel={t('tournament.addToCalendar')}
						icon={<CalendarPlusIcon size={18} />}
						items={[
							{
								label: t('tournament.googleCalendar'),
								onClick: () => window.open(googleCalendarUrl(calendarEvent), '_blank'),
							},
							{
								label: t('tournament.icsFile'),
								onClick: () => downloadIcs(calendarEvent, `${tournament.title}.ics`),
							},
						]}
					/>
				)}
				<TournamentAdminMenu
					tournament={tournament}
					redirectAfterDelete
					extraItems={[
						{ label: t('adminT.exportPdf'), onClick: () => void exportPdf() },
						...(isGroups && bracketMatches.length > 0
							? [{ label: t('groups.fillSlots'), onClick: () => fillSlots.mutate() }]
							: []),
						...(hasSchedule
							? [
									{
										label: t('adminT.exportSchedulePdf'),
										onClick: () => void exportSchedulePdf(),
									},
								]
							: []),
						{ label: t('adminT.exportXlsx'), onClick: exportXlsx },
						...(matches.length > 0 && tournament.starts_at
							? [
									{ label: t('schedule.optimise'), onClick: () => optimise.mutate(undefined) },
									{ label: t('schedule.recalc'), onClick: () => rescheduleAll.mutate() },
								]
							: []),
						...(hasSchedule && !multiDay
							? [{ label: t('schedule.clearHours'), onClick: () => clearHours.mutate() }]
							: []),
					]}
				/>
			</div>

			{/* podium for finished tournaments */}
			{tournament.status === 'finished' && (
				<Podium
					tournamentId={id}
					players={placedEntities}
					names={names}
					prizePlaces={tournament.prize_places}
					showOthers={hasLower}
				/>
			)}

			{tournament.description && (
				<Card className="flex flex-col gap-2 p-5">
					<h3 className="text-sm font-semibold">{t('adminT.description')}</h3>
					<p className="text-sm whitespace-pre-wrap text-text-muted">
						<LinkedText text={tournament.description} />
					</p>
				</Card>
			)}
			{tournament.rules && (
				<Card className="flex flex-col gap-2 p-5">
					<h3 className="text-sm font-semibold">{t('adminT.rules')}</h3>
					<p className="text-sm whitespace-pre-wrap text-text-muted">
						<LinkedText text={tournament.rules} />
					</p>
				</Card>
			)}

			{/* my next match */}
			{myNextMatch && myOpponentId && (
				<Card className="flex flex-wrap items-center gap-3 border-primary/40 p-5">
					<div className="flex flex-1 flex-col">
						<span className="text-xs text-text-muted">{t('tournament.nextOpponent')}</span>
						<span className="text-base font-semibold">{names[myOpponentId]?.name ?? '—'}</span>
						<span className="text-xs text-text-muted">
							{[
								myNextMatch.court ? t('groups.court', { n: myNextMatch.court }) : '',
								myNextMatch.scheduled_at
									? `~${new Date(myNextMatch.scheduled_at).toLocaleTimeString('uk-UA', { hour: '2-digit', minute: '2-digit' })}`
									: '',
								myNextMatch.deadline_at
									? t('schedule.deadlineShort', {
											date: new Date(myNextMatch.deadline_at).toLocaleDateString('uk-UA', {
												day: 'numeric',
												month: 'short',
											}),
										})
									: '',
							]
								.filter(Boolean)
								.join(' · ')}
						</span>
						{contact &&
							(contact.phone ? (
								<div className="mt-1 flex flex-wrap items-center gap-3">
									<a href={`tel:${contact.phone}`} className="text-sm text-primary">
										{contact.phone}
									</a>
									{/* one tap opens a chat with the opponent, first message already typed */}
									<span className="flex items-center gap-1.5">
										{MESSENGERS.map((app) => (
											<a
												key={app}
												href={messengerLink(
													app,
													contact.phone as string,
													t('tournament.messengerText', {
														name: contact.name.split(' ')[0],
														me: profile?.first_name ?? '',
														title: tournament.title,
													}),
												)}
												target="_blank"
												rel="noreferrer"
												aria-label={t('tournament.writeIn', { app: MESSENGER_LABEL[app] })}
												title={t('tournament.writeIn', { app: MESSENGER_LABEL[app] })}
												className="rounded-md transition-opacity hover:opacity-80"
											>
												<img src={`/messengers/${app}.png`} alt="" width={24} height={24} />
											</a>
										))}
									</span>
								</div>
							) : (
								<span className="text-sm text-text-muted">{t('tournament.noPhone')}</span>
							))}
						{/* agreeing on a time: multi-day events only, the club sets the hours otherwise */}
						{multiDay && tournament.status === 'active' && (
							<div className="mt-2 flex flex-col gap-1.5">
								{mySchedulePending ? (
									mySchedulePending.proposed_by === myId ? (
										<>
											<span className="text-xs text-text-muted">
												{t('schedule.proposed', { when: fmtProposal(mySchedulePending) })} ·{' '}
												{t('schedule.awaitingAnswer')}
											</span>
											<div>
												<Button
													size="sm"
													variant="secondary"
													onClick={() => setProposeMatch(myNextMatch)}
												>
													{t('schedule.change')}
												</Button>
											</div>
										</>
									) : (
										<>
											<span className="text-xs text-text-muted">
												{t('schedule.opponentProposes', { when: fmtProposal(mySchedulePending) })}
											</span>
											<div className="flex flex-wrap gap-2">
												<Button
													size="sm"
													loading={respondSchedule.isPending}
													onClick={() =>
														respondSchedule.mutate({ matchId: myNextMatch.id, accept: true })
													}
												>
													{t('schedule.fits')}
												</Button>
												<Button
													size="sm"
													variant="secondary"
													loading={respondSchedule.isPending}
													onClick={() =>
														respondSchedule.mutate({ matchId: myNextMatch.id, accept: false })
													}
												>
													{t('schedule.notFits')}
												</Button>
												<Button
													size="sm"
													variant="ghost"
													onClick={() => setProposeMatch(myNextMatch)}
												>
													{t('schedule.proposeOther')}
												</Button>
											</div>
											{respondSchedule.isError && (
												<span className="text-xs text-danger">{t('common.error')}</span>
											)}
										</>
									)
								) : (
									<div>
										<Button
											size="sm"
											variant="secondary"
											onClick={() => setProposeMatch(myNextMatch)}
										>
											{myNextMatch.scheduled_at
												? t('schedule.proposeOther')
												: t('schedule.propose')}
										</Button>
									</div>
								)}
							</div>
						)}
					</div>
					{myProposal ? (
						participantOfUser(members, myProposal.proposal.proposed_by) === myParticipantId ? (
							<Badge tone="accent">{t('result.awaitingOpponent')}</Badge>
						) : (
							<div className="flex flex-col gap-1">
								<span className="text-xs text-text-muted">
									{t('result.opponentProposed', {
										winner: names[myProposal.proposal.winner_side_id]?.name ?? '—',
										score: myProposal.proposal.score ?? 'w/o',
									})}
								</span>
								<div className="flex gap-2">
									<Button
										size="sm"
										loading={respond.isPending}
										onClick={() => respond.mutate({ matchId: myProposal.match.id, accept: true })}
									>
										{t('result.confirm')}
									</Button>
									<Button
										size="sm"
										variant="secondary"
										loading={respond.isPending}
										onClick={() => respond.mutate({ matchId: myProposal.match.id, accept: false })}
									>
										{t('result.reject')}
									</Button>
								</div>
								{respond.isError && (
									<span className="text-xs text-danger">{t('common.error')}</span>
								)}
							</div>
						)
					) : canEnterAny ? (
						<Button size="sm" onClick={() => setResultMatch(myNextMatch)}>
							{isAdmin ? t('admin.enterResult') : t('result.propose')}
						</Button>
					) : null}
					{!contact && !tournament.starts_at && (
						<Button
							size="sm"
							variant="secondary"
							loading={revealContact.isPending}
							onClick={() => revealContact.mutate(myNextMatch.id)}
						>
							{t('tournament.contact')}
						</Button>
					)}
					{revealContact.isError && (
						<span className="text-xs text-danger">{t('common.error')}</span>
					)}
				</Card>
			)}

			{/* registration / start actions (singles; doubles registration lives in the pairs panel) */}
			{registrationOpen && (
				<div className="flex flex-wrap items-center gap-3">
					{!isDoubles &&
						(!session ? (
							<Button onClick={() => navigate('/login')}>{t('tournament.loginToRegister')}</Button>
						) : profile?.is_banned ? (
							<Badge tone="danger">{t('adminU.banned')}</Badge>
						) : isRegistered ? (
							<>
								{myReserveIndex >= 0 && (
									<Badge tone="accent">
										{t('tournament.inReserve', { n: myReserveIndex + 1 })}
									</Badge>
								)}
								<Button
									variant="secondary"
									loading={unregister.isPending}
									onClick={() => unregister.mutate()}
								>
									{t('tournament.unregister')}
								</Button>
							</>
						) : isFull ? (
							<Button
								variant="secondary"
								loading={register.isPending}
								onClick={() => register.mutate()}
							>
								{t('tournament.joinReserve')}
							</Button>
						) : (
							<Button loading={register.isPending} onClick={() => register.mutate()}>
								{t('tournament.register')}
							</Button>
						))}
					{isDoubles && !session && (
						<Button onClick={() => navigate('/login')}>{t('tournament.loginToRegister')}</Button>
					)}
					{canStart && (
						<Button variant="secondary" loading={busy} onClick={() => setConfirmStart(true)}>
							{isGroups ? t('groups.generate') : t('admin.generateDraw')}
						</Button>
					)}
					{(register.isError ||
						unregister.isError ||
						generateDraw.isError ||
						generateGroups.isError) && (
						<span className="text-sm text-danger">{t('common.error')}</span>
					)}
				</div>
			)}

			{/* stage content */}
			{matches.length > 0 && (
				<Card className="flex flex-col gap-5 p-5 md:p-6">
					{isGroups ? (
						<>
							<Tabs<'groups' | 'bracket'>
								tabs={[
									{ value: 'groups', label: t('groups.tab') },
									{ value: 'bracket', label: t('groups.bracketTab') },
								]}
								value={stageTab}
								onChange={setStageTab}
							/>
							{stageTab === 'groups' ? (
								<GroupsView
									players={mainParticipants}
									matches={matches}
									names={names}
									myId={myParticipantId}
									onMatchClick={onMatchClick}
									onSchedule={onSchedule}
									proposals={proposals}
								/>
							) : bracketMatches.length > 0 ? (
								bracketSection
							) : (
								<div className="flex flex-col items-center gap-3 py-8 text-center">
									<p className="max-w-md text-sm text-text-muted">{t('groups.bracketsHint')}</p>
									{canBuildBrackets && (
										<Button
											loading={generateBrackets.isPending}
											onClick={() => generateBrackets.mutate({})}
										>
											{t('groups.generateBrackets')}
										</Button>
									)}
									{generateBrackets.isError && (
										<span className="text-xs text-danger">
											{generateBrackets.error.message === BYE_WAITS
												? t('groups.byeWaits')
												: t('common.error')}
										</span>
									)}
								</div>
							)}
							{canBuildBrackets && stageTab === 'groups' && (
								<div className="flex justify-end">
									<Button
										loading={generateBrackets.isPending}
										onClick={() => generateBrackets.mutate({})}
									>
										{t('groups.generateBrackets')}
									</Button>
								</div>
							)}
						</>
					) : (
						<>
							{hasSchedule || isAdmin ? (
								<Tabs<'bracket' | 'schedule'>
									tabs={[
										{ value: 'bracket', label: t('tournament.bracket') },
										{
											value: 'schedule',
											label: multiDay ? t('schedule.deadlinesTab') : t('schedule.tab'),
										},
									]}
									value={mainTab}
									onChange={setMainTab}
								/>
							) : (
								<h3 className="text-sm font-semibold">{t('tournament.bracket')}</h3>
							)}
							{mainTab === 'schedule' && (hasSchedule || isAdmin)
								? scheduleSection
								: bracketSection}
						</>
					)}
					{tournament.status === 'active' && (
						<div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
							<p className="text-xs text-text-muted">
								{isAdmin ? t('bracket.adminHint') : t('bracket.playerHint')}
							</p>
							{/* regeneration is only sensible before the first result */}
							{isAdmin && !anyResult && (
								<Button variant="ghost" size="sm" onClick={() => setConfirmRegenerate(true)}>
									{isGroups ? t('groups.regenerate') : t('bracket.regenerate')}
								</Button>
							)}
						</div>
					)}
				</Card>
			)}

			{/* roster */}
			{isDoubles ? (
				<PairsPanel
					tournamentId={id}
					pairs={pairs}
					names={userNames}
					myId={myId}
					isAdmin={isAdmin}
					registrationOpen={registrationOpen}
					pairLevelMin={tournament.pair_level_min}
					maxPairs={tournament.max_participants}
					canRegister={canRegister}
				/>
			) : (
				<ParticipantsPanel
					tournamentId={id}
					players={players}
					reserve={reserve}
					names={userNames}
					myId={myId}
					isAdmin={isAdmin}
					canSeed={canSeed}
					maxSeeds={seedCap}
					seedsHint={
						canSeed && seedCap !== undefined
							? t('adminT.groupSeedsRule', { groups: seedCap })
							: undefined
					}
					canEditRoster={isAdmin && (registrationOpen || tournament.status === 'draft')}
					maxParticipants={tournament.max_participants}
					isFull={isFull}
				/>
			)}

			{/* start confirmation */}
			<Modal
				open={confirmStart}
				onClose={() => setConfirmStart(false)}
				title={isGroups ? t('groups.generate') : t('admin.generateDraw')}
				footer={
					<>
						<Button variant="secondary" onClick={() => setConfirmStart(false)}>
							{t('settings.cancel')}
						</Button>
						<Button
							loading={busy}
							onClick={async () => {
								if (isGroups) await generateGroups.mutateAsync()
								else await generateDraw.mutateAsync()
								setConfirmStart(false)
							}}
						>
							{t('tournament.startConfirmButton')}
						</Button>
					</>
				}
			>
				<div className="flex flex-col gap-3">
					<p>
						{t(isGroups ? 'tournament.startConfirmGroups' : 'tournament.startConfirmDraw', {
							n: entityCount,
						})}
					</p>
					<label className="flex items-start gap-2 text-sm">
						<input
							type="checkbox"
							className="mt-1"
							checked={byLevel}
							onChange={(e) => setByLevel(e.target.checked)}
						/>
						<span>
							{t('tournament.drawByLevel')}
							<span className="block text-xs text-text-muted">
								{t('tournament.drawByLevelHint')}
							</span>
						</span>
					</label>
					{tournament.starts_at && (
						<label className="flex items-start gap-2 text-sm">
							<input
								type="checkbox"
								className="mt-1"
								checked={withHours}
								onChange={(e) => setWithHours(e.target.checked)}
							/>
							<span>
								{t('schedule.withHours')}
								<span className="block text-xs text-text-muted">{t('schedule.withHoursHint')}</span>
							</span>
						</label>
					)}
				</div>
			</Modal>

			<Modal
				open={confirmRegenerate}
				onClose={() => setConfirmRegenerate(false)}
				title={isGroups ? t('groups.regenerate') : t('bracket.regenerate')}
				footer={
					<>
						<Button variant="secondary" onClick={() => setConfirmRegenerate(false)}>
							{t('settings.cancel')}
						</Button>
						<Button
							variant="danger"
							loading={regenerate.isPending}
							onClick={() => regenerate.mutate()}
						>
							{isGroups ? t('groups.regenerate') : t('bracket.regenerate')}
						</Button>
					</>
				}
			>
				{isGroups ? t('groups.regenerateConfirm') : t('bracket.regenerateConfirm')}
				{regenerate.isError && <p className="mt-2 text-danger">{t('common.error')}</p>}
			</Modal>

			{resultMatch && (
				<ResultModal
					match={resultMatch}
					names={names}
					userNames={userNames}
					proposal={isAdmin ? proposals[resultMatch.id] : undefined}
					gamesPerSet={tournament.games_per_set}
					setsToWin={tournament.sets_to_win}
					onClose={() => setResultMatch(null)}
					onSaved={async () => {
						if (isGroups && isAdmin) {
							// the draw is made the moment the first pair is through, and every result
							// after that hands its place to the slot that was waiting for it
							if (bracketMatches.length === 0) {
								await generateBrackets
									.mutateAsync({ onlyOnceSomeoneIsThrough: true })
									.catch((e: Error) => {
										// the free round-1 slot has no owner yet — draw it after those groups finish
										if (e.message !== BYE_WAITS) throw e
									})
							} else {
								await fillSlots.mutateAsync()
							}
						}
						// a finished match frees a court — pull the rest of the day up into it
						if (tournament.starts_at) optimise.mutate(undefined)
					}}
					mode={isAdmin ? 'submit' : 'propose'}
				/>
			)}
			{proposeMatch && (
				<ProposeScheduleModal
					match={proposeMatch}
					names={names}
					courts={tournament.courts}
					initial={
						scheduleProposals[proposeMatch.id]?.status === 'pending'
							? scheduleProposals[proposeMatch.id]
							: undefined
					}
					onClose={() => setProposeMatch(null)}
				/>
			)}
			{scheduleMatch && (
				<ScheduleModal
					match={scheduleMatch}
					names={names}
					courts={tournament.courts}
					onClose={() => setScheduleMatch(null)}
					onPostpone={
						tournament.starts_at
							? () => {
									optimise.mutate([scheduleMatch.id])
									setScheduleMatch(null)
								}
							: undefined
					}
				/>
			)}
			<Modal
				open={showGrid}
				onClose={() => setShowGrid(false)}
				title={t('schedule.gridTitle')}
				wide
			>
				<ScheduleGrid matches={matches} names={names} myId={myParticipantId} />
			</Modal>
		</section>
	)
}
