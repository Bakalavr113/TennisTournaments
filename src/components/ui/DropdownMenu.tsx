import { type ReactNode, useEffect, useRef, useState } from 'react'
import { DotsIcon } from './icons'

export type DropdownItem = {
	label: string
	onClick: () => void
	danger?: boolean
}

/** Kebab (3-dots) actions menu. */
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
	const ref = useRef<HTMLDivElement>(null)

	useEffect(() => {
		if (!open) return
		const onDown = (e: MouseEvent) => {
			if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false)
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
		<div ref={ref} className="relative">
			<button
				type="button"
				aria-label={ariaLabel}
				aria-expanded={open}
				onClick={(e) => {
					e.preventDefault()
					e.stopPropagation()
					setOpen((v) => !v)
				}}
				className="flex size-9 items-center justify-center rounded-(--radius-md) text-text-muted transition-colors hover:bg-surface-2 hover:text-text"
			>
				{icon ?? <DotsIcon size={18} />}
			</button>
			{open && (
				<div className="glass-strong absolute right-0 top-10 z-30 flex min-w-44 flex-col rounded-(--radius-md) p-1 shadow-soft">
					{items.map((item) => (
						<button
							key={item.label}
							type="button"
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
				</div>
			)}
		</div>
	)
}
