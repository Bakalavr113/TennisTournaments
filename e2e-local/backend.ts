/**
 * A stand-in for the Supabase project: the real migrations on an in-memory Postgres, behind the
 * part of the REST and auth API this app calls. Policies, grants and RPCs are the real ones, so a
 * browser test needs no keys, no network and leaves nothing behind.
 * Not covered: realtime, storage, e-mail. A request it does not understand answers 501.
 * Start by hand: npm run dev:local, then sign in as admin@local.test or player1@local.test, any password of 6+ characters.
 */
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { freshDatabase } from '../supabase/tests/db.ts'

const PORT = Number(process.env.LOCAL_BACKEND_PORT ?? 54330)
const PLAYERS = 16

const db = await freshDatabase()
const users = new Map<string, string>()
const addUser = async (email: string, name: string, role: 'user' | 'admin') => {
	const id = await db.user(name, role)
	await db.rows('update auth.users set email = $2 where id = $1', [id, email])
	await db.rows(
		"update public.profiles set gender = 'male', level_singles = 4, level_doubles = 4 where id = $1",
		[id],
	)
	users.set(email, id)
	return id
}
const admin = await addUser('admin@local.test', 'Адмін', 'admin')
const players: string[] = []
for (let i = 1; i <= PLAYERS; i++)
	players.push(await addUser(`player${i}@local.test`, `Гравець${i}`, 'user'))

class HttpError extends Error {
	readonly status: number
	readonly body: Record<string, unknown>
	constructor(status: number, message: string, code = String(status)) {
		super(message)
		this.status = status
		this.body = { message, code, details: null, hint: null }
	}
}
const unsupported = (what: string) => new HttpError(501, `local backend: ${what} is not supported`)

/** names from the URL go into SQL as they are, so nothing but a plain identifier may pass */
const ident = (name: string) => {
	if (!/^[a-z_][a-z0-9_]*$/.test(name)) throw unsupported(`name «${name}»`)
	return name
}
const quote = (value: string) => `'${value.replaceAll("'", "''")}'`
/** splits «a,b.in.(c,d)» at the top level only */
function splitTop(text: string) {
	const parts: string[] = []
	let depth = 0
	let start = 0
	for (let i = 0; i < text.length; i++) {
		if (text[i] === '(') depth++
		else if (text[i] === ')') depth--
		else if (text[i] === ',' && depth === 0) {
			parts.push(text.slice(start, i))
			start = i + 1
		}
	}
	return [...parts, text.slice(start)].filter(Boolean)
}

/** a column list for SELECT; «tournaments(title)» is a row the table points at, nested to any depth */
async function columnsOf(name: string, list: string | null): Promise<string> {
	const parts = splitTop((list ?? '*').replace(/\s/g, '')).map(async (item) => {
		if (item === '*') return '*'
		const [, target, inner] = item.match(/^([a-z_]+)\((.*)\)$/) ?? []
		if (!target) return `${ident(name)}.${ident(item)}`
		const [link] = await db.rows<{ own: string; other: string }>(
			`select a.attname as own, b.attname as other from pg_constraint c
			 join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
			 join pg_attribute b on b.attrelid = c.confrelid and b.attnum = c.confkey[1]
			 where c.contype = 'f' and c.conrelid = $1::regclass and c.confrelid = $2::regclass`,
			[`public.${name}`, `public.${target}`],
		)
		if (!link) throw unsupported(`«${item}» from ${name}`)
		return `(select row_to_json(e) from (select ${await columnsOf(target, inner)} from public.${target} where ${target}.${link.other} = ${name}.${link.own}) e) as ${target}`
	})
	return (await Promise.all(parts)).join(', ')
}

const COMPARE: Record<string, string> = {
	eq: '=',
	neq: '<>',
	gt: '>',
	gte: '>=',
	lt: '<',
	lte: '<=',
}

function condition(column: string, filter: string): string {
	const [, op, value] = filter.match(/^([a-z]+)\.(.*)$/s) ?? []
	if (op === 'not') return `not (${condition(column, value)})`
	if (op in COMPARE) return `${ident(column)} ${COMPARE[op]} ${quote(value)}`
	if (op === 'is' && /^(null|true|false)$/.test(value)) return `${ident(column)} is ${value}`
	if (op === 'in') {
		const list = splitTop(value.slice(1, -1)).map((v) => quote(v.replace(/^"(.*)"$/s, '$1')))
		return list.length ? `${ident(column)} in (${list.join(', ')})` : 'false'
	}
	throw unsupported(`filter «${filter}»`)
}

const RESERVED = new Set(['select', 'order', 'limit', 'offset', 'on_conflict', 'columns'])
function where(params: URLSearchParams) {
	const all = [...params].flatMap(([key, value]) => {
		if (RESERVED.has(key)) return []
		if (key !== 'or') return [condition(key, value)]
		const any = splitTop(value.slice(1, -1)).map((part) => {
			const dot = part.indexOf('.')
			return condition(part.slice(0, dot), part.slice(dot + 1))
		})
		return [`(${any.join(' or ')})`]
	})
	return all.length ? `where ${all.join(' and ')}` : ''
}

function orderBy(order: string | null) {
	if (!order) return ''
	const parts = order.split(',').map((part) => {
		const [column, ...flags] = part.split('.')
		const sql = flags.map((f) => {
			const word = { asc: 'asc', desc: 'desc', nullsfirst: 'nulls first', nullslast: 'nulls last' }[
				f
			]
			if (!word) throw unsupported(`order «${part}»`)
			return word
		})
		return [ident(column), ...sql].join(' ')
	})
	return `order by ${parts.join(', ')}`
}

const asJson = (sql: string) => `select coalesce(json_agg(t), '[]'::json) as data from (${sql}) t`

async function run(who: string, sql: string) {
	const { rows } = await db.as<{ data: unknown }>(who, sql)
	return rows[0]?.data
}

async function table(who: string, name: string, req: IncomingMessage, url: URL, body: unknown) {
	const target = `public.${ident(name)}`
	const params = url.searchParams
	const prefer = String(req.headers.prefer ?? '')
	if (prefer.includes('count=')) throw unsupported('count')
	if (req.method === 'GET') {
		const limit = params.get('limit')
		return run(
			who,
			asJson(
				`select ${await columnsOf(name, params.get('select'))} from ${target} ${where(params)} ${orderBy(params.get('order'))} ${limit ? `limit ${Number(limit)}` : ''}`,
			),
		)
	}
	const wantsRows = prefer.includes('return=representation')
	let sql: string
	if (req.method === 'POST') {
		const rows = [body].flat() as Record<string, unknown>[]
		const names = [...new Set(rows.flatMap((r) => Object.keys(r)))].map(ident)
		const cols = names.join(', ')
		sql = `insert into ${target} (${cols}) select ${cols} from json_populate_recordset(null::${target}, ${quote(JSON.stringify(rows))}::json)`
		if (prefer.includes('merge-duplicates')) {
			const key = params.get('on_conflict')?.split(',').map(ident) ?? (await primaryKey(name))
			const rest = names.filter((c) => !key.includes(c)).map((c) => `${c} = excluded.${c}`)
			sql += ` on conflict (${key.join(', ')}) do ${rest.length ? `update set ${rest.join(', ')}` : 'nothing'}`
		}
	} else if (req.method === 'PATCH') {
		const cols = Object.keys(body as object)
			.map(ident)
			.join(', ')
		sql = `update ${target} set (${cols}) = (select ${cols} from json_populate_record(null::${target}, ${quote(JSON.stringify(body))}::json)) ${where(params)}`
	} else if (req.method === 'DELETE') sql = `delete from ${target} ${where(params)}`
	else throw unsupported(String(req.method))
	if (req.method !== 'POST' && !where(params)) throw unsupported('a change without a filter')
	if (!wantsRows) {
		await db.as(who, sql)
		return undefined
	}
	const back = `${sql} returning ${await columnsOf(name, params.get('select'))}`
	return run(who, `with t as (${back}) select coalesce(json_agg(t), '[]'::json) as data from t`)
}

async function primaryKey(name: string) {
	const rows = await db.rows<{ column: string }>(
		`select a.attname as column from pg_index i join pg_attribute a on a.attrelid = i.indrelid and a.attnum = any(i.indkey) where i.indrelid = $1::regclass and i.indisprimary`,
		[`public.${name}`],
	)
	return rows.map((r) => r.column)
}

async function rpc(who: string, name: string, body: Record<string, unknown>) {
	const args = Object.keys(body).map(ident)
	const found = await db.rows<{ types: Record<string, string>; set: boolean; result: string }>(
		`select p.proretset as set, p.prorettype::regtype::text as result,
		        (select coalesce(json_object_agg(p.proargnames[i], format_type(p.proargtypes[i - 1], null)), '{}') from generate_series(1, p.pronargs) i) as types
		 from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = $1`,
		[ident(name)],
	)
	const fn = found.find((f) => args.every((a) => a in f.types))
	if (!fn)
		throw new HttpError(
			404,
			`Could not find the function public.${name}(${args.join(', ')})`,
			'PGRST202',
		)
	const call = `public.${name}(${args.map((a) => `${a} => r.${a}`).join(', ')})`
	const from = args.length
		? `from json_to_record(${quote(JSON.stringify(body))}::json) as r(${args.map((a) => `${a} ${fn.types[a]}`).join(', ')})`
		: ''
	if (fn.set) return run(who, asJson(`select f.* ${from ? `${from}, lateral` : 'from'} ${call} f`))
	const data = await run(who, `select to_json(${call}) as data ${from}`)
	return fn.result === 'void' ? undefined : data
}

const part = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url')
function session(id: string, email: string) {
	const expires_at = Math.floor(Date.now() / 1000) + 86_400
	const claims = { sub: id, email, role: 'authenticated', aud: 'authenticated', exp: expires_at }
	return {
		access_token: `${part({ alg: 'HS256', typ: 'JWT' })}.${part(claims)}.local`,
		refresh_token: email,
		token_type: 'bearer',
		expires_in: 86_400,
		expires_at,
		user: {
			id,
			email,
			aud: 'authenticated',
			role: 'authenticated',
			app_metadata: {},
			user_metadata: {},
			created_at: new Date().toISOString(),
		},
	}
}
function caller(req: IncomingMessage) {
	try {
		const payload = String(req.headers.authorization).split('.')[1]
		return JSON.parse(Buffer.from(payload, 'base64url').toString()).sub ?? 'guest'
	} catch {
		return 'guest'
	}
}

async function auth(path: string, url: URL, req: IncomingMessage, body: Record<string, string>) {
	if (path === 'token') {
		const email =
			url.searchParams.get('grant_type') === 'password' ? body.email : body.refresh_token
		const id = users.get(email)
		if (!id) throw new HttpError(400, 'Invalid login credentials', 'invalid_credentials')
		return session(id, email)
	}
	if (path === 'logout') return undefined
	if (path === 'user') {
		const id = caller(req)
		const email = [...users].find(([, u]) => u === id)?.[0]
		if (email) return session(id, email).user
		throw new HttpError(401, 'no session')
	}
	throw unsupported(`auth/${path}`)
}

/** test data: every test plays in a tournament of its own */
async function newTournament(o: {
	title?: string
	players?: number
	format?: string
	sets?: number
	starts_at?: string | null
	deadline_days?: number
}) {
	const { id } = await db.tournament(admin, players.slice(0, o.players ?? 4), o.format)
	await db.rows(
		'update public.tournaments set title = coalesce($2, title), sets_to_win = $3, starts_at = $4, round_deadline_days = $5 where id = $1',
		[id, o.title ?? null, o.sets ?? 1, o.starts_at ?? null, o.deadline_days ?? null],
	)
	return { id }
}

async function handle(req: IncomingMessage, url: URL, body: unknown) {
	const [, area, , ...rest] = url.pathname.split('/')
	const path = rest.join('/')
	// the app asks for live updates; without them it refetches as usual
	if (area === 'realtime') throw new HttpError(404, 'no realtime here')
	if (url.pathname === '/health') return { ok: true }
	if (url.pathname === '/test/tournament') return newTournament(body as object)
	if (area === 'auth') return auth(path, url, req, body as Record<string, string>)
	if (area !== 'rest') throw unsupported(url.pathname)
	const who = caller(req)
	return path.startsWith('rpc/')
		? rpc(who, path.slice(4), (body ?? {}) as Record<string, unknown>)
		: table(who, path, req, url, body)
}

const CORS = {
	'access-control-allow-origin': '*',
	'access-control-allow-headers': '*, authorization',
	'access-control-allow-methods': '*',
}
function send(res: ServerResponse, status: number, data?: unknown) {
	res.writeHead(status, { ...CORS, 'content-type': 'application/json' })
	res.end(data === undefined ? undefined : JSON.stringify(data))
}

createServer(async (req, res) => {
	if (req.method === 'OPTIONS') return send(res, 204)
	try {
		let text = ''
		for await (const chunk of req.setEncoding('utf8')) text += chunk
		const url = new URL(req.url ?? '/', 'http://local')
		let data = await handle(req, url, text ? JSON.parse(text) : undefined)
		if (String(req.headers.accept).includes('pgrst.object')) {
			const rows = data as unknown[]
			if (rows.length !== 1)
				throw new HttpError(406, 'Cannot coerce the result to a single JSON object', 'PGRST116')
			data = rows[0]
		}
		send(res, data === undefined ? 204 : 200, data)
	} catch (e) {
		if (e instanceof HttpError) {
			if (e.status === 501) console.error(e.message)
			return send(res, e.status, { ...e.body, msg: e.message, error_code: e.body.code })
		}
		const {
			message,
			code = 'XX000',
			detail = null,
			hint = null,
		} = e as Error & Record<string, string>
		send(res, code === '42501' ? 403 : 400, { message, code, details: detail, hint })
	}
}).listen(PORT, '127.0.0.1', () => console.log(`local backend: http://127.0.0.1:${PORT}`))
