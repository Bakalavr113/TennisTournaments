import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Navigate, useNavigate } from 'react-router'
import { AvatarUpload, Button, Card, Input, PhoneInput, RadioCards } from '../components/ui'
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
	// phone: an optional profile field, nothing is verified
	const [digits, setDigits] = useState('')
	const phoneValid = digits.length === 0 || digits.length === 9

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
			if (digits.length === 9) {
				const { error: contactError } = await supabase
					.from('profile_contacts')
					.upsert({ user_id: session?.user.id as string, phone: `+380${digits}` })
				if (contactError) throw contactError
			}
		},
		onSuccess: async () => {
			await queryClient.invalidateQueries({ queryKey: ['profile'] })
			navigate('/', { replace: true })
		},
	})

	if (profileComplete && !save.isPending && !save.isSuccess) return <Navigate to="/" replace />

	const valid =
		firstName.trim() && lastName.trim() && gender && levelSingles && levelDoubles && phoneValid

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

					<PhoneInput
						label={t('onboarding.phoneOptional')}
						value={digits}
						onChange={setDigits}
						error={submitted && !phoneValid ? t('auth.invalidPhone') : undefined}
					/>
					<p className="text-xs text-text-muted">{t('onboarding.phoneOnboardingHint')}</p>

					{save.isError && <p className="text-sm text-danger">{t('common.error')}</p>}

					<Button type="submit" size="lg" loading={save.isPending}>
						{t('auth.save')}
					</Button>
				</form>
			</Card>
		</div>
	)
}
