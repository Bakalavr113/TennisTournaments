import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Navigate, useNavigate } from 'react-router'
import {
	AvatarUpload,
	Button,
	Card,
	Input,
	OtpInput,
	PhoneInput,
	RadioCards,
} from '../components/ui'
import { useAuth } from '../lib/auth'
import { supabase } from '../lib/supabase'

export function OnboardingPage() {
	const { t } = useTranslation()
	const navigate = useNavigate()
	const queryClient = useQueryClient()
	const { session, profile, profileComplete } = useAuth()

	const [firstName, setFirstName] = useState('')
	const [lastName, setLastName] = useState('')
	const [gender, setGender] = useState<'male' | 'female' | 'other' | null>(null)
	const [avatarUrl, setAvatarUrl] = useState<string | null>(null)
	const [levelSingles, setLevelSingles] = useState<number | null>(null)
	const [levelDoubles, setLevelDoubles] = useState<number | null>(null)
	const [submitted, setSubmitted] = useState(false)
	// phone verification (once, for accounts created via email/Google)
	const hasPhone = !!session?.user.phone
	const [digits, setDigits] = useState('')
	const [phoneCode, setPhoneCode] = useState('')
	const [phoneStep, setPhoneStep] = useState<'input' | 'code' | 'done'>('input')
	const [phoneBusy, setPhoneBusy] = useState(false)
	const [phoneError, setPhoneError] = useState('')
	const phoneVerified = hasPhone || phoneStep === 'done'

	const sendPhoneCode = async () => {
		if (digits.length !== 9) {
			setPhoneError(t('auth.invalidPhone'))
			return
		}
		setPhoneBusy(true)
		setPhoneError('')
		const { error } = await supabase.auth.updateUser({ phone: `+380${digits}` })
		setPhoneBusy(false)
		if (error) {
			setPhoneError(t('auth.sendError'))
			return
		}
		setPhoneCode('')
		setPhoneStep('code')
	}
	const verifyPhoneCode = async (token: string) => {
		setPhoneBusy(true)
		setPhoneError('')
		const { error } = await supabase.auth.verifyOtp({
			phone: `+380${digits}`,
			token,
			type: 'phone_change',
		})
		setPhoneBusy(false)
		if (error) {
			setPhoneError(t('auth.invalidCode'))
			return
		}
		setPhoneStep('done')
	}

	// prefill if profile is partially filled
	useEffect(() => {
		if (profile) {
			setFirstName((v) => v || (profile.first_name ?? ''))
			setLastName((v) => v || (profile.last_name ?? ''))
			setGender((v) => v ?? profile.gender)
			setAvatarUrl((v) => v ?? profile.avatar_url)
			setLevelSingles((v) => v ?? profile.level_singles)
			setLevelDoubles((v) => v ?? profile.level_doubles)
		}
	}, [profile])

	const save = useMutation({
		mutationFn: async () => {
			const { error } = await supabase
				.from('profiles')
				.update({
					first_name: firstName.trim(),
					last_name: lastName.trim(),
					gender: gender as 'male' | 'female' | 'other',
					avatar_url: avatarUrl,
					level_singles: levelSingles as number,
					level_doubles: levelDoubles as number,
					is_onboarding_finished: true,
				})
				.eq('id', session?.user.id as string)
			if (error) throw error
		},
		onSuccess: async () => {
			await queryClient.invalidateQueries({ queryKey: ['profile'] })
			navigate('/', { replace: true })
		},
	})

	if (profileComplete && !save.isPending && !save.isSuccess) return <Navigate to="/" replace />

	const valid =
		firstName.trim() && lastName.trim() && gender && levelSingles && levelDoubles && phoneVerified

	return (
		<div className="flex min-h-dvh items-center justify-center bg-bg p-4">
			<Card className="flex w-full max-w-md flex-col gap-6 p-6">
				<div className="text-center">
					<h1 className="text-lg font-bold">{t('onboarding.title')}</h1>
					<p className="mt-1 text-sm text-text-muted">{t('onboarding.subtitle')}</p>
				</div>

				<form
					className="flex flex-col gap-4"
					onSubmit={(e) => {
						e.preventDefault()
						setSubmitted(true)
						if (valid) save.mutate()
					}}
				>
					{session && (
						<AvatarUpload userId={session.user.id} value={avatarUrl} onChange={setAvatarUrl} />
					)}
					<Input
						label={t('auth.firstName')}
						value={firstName}
						onChange={(e) => setFirstName(e.target.value)}
						error={submitted && !firstName.trim() ? t('onboarding.required') : undefined}
						autoComplete="given-name"
					/>
					<Input
						label={t('auth.lastName')}
						value={lastName}
						onChange={(e) => setLastName(e.target.value)}
						error={submitted && !lastName.trim() ? t('onboarding.required') : undefined}
						autoComplete="family-name"
					/>
					<RadioCards
						label={t('auth.gender')}
						options={[
							{ value: 'male', label: t('auth.male') },
							{ value: 'female', label: t('auth.female') },
							{ value: 'other', label: t('auth.other') },
						]}
						value={gender}
						onChange={setGender}
						columns={3}
						error={submitted && !gender ? t('onboarding.required') : undefined}
					/>
					<RadioCards
						label={t('auth.levelSingles')}
						options={[1, 2, 3, 4, 5, 6, 7].map((n) => ({ value: n, label: String(n) }))}
						value={levelSingles}
						onChange={setLevelSingles}
						columns={7}
						error={submitted && !levelSingles ? t('onboarding.required') : undefined}
					/>
					<RadioCards
						label={t('auth.levelDoubles')}
						options={[1, 2, 3, 4, 5, 6, 7].map((n) => ({ value: n, label: String(n) }))}
						value={levelDoubles}
						onChange={setLevelDoubles}
						columns={7}
						error={submitted && !levelDoubles ? t('onboarding.required') : undefined}
					/>
					<p className="text-xs text-text-muted">{t('onboarding.levelHint')}</p>

					{/* phone: entered once, verified by SMS; hidden when the account already has one */}
					{!phoneVerified && (
						<div className="flex flex-col gap-3 rounded-(--radius-md) border border-border p-3">
							<p className="text-sm font-medium">{t('onboarding.phoneTitle')}</p>
							<p className="text-xs text-text-muted">{t('onboarding.phoneHint')}</p>
							{phoneStep === 'input' ? (
								<div className="flex flex-col gap-2">
									<PhoneInput
										label={t('auth.phone')}
										value={digits}
										onChange={(v) => {
											setDigits(v)
											setPhoneError('')
										}}
										error={phoneError || (submitted ? t('onboarding.required') : undefined)}
									/>
									<Button
										type="button"
										variant="secondary"
										loading={phoneBusy}
										onClick={sendPhoneCode}
									>
										{t('auth.sendCode')}
									</Button>
								</div>
							) : (
								<div className="flex flex-col items-center gap-2">
									<OtpInput
										value={phoneCode}
										onChange={(v) => {
											setPhoneCode(v)
											setPhoneError('')
											if (v.length === 6) verifyPhoneCode(v)
										}}
										error={phoneError || undefined}
										disabled={phoneBusy}
									/>
									<Button
										type="button"
										variant="ghost"
										size="sm"
										onClick={() => setPhoneStep('input')}
									>
										{t('auth.changePhone')}
									</Button>
								</div>
							)}
						</div>
					)}
					{phoneVerified && !hasPhone && (
						<p className="text-xs text-primary">{t('onboarding.phoneVerified')}</p>
					)}

					{save.isError && <p className="text-sm text-danger">{t('common.error')}</p>}

					<Button type="submit" size="lg" loading={save.isPending}>
						{t('auth.save')}
					</Button>
				</form>
			</Card>
		</div>
	)
}
