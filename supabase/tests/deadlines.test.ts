// @vitest-environment node
import { beforeAll, describe, expect, it } from 'vitest'
import { generateConsolationDraw, type MatchRow } from '../../src/lib/bracket'
import { freshDatabase, type TestDb } from './db'

describe('deadlines of a multi-day tournament', () => {
	let db: TestDb
	let admin: string
	const people: string[] = []

	beforeAll(async () => {
		db = await freshDatabase()
		admin = await db.user('Адмін', 'admin')
		for (let i = 0; i < 4; i++) people.push(await db.user(`Гравець ${i + 1}`))
	}, 60_000)

	async function start(days: number | null, startsAt: string | null = null) {
		const { id, sides } = await db.tournament(admin, people)
		await db.rows(
			'update public.tournaments set round_deadline_days = $2, starts_at = $3 where id = $1',
			[id, days, startsAt],
		)
		const entrants = sides.map((side) => ({ id: side, seed: null, level: null }))
		await db.saveDraw(admin, id, generateConsolationDraw(id, entrants))
		return id
	}
	const matchesOf = (id: string) =>
		db.rows<MatchRow & { kyiv: string | null }>(
			"select *, to_char(deadline_at at time zone 'Europe/Kyiv', 'YYYY-MM-DD HH24:MI') as kyiv from public.matches where tournament_id = $1 order by stage, round, position",
			[id],
		)
	const win = (m: MatchRow) =>
		db.as(admin, 'select public.submit_match_result($1, $2, $3)', [m.id, m.side1_id, '6:0'])
	const semis = async (id: string) =>
		(await matchesOf(id)).filter((m) => m.stage === 'main' && m.round === 1)
	const setDeadline = (ids: string[], at: string) =>
		db.rows('update public.matches set deadline_at = $2::text::timestamptz where id = any($1)', [
			ids,
			at,
		])
	/** what the nightly job sent about this tournament */
	const sent = (id: string) =>
		db.rows<{ kind: string; user_id: string }>(
			"select kind, user_id from public.notifications where tournament_id = $1 and kind in ('deadline_soon', 'match_overdue') order by user_id",
			[id],
		)
	const nightly = () => db.rows('select public.run_deadline_notifications()')

	it('only playable matches of a multi-day tournament get one', async () => {
		const open = await matchesOf(await start(7))
		for (const m of open) expect(!!m.deadline_at).toBe(m.status === 'scheduled')
		expect(open.some((m) => m.deadline_at)).toBe(true)
		for (const id of [await start(null), await start(7, '2026-10-10T07:00:00Z')])
			for (const m of await matchesOf(id)) expect(m.deadline_at).toBeNull()
	})

	it('the next round counts from the end of this one, not from an early result', async () => {
		const id = await start(7)
		const first = await semis(id)
		// the round ends on 22 October; a week later Kyiv is already on winter time
		await setDeadline(
			first.map((m) => m.id),
			'2026-10-22 23:59 Europe/Kyiv',
		)
		for (const m of first) await win(m)
		const next = (await matchesOf(id)).filter((m) => m.status === 'scheduled')
		expect(next).toHaveLength(2) // the final and the match for 3rd place
		expect(next.map((m) => m.kyiv)).toEqual(['2026-10-29 23:59', '2026-10-29 23:59'])
	})

	it('the nightly job reminds both players once, two days ahead', async () => {
		const id = await start(7)
		await nightly()
		expect(await sent(id)).toEqual([])
		const [m] = await semis(id)
		await db.rows(
			"update public.matches set deadline_at = now() + interval '1 day' where id = $1",
			[m.id],
		)
		await nightly()
		await nightly()
		const members = await db.rows<{ user_id: string }>(
			'select user_id from public.participant_members where participant_id in ($1, $2) order by user_id',
			[m.side1_id, m.side2_id],
		)
		expect(await sent(id)).toEqual(
			members.map(({ user_id }) => ({ kind: 'deadline_soon', user_id })),
		)
	})

	it('an overdue match is reported once to both players and the admin, a played one never', async () => {
		const id = await start(7)
		const [late, played] = await semis(id)
		await setDeadline([late.id, played.id], '2026-01-01T00:00:00Z')
		await win(played)
		await nightly()
		await nightly()
		const got = (await sent(id)).filter((n) => n.kind === 'match_overdue')
		expect(got).toHaveLength(3)
		expect(got.map((n) => n.user_id)).toContain(admin)
	})

	it('nobody can start the nightly job from the app', async () => {
		for (const who of [admin, people[0], 'guest'])
			await expect(db.as(who, 'select public.run_deadline_notifications()')).rejects.toThrow(
				'permission denied',
			)
	})
})
