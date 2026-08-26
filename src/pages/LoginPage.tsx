import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Navigate, useLocation, useNavigate } from 'react-router'
import { BackLink, Button, Card, OtpInput, PhoneInput, TennisBallIcon } from '../components/ui'
import { useAuth } from '../lib/auth'
import { supabase } from '../lib/supabase'

type Step = 'phone' | 'code'

export function LoginPage() {
	const { t } = useTranslation()
	const navigate = useNavigate()
	const location = useLocation()
	const { session, sessionLoading } = useAuth()

	const [step, setStep] = useState<Step>('phone')
	const [digits, setDigits] = useState('')
	const [code, setCode] = useState('')
	const [loading, setLoading] = useState(false)
	const [error, setError] = useState('')

	if (!sessionLoading && session) {
		const from = (location.state as { from?: string } | null)?.from ?? '/'
		return <Navigate to={from} replace />
	}

	const phone = `+380${digits}`

	const sendCode = async () => {
		if (digits.length !== 9) {
			setError(t('auth.invalidPhone'))
			return
		}
		setLoading(true)
		setError('')
		const { error: otpError } = await supabase.auth.signInWithOtp({ phone })
		setLoading(false)
		if (otpError) {
			setError(t('auth.sendError'))
			return
		}
		setCode('')
		setStep('code')
	}

	const verifyCode = async (token: string) => {
		setLoading(true)
		setError('')
		const { error: verifyError } = await supabase.auth.verifyOtp({
			phone,
			token,
			type: 'sms',
		})
		setLoading(false)
		if (verifyError) {
			setError(t('auth.invalidCode'))
			return
		}
		const from = (location.state as { from?: string } | null)?.from ?? '/'
		navigate(from, { replace: true })
	}

	return (
		<div className="flex min-h-dvh flex-col items-center justify-center gap-3 bg-bg p-4">
			<div className="w-full max-w-sm">
				<BackLink to="/" />
			</div>
			<Card className="flex w-full max-w-sm flex-col gap-6 p-6">
				<div className="flex flex-col items-center gap-3 text-center">
					<span className="flex size-12 items-center justify-center rounded-(--radius-lg) bg-primary text-primary-fg">
						<TennisBallIcon size={26} />
					</span>
					<div>
						<h1 className="text-lg font-bold">{t('app.title')}</h1>
						<p className="mt-1 text-sm text-text-muted">
							{step === 'phone' ? t('auth.phoneHint') : t('auth.codeHint', { phone })}
						</p>
					</div>
				</div>

				{step === 'phone' ? (
					<form
						className="flex flex-col gap-4"
						onSubmit={(e) => {
							e.preventDefault()
							sendCode()
						}}
					>
						<PhoneInput
							label={t('auth.phone')}
							value={digits}
							onChange={(v) => {
								setDigits(v)
								setError('')
							}}
							error={error || undefined}
						/>
						<Button type="submit" loading={loading} size="lg">
							{t('auth.sendCode')}
						</Button>
						<p className="text-center text-xs text-text-muted">{t('auth.autoRegisterHint')}</p>
					</form>
				) : (
					<form
						className="flex flex-col items-center gap-4"
						onSubmit={(e) => {
							e.preventDefault()
							if (code.length === 6) verifyCode(code)
						}}
					>
						<OtpInput
							value={code}
							onChange={(v) => {
								setCode(v)
								setError('')
								if (v.length === 6) verifyCode(v)
							}}
							error={error || undefined}
							disabled={loading}
						/>
						<Button type="submit" loading={loading} size="lg" className="w-full">
							{t('auth.verify')}
						</Button>
						<div className="flex w-full items-center justify-between">
							<Button variant="ghost" size="sm" onClick={() => setStep('phone')}>
								{t('auth.changePhone')}
							</Button>
							<Button variant="ghost" size="sm" onClick={sendCode} disabled={loading}>
								{t('auth.resend')}
							</Button>
						</div>
					</form>
				)}
			</Card>
		</div>
	)
}
