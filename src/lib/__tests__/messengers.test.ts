import { describe, expect, it } from 'vitest'
import { messengerLink } from '../messengers'

describe('messengerLink', () => {
	const phone = '+380 50 123 45 67'
	it('telegram and whatsapp carry the prepared text, url-encoded', () => {
		expect(messengerLink('telegram', phone, 'Привіт, Іване!')).toBe(
			'https://t.me/+380501234567?text=%D0%9F%D1%80%D0%B8%D0%B2%D1%96%D1%82%2C%20%D0%86%D0%B2%D0%B0%D0%BD%D0%B5!',
		)
		expect(messengerLink('whatsapp', phone, 'hi & bye')).toBe(
			'https://wa.me/380501234567?text=hi%20%26%20bye',
		)
	})
	it('viber opens the chat by number only', () => {
		expect(messengerLink('viber', phone, 'ignored')).toBe('viber://chat?number=%2B380501234567')
	})
})
