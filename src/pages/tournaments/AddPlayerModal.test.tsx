import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import i18n from 'i18next'
import { describe, expect, it, vi } from 'vitest'
import { AddPlayerModal } from './AddPlayerModal'

const profiles = [
	{
		id: 'u1',
		first_name: 'В.',
		last_name: 'Самусь',
		is_banned: false,
		is_onboarding_finished: true,
	},
]
const rpc = vi.fn(async (name: string) => ({
	data: name === 'admin_create_player' ? 'new-id' : null,
	error: null,
}))
vi.mock('../../lib/supabase', () => ({
	supabase: {
		from: () => ({ select: async () => ({ data: profiles, error: null }) }),
		rpc: (...args: unknown[]) => rpc(...(args as [string])),
	},
}))

const renderModal = () =>
	render(
		<QueryClientProvider client={new QueryClient()}>
			<AddPlayerModal tournamentId="t1" excludeIds={[]} doubles={false} onClose={vi.fn()} />
		</QueryClientProvider>,
	)

describe('<AddPlayerModal> manual entry', () => {
	it('creates a player who is not in the list, warns about a lookalike, and registers them', async () => {
		const user = userEvent.setup()
		renderModal()
		await user.click(screen.getByRole('button', { name: i18n.t('participants.manualOpen') }))

		const create = screen.getByRole('button', { name: i18n.t('participants.manualCreate') })
		expect(create).toBeDisabled()

		await user.type(screen.getByLabelText(i18n.t('auth.firstName')), 'Василь')
		await user.type(screen.getByLabelText(i18n.t('auth.lastName')), 'самусь')
		// same surname already in the system → the admin is told before making a duplicate
		expect(
			await screen.findByText(i18n.t('participants.manualLookalike', { names: 'В. Самусь' })),
		).toBeInTheDocument()
		expect(create).toBeDisabled() // gender still missing

		await user.click(screen.getByRole('radio', { name: i18n.t('auth.male') }))
		await user.click(create)
		await waitFor(() =>
			expect(rpc).toHaveBeenCalledWith('admin_create_player', {
				p_first_name: 'Василь',
				p_last_name: 'самусь',
				p_gender: 'male',
			}),
		)

		await user.click(screen.getByRole('button', { name: i18n.t('participants.add') }))
		await waitFor(() =>
			expect(rpc).toHaveBeenCalledWith('register_participant', {
				p_tournament: 't1',
				p_user_ids: ['new-id'],
			}),
		)
	})
})
