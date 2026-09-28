import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Button, DateTimePicker, Input, Modal } from '../../components/ui'
import type { MatchRow } from '../../lib/bracket'
import { supabase } from '../../lib/supabase'
import type { NameMap } from './Bracket'

/** A player proposes when (and where) to play; the opponent accepts or declines. */
export function ProposeScheduleModal({
	match,
	names,
	courts,
	initial,
	onClose,
}: {
	match: MatchRow
	names: NameMap
	courts: number | null
	/** the proposal being re-made, to start from what was already suggested */
	initial?: { scheduled_at: string; court: number | null; location: string | null }
	onClose: () => void
}) {
	const { t } = useTranslation()
	const queryClient = useQueryClient()
	const [when, setWhen] = useState<Date | null>(initial ? new Date(initial.scheduled_at) : null)
	const [court, setCourt] = useState(initial?.court ? String(initial.court) : '')
	const [location, setLocation] = useState(initial?.location ?? '')

	const send = useMutation({
		mutationFn: async () => {
			if (!when) return
			const { error } = await supabase.rpc('propose_match_schedule', {
				p_match_id: match.id,
				p_scheduled_at: when.toISOString(),
				p_court: court ? Number(court) : null,
				p_location: location.trim() || null,
			})
			if (error) throw error
		},
		onSuccess: async () => {
			await queryClient.invalidateQueries({ queryKey: ['tournaments'], exact: false })
			await queryClient.invalidateQueries({ queryKey: ['notifications'] })
			onClose()
		},
	})

	return (
		<Modal
			open
			onClose={onClose}
			title={t('schedule.proposeTitle')}
			footer={
				<>
					<Button variant="secondary" onClick={onClose}>
						{t('settings.cancel')}
					</Button>
					<Button loading={send.isPending} disabled={!when} onClick={() => send.mutate()}>
						{t('schedule.send')}
					</Button>
				</>
			}
		>
			<div className="flex flex-col gap-4">
				<p className="text-sm">
					<span className="font-medium">{names[match.side1_id ?? '']?.name ?? '—'}</span>
					<span className="text-text-muted"> vs </span>
					<span className="font-medium">{names[match.side2_id ?? '']?.name ?? '—'}</span>
				</p>
				<p className="text-sm text-text-muted">{t('schedule.proposeHint')}</p>
				<DateTimePicker
					label={t('schedule.when')}
					value={when}
					onChange={setWhen}
					placeholder={t('schedule.noTime')}
				/>
				{courts !== null && courts > 0 && (
					<Input
						label={t('schedule.court')}
						type="number"
						min={1}
						max={courts}
						value={court}
						onChange={(e) => setCourt(e.target.value)}
						hint={t('schedule.courtHint', { n: courts })}
					/>
				)}
				<Input
					label={t('schedule.location')}
					placeholder={t('schedule.locationPlaceholder')}
					value={location}
					onChange={(e) => setLocation(e.target.value)}
				/>
				{send.isError && <p className="text-xs text-danger">{t('common.error')}</p>}
			</div>
		</Modal>
	)
}
