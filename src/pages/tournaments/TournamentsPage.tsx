import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { EmptyState, Input, Select, Spinner } from '../../components/ui'
import { useAuth } from '../../lib/auth'
import { supabase } from '../../lib/supabase'
import { TournamentCard } from './TournamentCard'

type Discipline = 'all' | 'singles' | 'doubles'

function useListFilters(statuses: string[]) {
	const [search, setSearch] = useState('')
	const [discipline, setDiscipline] = useState<Discipline>('all')
	const [status, setStatus] = useState('all')
	const apply = <T extends { title: string; discipline: string; status: string }>(items: T[]) => {
		const q = search.trim().toLowerCase()
		return items.filter(
			(x) =>
				(!q || x.title.toLowerCase().includes(q)) &&
				(discipline === 'all' || x.discipline === discipline) &&
				(status === 'all' || x.status === status),
		)
	}
	return { search, setSearch, discipline, setDiscipline, status, setStatus, statuses, apply }
}

function FiltersBar({ f }: { f: ReturnType<typeof useListFilters> }) {
	const { t } = useTranslation()
	return (
		<div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
			<div className="col-span-2 sm:min-w-52 sm:flex-1">
				<Input
					placeholder={t('filters.search')}
					value={f.search}
					onChange={(e) => f.setSearch(e.target.value)}
				/>
			</div>
			<Select<string>
				aria-label={t('filters.status')}
				value={f.status}
				onChange={f.setStatus}
				options={[
					{ value: 'all', label: `${t('filters.status')}: ${t('filters.all')}` },
					...f.statuses.map((s) => ({ value: s, label: t(`tournament.status.${s}`) })),
				]}
			/>
			<Select<Discipline>
				aria-label={t('adminT.discipline')}
				value={f.discipline}
				onChange={(v) => f.setDiscipline(v as Discipline)}
				options={[
					{ value: 'all', label: `${t('adminT.discipline')}: ${t('filters.all')}` },
					{ value: 'singles', label: t('adminT.singles') },
					{ value: 'doubles', label: t('adminT.doubles') },
				]}
			/>
		</div>
	)
}

/** main-participant counts per tournament id */
async function loadCounts(ids: string[]) {
	if (ids.length === 0) return {} as Record<string, number>
	const { data, error } = await supabase
		.from('participants')
		.select('tournament_id, is_reserve')
		.in('tournament_id', ids)
	if (error) throw error
	const counts: Record<string, number> = {}
	for (const row of data ?? []) {
		if (row.is_reserve || !row.tournament_id) continue
		counts[row.tournament_id] = (counts[row.tournament_id] ?? 0) + 1
	}
	return counts
}

export function TournamentsPage() {
	const { t } = useTranslation()
	const { isAdmin } = useAuth()
	const filters = useListFilters(
		isAdmin ? ['draft', 'registration', 'active'] : ['registration', 'active'],
	)

	const { data, isLoading } = useQuery({
		queryKey: ['tournaments', 'active', isAdmin],
		queryFn: async () => {
			const statuses = isAdmin
				? (['draft', 'registration', 'active'] as const)
				: (['registration', 'active'] as const)
			const { data, error } = await supabase
				.from('tournaments')
				.select('*')
				.in('status', [...statuses])
				.order('starts_at', { ascending: true, nullsFirst: false })
			if (error) throw error
			const counts = await loadCounts((data ?? []).map((x) => x.id))
			return { tournaments: data ?? [], counts }
		},
	})

	return (
		<section className="flex flex-col gap-4">
			<h2 className="text-xl font-semibold">{t('nav.tournaments')}</h2>
			<FiltersBar f={filters} />
			{isLoading ? (
				<div className="flex min-h-[40dvh] items-center justify-center text-text-muted">
					<Spinner size={26} />
				</div>
			) : filters.apply(data?.tournaments ?? []).length === 0 ? (
				<EmptyState title={t('common.empty')} />
			) : (
				<div className="flex flex-col gap-3">
					{filters.apply(data?.tournaments ?? []).map((tournament) => (
						<TournamentCard
							key={tournament.id}
							tournament={tournament}
							participants={data?.counts[tournament.id] ?? 0}
						/>
					))}
				</div>
			)}
		</section>
	)
}

export function ArchivePage() {
	const { t } = useTranslation()
	const filters = useListFilters(['finished', 'cancelled'])

	const { data, isLoading } = useQuery({
		queryKey: ['tournaments', 'archive'],
		queryFn: async () => {
			const { data, error } = await supabase
				.from('tournaments')
				.select('*')
				.in('status', ['finished', 'cancelled'])
				.order('starts_at', { ascending: false, nullsFirst: false })
			if (error) throw error
			const counts = await loadCounts((data ?? []).map((x) => x.id))
			return { tournaments: data ?? [], counts }
		},
	})

	return (
		<section className="flex flex-col gap-4">
			<h2 className="text-xl font-semibold">{t('nav.archive')}</h2>
			<FiltersBar f={filters} />
			{isLoading ? (
				<div className="flex min-h-[40dvh] items-center justify-center text-text-muted">
					<Spinner size={26} />
				</div>
			) : filters.apply(data?.tournaments ?? []).length === 0 ? (
				<EmptyState title={t('common.empty')} />
			) : (
				<div className="flex flex-col gap-3">
					{filters.apply(data?.tournaments ?? []).map((tournament) => (
						<TournamentCard
							key={tournament.id}
							tournament={tournament}
							participants={data?.counts[tournament.id] ?? 0}
						/>
					))}
				</div>
			)}
		</section>
	)
}
