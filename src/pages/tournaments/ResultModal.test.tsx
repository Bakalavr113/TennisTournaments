import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import i18n from 'i18next'
import { describe, expect, it, vi } from 'vitest'
import type { MatchRow } from '../../lib/bracket'
import { ResultModal } from './ResultModal'

const rpc = vi.fn(async () => ({ data: null, error: null }))
vi.mock('../../lib/supabase', () => ({
	supabase: { rpc: (...args: unknown[]) => rpc(...(args as [])) },
}))

const match = {
	id: 'm1',
	player1_id: 'a',
	player2_id: 'b',
	status: 'scheduled',
	stage: 'main',
	round: 1,
	position: 0,
} as MatchRow
const names = { a: { name: 'Андрій', avatar: null }, b: { name: 'Богдан', avatar: null } }

describe('<ResultModal>', () => {
	it('keeps Save disabled until a winner exists, then submits the formatted score via RPC', async () => {
		const user = userEvent.setup()
		const onClose = vi.fn()
		render(
			<QueryClientProvider client={new QueryClient()}>
				<ResultModal match={match} names={names} gamesPerSet={6} setsToWin={2} onClose={onClose} />
			</QueryClientProvider>,
		)
		const save = screen.getByRole('button', { name: i18n.t('auth.save') })
		expect(save).toBeDisabled()
		const inputs = () => screen.getAllByPlaceholderText('6:4')
		await user.type(inputs()[0], '36')
		await user.type(inputs()[1], '36')
		expect(save).toBeEnabled()
		await user.click(save)
		await waitFor(() => expect(onClose).toHaveBeenCalled())
		expect(rpc).toHaveBeenCalledWith('submit_match_result', {
			p_match_id: 'm1',
			p_winner: 'b',
			p_score: '3:6 3:6',
		})
	})

	it('propose mode sends the score through propose_match_result for the opponent to confirm', async () => {
		const user = userEvent.setup()
		rpc.mockClear()
		render(
			<QueryClientProvider client={new QueryClient()}>
				<ResultModal
					match={match}
					names={names}
					gamesPerSet={6}
					setsToWin={2}
					onClose={vi.fn()}
					mode="propose"
				/>
			</QueryClientProvider>,
		)
		expect(screen.getByText(i18n.t('result.proposeHint'))).toBeInTheDocument()
		const inputs = () => screen.getAllByPlaceholderText('6:4')
		await user.type(inputs()[0], '64')
		await user.type(inputs()[1], '64')
		await user.click(screen.getByRole('button', { name: i18n.t('result.propose') }))
		await waitFor(() =>
			expect(rpc).toHaveBeenCalledWith('propose_match_result', {
				p_match_id: 'm1',
				p_winner: 'a',
				p_score: '6:4 6:4',
			}),
		)
	})

	it('admin walkover: no score inputs, winner picked by radio, score "w/o"', async () => {
		const user = userEvent.setup()
		rpc.mockClear()
		render(
			<QueryClientProvider client={new QueryClient()}>
				<ResultModal match={match} names={names} gamesPerSet={6} setsToWin={2} onClose={vi.fn()} />
			</QueryClientProvider>,
		)
		await user.click(screen.getByLabelText(i18n.t('result.walkover')))
		expect(screen.queryAllByPlaceholderText('6:4')).toHaveLength(0)
		await user.click(screen.getByLabelText('Богдан'))
		await user.click(screen.getByRole('button', { name: i18n.t('auth.save') }))
		await waitFor(() =>
			expect(rpc).toHaveBeenCalledWith('submit_match_result', {
				p_match_id: 'm1',
				p_winner: 'b',
				p_score: 'w/o',
			}),
		)
	})
})
