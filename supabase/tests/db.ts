import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { PGlite } from '@electric-sql/pglite'
import type { MatchInsert } from '../../src/lib/bracket'

const HERE = join(process.cwd(), 'supabase')

/** An empty Postgres in memory with every migration applied in order. Never touches dev or prod. */
export async function freshDatabase() {
	const db = new PGlite()
	await db.exec(readFileSync(join(HERE, 'tests/supabase-stubs.sql'), 'utf8'))
	for (const file of readdirSync(join(HERE, 'migrations')).sort()) {
		const sql = readFileSync(join(HERE, 'migrations', file), 'utf8')
		try {
			await db.exec(sql.replace(/create extension if not exists pg_(net|cron)[^;]*;/gi, ''))
		} catch (e) {
			throw new Error(`${file}: ${(e as Error).message}`)
		}
	}
	return new TestDb(db)
}

type Row = Record<string, unknown>
type Actor = string | 'guest'

export class TestDb {
	readonly pg: PGlite
	constructor(pg: PGlite) {
		this.pg = pg
	}

	/** past every policy, for preparing data and looking at the result */
	async rows<T = Row>(sql: string, params: unknown[] = []) {
		return (await this.pg.query<T>(sql, params)).rows
	}

	/** what the app does: a signed-in user (by id) or a guest, held to grants and policies */
	async as<T = Row>(who: Actor, sql: string, params: unknown[] = []) {
		return this.pg.transaction(async (tx) => {
			await tx.exec(`set local role ${who === 'guest' ? 'anon' : 'authenticated'}`)
			await tx.query("select set_config('request.jwt.claim.sub', $1, true)", [
				who === 'guest' ? '' : who,
			])
			const result = await tx.query<T>(sql, params)
			return { rows: result.rows, changed: result.affectedRows ?? 0 }
		})
	}

	async user(name: string, role: 'user' | 'admin' = 'user') {
		const [{ id }] = await this.rows<{ id: string }>(
			'insert into auth.users default values returning id',
		)
		await this.rows(
			'update public.profiles set first_name = $2, last_name = $2, role = $3, is_onboarding_finished = true where id = $1',
			[id, name, role],
		)
		return id
	}

	/** a singles tournament under way, one side per player */
	async tournament(admin: string, players: string[], format = 'elim_consolation') {
		const [{ id }] = await this.rows<{ id: string }>(
			"insert into public.tournaments (title, status, format, discipline) values ('Кубок', 'registration', $1::public.tournament_format, 'singles') returning id",
			[format],
		)
		const sides: string[] = []
		for (const p of players) {
			const { rows } = await this.as<{ side: string }>(
				admin,
				'select public.register_participant($1, array[$2::uuid]) as side',
				[id, p],
			)
			sides.push(rows[0].side)
		}
		return { id, sides }
	}

	/** saves a draw the way the admin's browser does: one insert, then the tournament is active */
	async saveDraw(admin: string, tournament: string, draw: MatchInsert[]) {
		const columns = [...new Set(draw.flatMap((m) => Object.keys(m)))].join(', ')
		await this.as(
			admin,
			`insert into public.matches (${columns}) select ${columns} from jsonb_populate_recordset(null::public.matches, $1)`,
			[JSON.stringify(draw)],
		)
		await this.as(admin, "update public.tournaments set status = 'active' where id = $1", [
			tournament,
		])
	}
}
