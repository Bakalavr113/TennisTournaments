import { lazy, Suspense } from 'react'
import type { AvatarCropModalProps } from './AvatarCropModal.impl'

export type { AvatarCropModalProps } from './AvatarCropModal.impl'

// the cropper is only needed the moment someone picks a photo, so it lives in its own chunk
const Impl = lazy(() =>
	import('./AvatarCropModal.impl').then((m) => ({ default: m.AvatarCropModalImpl })),
)

export function AvatarCropModal(props: AvatarCropModalProps) {
	return (
		<Suspense fallback={null}>
			<Impl {...props} />
		</Suspense>
	)
}
