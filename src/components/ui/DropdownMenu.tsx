import { type ReactNode, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { DotsIcon } from './icons'

export type DropdownItem = {
	label: string
	onClick: () => void
	danger?: boolean
}

/**
 * Kebab (3-dots) actions menu. The panel is rendered in a portal with fixed positioning so it is
 * never clipped or covered by neighbouring cards (glass cards create their own stacking contexts).
 */
export function DropdownMenu({
	items,
	ariaLabel = 'Дії',
	icon,
}: {
	items: DropdownItem[]
	ariaLabel?: string
	/** custom trigger icon (defaults to ⋮) */
	icon?: ReactNode
}) {
	const [open, setOpen] = useState(false)
	const [pos, setPos] = useState<{ top: number; right: number } | null>(null)
	const buttonRef = useRef<HTMLButtonElement>(null)
	const panelRef = useRef<HTMLDivElement>(null)

	// anchor the panel under the trigger's right edge
	useLayoutEffect(() => {
		if (!open || !buttonRef.current) return
		const place = () => {
			const r = buttonRef.current?.getBoundingClientRect()
			if (r) setPos({ top: r.bottom + 4, right: Math.max(8, window.innerWidth - r.right) })
		}
		place()
		window.addEventListener('resize', place)
		window.addEventListener('scroll', place, true)
		return () => {
			window.removeEventListener('resize', place)
			window.removeEventListener('scroll', place, true)
		}
	}, [open])

	useEffect(() => {
		if (!open) return
		const onDown = (e: MouseEvent) => {
			const t = e.target as Node
			if (!buttonRef.current?.contains(t) && !panelRef.current?.contains(t)) setOpen(false)
		}
		const onKey = (e: KeyboardEvent) => {
			if (e.key === 'Escape') setOpen(false)
		}
		document.addEventListener('mousedown', onDown)
		document.addEventListener('keydown', onKey)
		return () => {
			document.removeEventListener('mousedown', onDown)
			document.removeEventListener('keydown', onKey)
		}
	}, [open])

	if (items.length === 0) return null

	return (
		<>
			<button
				ref={buttonRef}
				type="button"
				aria-label={ariaLabel}
				aria-expanded={open}
				onClick={(e) => {
					e.preventDefault()
					e.stopPropagation()
					setOpen((v) => !v)
				}}
				className="relative z-10 flex size-9 items-center justify-center rounded-(--radius-md) text-text-muted transition-colors hover:bg-surface-2 hover:text-text"
			>
				{icon ?? <DotsIcon size={18} />}
			</button>
			{open &&
				pos &&
				createPortal(
					<div
						ref={panelRef}
						role="menu"
						style={{ top: pos.top, right: pos.right }}
						className="glass-strong fixed z-[100] flex min-w-44 flex-col rounded-(--radius-md) p-1 shadow-soft"
					>
						{items.map((item) => (
							<button
								key={item.label}
								type="button"
								role="menuitem"
								onClick={(e) => {
									e.preventDefault()
									e.stopPropagation()
									setOpen(false)
									item.onClick()
								}}
								className={`rounded-(--radius-sm) px-3 py-2 text-left text-sm transition-colors hover:bg-surface-2 ${
									item.danger ? 'text-danger' : 'text-text'
								}`}
							>
								{item.label}
							</button>
						))}
					</div>,
					document.body,
				)}
		</>
	)
}
