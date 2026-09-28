import { useEffect, useRef, useState } from 'react'
import type { Area } from 'react-easy-crop'
import { useTranslation } from 'react-i18next'
import { supabase } from '../../lib/supabase'
import { AvatarCropModal } from './AvatarCropModal'
import { UserIcon } from './icons'
import { Spinner } from './Spinner'

/** Cuts `area` (source pixels) out of the image and resizes it to a `size`px square JPEG. */
async function cropToSquare(src: string, area: Area, size = 512): Promise<Blob> {
	const image = new Image()
	image.src = src
	await image.decode()
	const canvas = document.createElement('canvas')
	canvas.width = size
	canvas.height = size
	const ctx = canvas.getContext('2d')
	if (!ctx) throw new Error('canvas 2d context unavailable')
	ctx.drawImage(image, area.x, area.y, area.width, area.height, 0, 0, size, size)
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
	/** object URL of the picked file while the crop dialog is open */
	const [pending, setPending] = useState<string | null>(null)
	const pendingRef = useRef<string | null>(null)
	pendingRef.current = pending

	// a leftover object URL after unmount is a leak; the happy paths revoke their own
	useEffect(
		() => () => {
			if (pendingRef.current) URL.revokeObjectURL(pendingRef.current)
		},
		[],
	)

	const cancel = () => {
		if (pending) URL.revokeObjectURL(pending)
		setPending(null)
	}

	const upload = async (src: string, area: Area) => {
		setPending(null)
		setUploading(true)
		setError(false)
		try {
			const blob = await cropToSquare(src, area)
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
			URL.revokeObjectURL(src)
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
					if (file) {
						setError(false)
						setPending(URL.createObjectURL(file))
					}
					e.target.value = ''
				}}
			/>
			{pending && (
				<AvatarCropModal src={pending} onCancel={cancel} onDone={(area) => upload(pending, area)} />
			)}
		</div>
	)
}
