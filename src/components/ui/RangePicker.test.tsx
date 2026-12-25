import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import i18n from 'i18next'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { RangePicker } from './RangePicker'

describe('<RangePicker>', () => {
	beforeEach(() => {
		vi.stubEnv('TZ', 'Europe/Kyiv')
	})
	afterEach(() => {
		vi.unstubAllEnvs()
	})

	it('shows the first day of the range as picked, not the day before', async () => {
		// local midnight in Kyiv is still the previous day in UTC
		const custom = {
			from: new Date('2026-10-10T00:00:00'),
			to: new Date('2026-10-12T23:59:59'),
		}
		render(<RangePicker value="custom" custom={custom} onChange={() => {}} />)
		await userEvent.setup().click(screen.getByRole('button'))
		expect(screen.getByLabelText(i18n.t('profile.rangeFrom'))).toHaveValue('2026-10-10')
		expect(screen.getByLabelText(i18n.t('profile.rangeTo'))).toHaveValue('2026-10-12')
	})
})
