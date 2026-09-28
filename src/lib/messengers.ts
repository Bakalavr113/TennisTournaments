/**
 * Deep links that open a chat with a phone number in the popular messengers,
 * with a prepared first message where the app supports it.
 *
 * Viber has no way to pass a text along with a number — the chat just opens.
 */
export type Messenger = 'telegram' | 'whatsapp' | 'viber'

/** +380501234567 → 380501234567 */
export const phoneDigits = (phone: string) => phone.replace(/\D/g, '')

export function messengerLink(kind: Messenger, phone: string, text: string): string {
	const digits = phoneDigits(phone)
	const q = encodeURIComponent(text)
	switch (kind) {
		case 'telegram':
			return `https://t.me/+${digits}?text=${q}`
		case 'whatsapp':
			return `https://wa.me/${digits}?text=${q}`
		case 'viber':
			return `viber://chat?number=%2B${digits}`
	}
}

export const MESSENGERS: Messenger[] = ['telegram', 'whatsapp', 'viber']
