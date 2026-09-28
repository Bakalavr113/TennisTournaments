import { useCallback, useState } from 'react'
import Cropper, { type Area } from 'react-easy-crop'
import { useTranslation } from 'react-i18next'
import { Button } from './Button'
import { Modal } from './Modal'

export type AvatarCropModalProps = {
	/** object URL of the picked file */
	src: string
	onCancel: () => void
	/** receives the chosen square, as source-image pixel coordinates */
	onDone: (area: Area) => void
}

export function AvatarCropModalImpl({ src, onCancel, onDone }: AvatarCropModalProps) {
	const { t } = useTranslation()
	const [crop, setCrop] = useState({ x: 0, y: 0 })
	const [zoom, setZoom] = useState(1)
	const [area, setArea] = useState<Area | null>(null)

	const onCropComplete = useCallback((_: Area, pixels: Area) => setArea(pixels), [])

	return (
		<Modal
			open
			onClose={onCancel}
			title={t('onboarding.cropTitle')}
			footer={
				<>
					<Button variant="ghost" onClick={onCancel}>
						{t('onboarding.cropCancel')}
					</Button>
					<Button onClick={() => area && onDone(area)} disabled={!area}>
						{t('onboarding.cropDone')}
					</Button>
				</>
			}
		>
			<div className="flex flex-col gap-3">
				{/* the cropper fills its positioned parent, so the box sets the working area */}
				<div className="relative aspect-square w-full overflow-hidden rounded-(--radius-md) bg-black/80">
					<Cropper
						image={src}
						crop={crop}
						zoom={zoom}
						aspect={1}
						cropShape="round"
						showGrid={false}
						onCropChange={setCrop}
						onZoomChange={setZoom}
						onCropComplete={onCropComplete}
					/>
				</div>
				<label className="flex items-center gap-3 text-xs">
					<span className="shrink-0">{t('onboarding.cropZoom')}</span>
					<input
						type="range"
						min={1}
						max={3}
						step={0.01}
						value={zoom}
						onChange={(e) => setZoom(Number(e.target.value))}
						className="w-full accent-primary"
					/>
				</label>
				<p className="text-xs">{t('onboarding.cropHint')}</p>
			</div>
		</Modal>
	)
}
