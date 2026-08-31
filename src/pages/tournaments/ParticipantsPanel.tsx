import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Badge, Button, Card, Select, UserIcon } from '../../components/ui'
import { supabase } from '../../lib/supabase'
import { AddPlayerModal } from './AddPlayerModal'
import type { NameMap } from './Bracket'

/** roster row: a participant (side) + the user behind it (singles: exactly one member) */
export type Participant = {
	/** participant (side) id */
	id: string
	/** the member — roster writes still target tournament_players until M5 */
	user_id: string
	seed: number | null
	final_place: number | null
	group_no: number | null
	is_reserve: boolean
}

function Avatar({ url, size = 8 }: { url: string | null | undefined; size?: 7 | 8 }) {
	const cls = size === 8 ? 'size-8' : 'size-7'
	return url ? (
		<img src={url} alt="" className={`${cls} shrink-0 rounded-full object-cover`} />
	) : (
		<span
			className={`flex ${cls} shrink-0 items-center justify-center rounded-full bg-surface-2 text-text-muted`}
		>
			<UserIcon size={15} />
		</span>
	)
}

export function ParticipantsPanel({
	tournamentId,
	players,
	reserve,
	names,
	myId,
	isAdmin,
	canSeed,
	maxSeeds: maxSeedsLimit,
	seedsHint,
	canEditRoster,
	maxParticipants,
	isFull,
}: {
	tournamentId: string
	players: Participant[]
	reserve: Participant[]
	names: NameMap
	myId?: string
	isAdmin: boolean
	canSeed: boolean
	/** format-specific cap on the number of seeds (groups: one seed per group) */
	maxSeeds?: number
	/** explanation of the cap shown above the list while seeding */
	seedsHint?: string
	/** admin may add/remove players (registration / draft) */
	canEditRoster: boolean
	maxParticipants: number | null
	isFull: boolean
}) {
	const { t } = useTranslation()
	const queryClient = useQueryClient()
	const [adding, setAdding] = useState(false)
	const invalidate = () =>
		queryClient.invalidateQueries({ queryKey: ['tournaments'], exact: false })

	const setSeed = useMutation({
		mutationFn: async ({ userId, seed }: { userId: string; seed: number | null }) => {
			const target = players.find((p) => p.user_id === userId)
			const holder =
				seed === null ? undefined : players.find((p) => p.seed === seed && p.user_id !== userId)
			const set = (uid: string, value: number | null) =>
				supabase
					.from('tournament_players')
					.update({ seed: value })
					.eq('tournament_id', tournamentId)
					.eq('user_id', uid)
			// seeds are unique per tournament → swap: the current holder takes the target's old seed
			if (holder) {
				const { error: e0 } = await set(holder.user_id, null)
				if (e0) throw e0
			}
			const { error: e1 } = await set(userId, seed)
			if (e1) throw e1
			if (holder) {
				const { error: e2 } = await set(holder.user_id, target?.seed ?? null)
				if (e2) throw e2
			}
		},
		onSuccess: invalidate,
	})
	const remove = useMutation({
		mutationFn: async (userId: string) => {
			const { error } = await supabase
				.from('tournament_players')
				.delete()
				.eq('tournament_id', tournamentId)
				.eq('user_id', userId)
			if (error) throw error
		},
		onSuccess: invalidate,
	})
	const maxSeeds = Math.min(players.length, maxSeedsLimit ?? 16)

	const row = (player: Participant, index: number, inReserve: boolean) => {
		const info = names[player.user_id]
		return (
			<li
				key={player.user_id}
				className="flex items-center gap-3 rounded-(--radius-md) px-2 py-2 text-sm transition-colors hover:bg-surface-2/60"
			>
				<span className="w-6 text-right text-xs tabular-nums text-text-muted">{index + 1}.</span>
				<Avatar url={info?.avatar} />
				<span className="min-w-0 flex-1 truncate font-medium">{info?.name ?? '—'}</span>
				<span className="flex shrink-0 items-center gap-1.5 whitespace-nowrap">
					{player.final_place !== null && (
						<Badge tone={player.final_place <= 3 ? 'gold' : 'neutral'}>
							{t('bracket.place', { n: player.final_place })}
						</Badge>
					)}
					{player.group_no !== null && player.group_no > 0 && (
						<Badge tone="neutral">{t('groups.group', { n: player.group_no })}</Badge>
					)}
					{player.group_no === 0 && <Badge tone="accent">{t('bracket.bye')}</Badge>}
					{player.seed !== null && !canSeed && <Badge tone="accent">⭐ {player.seed}</Badge>}
					{player.user_id === myId && <Badge tone="primary">{t('tournament.you')}</Badge>}
				</span>
				<span className="flex shrink-0 items-center gap-2">
					{canSeed && !inReserve && (
						<span className="w-28">
							<Select<string>
								aria-label={t('bracket.seed')}
								value={player.seed === null ? '' : String(player.seed)}
								onChange={(v) =>
									setSeed.mutate({ userId: player.user_id, seed: v ? Number(v) : null })
								}
								options={[
									{ value: '', label: `${t('bracket.seed')}: —` },
									...Array.from(
										// a seed above the cap (set before the roster shrank) stays selectable
										{ length: Math.max(maxSeeds, player.seed ?? 0) },
										(_, i) => ({
											value: String(i + 1),
											label: `⭐ ${i + 1}`,
										}),
									),
								]}
							/>
						</span>
					)}
					{canEditRoster && (
						<button
							type="button"
							aria-label={t('participants.remove')}
							title={t('participants.remove')}
							onClick={() => remove.mutate(player.user_id)}
							className="flex size-8 items-center justify-center rounded-(--radius-sm) text-text-muted transition-colors hover:bg-danger/10 hover:text-danger"
						>
							✕
						</button>
					)}
				</span>
			</li>
		)
	}

	return (
		<>
			<Card className="flex flex-col gap-4 p-5 md:p-6">
				<div className="flex flex-wrap items-center gap-3">
					<h3 className="text-sm font-semibold">
						{t('tournament.participants')} ({players.length}
						{maxParticipants ? ` / ${maxParticipants}` : ''})
					</h3>
					{isAdmin && canEditRoster && (
						<Button
							size="sm"
							variant="secondary"
							className="ml-auto"
							onClick={() => setAdding(true)}
						>
							{t('participants.addPlayer')}
						</Button>
					)}
				</div>
				{canSeed && seedsHint && <p className="text-xs text-text-muted">{seedsHint}</p>}
				{players.length === 0 ? (
					<p className="text-sm text-text-muted">{t('common.empty')}</p>
				) : (
					<ul className="flex flex-col gap-1">
						{[...players]
							.sort((a, b) => (a.final_place ?? 999) - (b.final_place ?? 999))
							.map((p, i) => row(p, i, false))}
					</ul>
				)}
			</Card>

			{(reserve.length > 0 || isFull) && (
				<Card className="flex flex-col gap-3 p-5">
					<h3 className="text-sm font-semibold">
						{t('tournament.reserve')} ({reserve.length})
					</h3>
					<p className="text-xs text-text-muted">{t('tournament.reserveHint')}</p>
					{reserve.length > 0 && (
						<ul className="flex flex-col gap-1">{reserve.map((p, i) => row(p, i, true))}</ul>
					)}
				</Card>
			)}

			{adding && (
				<AddPlayerModal
					tournamentId={tournamentId}
					excludeIds={[...players, ...reserve].map((p) => p.user_id)}
					doubles={false}
					onClose={() => setAdding(false)}
				/>
			)}
		</>
	)
}
