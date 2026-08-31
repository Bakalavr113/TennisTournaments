import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router'
import { Button, Card, Input } from '../components/ui'
import { useAuth } from '../lib/auth'
import { supabase } from '../lib/supabase'

/** Landing page of the password-recovery email: set a new password. */
export function ResetPasswordPage() {
	const { t } = useTranslation()
	const navigate = useNavigate()
	const { session, sessionLoading } = useAuth()
	const [password, setPassword] = useState('')
	const [loading, setLoading] = useState(false)
	const [error, setError] = useState('')

	const save = async () => {
		if (password.length < 6) {
			setError(t('auth.passwordHint'))
			return
		}
		setLoading(true)
		setError('')
		const { error: e } = await supabase.auth.updateUser({ password })
		setLoading(false)
		if (e) {
			setError(t('common.error'))
			return
		}
		navigate('/', { replace: true })
	}

	return (
		<div className="flex min-h-dvh items-center justify-center bg-bg p-4">
			<Card className="flex w-full max-w-sm flex-col gap-4 p-6">
				<h1 className="text-lg font-bold">{t('auth.newPassword')}</h1>
				{!sessionLoading && !session ? (
					<p className="text-sm text-text-muted">{t('auth.resetLinkHint')}</p>
				) : (
					<form
						className="flex flex-col gap-4"
						onSubmit={(e) => {
							e.preventDefault()
							save()
						}}
					>
						<Input
							label={t('auth.password')}
							type="password"
							value={password}
							onChange={(e) => {
								setPassword(e.target.value)
								setError('')
							}}
							autoComplete="new-password"
							hint={t('auth.passwordHint')}
							error={error || undefined}
						/>
						<Button type="submit" loading={loading}>
							{t('auth.save')}
						</Button>
					</form>
				)}
			</Card>
		</div>
	)
}
