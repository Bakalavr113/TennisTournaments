import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router'
import { Button, DateTimePicker, DropdownMenu, Modal } from '../../components/ui'
import { useAuth } from '../../lib/auth'
import type { Database } from '../../lib/database.types'
import { supabase } from '../../lib/supabase'

export type Tournament = Database['public']['Tables']['tournaments']['Row']

/** Admin ⋯ menu shown on tournament cards and the details page. */
export function TournamentAdminMenu({
	tournament,
	redirectAfterDelete = false,
	extraItems = [],
}: {
	tournament: Tournament
	redirectAfterDelete?: boolean
	/** page-specific actions (e.g. Excel export) appended to the menu */
	extraItems?: { label: string; onClick: () => void; danger?: boolean }[]
}) {
	const { t } = useTranslation()
	const { isAdmin } = useAuth()
	const navigate = useNavigate()
	const queryClient = useQueryClient()
	const [confirmDelete, setConfirmDelete] = useState(false)
	const invalidate = () =>
		queryClient.invalidateQueries({ queryKey: ['tournaments'], exact: false })
	const [reschedule, setReschedule] = useState(false)
	const [newDate, setNewDate] = useState<Date | null>(
		tournament.starts_at ? new Date(tournament.starts_at) : null,
	)

	const saveDate = useMutation({
		mutationFn: async () => {
			const { error } = await supabase
				.from('tournaments')
				.update({ starts_at: newDate ? newDate.toISOString() : null })
				.eq('id', tournament.id)
			if (error) throw error
		},
		onSuccess: async () => {
			setReschedule(false)
			await invalidate()
		},
	})

	const setStatus = useMutation({
		mutationFn: async (status: Tournament['status']) => {
			const { error } = await supabase
				.from('tournaments')
				.update({ status })
				.eq('id', tournament.id)
			if (error) throw error
		},
		onSuccess: invalidate,
	})

	const remove = useMutation({
		mutationFn: async () => {
			const { error } = await supabase.from('tournaments').delete().eq('id', tournament.id)
			if (error) throw error
		},
		onSuccess: async () => {
			setConfirmDelete(false)
			await invalidate()
			if (redirectAfterDelete) navigate('/archive')
		},
	})

	if (!isAdmin) return null

	const items: { label: string; onClick: () => void; danger?: boolean }[] = [...extraItems]
	if (['draft', 'registration', 'active'].includes(tournament.status)) {
		items.push({ label: t('adminT.reschedule'), onClick: () => setReschedule(true) })
	}
	if (tournament.status === 'draft') {
		items.push({
			label: t('adminT.openRegistration'),
			onClick: () => setStatus.mutate('registration'),
		})
	}
	if (['draft', 'registration', 'active'].includes(tournament.status)) {
		items.push({
			label: t('admin.cancel'),
			onClick: () => setStatus.mutate('cancelled'),
			danger: true,
		})
	}
	if (['finished', 'cancelled'].includes(tournament.status)) {
		items.push({
			label: t('adminT.delete'),
			onClick: () => setConfirmDelete(true),
			danger: true,
		})
	}

	return (
		<>
			<DropdownMenu items={items} />
			<Modal
				open={reschedule}
				onClose={() => setReschedule(false)}
				title={t('adminT.rescheduleTitle')}
				footer={
					<>
						<Button variant="secondary" onClick={() => setReschedule(false)}>
							{t('settings.cancel')}
						</Button>
						<Button loading={saveDate.isPending} onClick={() => saveDate.mutate()}>
							{t('auth.save')}
						</Button>
					</>
				}
			>
				<div className="flex flex-col gap-2">
					<DateTimePicker value={newDate} onChange={setNewDate} hint={t('adminT.rescheduleHint')} />
					{saveDate.isError && <p className="text-xs text-danger">{t('common.error')}</p>}
				</div>
			</Modal>
			<Modal
				open={confirmDelete}
				onClose={() => setConfirmDelete(false)}
				title={t('adminT.deleteConfirmTitle')}
				footer={
					<>
						<Button variant="secondary" onClick={() => setConfirmDelete(false)}>
							{t('settings.cancel')}
						</Button>
						<Button variant="danger" loading={remove.isPending} onClick={() => remove.mutate()}>
							{t('adminT.delete')}
						</Button>
					</>
				}
			>
				{t('adminT.deleteConfirmText', { title: tournament.title })}
			</Modal>
		</>
	)
}
