import { describe, expect, it } from 'vitest'
import { normalizeUaDigits } from '../../components/ui/PhoneInput'

describe('normalizeUaDigits', () => {
	it('accepts every shape autofill / typing can produce', () => {
		const expected = '501234567'
		for (const raw of [
			'501234567',
			'50 123 45 67',
			'0501234567',
			'+380501234567',
			'+380 50 123 45 67',
			'380501234567',
			'(050) 123-45-67',
		]) {
			expect(normalizeUaDigits(raw), raw).toBe(expected)
		}
	})

	it('keeps partial input while typing and never exceeds 9 digits', () => {
		expect(normalizeUaDigits('95')).toBe('95')
		expect(normalizeUaDigits('5012345671234')).toHaveLength(9)
	})
})
