import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import i18n from 'i18next'
import { describe, expect, it, vi } from 'vitest'
import { AvatarUpload } from './AvatarUpload'

vi.mock('../../lib/supabase', () => ({ supabase: {} }))

// jsdom has no object URLs; the cropper only needs a string it can hand to <img src>
URL.createObjectURL = vi.fn(() => 'blob:mock/avatar')
URL.revokeObjectURL = vi.fn()
const revoke = vi.mocked(URL.revokeObjectURL)

const pickFile = async () => {
	const user = userEvent.setup()
	const input = document.querySelector<HTMLInputElement>('input[type=file]')
	if (!input) throw new Error('file input missing')
	await user.upload(input, new File(['x'], 'me.jpg', { type: 'image/jpeg' }))
	return user
}

describe('<AvatarUpload>', () => {
	it('opens the crop dialog after a photo is picked, instead of uploading straight away', async () => {
		render(<AvatarUpload userId="u1" value={null} onChange={() => {}} />)
		expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
		await pickFile()
		await waitFor(() =>
			expect(
				screen.getByRole('dialog', { name: i18n.t('onboarding.cropTitle') }),
			).toBeInTheDocument(),
		)
		expect(screen.getByRole('button', { name: i18n.t('onboarding.cropDone') })).toBeDisabled()
	})

	it('cancelling closes the dialog and frees the picked file', async () => {
		render(<AvatarUpload userId="u1" value={null} onChange={() => {}} />)
		const user = await pickFile()
		const cancel = await screen.findByRole('button', { name: i18n.t('onboarding.cropCancel') })
		await user.click(cancel)
		expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
		expect(revoke).toHaveBeenCalledWith('blob:mock/avatar')
	})
})
