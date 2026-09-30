import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Button, Input, Modal, PhoneInput, RadioCards, Select } from '../../components/ui'
import type { Database } from '../../lib/database.types'
import { supabase } from '../../lib/supabase'

type Gender = Database['public']['Enums']['gender_type']

/** Admin: add a player (singles) or two players as a pair (doubles) to a tournament. */
export function AddPlayerModal({
	tournamentId,
	excludeIds,
	doubles,
	onClose,
}: {
	tournamentId: string
	excludeIds: string[]
	doubles: boolean
	onClose: () => void
}) {
	const { t } = useTranslation()
	const queryClient = useQueryClient()
	const [first, setFirst] = useState('')
	const [second, setSecond] = useState('')

	/** «вписати вручну»: somebody who plays but has no account yet */
	const [manual, setManual] = useState(false)
	const [firstName, setFirstName] = useState('')
	const [lastName, setLastName] = useState('')
	const [gender, setGender] = useState<Gender | null>(null)
	const [phone, setPhone] = useState('')

	const { data: candidates } = useQuery({
		queryKey: ['players'],
		queryFn: async () => {
			const { data, error } = await supabase.from('profiles').select('*')
			if (error) throw error
			return data
		},
	})
	const nameOf = (p: { first_name: string | null; last_name: string | null }) =>
		`${p.first_name ?? ''} ${p.last_name ?? ''}`.trim()
	const options = (candidates ?? [])
		.filter((p) => !excludeIds.includes(p.id) && !p.is_banned && p.is_onboarding_finished)
		.map((p) => ({ value: p.id, label: nameOf(p) }))
		.sort((a, b) => a.label.localeCompare(b.label, 'uk'))

	// the same surname already in the system is most likely the same person — say so before a duplicate
	const surname = lastName.trim().toLocaleLowerCase('uk')
	const lookalikes = surname
		? (candidates ?? []).filter(
				(p) => (p.last_name ?? '').trim().toLocaleLowerCase('uk') === surname,
			)
		: []

	const add = useMutation({
		mutationFn: async () => {
			const { error } = await supabase.rpc('register_participant', {
				p_tournament: tournamentId,
				p_user_ids: doubles ? [first, second].filter(Boolean) : [first],
			})
			if (error) throw error
		},
		onSuccess: async () => {
			await queryClient.invalidateQueries({ queryKey: ['tournaments'], exact: false })
			onClose()
		},
	})

	const phoneValid = phone === '' || phone.length === 9
	const create = useMutation({
		mutationFn: async () => {
			if (!gender) throw new Error('gender required')
			const { data, error } = await supabase.rpc('admin_create_player', {
				p_first_name: firstName.trim(),
				p_last_name: lastName.trim(),
				p_gender: gender,
				...(phone ? { p_phone: `+380${phone}` } : {}),
			})
			if (error) throw error
			return data
		},
		onSuccess: async (id) => {
			await queryClient.invalidateQueries({ queryKey: ['players'] })
			// the new player takes the first free slot of the pair
			if (doubles && first) setSecond(id)
			else setFirst(id)
			setManual(false)
			setFirstName('')
			setLastName('')
			setGender(null)
			setPhone('')
		},
	})
	const canCreate = !!firstName.trim() && !!lastName.trim() && !!gender && phoneValid

	const valid = doubles ? first && second && first !== second : !!first

	return (
		<Modal
			open
			onClose={onClose}
			title={doubles ? t('pairs.addPair') : t('participants.addPlayer')}
			footer={
				<>
					<Button variant="secondary" onClick={onClose}>
						{t('settings.cancel')}
					</Button>
					<Button loading={add.isPending} disabled={!valid} onClick={() => add.mutate()}>
						{t('participants.add')}
					</Button>
				</>
			}
		>
			<div className="flex flex-col gap-3">
				<Select<string>
					value={first}
					onChange={setFirst}
					options={[{ value: '', label: t('participants.choosePlayer') }, ...options]}
				/>
				{doubles && (
					<Select<string>
						value={second}
						onChange={setSecond}
						options={[
							{ value: '', label: t('participants.choosePartner') },
							...options.filter((o) => o.value !== first),
						]}
					/>
				)}

				{manual ? (
					<div className="flex flex-col gap-3 rounded-(--radius-md) border border-border p-3">
						<p className="text-sm font-medium">{t('participants.manualTitle')}</p>
						<Input
							label={t('auth.firstName')}
							value={firstName}
							onChange={(e) => setFirstName(e.target.value)}
						/>
						<Input
							label={t('auth.lastName')}
							value={lastName}
							onChange={(e) => setLastName(e.target.value)}
						/>
						{lookalikes.length > 0 && (
							<p className="text-xs text-clay">
								{t('participants.manualLookalike', {
									names: lookalikes.map(nameOf).join(', '),
								})}
							</p>
						)}
						<RadioCards<Gender>
							label={t('auth.gender')}
							options={[
								{ value: 'male', label: t('auth.male') },
								{ value: 'female', label: t('auth.female') },
								{ value: 'other', label: t('auth.other') },
							]}
							value={gender}
							onChange={setGender}
							columns={3}
						/>
						<PhoneInput
							label={t('participants.manualPhone')}
							value={phone}
							onChange={setPhone}
							error={phoneValid ? undefined : t('participants.manualPhoneInvalid')}
						/>
						<p className="text-xs text-text-muted">{t('participants.manualHint')}</p>
						<div className="flex justify-end gap-2">
							<Button variant="ghost" onClick={() => setManual(false)}>
								{t('settings.cancel')}
							</Button>
							<Button
								variant="secondary"
								loading={create.isPending}
								disabled={!canCreate}
								onClick={() => create.mutate()}
							>
								{t('participants.manualCreate')}
							</Button>
						</div>
						{create.isError && <p className="text-xs text-danger">{t('common.error')}</p>}
					</div>
				) : (
					<button
						type="button"
						className="self-start text-sm text-primary underline-offset-2 hover:underline"
						onClick={() => setManual(true)}
					>
						{t('participants.manualOpen')}
					</button>
				)}

				{add.isError && <p className="text-xs text-danger">{t('common.error')}</p>}
			</div>
		</Modal>
	)
}
