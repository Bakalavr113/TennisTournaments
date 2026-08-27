import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Button, DateTimePicker, Input, Modal } from '../../components/ui'
import type { MatchRow } from '../../lib/bracket'
import { supabase } from '../../lib/supabase'
import type { NameMap } from './Bracket'

/** Admin: set (or clear) time and court for one match. Both players get a notification (DB trigger). */
export function ScheduleModal({
	match,
	names,
	courts,
	onClose,
}: {
	match: MatchRow
	names: NameMap
	courts: number | null
	onClose: () => void
}) {
	const { t } = useTranslation()
	const queryClient = useQueryClient()
	const [when, setWhen] = useState<Date | null>(
		match.scheduled_at ? new Date(match.scheduled_at) : null,
	)
	const [court, setCourt] = useState(match.court ? String(match.court) : '')

	const save = useMutation({
		mutationFn: async () => {
			const { error } = await supabase
				.from('matches')
				.update({
					scheduled_at: when ? when.toISOString() : null,
					court: court ? Number(court) : null,
				})
				.eq('id', match.id)
			if (error) throw error
		},
		onSuccess: async () => {
			await queryClient.invalidateQueries({ queryKey: ['tournaments'], exact: false })
			onClose()
		},
	})

	return (
		<Modal
			open
			onClose={onClose}
			title={t('schedule.setTitle')}
			footer={
				<>
					<Button variant="secondary" onClick={onClose}>
						{t('settings.cancel')}
					</Button>
					<Button loading={save.isPending} onClick={() => save.mutate()}>
						{t('auth.save')}
					</Button>
				</>
			}
		>
			<div className="flex flex-col gap-4">
				<p className="text-sm">
					<span className="font-medium">{names[match.player1_id ?? '']?.name ?? '—'}</span>
					<span className="text-text-muted"> vs </span>
					<span className="font-medium">{names[match.player2_id ?? '']?.name ?? '—'}</span>
				</p>
				<DateTimePicker
					label={t('schedule.when')}
					value={when}
					onChange={setWhen}
					futureOnly={false}
					placeholder={t('schedule.noTime')}
				/>
				<Input
					label={t('schedule.court')}
					type="number"
					min={1}
					max={courts ?? 99}
					value={court}
					onChange={(e) => setCourt(e.target.value)}
					hint={courts ? t('schedule.courtHint', { n: courts }) : undefined}
				/>
				{save.isError && <p className="text-xs text-danger">{t('common.error')}</p>}
			</div>
		</Modal>
	)
}
