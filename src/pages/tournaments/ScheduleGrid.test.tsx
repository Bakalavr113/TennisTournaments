import { render, screen, within } from '@testing-library/react'
import i18n from 'i18next'
import { describe, expect, it, vi } from 'vitest'
import type { MatchRow } from '../../lib/bracket'
import { ScheduleGrid } from './ScheduleGrid'

// the ui barrel reaches the supabase client through AvatarUpload; the grid itself never calls it
vi.mock('../../lib/supabase', () => ({ supabase: {} }))

const match = (over: Partial<MatchRow> & { id: string }): MatchRow =>
	({
		tournament_id: 'T',
		stage: 'group',
		round: 1,
		position: 0,
		status: 'scheduled',
		side1_id: 'a',
		side2_id: 'b',
		winner_side_id: null,
		score: null,
		group_no: 1,
		court: 1,
		scheduled_at: null,
		placement_from: null,
		next_match_id: null,
		loser_to_match_id: null,
		...over,
	}) as MatchRow

const names = Object.fromEntries(
	['a', 'b', 'c', 'd'].map((id) => [id, { name: id.toUpperCase(), avatar: null }]),
)

const NINE = '2026-09-12T06:00:00.000Z' // 09:00 Kyiv
const NINE_45 = '2026-09-12T06:45:00.000Z'

describe('<ScheduleGrid>', () => {
	it('lays matches out as time rows × court columns', () => {
		render(
			<ScheduleGrid
				matches={[
					match({ id: 'm1', scheduled_at: NINE, court: 1 }),
					match({ id: 'm2', scheduled_at: NINE, court: 2, side1_id: 'c', side2_id: 'd' }),
					match({ id: 'm3', scheduled_at: NINE_45, court: 2 }),
				]}
				names={names}
				now={Date.parse(NINE) - 1}
			/>,
		)
		expect(screen.getByText(i18n.t('groups.court', { n: 1 }))).toBeInTheDocument()
		expect(screen.getByText(i18n.t('groups.court', { n: 2 }))).toBeInTheDocument()
		expect(screen.getAllByRole('row')).toHaveLength(3) // header + two start times

		const nine = screen.getByText('09:00').closest('tr') as HTMLElement
		expect(within(nine).getByText(/A/)).toBeInTheDocument()
		expect(within(nine).getByText(/C/)).toBeInTheDocument()
	})

	it('marks the slot being played and shows the score of a finished match', () => {
		render(
			<ScheduleGrid
				matches={[
					match({ id: 'm1', scheduled_at: NINE, court: 1, status: 'finished', score: '6:4' }),
					match({ id: 'm2', scheduled_at: NINE_45, court: 1 }),
				]}
				names={names}
				now={Date.parse(NINE) + 60_000}
			/>,
		)
		expect(screen.getByText('6:4')).toBeInTheDocument()
		// 09:00 has started, 09:45 has not
		expect(screen.getByText('09:00').className).toContain('text-primary')
		expect(screen.getByText('09:45').className).not.toContain('text-primary')
	})

	it('puts a match still waiting for an opponent in its own cell instead of dropping it', () => {
		render(
			<ScheduleGrid
				matches={[
					match({ id: 'm1', scheduled_at: NINE, court: 1 }),
					match({
						id: 'm2',
						scheduled_at: NINE_45,
						court: 1,
						stage: 'main',
						group_no: null,
						status: 'pending',
						side1_id: 'c',
						side2_id: null,
					}),
				]}
				names={names}
				now={Date.parse(NINE)}
			/>,
		)
		// it has an hour, so it sits in the timetable — not in a list underneath
		expect(screen.queryByText(i18n.t('schedule.awaiting'))).toBeNull()
		expect(screen.getAllByRole('row').some((r) => /визначається/.test(r.textContent ?? ''))).toBe(
			true,
		)
	})
})
