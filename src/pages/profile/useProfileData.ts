import { useQuery } from '@tanstack/react-query'
import { useMemo, useState } from 'react'
import {
	type DateRange,
	inRange,
	type MatchRecord,
	type RangeKey,
	rangeFor,
} from '../../lib/analytics'
import { supabase } from '../../lib/supabase'

export type HistoryRow = {
	tournament_id: string
	final_place: number | null
	tournaments: {
		title: string
		starts_at: string | null
		status: string
		prize_places: number
		discipline: 'singles' | 'doubles'
	} | null
}

export const MONTH_LABELS = [
	'Січ',
	'Лют',
	'Бер',
	'Кві',
	'Тра',
	'Чер',
	'Лип',
	'Сер',
	'Вер',
	'Жов',
	'Лис',
	'Гру',
]
export const WIN = 'var(--chart-win)'
export const LOSS = 'var(--chart-loss)'

export const placeIcon = (place: number | null, prizePlaces: number) =>
	place === 1
		? '🏆'
		: place === 2
			? '🥈'
			: place === 3
				? '🥉'
				: place && place <= prizePlaces
					? '🎖️'
					: null

export const fmtDate = (iso: string | null | undefined) =>
	iso
		? new Date(iso).toLocaleDateString('uk-UA', { day: 'numeric', month: 'short', year: '2-digit' })
		: ''

/** All finished matches, all-time awards and the tournament history of one player. */
export function useProfileData(userId: string) {
	return useQuery({
		queryKey: ['profile-stats', userId],
		enabled: !!userId,
		queryFn: async () => {
			const [awards, matches, history] = await Promise.all([
				supabase.from('user_awards').select('*').eq('user_id', userId).maybeSingle(),
				supabase
					.from('user_recent_matches')
					.select('*')
					.eq('user_id', userId)
					.order('created_at', { ascending: false }),
				supabase
					.from('tournament_players')
					.select(
						'tournament_id, final_place, tournaments(title, starts_at, status, prize_places, discipline)',
					)
					.eq('user_id', userId),
			])
			const firstError = awards.error ?? matches.error ?? history.error
			if (firstError) throw firstError
			return {
				awards: awards.data,
				matches: (matches.data ?? []) as unknown as MatchRecord[],
				history: ((history.data ?? []) as unknown as HistoryRow[])
					.filter((h) => h.tournaments?.status === 'finished')
					.sort((a, b) =>
						(b.tournaments?.starts_at ?? '').localeCompare(a.tournaments?.starts_at ?? ''),
					),
			}
		},
	})
}

/** Range state + the matches/history filtered by it. */
export function useRangeFilter(
	data: ReturnType<typeof useProfileData>['data'],
	initial: RangeKey = 'month',
) {
	const [rangeKey, setRangeKey] = useState<RangeKey>(initial)
	const [custom, setCustom] = useState<DateRange>({ from: null, to: null })
	const range = useMemo(() => rangeFor(rangeKey, new Date(), custom), [rangeKey, custom])
	const matches = useMemo(
		() => (data?.matches ?? []).filter((m) => inRange(m.created_at, range)),
		[data, range],
	)
	const history = useMemo(
		() =>
			(data?.history ?? []).filter(
				(h) => h.tournaments?.starts_at && inRange(h.tournaments.starts_at, range),
			),
		[data, range],
	)
	const setRange = (key: RangeKey, c: DateRange) => {
		setRangeKey(key)
		setCustom(c)
	}
	return { rangeKey, custom, setRange, range, matches, history }
}
