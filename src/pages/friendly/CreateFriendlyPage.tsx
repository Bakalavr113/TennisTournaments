import { useMutation } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router'
import {
	BackLink,
	Button,
	Card,
	DateTimePicker,
	Input,
	RadioCards,
	Select,
} from '../../components/ui'
import { useAuth } from '../../lib/auth'
import { CLUBS, courtsOf } from '../../lib/clubs'
import { supabase } from '../../lib/supabase'
import { useInvalidateFriendly } from './friendlyData'

/** /friendly/new — окремий екран створення товариського івенту. */
export function CreateFriendlyPage() {
	const { t } = useTranslation()
	const navigate = useNavigate()
	const { profile, profileComplete } = useAuth()
	const invalidate = useInvalidateFriendly()

	const [access, setAccess] = useState<'open' | 'closed'>('open')
	const [rated, setRated] = useState(true)
	const [when, setWhen] = useState<Date | null>(null)
	const [club, setClub] = useState('')
	const [court, setCourt] = useState('')
	const [note, setNote] = useState('')
	const [levelMin, setLevelMin] = useState('')
	const [levelMax, setLevelMax] = useState('')

	const courts = courtsOf(club)
	const create = useMutation({
		mutationFn: async () => {
			const { data, error } = await supabase.rpc('create_friendly_event', {
				p_open: access === 'open',
				p_rated: rated,
				p_note: note.trim() || undefined,
				p_location: club || undefined,
				p_court: court ? Number(court) : undefined,
				p_scheduled_at: when ? when.toISOString() : undefined,
				p_level_min: levelMin ? Number(levelMin) : undefined,
				p_level_max: levelMax ? Number(levelMax) : undefined,
			})
			if (error) throw error
			return data as string
		},
		onSuccess: async (id) => {
			await invalidate()
			navigate(`/friendly/${id}`, { replace: true })
		},
	})

	const levelOptions = [
		{ value: '', label: t('friendly.levelAny') },
		...Array.from({ length: 7 }, (_, i) => ({
			value: String(i + 1),
			label: `${t('filters.level')} ${i + 1}`,
		})),
	]
	const rangeInvalid = !!levelMin && !!levelMax && Number(levelMin) > Number(levelMax)
	const canSubmit = profileComplete && !profile?.is_banned && !rangeInvalid

	return (
		<section className="mx-auto flex w-full max-w-xl flex-col gap-4">
			<BackLink to="/friendly" />
			<h2 className="text-xl font-semibold">{t('friendly.create')}</h2>

			<Card className="flex flex-col gap-5 p-5 md:p-6">
				{/* хто може приєднатися */}
				<RadioCards
					label={t('friendly.accessLabel')}
					options={[
						{ value: 'open', label: t('friendly.openBadge') },
						{ value: 'closed', label: t('friendly.closedBadge') },
					]}
					value={access}
					onChange={setAccess}
					columns={2}
				/>
				<p className="-mt-2 text-xs text-text-muted">
					{access === 'open' ? t('friendly.openLabel') : t('friendly.closedLabel')}
				</p>

				<DateTimePicker
					label={t('friendly.whenLabel')}
					value={when}
					onChange={setWhen}
					futureOnly
					placeholder={t('schedule.noTime')}
				/>

				<div className="flex flex-col gap-1.5">
					<span className="text-sm font-medium text-text">{t('friendly.clubLabel')}</span>
					<Select<string>
						aria-label={t('friendly.clubLabel')}
						value={club}
						onChange={(v) => {
							setClub(v)
							setCourt('')
						}}
						options={[
							{ value: '', label: t('adminT.locationSelect') },
							...CLUBS.map((c) => ({ value: c, label: c })),
						]}
					/>
				</div>

				{courts > 0 && (
					<div className="flex flex-col gap-1.5">
						<span className="text-sm font-medium text-text">{t('friendly.courtLabel')}</span>
						<Select<string>
							aria-label={t('friendly.courtLabel')}
							value={court}
							onChange={setCourt}
							options={[
								{ value: '', label: t('friendly.courtAny') },
								...Array.from({ length: courts }, (_, i) => ({
									value: String(i + 1),
									label: t('groups.court', { n: i + 1 }),
								})),
							]}
						/>
					</div>
				)}

				<Input
					label={t('friendly.noteLabel')}
					value={note}
					maxLength={500}
					onChange={(e) => setNote(e.target.value)}
					hint={t('friendly.noteHint')}
				/>

				<div className="flex flex-col gap-1.5">
					<span className="text-sm font-medium text-text">{t('friendly.levelRange')}</span>
					<div className="grid grid-cols-2 gap-3">
						<Select<string>
							aria-label={`${t('friendly.levelRange')} — min`}
							value={levelMin}
							onChange={setLevelMin}
							options={levelOptions}
						/>
						<Select<string>
							aria-label={`${t('friendly.levelRange')} — max`}
							value={levelMax}
							onChange={setLevelMax}
							options={levelOptions}
						/>
					</div>
					<p className="text-xs text-text-muted">
						{rangeInvalid ? (
							<span className="text-danger">{t('friendly.rangeInvalid')}</span>
						) : (
							t('friendly.levelHint')
						)}
					</p>
				</div>

				<label className="flex items-start gap-2 text-sm">
					<input
						type="checkbox"
						checked={rated}
						onChange={(e) => setRated(e.target.checked)}
						className="mt-0.5 size-4 accent-primary"
					/>
					<span className="flex flex-col">
						{t('friendly.ratedLabel')}
						<span className="text-xs text-text-muted">{t('friendly.ratedHint')}</span>
					</span>
				</label>

				{create.isError && <p className="text-sm text-danger">{t('common.error')}</p>}
				<div className="flex justify-end gap-2">
					<Button variant="secondary" onClick={() => navigate('/friendly')}>
						{t('settings.cancel')}
					</Button>
					<Button
						size="lg"
						loading={create.isPending}
						disabled={!canSubmit}
						onClick={() => create.mutate()}
					>
						{t('friendly.publish')}
					</Button>
				</div>
			</Card>
		</section>
	)
}
