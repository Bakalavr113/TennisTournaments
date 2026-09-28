import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import i18n from 'i18next'
import { describe, expect, it, vi } from 'vitest'
import type { MatchRow } from '../../lib/bracket'
import { ProposeScheduleModal } from './ProposeScheduleModal'

const rpc = vi.fn(async () => ({ data: null, error: null }))
vi.mock('../../lib/supabase', () => ({
	supabase: { rpc: (...args: unknown[]) => rpc(...(args as [])) },
}))

const match = { id: 'm1', side1_id: 'a', side2_id: 'b', status: 'scheduled' } as MatchRow
const names = { a: { name: 'Андрій', avatar: null }, b: { name: 'Богдан', avatar: null } }

describe('<ProposeScheduleModal>', () => {
	it('Send stays disabled without a time; a re-proposal starts from the earlier one and sends it', async () => {
		const user = userEvent.setup()
		const onClose = vi.fn()
		const { unmount } = render(
			<QueryClientProvider client={new QueryClient()}>
				<ProposeScheduleModal match={match} names={names} courts={null} onClose={vi.fn()} />
			</QueryClientProvider>,
		)
		expect(screen.getByRole('button', { name: i18n.t('schedule.send') })).toBeDisabled()
		// no courts in the tournament → no court field
		expect(screen.queryByLabelText(i18n.t('schedule.court'))).toBeNull()
		unmount()

		render(
			<QueryClientProvider client={new QueryClient()}>
				<ProposeScheduleModal
					match={match}
					names={names}
					courts={2}
					initial={{ scheduled_at: '2026-10-03T15:00:00.000Z', court: 2, location: 'Марафон' }}
					onClose={onClose}
				/>
			</QueryClientProvider>,
		)
		await user.type(screen.getByLabelText(i18n.t('schedule.location')), ' 2')
		await user.click(screen.getByRole('button', { name: i18n.t('schedule.send') }))
		await waitFor(() => expect(onClose).toHaveBeenCalled())
		expect(rpc).toHaveBeenCalledWith('propose_match_schedule', {
			p_match_id: 'm1',
			p_scheduled_at: '2026-10-03T15:00:00.000Z',
			p_court: 2,
			p_location: 'Марафон 2',
		})
	})
})
