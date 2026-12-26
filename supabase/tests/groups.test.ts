// @vitest-environment node
import { beforeAll, describe, expect, it } from 'vitest'
import { type M, seeded } from '../../src/lib/__tests__/engine'
import {
	type DrawSide,
	generateConsolationDraw,
	type MatchInsert,
	type MatchRow,
} from '../../src/lib/bracket'
import { fillableSlots, isSlotKey, slotKey } from '../../src/lib/bracketSlots'
import { buildGroupMatches } from '../../src/lib/groups'
import { freshDatabase, type TestDb } from './db'

/** A groups day on the real database, the way TournamentPage runs it: see generateBrackets there. */
describe('groups, then brackets', () => {
	let db: TestDb
	let admin: string
	const people: string[] = []

	beforeAll(async () => {
		db = await freshDatabase()
		admin = await db.user('Адмін', 'admin')
		for (let i = 0; i < 16; i++) people.push(await db.user(`Гравець ${i + 1}`))
	}, 60_000)

	const matchesOf = (id: string) =>
		db.rows<MatchRow>(
			'select * from public.matches where tournament_id = $1 order by round, position, id',
			[id],
		)
	const statusOf = async (id: string) =>
		(await db.rows('select status::text from public.tournaments where id = $1', [id]))[0].status

	/** both brackets, with «g1p2» in place of everyone: no group has finished yet */
	function brackets(id: string, groups: number[]) {
		const groupOf: Record<string, number> = {}
		const places = (from: number, to: number) =>
			groups.flatMap((g) =>
				Array.from({ length: to - from + 1 }, (_, i): DrawSide => {
					const key = slotKey(g, from + i)
					groupOf[key] = g
					return { id: key, seed: null, level: from + i }
				}),
			)
		const depth = Number.POSITIVE_INFINITY
		const upper = places(1, 2)
		const lower = places(3, 4)
		return [
			...generateConsolationDraw(id, upper, { stage: 'main', groupOf, depth }),
			...generateConsolationDraw(id, lower, {
				stage: 'lower',
				groupOf,
				depth,
				placeOffset: upper.length,
			}),
		].map((m) => ({
			...m,
			side1_id: isSlotKey(m.side1_id) ? null : m.side1_id,
			side2_id: isSlotKey(m.side2_id) ? null : m.side2_id,
			side1_from: isSlotKey(m.side1_id) ? m.side1_id : null,
			side2_from: isSlotKey(m.side2_id) ? m.side2_id : null,
			status: 'pending' as const,
		})) as MatchInsert[]
	}

	it.each([
		[8, 1],
		[8, 2],
		[16, 3],
		[16, 4],
	])(
		'%i players (draw %i): everybody ends on a place of their own',
		async (n, seed) => {
			const { id, sides } = await db.tournament(admin, people.slice(0, n), 'groups_knockout')
			const groups: Record<number, string[]> = {}
			for (const [i, side] of sides.entries()) {
				const g = (i % (n / 4)) + 1
				groups[g] = [...(groups[g] ?? []), side]
				await db.as(admin, 'update public.participants set group_no = $2 where id = $1', [side, g])
			}
			await db.saveDraw(admin, id, buildGroupMatches(id, groups, { courts: 2, startsAt: null }))
			await db.saveDraw(admin, id, brackets(id, Object.keys(groups).map(Number)))

			const rnd = seeded(seed)
			let played = 0
			for (;;) {
				for (const { id: match, ...patch } of fillableSlots(await matchesOf(id), groups)) {
					const columns = Object.keys(patch) as (keyof typeof patch)[]
					await db.as(
						admin,
						`update public.matches set ${columns.map((c, i) => `${c} = $${i + 2}`).join(', ')} where id = $1`,
						[match, ...columns.map((c) => patch[c])],
					)
				}
				// any open match may finish next: a bracket match can be over before the last group is
				const open = (await matchesOf(id)).filter((m) => m.status === 'scheduled')
				if (open.length === 0) break
				expect(await statusOf(id)).toBe('active')
				const m = open[Math.floor(rnd() * open.length)] as M
				const first = rnd() < 0.5
				await db.as(admin, 'select public.submit_match_result($1, $2, $3)', [
					m.id,
					first ? m.side1_id : m.side2_id,
					first ? '6:3' : '3:6',
				])
				played++
				// places are handed out by the brackets only
				if ((await matchesOf(id)).every((x) => x.stage === 'group' || x.status !== 'finished'))
					expect(
						await db.rows(
							'select id from public.participants where tournament_id = $1 and final_place is not null',
							[id],
						),
					).toEqual([])
			}

			const all = await matchesOf(id)
			expect(all.filter((m) => m.status !== 'finished' && m.status !== 'walkover')).toEqual([])
			expect(played).toBe(all.filter((m) => m.status === 'finished').length)
			const places = await db.rows<{ final_place: number }>(
				'select final_place from public.participants where tournament_id = $1 order by final_place',
				[id],
			)
			expect(places.map((p) => p.final_place)).toEqual(Array.from({ length: n }, (_, i) => i + 1))
			expect(await statusOf(id)).toBe('finished')
		},
		60_000,
	)
})
