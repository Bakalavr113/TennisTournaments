import type { ReactNode } from 'react'
import { InfoIcon } from './icons'

/** Hover/focus tooltip. Default trigger is an ⓘ icon. */
export function Tooltip({ text, children }: { text: string; children?: ReactNode }) {
	return (
		<span className="group/tip relative inline-flex">
			<span
				tabIndex={0}
				aria-label={text}
				className="inline-flex cursor-help items-center text-text-muted outline-none focus-visible:text-primary"
			>
				{children ?? <InfoIcon size={15} />}
			</span>
			<span
				role="tooltip"
				className="glass-strong pointer-events-none absolute bottom-full left-1/2 z-40 mb-2 w-60 -translate-x-1/2 rounded-(--radius-md) px-3 py-2 text-left text-xs font-normal text-text opacity-0 shadow-soft transition-opacity group-hover/tip:opacity-100 group-focus-within/tip:opacity-100"
			>
				{text}
			</span>
		</span>
	)
}
