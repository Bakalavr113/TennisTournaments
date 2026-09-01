import { type ReactNode, useEffect } from 'react'
import { createPortal } from 'react-dom'

export type ModalProps = {
	open: boolean
	onClose: () => void
	title: string
	children: ReactNode
	/** action buttons row */
	footer?: ReactNode
}

export function Modal({ open, onClose, title, children, footer }: ModalProps) {
	useEffect(() => {
		if (!open) return
		const onKey = (e: KeyboardEvent) => {
			if (e.key === 'Escape') onClose()
		}
		window.addEventListener('keydown', onKey)
		return () => window.removeEventListener('keydown', onKey)
	}, [open, onClose])

	if (!open) return null

	// portal into <body>: an ancestor with backdrop-filter (glass cards) becomes the
	// containing block for position:fixed, which would trap the dialog inside the card
	return createPortal(
		<div className="fixed inset-0 z-[90] flex items-center justify-center p-4">
			{/* backdrop */}
			<button
				type="button"
				aria-label="Закрити"
				onClick={onClose}
				className="absolute inset-0 bg-black/40 backdrop-blur-[2px]"
			/>
			<div
				role="dialog"
				aria-modal="true"
				aria-label={title}
				className="glass-strong relative flex max-h-[85dvh] w-full max-w-sm flex-col gap-4 overflow-y-auto rounded-(--radius-lg) p-6 shadow-xl"
			>
				<h3 className="text-base font-semibold text-text">{title}</h3>
				<div className="text-sm text-text-muted">{children}</div>
				{footer && <div className="flex justify-end gap-2">{footer}</div>}
			</div>
		</div>,
		document.body,
	)
}
