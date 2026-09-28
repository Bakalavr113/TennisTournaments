/**
 * Renders the Supabase Auth email templates from the shared layout into `supabase/templates/`,
 * and optionally pushes them (with their subjects) to a project through the Management API.
 *
 *   npm run email:templates                      # write the HTML files only
 *   npm run email:templates -- --push <ref>      # also upload to that project
 *
 * The push needs SUPABASE_ACCESS_TOKEN in the environment (the one `supabase login` stores),
 * and it has to be run once per project: dev and prod each keep their own templates.
 *
 * Plain HTML in `supabase/templates/` is also what you paste into
 * Authentication → Email Templates in the dashboard, if you prefer clicking.
 */

import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { type EmailContent, renderEmail } from '../supabase/functions/_shared/email.ts'

const here = dirname(fileURLToPath(import.meta.url))
const outDir = join(here, '..', 'supabase', 'templates')

/**
 * Keys are the Management API names; the file names follow the dashboard tabs. The `{{ }}`
 * bits are Go template variables Supabase fills in when it sends.
 */
const templates: Record<string, { file: string; subject: string; content: EmailContent }> = {
	confirmation: {
		file: 'confirmation.html',
		subject: 'Підтвердіть email — Transcarpatia Tennis',
		content: {
			preheader: 'Один клік, і акаунт готовий до турнірів.',
			title: 'Ласкаво просимо на корт',
			body: [
				'Ви зареєструвалися в Transcarpatia Tennis з адресою <b>{{ .Email }}</b>. Залишилося підтвердити, що це ви.',
			],
			button: { label: 'Підтвердити email', url: '{{ .ConfirmationURL }}' },
			afterButton: [
				'Посилання діє 24 години. Якщо ви не реєструвалися, просто проігноруйте цей лист, акаунт не буде створено.',
			],
			footer: 'Ви отримали цей лист, бо хтось вказав вашу адресу при реєстрації.',
		},
	},
	recovery: {
		file: 'recovery.html',
		subject: 'Скидання пароля — Transcarpatia Tennis',
		content: {
			preheader: 'Посилання для нового пароля, діє одну годину.',
			title: 'Новий пароль',
			body: [
				'Хтось попросив скинути пароль для акаунта <b>{{ .Email }}</b>. Натисніть кнопку, щоб задати новий.',
			],
			button: { label: 'Задати новий пароль', url: '{{ .ConfirmationURL }}' },
			afterButton: [
				'Посилання діє одну годину. Якщо це були не ви, нічого робити не треба: пароль залишиться попереднім.',
			],
			footer: 'Ви отримали цей лист, бо для вашого акаунта запросили скидання пароля.',
		},
	},
	magic_link: {
		file: 'magic-link.html',
		subject: 'Вхід у Transcarpatia Tennis',
		content: {
			preheader: 'Посилання для входу без пароля.',
			title: 'Вхід одним кліком',
			body: ['Натисніть кнопку, щоб увійти як <b>{{ .Email }}</b>. Пароль вводити не потрібно.'],
			button: { label: 'Увійти', url: '{{ .ConfirmationURL }}' },
			afterButton: [
				'Посилання одноразове і діє одну годину. Якщо ви не просили вхід, проігноруйте лист.',
			],
			footer: 'Ви отримали цей лист, бо для вашої адреси запросили вхід за посиланням.',
		},
	},
	email_change: {
		file: 'email-change.html',
		subject: 'Підтвердіть нову адресу — Transcarpatia Tennis',
		content: {
			preheader: 'Підтвердіть зміну email для акаунта.',
			title: 'Нова адреса email',
			body: [
				'Для вашого акаунта запросили зміну адреси з <b>{{ .Email }}</b> на <b>{{ .NewEmail }}</b>. Підтвердіть, що це ви.',
			],
			button: { label: 'Підтвердити зміну', url: '{{ .ConfirmationURL }}' },
			afterButton: ['Якщо ви не змінювали адресу, проігноруйте лист: попередня залишиться чинною.'],
			footer: 'Ви отримали цей лист, бо для вашого акаунта запросили зміну email.',
		},
	},
	invite: {
		file: 'invite.html',
		subject: 'Вас запросили в Transcarpatia Tennis',
		content: {
			preheader: 'Прийміть запрошення і приєднуйтеся до турнірів.',
			title: 'Вас запросили',
			body: [
				'Вас запросили приєднатися до Transcarpatia Tennis, де клуб проводить свої турніри і веде результати.',
			],
			button: { label: 'Прийняти запрошення', url: '{{ .ConfirmationURL }}' },
			afterButton: ['Посилання діє 24 години.'],
			footer: 'Ви отримали цей лист, бо адміністратор клубу надіслав запрошення на цю адресу.',
		},
	},
	reauthentication: {
		file: 'reauthentication.html',
		subject: 'Код підтвердження — Transcarpatia Tennis',
		content: {
			preheader: 'Код для підтвердження дії в акаунті.',
			title: 'Код підтвердження',
			body: [
				'Введіть цей код у застосунку, щоб підтвердити дію:',
				'<span style="display:inline-block;padding:12px 20px;font-size:28px;font-weight:700;letter-spacing:0.25em;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;color:#d1d83b;background:#0b111c;border:1px solid #263145;border-radius:10px;">{{ .Token }}</span>',
			],
			afterButton: ['Код діє кілька хвилин. Якщо ви нічого не підтверджували, проігноруйте лист.'],
			footer: 'Ви отримали цей лист, бо для вашого акаунта запросили підтвердження дії.',
		},
	},
}

mkdirSync(outDir, { recursive: true })
const html: Record<string, string> = {}
for (const [key, { file, content }] of Object.entries(templates)) {
	html[key] = renderEmail(content)
	writeFileSync(join(outDir, file), html[key])
	console.log('wrote', join('supabase', 'templates', file))
}

const pushAt = process.argv.indexOf('--push')
if (pushAt !== -1) {
	const ref = process.argv[pushAt + 1]
	const token = process.env.SUPABASE_ACCESS_TOKEN
	if (!ref) throw new Error('--push needs a project ref')
	if (!token) throw new Error('set SUPABASE_ACCESS_TOKEN (see `supabase login`)')

	const body: Record<string, string> = {}
	for (const [key, { subject }] of Object.entries(templates)) {
		body[`mailer_subjects_${key}`] = subject
		body[`mailer_templates_${key}_content`] = html[key]
	}
	const res = await fetch(`https://api.supabase.com/v1/projects/${ref}/config/auth`, {
		method: 'PATCH',
		headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
		body: JSON.stringify(body),
	})
	if (!res.ok) throw new Error(`push failed: ${res.status} ${await res.text()}`)
	console.log('pushed', Object.keys(templates).length, 'templates to', ref)
}
