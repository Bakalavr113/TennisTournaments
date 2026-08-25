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
})
