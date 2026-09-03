import { useMutation, useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router'
import {
	BackLink,
	Button,
	Card,
	DateTimePicker,
	Modal,
	RadioCards,
	Select,
	Textarea,
} from '../../components/ui'
import { useAuth } from '../../lib/auth'
import { CLUBS, courtsOf } from '../../lib/clubs'
import { supabase } from '../../lib/supabase'
import { useInvalidateFriendly } from './friendlyData'
import { SidesBlock, type SlotPlayer } from './PlayerSlots'

type Format = 'singles' | 'doubles'
type Picking = 'mine' | 'theirs'

/** Заголовок секції — однаковий для всіх карток форми. */
function Section({
	title,
	hint,
	children,
}: {
	title: string
	hint?: string
	children: React.ReactNode
}) {
	return (
		<Card className="flex flex-col gap-4 p-5 md:p-6">
			<div className="flex flex-col gap-1">
				<h3 className="text-[11px] font-semibold uppercase tracking-wider text-text-muted">
					{title}
				</h3>
				{hint && <p className="text-xs text-text-muted">{hint}</p>}
			</div>
			{children}
		</Card>
	)
}

/** /friendly/new — одна сторінка, розбита на секції. */
export function CreateFriendlyPage() {
	const { t } = useTranslation()
	const navigate = useNavigate()
	const { session, profile, profileComplete } = useAuth()
	const invalidate = useInvalidateFriendly()
	const myId = session?.user.id

	const [format, setFormat] = useState<Format>('singles')
	const [isPublic, setIsPublic] = useState(true)
	const [rated, setRated] = useState(true)
	const [when, setWhen] = useState<Date | null>(null)
	const [duration, setDuration] = useState('90')
	const [club, setClub] = useState('')
	const [court, setCourt] = useState('')
	const [note, setNote] = useState('')
	const [levelMin, setLevelMin] = useState('')
	const [levelMax, setLevelMax] = useState('')
	const [partner, setPartner] = useState('')
	const [opponents, setOpponents] = useState<string[]>([])
	const [picking, setPicking] = useState<Picking | null>(null)

	const { data: candidates } = useQuery({
		queryKey: ['players'],
		queryFn: async () => {
			const { data, error } = await supabase.from('profiles').select('*')
			if (error) throw error
			return data
		},
	})
	const { data: ratings } = useQuery({
		queryKey: ['players', 'ratings'],
		queryFn: async () => {
			const { data, error } = await supabase
				.from('player_ratings')
				.select('user_id, rating')
				.eq('discipline', 'singles')
			if (error) throw error
			return Object.fromEntries(data.map((r) => [r.user_id, r.rating]))
		},
	})

	const isDoubles = format === 'doubles'
	const capacity = isDoubles ? 2 : 1
	const taken = [myId, partner, ...opponents].filter(Boolean) as string[]
	const profileOf = (id: string) => (candidates ?? []).find((x) => x.id === id)
	const nameOf = (id: string) => {
		const p = profileOf(id)
		return `${p?.first_name ?? ''} ${p?.last_name ?? ''}`.trim() || '—'
	}
	const slotPlayer = (id: string, note?: string): SlotPlayer => ({
		user_id: id,
		name: nameOf(id),
		avatar: profileOf(id)?.avatar_url ?? null,
		note: note ?? (ratings?.[id] ? ratings[id].toFixed(2) : undefined),
	})

	const minePlayers: SlotPlayer[] = [
		...(myId ? [slotPlayer(myId, t('friendly.hostNote'))] : []),
		...(partner ? [slotPlayer(partner)] : []),
	]
	const theirPlayers: SlotPlayer[] = opponents.map((id) => slotPlayer(id))
	const freeSlots = capacity * 2 - minePlayers.length - theirPlayers.length

	const pickOptions = (candidates ?? [])
		.filter((p) => p.id !== myId && !taken.includes(p.id))
		.filter((p) => !p.is_banned && p.is_onboarding_finished)
		.map((p) => ({ value: p.id, label: nameOf(p.id) }))
		.sort((a, b) => a.label.localeCompare(b.label, 'uk'))

	const addPlayer = (id: string) => {
		if (picking === 'mine') setPartner(id)
		else if (picking === 'theirs') setOpponents((prev) => [...prev, id].slice(0, capacity))
		setPicking(null)
	}

	const rangeInvalid = !!levelMin && !!levelMax && Number(levelMin) > Number(levelMax)
	// приватний матч без суперників ніхто не побачить
	const needsSomeone = !isPublic && theirPlayers.length === 0
	const canSubmit = profileComplete && !profile?.is_banned && !rangeInvalid && !needsSomeone
	const courts = courtsOf(club)
	const levelOptions = [
		{ value: '', label: t('friendly.levelAny') },
		...Array.from({ length: 7 }, (_, i) => ({
			value: String(i + 1),
			label: `${t('filters.level')} ${i + 1}`,
		})),
	]
	const durationOptions = [
		{ value: '', label: t('friendly.durationAny') },
		{ value: '90', label: t('friendly.hoursN', { n: '1.5' }) },
		...Array.from({ length: 12 }, (_, i) => ({
			value: String((i + 1) * 60),
			label: t('friendly.hoursN', { n: i + 1 }),
		})),
	].sort((a, b) => Number(a.value) - Number(b.value))

	const create = useMutation({
		mutationFn: async () => {
			const { data, error } = await supabase.rpc('create_friendly', {
				p_doubles: isDoubles,
				p_open: isPublic,
				p_rated: rated,
				p_note: note.trim() || undefined,
				p_location: club || undefined,
				p_court: court ? Number(court) : undefined,
				p_scheduled_at: when ? when.toISOString() : undefined,
				p_duration: duration ? Number(duration) : undefined,
				p_level_min: isPublic && levelMin ? Number(levelMin) : undefined,
				p_level_max: isPublic && levelMax ? Number(levelMax) : undefined,
				p_partner: partner || undefined,
				p_opponent: opponents[0] || undefined,
				p_opponent2: opponents[1] || undefined,
			})
			if (error) throw error
			return data as string
		},
		onSuccess: async (id) => {
			await invalidate()
			navigate(`/friendly/${id}`, { replace: true })
		},
	})

	return (
		<section className="mx-auto flex w-full max-w-xl flex-col gap-4">
			<BackLink to="/friendly" />
			<h2 className="text-xl font-semibold">{t('friendly.create')}</h2>

			<Section title={t('friendly.sectionSetup')}>
				<RadioCards
					label={t('friendly.formatLabel')}
					options={[
						{ value: 'singles', label: t('adminT.singles') },
						{ value: 'doubles', label: t('adminT.doubles') },
					]}
					value={format}
					onChange={(v) => {
						setFormat(v)
						setPartner('')
						setOpponents((prev) => prev.slice(0, v === 'doubles' ? 2 : 1))
					}}
					columns={2}
				/>
				<div className="flex flex-col gap-1.5">
					<RadioCards
						label={t('friendly.visibilityLabel')}
						options={[
							{ value: 'public', label: t('friendly.public') },
							{ value: 'private', label: t('friendly.private') },
						]}
						value={isPublic ? 'public' : 'private'}
						onChange={(v) => setIsPublic(v === 'public')}
						columns={2}
					/>
					<p className="text-xs text-text-muted">
						{isPublic ? t('friendly.publicHint') : t('friendly.privateHint')}
					</p>
				</div>
			</Section>

			<Section
				title={t('friendly.sectionPlayers')}
				hint={freeSlots > 0 ? t('friendly.freeSlotsHint') : t('friendly.laterHint')}
			>
				<SidesBlock
					mine={minePlayers}
					theirs={theirPlayers}
					capacity={capacity}
					onAddMine={isDoubles && !partner ? () => setPicking('mine') : undefined}
					onAddTheirs={theirPlayers.length >= capacity ? undefined : () => setPicking('theirs')}
					onRemoveMine={() => setPartner('')}
					onRemoveTheirs={(id) => setOpponents((prev) => prev.filter((x) => x !== id))}
				/>
				{needsSomeone && <p className="text-xs text-danger">{t('friendly.needsSomeone')}</p>}
			</Section>

			<Section title={t('friendly.sectionWhen')}>
				<DateTimePicker
					label={t('friendly.whenLabel')}
					value={when}
					onChange={setWhen}
					futureOnly
					placeholder={t('schedule.noTime')}
				/>
				<div className="grid gap-4 sm:grid-cols-2">
					<div className="flex flex-col gap-1.5">
						<span className="text-sm font-medium text-text">{t('friendly.durationLabel')}</span>
						<Select<string>
							aria-label={t('friendly.durationLabel')}
							value={duration}
							onChange={setDuration}
							options={durationOptions}
						/>
					</div>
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
			</Section>

			<Section title={t('friendly.sectionRules')}>
				{isPublic && (
					<div className="flex flex-col gap-1.5">
						<span className="text-sm font-medium text-text">{t('friendly.levelRange')}</span>
						<div className="grid grid-cols-2 gap-3">
							<div className="flex flex-col gap-1">
								<span className="text-xs text-text-muted">{t('friendly.levelFrom')}</span>
								<Select<string>
									aria-label={t('friendly.levelFrom')}
									value={levelMin}
									onChange={setLevelMin}
									options={levelOptions}
								/>
							</div>
							<div className="flex flex-col gap-1">
								<span className="text-xs text-text-muted">{t('friendly.levelTo')}</span>
								<Select<string>
									aria-label={t('friendly.levelTo')}
									value={levelMax}
									onChange={setLevelMax}
									options={levelOptions}
								/>
							</div>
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
				<Textarea
					label={t('friendly.noteLabel')}
					value={note}
					maxLength={500}
					rows={3}
					onChange={(e) => setNote(e.target.value)}
					hint={t('friendly.noteHint')}
				/>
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
			</Section>

			{create.isError && <p className="text-sm text-danger">{t('common.error')}</p>}
			<div className="flex justify-end gap-2 pb-2">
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

			{/* вибір гравця у слот — список, тому діалог */}
			<Modal
				open={picking !== null}
				onClose={() => setPicking(null)}
				title={picking === 'mine' ? t('friendly.partner') : t('friendly.opponentPick')}
			>
				<ul className="flex max-h-72 flex-col divide-y divide-border overflow-y-auto">
					{pickOptions.length === 0 && (
						<li className="py-3 text-sm text-text-muted">{t('common.empty')}</li>
					)}
					{pickOptions.map((o) => (
						<li key={o.value}>
							<button
								type="button"
								onClick={() => addPlayer(o.value)}
								className="flex w-full items-center gap-3 py-2.5 text-left hover:text-primary"
							>
								<span className="min-w-0 flex-1 truncate text-sm font-medium">{o.label}</span>
								{ratings?.[o.value] && (
									<span className="shrink-0 text-xs text-text-muted">
										{ratings[o.value].toFixed(2)}
									</span>
								)}
							</button>
						</li>
					))}
				</ul>
			</Modal>
		</section>
	)
}
