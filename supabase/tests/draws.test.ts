// @vitest-environment node
import { beforeAll, describe, expect, it } from 'vitest'
import { applyResult, type M, type State, seeded } from '../../src/lib/__tests__/engine'
import { type DrawSide, generateConsolationDraw } from '../../src/lib/bracket'
import { freshDatabase, type TestDb } from './db'

/**
 * The draw tests in src play tournaments on `engine.ts`, a copy of `submit_match_result` written in
 * TypeScript. Here the same draws are played on the real function, and the two must agree.
 */
describe('submit_match_result plays a whole draw', () => {
	let db: TestDb
	let admin: string
	const people: string[] = []

	beforeAll(async () => {
		db = await freshDatabase()
		admin = await db.user('Адмін', 'admin')
		for (let i = 0; i < 43; i++) people.push(await db.user(`Гравець ${i + 1}`))
	}, 60_000)

	const board = `select id, status::text, side1_id, side2_id, winner_side_id from public.matches where tournament_id = $1 order by id`

	it.each([2, 3, 5, 8, 11, 16, 43])(
		'%i players: every place 1…N once, the same as in engine.ts',
		async (n) => {
			const { id, sides } = await db.tournament(admin, people.slice(0, n))
			const entrants: DrawSide[] = sides.map((side) => ({ id: side, seed: null, level: 6 }))
			const draw = generateConsolationDraw(id, entrants) as M[]
			await db.saveDraw(admin, id, draw)

			const rnd = seeded(n)
			const copy: State = { matches: draw, places: {}, finished: false }
			for (;;) {
				const open = copy.matches.find((m) => m.status === 'scheduled' && m.side1_id && m.side2_id)
				if (!open) break
				const first = rnd() < 0.5
				const winner = (first ? open.side1_id : open.side2_id) as string
				await db.as(admin, 'select public.submit_match_result($1, $2, $3)', [
					open.id,
					winner,
					first ? '6:4 6:4' : '4:6 4:6',
				])
				applyResult(copy, open.id, winner)
			}

			const saved = await db.rows<{ id: string; final_place: number }>(
				'select id, final_place from public.participants where tournament_id = $1',
				[id],
			)
			expect(Object.fromEntries(saved.map((p) => [p.id, p.final_place]))).toEqual(copy.places)
			expect(saved.map((p) => p.final_place).sort((a, b) => a - b)).toEqual(
				Array.from({ length: n }, (_, i) => i + 1),
			)
			expect(await db.rows(board, [id])).toEqual(
				copy.matches
					.map((m) => ({
						id: m.id,
						status: m.status,
						side1_id: m.side1_id ?? null,
						side2_id: m.side2_id ?? null,
						winner_side_id: m.winner_side_id ?? null,
					}))
					.sort((a, b) => (a.id < b.id ? -1 : 1)),
			)
			const [{ status }] = await db.rows(
				'select status::text from public.tournaments where id = $1',
				[id],
			)
			expect(status).toBe('finished')
			expect(copy.finished).toBe(true)
		},
		60_000,
	)
})
