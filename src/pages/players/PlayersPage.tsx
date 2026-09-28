import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { RatingScaleHint } from '../../components/RatingScaleHint'
import {
	Badge,
	Button,
	Card,
	DropdownMenu,
	EmptyState,
	Input,
	Modal,
	RadioCards,
	Select,
	Spinner,
	UserIcon,
} from '../../components/ui'
import { type Profile, useAuth } from '../../lib/auth'
import { FEATURES } from '../../lib/features'
import { supabase } from '../../lib/supabase'

function useUpdatePlayer(playerId: string, onDone?: () => void) {
	const queryClient = useQueryClient()
	return useMutation({
		mutationFn: async (patch: Partial<Profile>) => {
			const { error } = await supabase.from('profiles').update(patch).eq('id', playerId)
			if (error) throw error
		},
		onSuccess: async () => {
			await queryClient.invalidateQueries({ queryKey: ['players'] })
			onDone?.()
		},
	})
}

/** Admin: edit player levels. */
function EditPlayerModal({ player, onClose }: { player: Profile; onClose: () => void }) {
	const { t } = useTranslation()
	const [levelSingles, setLevelSingles] = useState(player.level_singles)
	const [levelDoubles, setLevelDoubles] = useState(player.level_doubles)
	const update = useUpdatePlayer(player.id, onClose)

	return (
		<Modal
			open
			onClose={onClose}
			title={`${player.first_name ?? ''} ${player.last_name ?? ''}`.trim()}
			footer={
				<>
					<Button variant="secondary" onClick={onClose}>
						{t('settings.cancel')}
					</Button>
					<Button
						loading={update.isPending}
						onClick={() =>
							update.mutate({
								level_singles: levelSingles,
								level_doubles: levelDoubles,
							})
						}
					>
						{t('settings.saveChanges')}
					</Button>
				</>
			}
		>
			<div className="flex flex-col gap-4">
				<RadioCards<number>
					label={t('auth.levelSingles')}
					options={[1, 2, 3, 4, 5, 6, 7].map((n) => ({ value: n, label: String(n) }))}
					value={levelSingles}
					onChange={setLevelSingles}
					columns={7}
				/>
				<RadioCards<number>
					label={t('auth.levelDoubles')}
					options={[1, 2, 3, 4, 5, 6, 7].map((n) => ({ value: n, label: String(n) }))}
					value={levelDoubles}
					onChange={setLevelDoubles}
					columns={7}
				/>
				{update.isError && <p className="text-xs text-danger">{t('common.error')}</p>}
			</div>
		</Modal>
	)
}

/** Admin: confirm ban. */
function BanPlayerModal({ player, onClose }: { player: Profile; onClose: () => void }) {
	const { t } = useTranslation()
	const update = useUpdatePlayer(player.id, onClose)
	return (
		<Modal
			open
			onClose={onClose}
			title={t('adminU.banConfirmTitle')}
			footer={
				<>
					<Button variant="secondary" onClick={onClose}>
						{t('settings.cancel')}
					</Button>
					<Button
						variant="danger"
						loading={update.isPending}
						onClick={() => update.mutate({ is_banned: true })}
					>
						{t('adminU.ban')}
					</Button>
				</>
			}
		>
			{t('adminU.banConfirmText', {
				name: `${player.first_name ?? ''} ${player.last_name ?? ''}`.trim(),
			})}
		</Modal>
	)
}

function formatPhone(phone: string | null | undefined) {
	if (!phone) return null
	const digits = phone.replace(/\D/g, '')
	if (digits.length === 12 && digits.startsWith('380')) {
		const n = digits.slice(3)
		return `+380 ${n.slice(0, 2)} ${n.slice(2, 5)} ${n.slice(5, 7)} ${n.slice(7, 9)}`
	}
	return `+${digits}`
}

function PlayerRow({
	player,
	phone,
	rating,
}: {
	player: Profile
	phone?: string | null
	rating?: number
}) {
	const { t } = useTranslation()
	const { isAdmin } = useAuth()
	const [modal, setModal] = useState<'edit' | 'ban' | null>(null)
	const unban = useUpdatePlayer(player.id)

	const menuItems = [
		{ label: t('admin.changeLevel'), onClick: () => setModal('edit') },
		player.is_banned
			? { label: t('adminU.unban'), onClick: () => unban.mutate({ is_banned: false }) }
			: { label: t('adminU.ban'), onClick: () => setModal('ban'), danger: true },
	]

	return (
		<Card
			className={`relative flex items-center gap-3 p-3.5 transition-opacity hover:border-primary ${
				player.is_banned ? 'opacity-50 grayscale' : ''
			}`}
		>
			{/* whole card opens the profile; the ⋯ menu sits above the overlay */}
			<Link
				to={`/players/${player.id}`}
				aria-label={t('profile.openProfile')}
				className="absolute inset-0 rounded-(--radius-lg)"
			/>
			{player.avatar_url ? (
				<img
					src={player.avatar_url}
					alt=""
					className="size-10 shrink-0 rounded-full object-cover"
				/>
			) : (
				<span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-surface-2 text-text-muted">
					<UserIcon size={18} />
				</span>
			)}
			<div className="flex min-w-0 flex-1 flex-col">
				<span className="truncate text-sm font-medium">
					{player.first_name} {player.last_name}
				</span>
				<span className="text-xs text-text-muted">
					{t('settings.singles')} {player.level_singles ?? '—'} · {t('settings.doubles')}{' '}
					{player.level_doubles ?? '—'}
					{FEATURES.rating && rating !== undefined && (
						<>
							{' · '}
							<span className="font-medium text-text">R {rating.toFixed(2)}</span>
						</>
					)}
					{isAdmin && phone && (
						<>
							{' · '}
							<a href={`tel:+${phone.replace(/\D/g, '')}`} className="text-primary hover:underline">
								{formatPhone(phone)}
							</a>
						</>
					)}
				</span>
			</div>
			{player.role === 'admin' && <Badge tone="accent">{t('profile.adminBadge')}</Badge>}
			{player.is_banned && <Badge tone="danger">{t('adminU.banned')}</Badge>}
			{isAdmin && player.role !== 'admin' && <DropdownMenu items={menuItems} />}
			{modal === 'edit' && <EditPlayerModal player={player} onClose={() => setModal(null)} />}
			{modal === 'ban' && <BanPlayerModal player={player} onClose={() => setModal(null)} />}
		</Card>
	)
}

type SortKey = 'name' | 'level_singles' | 'level_doubles' | 'rating'

export function PlayersPage() {
	const { t } = useTranslation()
	const [search, setSearch] = useState('')
	const [levelFilter, setLevelFilter] = useState<number | 'all'>('all')
	const [sortKey, setSortKey] = useState<SortKey>('name')

	const { isAdmin } = useAuth()
	const { data: players, isLoading } = useQuery({
		queryKey: ['players'],
		queryFn: async () => {
			const { data, error } = await supabase.from('profiles').select('*')
			if (error) throw error
			return data
		},
	})

	// singles ratings for the list (R chip + sorting)
	const { data: ratings } = useQuery({
		enabled: FEATURES.rating,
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

	// admin-only: phone numbers via SECURITY DEFINER RPC (empty for non-admins)
	const { data: phones } = useQuery({
		queryKey: ['players', 'phones'],
		enabled: isAdmin,
		queryFn: async () => {
			const { data, error } = await supabase.rpc('admin_list_user_phones')
			if (error) throw error
			return Object.fromEntries(data.map((row) => [row.user_id, row.phone]))
		},
	})

	const query = search.trim().toLowerCase()
	const filtered = (players ?? [])
		.filter((p) => p.is_onboarding_finished)
		.filter(
			(p) => !query || `${p.first_name ?? ''} ${p.last_name ?? ''}`.toLowerCase().includes(query),
		)
		.filter(
			(p) =>
				levelFilter === 'all' || p.level_singles === levelFilter || p.level_doubles === levelFilter,
		)
		.sort((a, b) => {
			if (sortKey === 'name') {
				const nameA = `${a.last_name ?? ''} ${a.first_name ?? ''}`.trim()
				const nameB = `${b.last_name ?? ''} ${b.first_name ?? ''}`.trim()
				return nameA.localeCompare(nameB, 'uk')
			}
			if (sortKey === 'rating') return (ratings?.[b.id] ?? 0) - (ratings?.[a.id] ?? 0)
			return (a[sortKey] ?? 99) - (b[sortKey] ?? 99)
		})

	return (
		<section className="flex flex-col gap-4">
			<h2 className="text-xl font-semibold">{t('nav.players')}</h2>

			{/* toolbar: search / level filter / sort */}
			<div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
				<div className="col-span-2 sm:min-w-52 sm:flex-1">
					<Input
						placeholder={t('filters.search')}
						value={search}
						onChange={(e) => setSearch(e.target.value)}
					/>
				</div>
				<Select<string>
					aria-label={t('filters.level')}
					value={String(levelFilter)}
					onChange={(v) => setLevelFilter(v === 'all' ? 'all' : Number(v))}
					options={[
						{ value: 'all', label: `${t('filters.level')}: ${t('filters.all')}` },
						...[1, 2, 3, 4, 5, 6, 7].map((n) => ({
							value: String(n),
							label: `${t('filters.level')}: ${n}`,
						})),
					]}
				/>
				{FEATURES.rating && (
					<span className="flex items-center sm:order-last">
						<RatingScaleHint />
					</span>
				)}
				<Select
					aria-label={t('filters.sortBy')}
					value={sortKey}
					onChange={(v) => setSortKey(v as SortKey)}
					options={[
						{ value: 'name', label: t('filters.sortName') },
						{ value: 'level_singles', label: t('filters.sortLevelSingles') },
						{ value: 'level_doubles', label: t('filters.sortLevelDoubles') },
						...(FEATURES.rating ? [{ value: 'rating', label: t('rating.sort') }] : []),
					]}
				/>
			</div>

			{isLoading ? (
				<div className="flex min-h-[40dvh] items-center justify-center text-text-muted">
					<Spinner size={26} />
				</div>
			) : filtered.length === 0 ? (
				<EmptyState title={t('common.empty')} />
			) : (
				<div className="flex flex-col gap-2">
					{filtered.map((player) => (
						<PlayerRow
							key={player.id}
							player={player}
							phone={phones?.[player.id]}
							rating={ratings?.[player.id]}
						/>
					))}
				</div>
			)}
		</section>
	)
}
