import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Button, Card, DateTimePicker, Input, RadioCards, Select } from '../../components/ui'
import { placeLadder, prizeCutoff } from '../../lib/bracket'
import { CLUBS } from '../../lib/clubs'
import type { Database } from '../../lib/database.types'
import { supabase } from '../../lib/supabase'

type Discipline = 'singles' | 'doubles'
type Format = Database['public']['Enums']['tournament_format']
type BaseFormat = Exclude<Format, 'elim_consolation'>
/** formats shown in the picker but not implemented yet (disabled cards) */
type ComingFormat = 'swiss' | 'round_robin' | 'double_elim'
type GenderFilter = 'all' | 'male' | 'female'

/** Group sizes that split N evenly into at least 6 groups (24 → 3, 4; 60 → 3, 4, 5, 6). */
function suggestGroupSizes(n: number): number[] {
	if (n < 6) return []
	const exact = [3, 4, 5, 6].filter((s) => n % s === 0 && n / s >= 6)
	if (exact.length > 0) return exact
	// no even split: offer sizes with the smallest remainder (those players get a «плюс»)
	return [3, 4, 5, 6]
		.filter((s) => Math.floor(n / s) >= 2)
		.sort((a, b) => (n % a) - (n % b))
		.slice(0, 2)
}

export function CreateTournamentForm({ onDone }: { onDone: () => void }) {
	const { t } = useTranslation()
	const queryClient = useQueryClient()

	const [title, setTitle] = useState('')
	const [description, setDescription] = useState('')
	const [discipline, setDiscipline] = useState<Discipline>('singles')
	const [baseFormat, setBaseFormat] = useState<BaseFormat>('single_elim')
	const [startsAt, setStartsAt] = useState<Date | null>(null)
	const [location, setLocation] = useState('')
	const [maxParticipants, setMaxParticipants] = useState('')
	const [groupSize, setGroupSize] = useState('')
	const [placementMatches, setPlacementMatches] = useState(false)
	// olympic + «нижня сітка» is its own format in the DB (every place contested)
	const format: Format =
		baseFormat === 'single_elim' && placementMatches ? 'elim_consolation' : baseFormat
	const [levelMin, setLevelMin] = useState<number | null>(null)
	const [levelMax, setLevelMax] = useState<number | null>(null)
	const [pairLevelMin, setPairLevelMin] = useState('')
	const [courts, setCourts] = useState('')
	const [roundDeadlineDays, setRoundDeadlineDays] = useState('7')
	const [rules, setRules] = useState('')
	const [setsToWin, setSetsToWin] = useState<1 | 2 | 3>(2)
	const [gamesPerSet, setGamesPerSet] = useState<4 | 6 | 8>(6)
	const [genderFilter, setGenderFilter] = useState<GenderFilter>('all')
	const [submitted, setSubmitted] = useState(false)

	const participantsNum = Number(maxParticipants) || 0
	const groupSizeNum = Number(groupSize) || 0
	const isGroups = format === 'groups_knockout'
	const groupCount = groupSizeNum > 0 ? Math.floor(participantsNum / groupSizeNum) : 0
	const groupRemainder = groupSizeNum > 0 ? participantsNum % groupSizeNum : 0
	const groupSuggestions = suggestGroupSizes(participantsNum)
	// need a group size and at least 2 full groups
	const groupMissing = isGroups && participantsNum > 0 && groupSizeNum === 0
	const groupConflict = isGroups && participantsNum > 0 && groupSizeNum > 0 && groupCount < 2
	const isPast = !!startsAt && startsAt.getTime() < Date.now()
	const ladder = placeLadder(participantsNum, format, groupSizeNum || 3)

	const create = useMutation({
		mutationFn: async (openRegistration: boolean) => {
			const { error } = await supabase.from('tournaments').insert({
				title: title.trim(),
				description: description.trim() || null,
				discipline,
				format,
				format_config: {
					...(isGroups ? { group_size: groupSizeNum, advance_per_group: 2 } : {}),
					...(isGroups && placementMatches ? { placement_matches: true } : {}),
				},
				status: openRegistration ? 'registration' : 'draft',
				starts_at: startsAt ? startsAt.toISOString() : null,
				location: location.trim() || null,
				max_participants: participantsNum || null,
				prize_places: participantsNum ? prizeCutoff(participantsNum, format, groupSizeNum || 3) : 3,
				level_min: discipline === 'singles' ? levelMin : null,
				level_max: discipline === 'singles' ? levelMax : null,
				pair_level_min: discipline === 'doubles' && pairLevelMin ? Number(pairLevelMin) : null,
				courts: startsAt && courts ? Number(courts) : null,
				round_deadline_days: !startsAt && roundDeadlineDays ? Number(roundDeadlineDays) : null,
				rules: rules.trim() || null,
				sets_to_win: setsToWin,
				games_per_set: gamesPerSet,
				gender_filter: genderFilter === 'all' ? null : genderFilter,
			})
			if (error) throw error
		},
		onSuccess: async () => {
			await queryClient.invalidateQueries({ queryKey: ['tournaments'], exact: false })
			onDone()
		},
	})

	const valid = title.trim().length > 0 && !isPast && !groupConflict && !groupMissing

	const submit = (openRegistration: boolean) => {
		setSubmitted(true)
		if (valid) create.mutate(openRegistration)
	}

	const levelOptions = [1, 2, 3, 4, 5, 6, 7].map((n) => ({ value: n, label: String(n) }))

	return (
		<Card className="flex flex-col gap-4 p-5">
			<div className="flex items-center justify-between">
				<h3 className="text-base font-semibold">{t('admin.createTournament')}</h3>
				<Button variant="ghost" size="sm" onClick={onDone}>
					{t('settings.cancel')}
				</Button>
			</div>

			<Input
				label={t('adminT.title')}
				value={title}
				onChange={(e) => setTitle(e.target.value)}
				error={submitted && !title.trim() ? t('onboarding.required') : undefined}
			/>

			<div className="flex flex-col gap-1.5">
				<label htmlFor="t-desc" className="text-sm font-medium text-text">
					{t('adminT.description')}
				</label>
				<textarea
					id="t-desc"
					value={description}
					onChange={(e) => setDescription(e.target.value)}
					rows={3}
					className="rounded-(--radius-md) border border-border bg-surface px-3 py-2.5 text-sm text-text outline-none transition-colors focus:border-primary focus-visible:ring-2 focus-visible:ring-primary/30"
				/>
			</div>

			<div className="grid gap-4 sm:grid-cols-2">
				<DateTimePicker
					label={t('adminT.startsAt')}
					value={startsAt}
					onChange={setStartsAt}
					hint={isPast ? undefined : t('adminT.startsAtHint')}
					error={isPast ? t('adminT.startsAtPast') : undefined}
				/>
				<div className="flex flex-col gap-1.5">
					<label htmlFor="t-location" className="text-sm font-medium text-text">
						{t('adminT.location')}
					</label>
					<Select
						id="t-location"
						value={location}
						onChange={setLocation}
						options={[
							{ value: '', label: t('adminT.locationSelect') },
							...CLUBS.map((club) => ({ value: club, label: club })),
						]}
					/>
				</div>
				{/* multi-day (no date): players agree on times themselves; a per-round deadline keeps it moving */}
				{!startsAt && (
					<Input
						label={t('adminT.roundDeadlineDays')}
						type="number"
						min={1}
						max={60}
						value={roundDeadlineDays}
						onChange={(e) => setRoundDeadlineDays(e.target.value)}
						hint={t('adminT.roundDeadlineHint')}
					/>
				)}
			</div>

			<RadioCards<Discipline>
				label={t('adminT.discipline')}
				options={[
					{ value: 'singles', label: t('adminT.singles') },
					{ value: 'doubles', label: t('adminT.doubles') },
				]}
				value={discipline}
				onChange={setDiscipline}
			/>

			<RadioCards<BaseFormat | ComingFormat>
				label={t('adminT.format')}
				options={[
					{
						value: 'single_elim',
						label: t('adminT.formatSingleElim'),
						description: t('adminT.formatSingleElimHint'),
						tooltip: t('adminT.format_single_elim_info'),
					},
					{
						value: 'groups_knockout',
						label: t('adminT.format_groups_knockout'),
						description: t('adminT.format_groups_knockout_hint'),
						tooltip: t('adminT.format_groups_knockout_info'),
					},
					...(['swiss', 'round_robin', 'double_elim'] as const).map((value) => ({
						value,
						label: t(`adminT.format_${value}`),
						description: t('adminT.formatComingSoon'),
						disabled: true,
					})),
				]}
				value={baseFormat}
				onChange={(value) => {
					if (value === 'single_elim' || value === 'groups_knockout') setBaseFormat(value)
				}}
			/>

			<label className="-mt-1 flex items-start gap-2 text-sm">
				<input
					type="checkbox"
					className="mt-1"
					checked={placementMatches}
					onChange={(e) => setPlacementMatches(e.target.checked)}
				/>
				<span>
					{t('adminT.placementMatches')}
					<span className="block text-xs text-text-muted">
						{t(isGroups ? 'adminT.placementMatchesHintGroups' : 'adminT.placementMatchesHint')}
					</span>
				</span>
			</label>

			{ladder && (
				<p className="-mt-2 text-xs text-text-muted">
					{ladder.all
						? t('adminT.ladderAll', { n: ladder.all })
						: ladder.lowerFrom
							? t('adminT.ladderWithLower', {
									tiers: ladder.tiers.join(', '),
									lower: ladder.lowerFrom,
								})
							: t('adminT.ladder', { tiers: ladder.tiers.join(', ') })}
				</p>
			)}

			<div className="grid gap-4 sm:grid-cols-2">
				<Input
					label={t('adminT.maxParticipants')}
					type="number"
					min={2}
					value={maxParticipants}
					onChange={(e) => setMaxParticipants(e.target.value)}
				/>

				{isGroups && (
					<div className="flex flex-col gap-1.5">
						<Input
							label={t('adminT.groupSize')}
							type="number"
							min={3}
							max={8}
							value={groupSize}
							onChange={(e) => setGroupSize(e.target.value)}
							error={
								groupConflict
									? t('adminT.groupConflict', { size: groupSizeNum, count: participantsNum })
									: submitted && groupMissing
										? t('onboarding.required')
										: undefined
							}
						/>
						{groupSuggestions.length > 0 && (
							<div className="flex flex-wrap items-center gap-1.5 text-xs text-text-muted">
								{t('adminT.groupSuggest')}
								{groupSuggestions.map((size) => (
									<button
										key={size}
										type="button"
										onClick={() => setGroupSize(String(size))}
										className={`rounded-full border px-2.5 py-0.5 transition-colors ${
											groupSizeNum === size
												? 'border-primary bg-primary/10 text-primary'
												: 'border-border hover:border-primary'
										}`}
									>
										{size}
									</button>
								))}
							</div>
						)}
						{!groupConflict && groupSizeNum > 0 && participantsNum > 0 && (
							<p className="text-xs text-text-muted">
								{groupRemainder === 0
									? t('adminT.groupsExact', { groups: groupCount, size: groupSizeNum })
									: t('adminT.groupsWithBye', {
											groups: groupCount,
											size: groupSizeNum,
											byes: groupRemainder,
										})}{' '}
								{t('adminT.groupSeedsRule', { groups: groupCount })}
							</p>
						)}
					</div>
				)}

				{/* courts matter for court-per-group scheduling; skipped for multi-day (no date) */}
				{startsAt && (
					<Input
						label={t('adminT.courts')}
						type="number"
						min={1}
						value={courts}
						onChange={(e) => setCourts(e.target.value)}
						hint={t('adminT.courtsHint')}
					/>
				)}
			</div>

			{discipline === 'singles' ? (
				<>
					<RadioCards<number>
						label={t('adminT.levelMin')}
						options={levelOptions}
						value={levelMin}
						onChange={(v) => setLevelMin(v === levelMin ? null : v)}
						columns={7}
					/>
					<RadioCards<number>
						label={t('adminT.levelMax')}
						options={levelOptions}
						value={levelMax}
						onChange={(v) => setLevelMax(v === levelMax ? null : v)}
						columns={7}
					/>
				</>
			) : (
				<Input
					label={t('adminT.pairLevelMin')}
					type="number"
					min={2}
					max={14}
					value={pairLevelMin}
					onChange={(e) => setPairLevelMin(e.target.value)}
					hint={t('adminT.pairLevelMinHint')}
				/>
			)}

			<RadioCards<1 | 2 | 3>
				label={t('adminT.setsToWin')}
				options={[
					{ value: 1, label: t('adminT.sets1'), description: t('adminT.sets1Hint') },
					{ value: 2, label: t('adminT.sets2'), description: t('adminT.sets2Hint') },
					{ value: 3, label: t('adminT.sets3'), description: t('adminT.sets3Hint') },
				]}
				value={setsToWin}
				onChange={setSetsToWin}
				columns={3}
			/>

			<RadioCards<4 | 6 | 8>
				label={t('adminT.gamesPerSet')}
				options={[
					{ value: 4, label: t('adminT.games4'), description: t('adminT.games4Hint') },
					{ value: 6, label: t('adminT.games6'), description: t('adminT.games6Hint') },
					{ value: 8, label: t('adminT.games8'), description: t('adminT.games8Hint') },
				]}
				value={gamesPerSet}
				onChange={setGamesPerSet}
				columns={3}
			/>

			<div className="flex flex-col gap-1.5">
				<label htmlFor="t-rules" className="text-sm font-medium text-text">
					{t('adminT.rules')}
				</label>
				<textarea
					id="t-rules"
					value={rules}
					onChange={(e) => setRules(e.target.value)}
					rows={3}
					placeholder={t('adminT.rulesPlaceholder')}
					className="rounded-(--radius-md) border border-border bg-surface px-3 py-2.5 text-sm text-text placeholder:text-text-muted outline-none transition-colors focus:border-primary focus-visible:ring-2 focus-visible:ring-primary/30"
				/>
			</div>

			<RadioCards<GenderFilter>
				label={t('filters.gender')}
				options={[
					{ value: 'all', label: t('filters.all') },
					{ value: 'male', label: t('auth.male') },
					{ value: 'female', label: t('auth.female') },
				]}
				value={genderFilter}
				onChange={setGenderFilter}
				columns={3}
			/>

			{create.isError && <p className="text-sm text-danger">{t('common.error')}</p>}

			<div className="flex flex-wrap gap-2">
				<Button loading={create.isPending} onClick={() => submit(true)}>
					{t('adminT.createAndOpen')}
				</Button>
				<Button variant="secondary" loading={create.isPending} onClick={() => submit(false)}>
					{t('adminT.createDraft')}
				</Button>
			</div>
		</Card>
	)
}
