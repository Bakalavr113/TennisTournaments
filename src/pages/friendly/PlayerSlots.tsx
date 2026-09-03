import { useTranslation } from 'react-i18next'
import { Badge, Button, UserIcon } from '../../components/ui'

export type SlotPlayer = {
	user_id: string
	name: string
	avatar: string | null
	/** підпис під імʼям: «хост», рейтинг, «очікує згоди» */
	note?: string
	pending?: boolean
	/** гравець, якого не вказали (матч зіграно без імені) */
	anonymous?: boolean
}

const initials = (name: string) =>
	name
		.split(' ')
		.filter(Boolean)
		.slice(0, 2)
		.map((p) => p[0]?.toUpperCase())
		.join('')

/** Аватар або кольорові ініціали, як у макеті. */
export function SlotAvatar({ player, size = 40 }: { player?: SlotPlayer | null; size?: 32 | 40 }) {
	const cls = size === 40 ? 'size-10 text-sm' : 'size-8 text-xs'
	if (!player) {
		return (
			<span
				className={`flex ${cls} shrink-0 items-center justify-center rounded-full border border-dashed border-border text-text-muted`}
			>
				+
			</span>
		)
	}
	if (player.avatar) {
		return (
			<img src={player.avatar} alt="" className={`${cls} shrink-0 rounded-full object-cover`} />
		)
	}
	if (player.anonymous) {
		return (
			<span
				className={`flex ${cls} shrink-0 items-center justify-center rounded-full bg-surface-2 text-text-muted`}
			>
				<UserIcon size={size === 40 ? 18 : 15} />
			</span>
		)
	}
	// стабільний відтінок з id, щоб аватари-заглушки різнилися
	const hue = Number.parseInt(player.user_id.slice(0, 8), 16) % 360
	return (
		<span
			className={`flex ${cls} shrink-0 items-center justify-center rounded-full font-semibold text-white`}
			style={{
				background: Number.isNaN(hue) ? 'var(--color-surface-2)' : `oklch(0.62 0.13 ${hue})`,
			}}
		>
			{initials(player.name) || <UserIcon size={16} />}
		</span>
	)
}

/** Один слот: гравець або «вільне місце» з діями. */
export function PlayerSlot({
	player,
	free,
	onAdd,
	onRemove,
	addLabel,
}: {
	player?: SlotPlayer
	free?: boolean
	onAdd?: () => void
	onRemove?: () => void
	addLabel?: string
}) {
	const { t } = useTranslation()
	if (free) {
		return (
			<button
				type="button"
				onClick={onAdd}
				disabled={!onAdd}
				className="flex min-h-14 w-full items-center gap-3 rounded-(--radius-md) border border-dashed border-border px-3 py-2 text-left transition-colors enabled:hover:border-primary/60 disabled:opacity-70"
			>
				<SlotAvatar />
				<span className="flex min-w-0 flex-col">
					<span className="truncate text-sm font-medium text-text-muted">
						{t('friendly.freeSpot')}
					</span>
					{onAdd && (
						<span className="truncate text-xs text-primary">
							{addLabel ?? t('friendly.addPlayer')}
						</span>
					)}
				</span>
			</button>
		)
	}
	return (
		<div className="flex min-h-14 items-center gap-3 rounded-(--radius-md) px-3 py-2">
			<SlotAvatar player={player} />
			<span className="flex min-w-0 flex-col">
				<span className="truncate text-sm font-medium">{player?.name ?? '—'}</span>
				{player?.note && <span className="truncate text-xs text-text-muted">{player.note}</span>}
			</span>
			{player?.pending && (
				<Badge tone="clay" className="ml-auto shrink-0">
					{t('friendly.slotPending')}
				</Badge>
			)}
			{onRemove && (
				<Button
					variant="ghost"
					size="sm"
					className="ml-auto shrink-0"
					aria-label={t('friendly.removePlayer')}
					onClick={onRemove}
				>
					−
				</Button>
			)}
		</div>
	)
}

/** «Ваша команда» / «Суперники»: зліва ти, справа суперник. */
export function SidesBlock({
	mine,
	theirs,
	capacity,
	onAddMine,
	onAddTheirs,
	onRemoveMine,
	onRemoveTheirs,
	guest,
	hint,
}: {
	mine: SlotPlayer[]
	theirs: SlotPlayer[]
	capacity: number
	onAddMine?: () => void
	onAddTheirs?: () => void
	onRemoveMine?: (userId: string) => void
	onRemoveTheirs?: (userId: string) => void
	/** сторона суперника — гість поза системою */
	guest?: boolean
	hint?: string
}) {
	const { t } = useTranslation()
	const column = (
		title: string,
		players: SlotPlayer[],
		onAdd?: () => void,
		onRemove?: (id: string) => void,
		isGuest?: boolean,
	) => (
		<div className="flex min-w-0 flex-1 flex-col gap-1">
			<span className="px-3 text-[11px] font-semibold uppercase tracking-wider text-text-muted">
				{title}
			</span>
			{players.map((p) => (
				<PlayerSlot
					key={p.user_id}
					player={p}
					onRemove={onRemove && !p.note?.includes('host') ? () => onRemove(p.user_id) : undefined}
				/>
			))}
			{isGuest && players.length === 0 && (
				<PlayerSlot
					player={{
						user_id: 'anon',
						name: t('friendly.guest'),
						avatar: null,
						anonymous: true,
						note: t('friendly.anonymousNote'),
					}}
				/>
			)}
			{!isGuest &&
				Array.from({ length: Math.max(0, capacity - players.length) }, (_, i) => (
					// biome-ignore lint/suspicious/noArrayIndexKey: positional free slots
					<PlayerSlot key={`free-${i}`} free onAdd={onAdd} />
				))}
		</div>
	)
	return (
		<div className="flex flex-col gap-2">
			<div className="flex flex-col gap-3 rounded-(--radius-md) border border-border p-2 sm:flex-row sm:gap-2">
				{column(t('friendly.yourTeam'), mine, onAddMine, onRemoveMine)}
				<span aria-hidden className="hidden w-px self-stretch bg-border sm:block" />
				{column(t('friendly.opponents'), theirs, onAddTheirs, onRemoveTheirs, guest)}
			</div>
			{hint && <p className="text-xs text-text-muted">{hint}</p>}
		</div>
	)
}
