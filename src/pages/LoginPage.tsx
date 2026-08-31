import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Navigate, useLocation, useNavigate } from 'react-router'
import { BackLink, Button, Card, Input, OtpInput, PhoneInput, Tabs } from '../components/ui'
import { useAuth } from '../lib/auth'
import { supabase } from '../lib/supabase'

type Mode = 'email' | 'phone'
type PhoneStep = 'phone' | 'code'

export function LoginPage() {
	const { t } = useTranslation()
	const navigate = useNavigate()
	const location = useLocation()
	const { session, sessionLoading } = useAuth()

	const [mode, setMode] = useState<Mode>('email')
	// email + password
	const [signup, setSignup] = useState(false)
	const [email, setEmail] = useState('')
	const [password, setPassword] = useState('')
	const [notice, setNotice] = useState('')
	// phone OTP (legacy accounts)
	const [step, setStep] = useState<PhoneStep>('phone')
	const [digits, setDigits] = useState('')
	const [code, setCode] = useState('')

	const [loading, setLoading] = useState(false)
	const [error, setError] = useState('')

	if (!sessionLoading && session) {
		const from = (location.state as { from?: string } | null)?.from ?? '/'
		return <Navigate to={from} replace />
	}
	const goBack = () => {
		const from = (location.state as { from?: string } | null)?.from ?? '/'
		navigate(from, { replace: true })
	}

	const submitEmail = async () => {
		if (!email.trim() || password.length < 6) {
			setError(t('auth.invalidCredentials'))
			return
		}
		setLoading(true)
		setError('')
		setNotice('')
		if (signup) {
			const { data, error: e } = await supabase.auth.signUp({ email: email.trim(), password })
			setLoading(false)
			if (e) {
				setError(t('auth.signupError'))
				return
			}
			// email confirmation may be required — no session until the link is clicked
			if (!data.session) {
				setNotice(t('auth.confirmEmailSent'))
				return
			}
			goBack()
			return
		}
		const { error: e } = await supabase.auth.signInWithPassword({ email: email.trim(), password })
		setLoading(false)
		if (e) {
			setError(t('auth.invalidCredentials'))
			return
		}
		goBack()
	}

	const resetPassword = async () => {
		if (!email.trim()) {
			setError(t('auth.enterEmailFirst'))
			return
		}
		setLoading(true)
		setError('')
		const { error: e } = await supabase.auth.resetPasswordForEmail(email.trim(), {
			redirectTo: `${window.location.origin}/reset-password`,
		})
		setLoading(false)
		if (e) setError(t('auth.sendError'))
		else setNotice(t('auth.resetSent'))
	}

	const signInGoogle = async () => {
		setError('')
		const { error: e } = await supabase.auth.signInWithOAuth({
			provider: 'google',
			options: { redirectTo: window.location.origin },
		})
		if (e) setError(t('auth.googleUnavailable'))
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
		const { error: verifyError } = await supabase.auth.verifyOtp({ phone, token, type: 'sms' })
		setLoading(false)
		if (verifyError) {
			setError(t('auth.invalidCode'))
			return
		}
		goBack()
	}

	return (
		<div className="flex min-h-dvh flex-col items-center justify-center gap-3 bg-bg p-4">
			<div className="w-full max-w-sm">
				<BackLink to="/" />
			</div>
			<Card className="flex w-full max-w-sm flex-col gap-5 p-6">
				<div className="flex flex-col items-center gap-3 text-center">
					<img
						src="/logo.png"
						alt=""
						width={64}
						height={64}
						className="size-16 rounded-full object-contain"
					/>
					<div>
						<h1 className="text-lg font-bold">{t('app.title')}</h1>
						<p className="mt-1 text-sm text-text-muted">
							{mode === 'email'
								? signup
									? t('auth.signupHint')
									: t('auth.emailHint')
								: step === 'phone'
									? t('auth.phoneLegacyHint')
									: t('auth.codeHint', { phone })}
						</p>
					</div>
				</div>

				<Tabs<Mode>
					tabs={[
						{ value: 'email', label: t('auth.tabEmail') },
						{ value: 'phone', label: t('auth.tabPhone') },
					]}
					value={mode}
					onChange={(m) => {
						setMode(m)
						setError('')
						setNotice('')
					}}
				/>

				{mode === 'email' ? (
					<form
						className="flex flex-col gap-4"
						onSubmit={(e) => {
							e.preventDefault()
							submitEmail()
						}}
					>
						<Input
							label="Email"
							type="email"
							value={email}
							onChange={(e) => {
								setEmail(e.target.value)
								setError('')
							}}
							autoComplete="email"
						/>
						<Input
							label={t('auth.password')}
							type="password"
							value={password}
							onChange={(e) => {
								setPassword(e.target.value)
								setError('')
							}}
							autoComplete={signup ? 'new-password' : 'current-password'}
							hint={signup ? t('auth.passwordHint') : undefined}
							error={error || undefined}
						/>
						{notice && <p className="text-sm text-primary">{notice}</p>}
						<Button type="submit" loading={loading} size="lg">
							{signup ? t('auth.signup') : t('auth.signin')}
						</Button>
						<Button type="button" variant="secondary" onClick={signInGoogle}>
							{t('auth.google')}
						</Button>
						<div className="flex items-center justify-between">
							<Button
								type="button"
								variant="ghost"
								size="sm"
								onClick={() => {
									setSignup((v) => !v)
									setError('')
									setNotice('')
								}}
							>
								{signup ? t('auth.haveAccount') : t('auth.noAccount')}
							</Button>
							{!signup && (
								<Button type="button" variant="ghost" size="sm" onClick={resetPassword}>
									{t('auth.forgot')}
								</Button>
							)}
						</div>
					</form>
				) : step === 'phone' ? (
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
						<p className="text-center text-xs text-text-muted">{t('auth.phoneLegacyNote')}</p>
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
