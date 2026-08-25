import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import i18n from 'i18next'
import { describe, expect, it, vi } from 'vitest'
import { CreateTournamentForm } from './CreateTournamentForm'

vi.mock('../../lib/supabase', () => ({
	supabase: { from: () => ({ insert: async () => ({ error: null }) }) },
}))

const setup = () => {
	render(
		<QueryClientProvider client={new QueryClient()}>
			<CreateTournamentForm onDone={() => {}} />
		</QueryClientProvider>,
	)
	return userEvent.setup()
}

describe('<CreateTournamentForm>', () => {
	it('validates the group size against the number of participants', async () => {
		const user = setup()
		await user.click(screen.getByText(i18n.t('adminT.format_groups_knockout')))
		await user.type(screen.getByLabelText(i18n.t('adminT.maxParticipants')), '8')
		const groupSize = screen.getByLabelText(i18n.t('adminT.groupSize'))
		await user.type(groupSize, '5')
		expect(
			screen.getByText(i18n.t('adminT.groupConflict', { size: 5, count: 8 })),
		).toBeInTheDocument()
		await user.clear(groupSize)
		await user.type(groupSize, '4')
		expect(
			screen.queryByText(i18n.t('adminT.groupConflict', { size: 4, count: 8 })),
		).not.toBeInTheDocument()
		expect(screen.getByText(/Вийде 2 груп по 4/)).toBeInTheDocument()
	})

	it('requires a title before creating', async () => {
		const user = setup()
		await user.click(screen.getByRole('button', { name: i18n.t('adminT.createAndOpen') }))
		expect(screen.getByText(i18n.t('onboarding.required'))).toBeInTheDocument()
	})
})
