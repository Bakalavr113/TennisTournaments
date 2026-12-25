import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Badge, Button, Card, Input, Modal, Select } from '../../components/ui'
import { useAuth } from '../../lib/auth'
import type { Database } from '../../lib/database.types'
import { supabase } from '../../lib/supabase'

type Training = Database['public']['Tables']['trainings']['Row']
type Kind = 'technique' | 'sparring' | 'fitness' | 'other'
const KINDS: Kind[] = ['technique', 'sparring', 'fitness', 'other']
const KEY = ['trainings']

const fmtDay = (iso: string) =>
	new Date(iso).toLocaleDateString('uk-UA', { day: 'numeric', month: 'short' })
const fmtHours = (minutes: number) =>
	minutes % 60 === 0 ? `${minutes / 60} год` : `${Math.floor(minutes / 60)} год ${minutes % 60} хв`

/** «Тренування»: особистий журнал — швидке додавання, останні записи, хвилини за 30 днів. */
export function TrainingsCard() {
	const { t } = useTranslation()
	const { session } = useAuth()
	const queryClient = useQueryClient()
	const myId = session?.user.id
	const [adding, setAdding] = useState(false)
	const [minutes, setMinutes] = useState('60')
	const [kind, setKind] = useState<Kind>('sparring')
	// biome-ignore lint/plugin: the insert policy compares with current_date, which is UTC
	const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10))
	const [note, setNote] = useState('')

	const { data: rows } = useQuery({
		queryKey: KEY,
		enabled: !!myId,
		queryFn: async () => {
			const { data, error } = await supabase
				.from('trainings')
				.select('*')
				.order('trained_at', { ascending: false })
				.limit(30)
			if (error) throw error
			return data as Training[]
		},
	})
	const invalidate = () => queryClient.invalidateQueries({ queryKey: KEY })
	const add = useMutation({
		mutationFn: async () => {
			const { error } = await supabase.from('trainings').insert({
				user_id: myId as string,
				trained_at: date,
				minutes: Number(minutes),
				kind,
				note: note.trim() || null,
			})
			if (error) throw error
		},
		onSuccess: async () => {
			setAdding(false)
			setNote('')
			await invalidate()
		},
	})
	const remove = useMutation({
		mutationFn: async (id: string) => {
			const { error } = await supabase.from('trainings').delete().eq('id', id)
			if (error) throw error
		},
		onSuccess: invalidate,
	})

	if (!myId) return null
	// biome-ignore lint/plugin: trained_at is stored by the UTC day, see above
	const monthAgo = new Date(Date.now() - 30 * 86_400_000).toISOString().slice(0, 10)
	const monthMinutes = (rows ?? [])
		.filter((r) => r.trained_at >= monthAgo)
		.reduce((s, r) => s + r.minutes, 0)

	return (
		<Card className="flex flex-col gap-3 p-5">
			<div className="flex flex-wrap items-center gap-3">
				<h3 className="text-sm font-semibold">{t('trainings.title')}</h3>
				{monthMinutes > 0 && (
					<Badge tone="primary">
						{t('trainings.monthTotal', { hours: fmtHours(monthMinutes) })}
					</Badge>
				)}
				<Button size="sm" variant="secondary" className="ml-auto" onClick={() => setAdding(true)}>
					{t('trainings.add')}
				</Button>
			</div>
			<p className="text-xs text-text-muted">{t('trainings.why')}</p>
			{(rows ?? []).length === 0 ? (
				<p className="text-sm text-text-muted">{t('trainings.empty')}</p>
			) : (
				<ul className="flex flex-col divide-y divide-border text-sm">
					{(rows ?? []).slice(0, 8).map((r) => (
						<li key={r.id} className="flex items-center gap-3 py-2">
							<span className="w-14 shrink-0 text-xs text-text-muted">{fmtDay(r.trained_at)}</span>
							<span className="shrink-0 font-medium">{fmtHours(r.minutes)}</span>
							<Badge tone="neutral">{t(`trainings.kind.${r.kind}`)}</Badge>
							<span className="min-w-0 flex-1 truncate text-text-muted">{r.note}</span>
							<button
								type="button"
								aria-label={t('participants.remove')}
								onClick={() => remove.mutate(r.id)}
								className="flex size-7 items-center justify-center rounded-(--radius-sm) text-text-muted hover:bg-danger/10 hover:text-danger"
							>
								✕
							</button>
						</li>
					))}
				</ul>
			)}
			{(add.isError || remove.isError) && (
				<p className="text-xs text-danger">{t('common.error')}</p>
			)}
			<Modal
				open={adding}
				onClose={() => setAdding(false)}
				title={t('trainings.add')}
				footer={
					<>
						<Button variant="secondary" onClick={() => setAdding(false)}>
							{t('settings.cancel')}
						</Button>
						<Button
							loading={add.isPending}
							disabled={!minutes || Number(minutes) < 15}
							onClick={() => add.mutate()}
						>
							{t('auth.save')}
						</Button>
					</>
				}
			>
				<div className="flex flex-col gap-3">
					<Input
						label={t('trainings.date')}
						type="date"
						value={date}
						// biome-ignore lint/plugin: the insert policy rejects a day after current_date in UTC
						max={new Date().toISOString().slice(0, 10)}
						onChange={(e) => setDate(e.target.value)}
					/>
					<Input
						label={t('trainings.minutes')}
						type="number"
						min={15}
						max={480}
						step={15}
						value={minutes}
						onChange={(e) => setMinutes(e.target.value)}
					/>
					<Select<Kind>
						aria-label={t('trainings.kindLabel')}
						value={kind}
						onChange={(v) => setKind(v as Kind)}
						options={KINDS.map((k) => ({ value: k, label: t(`trainings.kind.${k}`) }))}
					/>
					<Input
						label={t('trainings.note')}
						value={note}
						maxLength={500}
						onChange={(e) => setNote(e.target.value)}
					/>
				</div>
			</Modal>
		</Card>
	)
}
