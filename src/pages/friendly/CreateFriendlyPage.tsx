import { useMutation, useQuery } from '@tanstack/react-query'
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

type Format = 'singles' | 'doubles'
/** singles: кого шукаємо; doubles завжди з конкретними гравцями */
type Opponent = 'seek' | 'invite' | 'guest'

/** /friendly/new — одна форма на всі варіанти товариського матчу. */
export function CreateFriendlyPage() {
	const { t } = useTranslation()
	const navigate = useNavigate()
	const { session, profile, profileComplete } = useAuth()
	const invalidate = useInvalidateFriendly()

	const [format, setFormat] = useState<Format>('singles')
	const [opponentMode, setOpponentMode] = useState<Opponent>('seek')
	const [access, setAccess] = useState<'open' | 'closed'>('open')
	const [rated, setRated] = useState(true)
	const [when, setWhen] = useState<Date | null>(null)
	const [club, setClub] = useState('')
	const [court, setCourt] = useState('')
	const [note, setNote] = useState('')
	const [levelMin, setLevelMin] = useState('')
	const [levelMax, setLevelMax] = useState('')
	const [opponent, setOpponent] = useState('')
	const [partner, setPartner] = useState('')
	const [opponent2, setOpponent2] = useState('')

	const { data: candidates } = useQuery({
		queryKey: ['players'],
		queryFn: async () => {
			const { data, error } = await supabase.from('profiles').select('*')
			if (error) throw error
			return data
		},
	})
	const playerOptions = (candidates ?? [])
		.filter((p) => p.id !== session?.user.id && !p.is_banned && p.is_onboarding_finished)
		.map((p) => ({ value: p.id, label: `${p.first_name ?? ''} ${p.last_name ?? ''}`.trim() }))
		.sort((a, b) => a.label.localeCompare(b.label, 'uk'))

	const isDoubles = format === 'doubles'
	const mode = isDoubles ? 'doubles' : opponentMode
	const picked = isDoubles ? [partner, opponent, opponent2] : []
	const courts = courtsOf(club)
	const rangeInvalid = !!levelMin && !!levelMax && Number(levelMin) > Number(levelMax)
	const playersOk = isDoubles
		? picked.every(Boolean) && new Set(picked).size === 3
		: mode !== 'invite' || !!opponent
	const canSubmit = profileComplete && !profile?.is_banned && !rangeInvalid && playersOk
	// рівні фільтрують дошку, тож мають сенс лише для пошуку суперника
	const showLevels = !isDoubles && mode === 'seek'

	const create = useMutation({
		mutationFn: async () => {
			const { data, error } = await supabase.rpc('create_friendly', {
				p_mode: mode,
				p_open: access === 'open',
				p_rated: rated,
				p_note: note.trim() || undefined,
				p_location: club || undefined,
				p_court: court ? Number(court) : undefined,
				p_scheduled_at: when ? when.toISOString() : undefined,
				p_level_min: showLevels && levelMin ? Number(levelMin) : undefined,
				p_level_max: showLevels && levelMax ? Number(levelMax) : undefined,
				p_opponent: isDoubles ? opponent : mode === 'invite' ? opponent : undefined,
				p_partner: isDoubles ? partner : undefined,
				p_opponent2: isDoubles ? opponent2 : undefined,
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
	const playerSelect = (label: string, value: string, onChange: (v: string) => void) => (
		<div className="flex flex-col gap-1.5">
			<span className="text-sm font-medium text-text">{label}</span>
			<Select<string>
				aria-label={label}
				value={value}
				onChange={onChange}
				options={[
					{ value: '', label: t('participants.choosePlayer') },
					...playerOptions.filter((o) => !picked.includes(o.value) || o.value === value),
				]}
			/>
		</div>
	)

	return (
		<section className="mx-auto flex w-full max-w-xl flex-col gap-4">
			<BackLink to="/friendly" />
			<h2 className="text-xl font-semibold">{t('friendly.create')}</h2>

			<Card className="flex flex-col gap-5 p-5 md:p-6">
				<RadioCards
					label={t('friendly.formatLabel')}
					options={[
						{ value: 'singles', label: t('adminT.singles') },
						{ value: 'doubles', label: t('adminT.doubles') },
					]}
					value={format}
					onChange={setFormat}
					columns={2}
				/>

				{isDoubles ? (
					<div className="flex flex-col gap-4 border-t border-border pt-4">
						<p className="text-xs text-text-muted">{t('friendly.doublesHint')}</p>
						{playerSelect(t('friendly.partner'), partner, setPartner)}
						{playerSelect(t('friendly.opponentN', { n: 1 }), opponent, setOpponent)}
						{playerSelect(t('friendly.opponentN', { n: 2 }), opponent2, setOpponent2)}
					</div>
				) : (
					<div className="flex flex-col gap-4 border-t border-border pt-4">
						<RadioCards
							label={t('friendly.opponentLabel')}
							options={[
								{ value: 'seek', label: t('friendly.modeSeek') },
								{ value: 'invite', label: t('friendly.modeInvite') },
								{ value: 'guest', label: t('friendly.modeGuest') },
							]}
							value={opponentMode}
							onChange={setOpponentMode}
							columns={3}
						/>
						<p className="-mt-2 text-xs text-text-muted">
							{t(`friendly.modeHint.${opponentMode}`)}
						</p>
						{opponentMode === 'invite' &&
							playerSelect(t('friendly.opponentPick'), opponent, setOpponent)}
						{opponentMode === 'seek' && (
							<div className="flex flex-col gap-1.5">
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
								<p className="text-xs text-text-muted">
									{access === 'open' ? t('friendly.openLabel') : t('friendly.closedLabel')}
								</p>
							</div>
						)}
					</div>
				)}

				<div className="flex flex-col gap-4 border-t border-border pt-4">
					<DateTimePicker
						label={t('friendly.whenLabel')}
						value={when}
						onChange={setWhen}
						futureOnly
						placeholder={t('schedule.noTime')}
					/>
					<div className="grid gap-4 sm:grid-cols-2">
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
						<div className="flex flex-col gap-1.5">
							<span className="text-sm font-medium text-text">{t('friendly.courtLabel')}</span>
							<Select<string>
								aria-label={t('friendly.courtLabel')}
								value={court}
								onChange={setCourt}
								disabled={courts === 0}
								options={[
									{
										value: '',
										label: courts === 0 ? t('friendly.courtPickClub') : t('friendly.courtAny'),
									},
									...Array.from({ length: courts }, (_, i) => ({
										value: String(i + 1),
										label: t('groups.court', { n: i + 1 }),
									})),
								]}
							/>
						</div>
					</div>
					<Input
						label={t('friendly.noteLabel')}
						value={note}
						maxLength={500}
						onChange={(e) => setNote(e.target.value)}
						hint={t('friendly.noteHint')}
					/>
				</div>

				{showLevels && (
					<div className="flex flex-col gap-1.5 border-t border-border pt-4">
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
				)}

				<label
					className={`flex items-start gap-2 border-t border-border pt-4 text-sm ${
						mode === 'guest' ? 'opacity-60' : ''
					}`}
				>
					<input
						type="checkbox"
						checked={mode === 'guest' ? false : rated}
						disabled={mode === 'guest'}
						onChange={(e) => setRated(e.target.checked)}
						className="mt-0.5 size-4 accent-primary"
					/>
					<span className="flex flex-col">
						{t('friendly.ratedLabel')}
						<span className="text-xs text-text-muted">
							{mode === 'guest' ? t('friendly.ratedGuestHint') : t('friendly.ratedHint')}
						</span>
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
						{mode === 'seek' ? t('friendly.publish') : t('friendly.createAndInvite')}
					</Button>
				</div>
			</Card>
		</section>
	)
}
