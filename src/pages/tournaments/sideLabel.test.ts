import i18n from 'i18next'
import { describe, expect, it } from 'vitest'
import '../../i18n'
import { sideLabel } from './sideLabel'

const t = i18n.t.bind(i18n)
const names = { a: { name: 'Петрунь / Васильєв', avatar: null } }

describe('sideLabel', () => {
	it('names a known pair, a waiting group place, or falls back', () => {
		const m = { side1_id: 'a', side2_id: null, side1_from: null, side2_from: 'g1p2' }
		expect(sideLabel(m, 1, names, t, '—')).toBe('Петрунь / Васильєв')
		expect(sideLabel(m, 2, names, t, '—')).toBe('Група 1 · 2 місце')
		expect(sideLabel({ ...m, side2_from: null }, 2, names, t, '—')).toBe('—')
	})
})
