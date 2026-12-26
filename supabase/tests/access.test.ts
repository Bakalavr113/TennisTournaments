// @vitest-environment node
import { beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { generateSingleElimDraw } from '../../src/lib/bracket'
import { freshDatabase, type TestDb } from './db'

describe('who may do what', () => {
	let db: TestDb
	let admin: string
	let ivan: string
	let petro: string
	let stranger: string
	let tournament: string
	let match: { id: string; side1_id: string; side2_id: string }
	/** the players on side 1 and side 2 of the match */
	let first: string
	let second: string

	beforeAll(async () => {
		db = await freshDatabase()
		admin = await db.user('Адмін', 'admin')
		ivan = await db.user('Іван')
		petro = await db.user('Петро')
		stranger = await db.user('Сторонній')
		await db.rows(
			"insert into public.profile_contacts (user_id, phone) values ($1, '+380501112233')",
			[ivan],
		)
		await db.rows(
			"insert into public.profile_contacts (user_id, phone) values ($1, '+380504445566')",
			[petro],
		)
	}, 60_000)

	beforeEach(async () => {
		const t = await db.tournament(admin, [ivan, petro], 'single_elim')
		tournament = t.id
		await db.saveDraw(
			admin,
			t.id,
			generateSingleElimDraw(
				t.id,
				t.sides.map((id) => ({ id, seed: null })),
			),
		)
		;[match] = await db.rows<typeof match>(
			'select id, side1_id, side2_id from public.matches where tournament_id = $1',
			[t.id],
		)
		first = match.side1_id === t.sides[0] ? ivan : petro
		second = first === ivan ? petro : ivan
	})

	const submit = (who: string, score = '6:4 6:4') =>
		db.as(who, 'select public.submit_match_result($1, $2, $3)', [match.id, match.side1_id, score])
	const propose = (who: string) =>
		db.as(who, "select public.propose_match_result($1, $2, '6:4 6:4')", [match.id, match.side1_id])
	const respond = (who: string, accept: boolean) =>
		db.as(who, 'select public.respond_match_result($1, $2)', [match.id, accept])
	const state = async () =>
		(
			await db.rows(
				'select status::text, winner_side_id, score from public.matches where id = $1',
				[match.id],
			)
		)[0]
	const OPEN = { status: 'scheduled', winner_side_id: null, score: null }

	describe('results', () => {
		it('only an admin writes a result directly', async () => {
			for (const who of [first, second, stranger])
				await expect(submit(who)).rejects.toThrow('not allowed')
			await expect(submit('guest')).rejects.toThrow('permission denied')
			expect(await state()).toEqual(OPEN)
			await submit(admin)
			expect(await state()).toEqual({
				status: 'finished',
				winner_side_id: match.side1_id,
				score: '6:4 6:4',
			})
		})

		it('a finished match does not take a second result', async () => {
			await submit(admin)
			await expect(submit(admin, '0:6 0:6')).rejects.toThrow('not open for a result')
		})

		it('a proposal counts only once the opponent confirms it', async () => {
			await propose(first)
			expect(await state()).toEqual(OPEN)
			await expect(respond(first, true)).rejects.toThrow('not allowed')
			await expect(respond(stranger, true)).rejects.toThrow('not allowed')
			expect(await state()).toEqual(OPEN)
			await respond(second, true)
			expect((await state()).status).toBe('finished')
		})

		it('a stranger cannot propose a result', async () => {
			await expect(propose(stranger)).rejects.toThrow('not allowed')
		})

		it('a rejected proposal leaves the match open and calls the admins', async () => {
			await propose(first)
			await respond(second, false)
			expect(await state()).toEqual(OPEN)
			const calls = await db.rows(
				"select 1 from public.notifications where match_id = $1 and user_id = $2 and kind = 'result_dispute'",
				[match.id, admin],
			)
			expect(calls).toHaveLength(1)
		})

		it('an admin settles a proposal the opponent ignores, and both players hear of it', async () => {
			await propose(first)
			await respond(admin, true)
			expect((await state()).status).toBe('finished')
			const told = await db.rows<{ user_id: string }>(
				"select user_id from public.notifications where match_id = $1 and kind = 'result_confirmed'",
				[match.id],
			)
			expect(told.map((n) => n.user_id).sort()).toEqual([first, second].sort())
		})
	})

	describe('tables', () => {
		it.each(['matches', 'tournaments', 'participants', 'participant_members'])(
			'players and guests cannot change %s directly',
			async (table) => {
				const column =
					table === 'participant_members'
						? 'role = role'
						: table === 'participants'
							? 'final_place = 1'
							: 'location = location'
				const all = `update public.${table} set ${column}`
				for (const who of [first, 'guest']) {
					expect((await db.as(who, all)).changed).toBe(0)
					expect((await db.as(who, `delete from public.${table}`)).changed).toBe(0)
				}
				expect((await db.as(admin, all)).changed).toBeGreaterThan(0)
			},
		)

		it('a player cannot make themselves an admin, lift a ban or change a set level', async () => {
			await db.rows('update public.profiles set level_singles = 6 where id = $1', [ivan])
			for (const set of ["role = 'admin'", 'is_banned = true', 'level_singles = 1'])
				await expect(
					db.as(ivan, `update public.profiles set ${set} where id = $1`, [ivan]),
				).rejects.toThrow('only admin')
			expect(
				(await db.as(ivan, "update public.profiles set first_name = 'X' where id = $1", [petro]))
					.changed,
			).toBe(0)
		})

		it('a phone number is seen by its owner and by the opponent of an open match', async () => {
			const phones = async (who: string) =>
				(await db.as<{ phone: string }>(who, 'select phone from public.profile_contacts')).rows.map(
					(r) => r.phone,
				)
			expect(await phones(ivan)).toEqual(['+380501112233'])
			expect(await phones(stranger)).toEqual([])
			const contact = (who: string) =>
				db.as<{ phone: string }>(who, 'select * from public.get_opponent_contact($1)', [match.id])
			expect((await contact(ivan)).rows[0].phone).toBe('+380504445566')
			await expect(contact(stranger)).rejects.toThrow('no access')
			await expect(contact('guest')).rejects.toThrow('permission denied')
		})

		it('challenging a player to a friendly match does not reveal their phone', async () => {
			const { rows } = await db.as<{ id: string }>(
				stranger,
				'select public.create_friendly_match($1) as id',
				[ivan],
			)
			await expect(
				db.as(stranger, 'select * from public.get_opponent_contact($1)', [rows[0].id]),
			).rejects.toThrow('no access')
		})

		it('everyone reads player names, nobody changes or deletes a player through them', async () => {
			const people = 'select id, first_name from public.profiles order by id'
			const before = await db.rows(people)
			for (const who of ['guest', stranger, admin]) {
				const names = await db.as(who, 'select id from public.public_player_names')
				expect(names.rows).toHaveLength(before.length)
				for (const attack of [
					"update public.public_player_names set first_name = 'X' where id = $1",
					'delete from public.public_player_names where id = $1',
				])
					await expect(db.as(who, attack, [petro])).rejects.toThrow('permission denied')
			}
			expect(await db.rows(people)).toEqual(before)
		})

		it('notifications are private', async () => {
			await propose(first)
			const mine = 'select user_id from public.notifications'
			expect((await db.as(second, mine)).rows.every((r) => r.user_id === second)).toBe(true)
			expect((await db.as(stranger, mine)).rows).toEqual([])
		})
	})

	describe('the whole schema', () => {
		it('every public table has row level security', async () => {
			expect(
				await db.rows(
					"select tablename from pg_tables where schemaname = 'public' and not rowsecurity",
				),
			).toEqual([])
		})

		it('no view that skips row level security can be written to', async () => {
			expect(
				await db.rows(
					"select c.relname, r.role, p.action from pg_class c join pg_namespace n on n.oid = c.relnamespace cross join (values ('anon'), ('authenticated')) r(role) cross join (values ('insert'), ('update'), ('delete')) p(action) where n.nspname = 'public' and c.relkind = 'v' and not coalesce(c.reloptions::text, '') like '%security_invoker=true%' and has_table_privilege(r.role, c.oid, p.action)",
				),
			).toEqual([])
		})

		it('every security definer function pins its search_path', async () => {
			expect(
				await db.rows(
					"select p.oid::regprocedure::text as f from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname in ('public', 'private') and p.prosecdef and not coalesce(p.proconfig::text, '') like '%search_path%'",
				),
			).toEqual([])
		})

		it('a guest can call no function of the API', async () => {
			expect(
				await db.rows(
					"select p.oid::regprocedure::text as f from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and has_function_privilege('anon', p.oid, 'execute')",
				),
			).toEqual([])
		})
	})

	it('registration is closed once the draw is made', async () => {
		await expect(
			db.as(stranger, 'select public.register_participant($1)', [tournament]),
		).rejects.toThrow('registration closed')
		await expect(db.as(ivan, 'select public.leave_tournament($1)', [tournament])).rejects.toThrow(
			'registration closed',
		)
	})
})
