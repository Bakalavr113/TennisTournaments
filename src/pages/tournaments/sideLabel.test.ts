import i18n from 'i18next'
import { describe, expect, it } from 'vitest'
import '../../i18n'
import { sideLabel } from './sideLabel'

const t = i18n.t.bind(i18n)
const names = { a: { name: 'Петрунь / Васильєв', avatar: null } }

describe('sideLabel', () => {
	it('names a known pair, a waiting group place, or falls back', () => {
		const m = { id: 'm', side1_id: 'a', side2_id: null, side1_from: null, side2_from: 'g1p2' }
		expect(sideLabel(m, 1, names, t, '—')).toBe('Петрунь / Васильєв')
		expect(sideLabel(m, 2, names, t, '—')).toBe('Група 1 · 2 місце')
		expect(sideLabel({ ...m, side2_from: null }, 2, names, t, '—')).toBe('—')
	})
})

describe('feederLabel', () => {
	it('says whose winner or loser comes to a bracket side still to be decided', async () => {
		const { feederLabel } = await import('./sideLabel')
		const at = '2026-10-10T11:40:00Z'
		const sf = (id: string, position: number) =>
			({
				id,
				stage: 'main',
				round: 2,
				position,
				status: 'pending',
				side1_id: null,
				side2_id: null,
				next_match_id: 'final',
				loser_to_match_id: 'third',
				loser_to_slot: position,
				scheduled_at: at,
				placement_from: null,
			}) as never
		const all = [
			sf('sf1', 0),
			sf('sf2', 1),
			{
				id: 'final',
				stage: 'main',
				round: 3,
				position: 0,
				status: 'pending',
				placement_from: null,
			} as never,
			{
				id: 'third',
				stage: 'lower',
				round: 1,
				position: 0,
				status: 'pending',
				placement_from: 3,
			} as never,
		]
		expect(feederLabel({ id: 'final' }, 1, all, t)).toMatch(/^Переможець: Півфінал · \d\d:40$/)
		expect(feederLabel({ id: 'third' }, 2, all, t)).toMatch(/^Програвший: Півфінал · \d\d:40$/)
	})
})
