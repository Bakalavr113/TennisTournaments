import { useMutation } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { BackLink, Button, Card, Input } from '../components/ui'
import { useAuth } from '../lib/auth'
import { supabase } from '../lib/supabase'

export function ContactPage() {
	const { t } = useTranslation()
	const { session, profile } = useAuth()

	const [name, setName] = useState(
		profile ? `${profile.first_name ?? ''} ${profile.last_name ?? ''}`.trim() : '',
	)
	const [contact, setContact] = useState('')
	const [message, setMessage] = useState('')
	const [submitted, setSubmitted] = useState(false)

	const send = useMutation({
		mutationFn: async () => {
			const { error } = await supabase.from('contact_messages').insert({
				user_id: session?.user.id ?? null,
				name: name.trim(),
				contact: contact.trim() || null,
				message: message.trim(),
			})
			if (error) throw error
		},
	})

	const valid = name.trim() && message.trim()

	if (send.isSuccess) {
		return (
			<section className="mx-auto flex w-full max-w-xl flex-col gap-5">
				<BackLink to="/more" className="lg:hidden" />
				<h2 className="text-xl font-semibold">{t('contact.title')}</h2>
				<Card className="flex flex-col items-center gap-2 p-8 text-center">
					<span className="text-3xl" aria-hidden>
						✅
					</span>
					<span className="text-sm font-medium text-text">{t('contact.sentTitle')}</span>
					<span className="text-sm text-text-muted">{t('contact.sentHint')}</span>
				</Card>
			</section>
		)
	}

	return (
		<section className="mx-auto flex w-full max-w-xl flex-col gap-5">
			<h2 className="text-xl font-semibold">{t('contact.title')}</h2>
			<Card className="flex flex-col gap-4 p-5">
				<p className="text-sm text-text-muted">{t('contact.subtitle')}</p>
				<form
					className="flex flex-col gap-4"
					onSubmit={(e) => {
						e.preventDefault()
						setSubmitted(true)
						if (valid) send.mutate()
					}}
				>
					<Input
						label={t('contact.name')}
						value={name}
						onChange={(e) => setName(e.target.value)}
						error={submitted && !name.trim() ? t('onboarding.required') : undefined}
						autoComplete="name"
					/>
					<Input
						label={t('contact.contact')}
						value={contact}
						onChange={(e) => setContact(e.target.value)}
						hint={t('contact.contactHint')}
					/>
					<div className="flex flex-col gap-1.5">
						<label htmlFor="contact-message" className="text-sm font-medium text-text">
							{t('contact.message')}
						</label>
						<textarea
							id="contact-message"
							value={message}
							onChange={(e) => setMessage(e.target.value)}
							rows={5}
							maxLength={2000}
							aria-invalid={submitted && !message.trim()}
							className={`rounded-(--radius-md) border bg-surface px-3 py-2.5 text-sm text-text placeholder:text-text-muted outline-none transition-colors focus:border-primary focus-visible:ring-2 focus-visible:ring-primary/30 ${
								submitted && !message.trim() ? 'border-danger' : 'border-border'
							}`}
						/>
						{submitted && !message.trim() && (
							<p className="text-xs text-danger">{t('onboarding.required')}</p>
						)}
					</div>
					{send.isError && <p className="text-sm text-danger">{t('common.error')}</p>}
					<Button type="submit" loading={send.isPending}>
						{t('contact.send')}
					</Button>
				</form>
			</Card>
		</section>
	)
}
