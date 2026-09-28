import 'jsr:@supabase/functions-js/edge-runtime.d.ts'
import { escapeHtml, renderEmail } from '../_shared/email.ts'

/**
 * A message left in «Зв'язатися» lands in `contact_messages` and nowhere else — somebody has to
 * remember to look. This turns each row into an email to the club, sent through the same Brevo
 * account the auth emails use.
 *
 * Called by a trigger on the table, not by a browser: there is no JWT, so the caller proves
 * itself with a shared secret header instead (`verify_jwt` is off for that reason).
 *
 * Needs four secrets: BREVO_API_KEY, CONTACT_TO, CONTACT_FROM, CONTACT_HOOK_SECRET.
 */

type ContactMessage = {
	id: string
	name: string
	contact: string | null
	message: string
	created_at: string
	user_id: string | null
}

/** an email address in the «contact» field is worth a Reply-To; a phone number is not */
const emailIn = (contact: string | null) => {
	const found = contact?.match(/[^\s<>@]+@[^\s<>@.]+\.[^\s<>@]+/)
	return found ? found[0] : null
}

Deno.serve(async (req: Request) => {
	if (req.method !== 'POST') return new Response('method not allowed', { status: 405 })

	// «not set» and «does not match» both used to answer 403, which made setting this up a guess
	const secret = Deno.env.get('CONTACT_HOOK_SECRET')
	if (!secret) {
		console.error('CONTACT_HOOK_SECRET is not set on the function')
		return new Response('hook secret not configured', { status: 503 })
	}
	if (req.headers.get('x-webhook-secret') !== secret) {
		return new Response('forbidden', { status: 403 })
	}

	const apiKey = Deno.env.get('BREVO_API_KEY')
	const to = Deno.env.get('CONTACT_TO')
	const from = Deno.env.get('CONTACT_FROM')
	const missing = [
		['BREVO_API_KEY', apiKey],
		['CONTACT_TO', to],
		['CONTACT_FROM', from],
	]
		.filter(([, value]) => !value)
		.map(([name]) => name)
	if (missing.length > 0) {
		console.error('not configured:', missing.join(', '))
		return new Response(`not configured: ${missing.join(', ')}`, { status: 503 })
	}

	const { record } = (await req.json()) as { record?: ContactMessage }
	if (!record?.message) return new Response('no record', { status: 400 })

	const when = new Date(record.created_at ?? Date.now()).toLocaleString('uk-UA', {
		dateStyle: 'short',
		timeStyle: 'short',
		timeZone: 'Europe/Kyiv',
	})
	const contact = record.contact?.trim() || '—'
	const signedIn = record.user_id ? 'так' : 'ні'

	const html = renderEmail({
		preheader: record.message.slice(0, 120),
		title: `Звернення від ${escapeHtml(record.name)}`,
		body: [
			`<b>${escapeHtml(contact)}</b><br><span style="font-size:13px;color:#9099a5;">${escapeHtml(when)} · у застосунку: ${signedIn}</span>`,
			`<span style="display:block;white-space:pre-wrap;padding-left:14px;border-left:3px solid #4eb068;">${escapeHtml(record.message)}</span>`,
		],
		afterButton: emailIn(record.contact)
			? ['Відповідь на цей лист піде прямо людині, яка написала.']
			: ['Людина не залишила email, тож відповісти можна лише за вказаним контактом.'],
		footer: "Цей лист надіслано клубу автоматично: хтось заповнив форму «Зв'язатися» на сайті.",
	})

	const response = await fetch('https://api.brevo.com/v3/smtp/email', {
		method: 'POST',
		headers: { 'api-key': apiKey, 'content-type': 'application/json', accept: 'application/json' },
		body: JSON.stringify({
			sender: { email: from, name: 'Transcarpatia Tennis' },
			to: [{ email: to }],
			// answering goes straight back to the person, when they left an address
			...(emailIn(record.contact) ? { replyTo: { email: emailIn(record.contact) } } : {}),
			subject: `Звернення від ${record.name}`,
			htmlContent: html,
			textContent: `${record.name} — ${contact}\n${when}\n\n${record.message}`,
		}),
	})

	if (!response.ok) {
		console.error('brevo refused', response.status, await response.text())
		return new Response('send failed', { status: 502 })
	}
	return new Response(JSON.stringify({ sent: true }), {
		headers: { 'content-type': 'application/json' },
	})
})
