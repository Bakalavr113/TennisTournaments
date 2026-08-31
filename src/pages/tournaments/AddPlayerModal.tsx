import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Button, Modal, Select } from '../../components/ui'
import { supabase } from '../../lib/supabase'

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

	const { data: candidates } = useQuery({
		queryKey: ['players'],
		queryFn: async () => {
			const { data, error } = await supabase.from('profiles').select('*')
			if (error) throw error
			return data
		},
	})
	const options = (candidates ?? [])
		.filter((p) => !excludeIds.includes(p.id) && !p.is_banned && p.is_onboarding_finished)
		.map((p) => ({ value: p.id, label: `${p.first_name ?? ''} ${p.last_name ?? ''}`.trim() }))
		.sort((a, b) => a.label.localeCompare(b.label, 'uk'))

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
				{add.isError && <p className="text-xs text-danger">{t('common.error')}</p>}
			</div>
		</Modal>
	)
}
