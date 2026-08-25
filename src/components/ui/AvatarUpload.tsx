import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { supabase } from '../../lib/supabase'
import { UserIcon } from './icons'
import { Spinner } from './Spinner'

/** Center-crops the image to a square and resizes to `size`px JPEG. */
async function resizeToSquare(file: File, size = 512): Promise<Blob> {
	const bitmap = await createImageBitmap(file)
	const side = Math.min(bitmap.width, bitmap.height)
	const sx = (bitmap.width - side) / 2
	const sy = (bitmap.height - side) / 2
	const canvas = document.createElement('canvas')
	canvas.width = size
	canvas.height = size
	const ctx = canvas.getContext('2d')
	if (!ctx) throw new Error('canvas 2d context unavailable')
	ctx.drawImage(bitmap, sx, sy, side, side, 0, 0, size, size)
	bitmap.close()
	return new Promise((resolve, reject) => {
		canvas.toBlob(
			(blob) => (blob ? resolve(blob) : reject(new Error('toBlob failed'))),
			'image/jpeg',
			0.85,
		)
	})
}

export type AvatarUploadProps = {
	userId: string
	/** current avatar url (or null → icon placeholder) */
	value: string | null
	onChange: (url: string) => void
	size?: number
}

export function AvatarUpload({ userId, value, onChange, size = 96 }: AvatarUploadProps) {
	const { t } = useTranslation()
	const inputRef = useRef<HTMLInputElement>(null)
	const [uploading, setUploading] = useState(false)
	const [error, setError] = useState(false)

	const pick = async (file: File) => {
		setUploading(true)
		setError(false)
		try {
			const blob = await resizeToSquare(file)
			const path = `${userId}/avatar.jpg`
			const { error: uploadError } = await supabase.storage
				.from('avatars')
				.upload(path, blob, { upsert: true, contentType: 'image/jpeg' })
			if (uploadError) throw uploadError
			const { data } = supabase.storage.from('avatars').getPublicUrl(path)
			// cache-bust so the new photo shows immediately after re-upload
			onChange(`${data.publicUrl}?v=${Date.now()}`)
		} catch {
			setError(true)
		} finally {
			setUploading(false)
		}
	}

	return (
		<div className="flex flex-col items-center gap-2">
			<button
				type="button"
				onClick={() => inputRef.current?.click()}
				disabled={uploading}
				aria-label={t('onboarding.uploadPhoto')}
				className="group relative overflow-hidden rounded-full border border-border bg-surface-2 text-text-muted outline-none transition-colors hover:border-primary focus-visible:ring-2 focus-visible:ring-primary/40"
				style={{ width: size, height: size }}
			>
				{value ? (
					<img src={value} alt="" className="size-full object-cover" />
				) : (
					<span className="flex size-full items-center justify-center">
						<UserIcon size={size * 0.45} />
					</span>
				)}
				{uploading && (
					<span className="absolute inset-0 flex items-center justify-center bg-bg/60">
						<Spinner size={22} />
					</span>
				)}
			</button>
			<button
				type="button"
				onClick={() => inputRef.current?.click()}
				disabled={uploading}
				className="text-xs font-medium text-primary hover:underline disabled:opacity-50"
			>
				{value ? t('onboarding.changePhoto') : t('onboarding.uploadPhoto')}
			</button>
			{error && <p className="text-xs text-danger">{t('common.error')}</p>}
			<input
				ref={inputRef}
				type="file"
				accept="image/jpeg,image/png,image/webp"
				className="hidden"
				onChange={(e) => {
					const file = e.target.files?.[0]
					if (file) pick(file)
					e.target.value = ''
				}}
			/>
		</div>
	)
}
