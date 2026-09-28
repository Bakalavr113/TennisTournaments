import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router'
import {
	AvatarUpload,
	Badge,
	Button,
	Card,
	Input,
	Modal,
	PhoneInput,
	RadioCards,
} from '../../components/ui'
import { normalizeUaDigits } from '../../components/ui/PhoneInput'
import { type Profile, useAuth } from '../../lib/auth'
import { supabase } from '../../lib/supabase'

export function SettingsTab({ profile }: { profile: Profile }) {
	const { t } = useTranslation()
	const navigate = useNavigate()
	const queryClient = useQueryClient()
	const { signOut } = useAuth()

	const [firstName, setFirstName] = useState(profile.first_name ?? '')
	const [lastName, setLastName] = useState(profile.last_name ?? '')
	const [gender, setGender] = useState(profile.gender)
	const [avatarUrl, setAvatarUrl] = useState(profile.avatar_url)
	const [confirmOpen, setConfirmOpen] = useState(false)
	const [saved, setSaved] = useState(false)
	// phone lives in its own owner-only table, so it is not part of `profile`
	const [digits, setDigits] = useState<string | null>(null)
	const { data: contact } = useQuery({
		queryKey: ['profile-contact', profile.id],
		queryFn: async () => {
			const { data, error } = await supabase
				.from('profile_contacts')
				.select('phone')
				.eq('user_id', profile.id)
				.maybeSingle()
			if (error) throw error
			return data?.phone ?? ''
		},
	})
	const phoneDigits = digits ?? normalizeUaDigits(contact ?? '')
	const phoneValid = phoneDigits.length === 0 || phoneDigits.length === 9

	useEffect(() => {
		if (!saved) return
		const timer = setTimeout(() => setSaved(false), 2500)
		return () => clearTimeout(timer)
	}, [saved])

	const save = useMutation({
		mutationFn: async () => {
			const { error } = await supabase
				.from('profiles')
				.update({
					first_name: firstName.trim(),
					last_name: lastName.trim(),
					gender,
					avatar_url: avatarUrl,
				})
				.eq('id', profile.id)
			if (error) throw error
			const { error: contactError } = await supabase.from('profile_contacts').upsert({
				user_id: profile.id,
				phone: phoneDigits.length === 9 ? `+380${phoneDigits}` : null,
			})
			if (contactError) throw contactError
		},
		onSuccess: async () => {
			await queryClient.invalidateQueries({ queryKey: ['profile'] })
			await queryClient.invalidateQueries({ queryKey: ['profile-contact'] })
			setSaved(true)
		},
	})

	const deleteAccount = useMutation({
		mutationFn: async () => {
			const { error } = await supabase.rpc('delete_own_account')
			if (error) throw error
		},
		onSuccess: async () => {
			await signOut()
			navigate('/', { replace: true })
		},
	})

	const valid = firstName.trim() && lastName.trim() && gender && phoneValid

	return (
		<div className="flex flex-col gap-4">
			<Card className="flex flex-col gap-4 p-5">
				<h3 className="text-sm font-semibold">{t('settings.personalData')}</h3>
				<AvatarUpload userId={profile.id} value={avatarUrl} onChange={setAvatarUrl} />
				<form
					className="flex flex-col gap-4"
					onSubmit={(e) => {
						e.preventDefault()
						if (valid) save.mutate()
					}}
				>
					<div className="grid gap-4 sm:grid-cols-2">
						<Input
							label={t('auth.firstName')}
							value={firstName}
							onChange={(e) => setFirstName(e.target.value)}
							autoComplete="given-name"
						/>
						<Input
							label={t('auth.lastName')}
							value={lastName}
							onChange={(e) => setLastName(e.target.value)}
							autoComplete="family-name"
						/>
					</div>
					<RadioCards
						label={t('auth.gender')}
						options={[
							{ value: 'male' as const, label: t('auth.male') },
							{ value: 'female' as const, label: t('auth.female') },
							{ value: 'other' as const, label: t('auth.other') },
						]}
						value={gender}
						onChange={setGender}
						columns={3}
					/>
					<PhoneInput
						label={t('onboarding.phoneOptional')}
						value={phoneDigits}
						onChange={setDigits}
						error={!phoneValid ? t('auth.invalidPhone') : undefined}
					/>
					<p className="text-xs text-text-muted">{t('onboarding.phoneHint')}</p>
					{save.isError && <p className="text-sm text-danger">{t('common.error')}</p>}
					<div className="flex items-center gap-3">
						<Button type="submit" loading={save.isPending} disabled={!valid}>
							{t('settings.saveChanges')}
						</Button>
						{saved && <span className="text-sm text-primary">{t('settings.saved')}</span>}
					</div>
				</form>
			</Card>

			{/* levels: admin-only */}
			<Card className="flex flex-col gap-3 p-5">
				<h3 className="text-sm font-semibold">{t('auth.level')}</h3>
				<div className="flex flex-wrap gap-2">
					<Badge tone="primary">
						{t('settings.singles')}: {profile.level_singles ?? '—'}
					</Badge>
					<Badge tone="primary">
						{t('settings.doubles')}: {profile.level_doubles ?? '—'}
					</Badge>
				</div>
				<p className="text-xs text-text-muted">{t('settings.levelAdminOnly')}</p>
			</Card>

			{/* danger zone */}
			<Card className="flex flex-col gap-3 border-danger/40 p-5">
				<h3 className="text-sm font-semibold text-danger">{t('settings.dangerZone')}</h3>
				<p className="text-sm text-text-muted">{t('settings.deleteAccountHint')}</p>
				<div>
					<Button variant="danger" onClick={() => setConfirmOpen(true)}>
						{t('settings.deleteAccount')}
					</Button>
				</div>
			</Card>

			<Modal
				open={confirmOpen}
				onClose={() => setConfirmOpen(false)}
				title={t('settings.deleteConfirmTitle')}
				footer={
					<>
						<Button variant="secondary" onClick={() => setConfirmOpen(false)}>
							{t('settings.cancel')}
						</Button>
						<Button
							variant="danger"
							loading={deleteAccount.isPending}
							onClick={() => deleteAccount.mutate()}
						>
							{t('settings.confirmDelete')}
						</Button>
					</>
				}
			>
				{t('settings.deleteConfirmText')}
				{deleteAccount.isError && <p className="mt-2 text-danger">{t('common.error')}</p>}
			</Modal>
		</div>
	)
}
