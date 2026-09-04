import type { ReactNode } from 'react'
import { InfoIcon } from './icons'

/**
 * Hover/focus tooltip. Default trigger is an ⓘ icon.
 * NB: don't nest it inside a `glass` element — backdrop-filter creates a
 * stacking context that traps the bubble; keep the trigger outside such a card.
 * `text` is the accessible label; pass `content` when the body needs markup
 * (e.g. the rating ↔ кошик table) — screen readers still get `text`.
 */
export function Tooltip({
	text,
	content,
	children,
	wide,
	placement = 'top',
	align = 'start',
}: {
	text: string
	content?: ReactNode
	children?: ReactNode
	/** ширший блок для таблиць */
	wide?: boolean
	/** знизу — коли тригер стоїть біля верхнього краю сторінки */
	placement?: 'top' | 'bottom'
	/** до якого краю тригера кріпиться підказка (end — коли тригер справа) */
	align?: 'start' | 'end'
}) {
	return (
		// z-50 на тригері: glass-картки далі в DOM створюють власний контекст
		// накладання і без цього перекривали б підказку
		<span className="group/tip relative z-50 inline-flex">
			{/* biome-ignore lint/a11y/useAriaPropsSupportedByRole: exposes the tooltip text to screen readers on the focus target */}
			<span
				// biome-ignore lint/a11y/noNoninteractiveTabindex: focusable so keyboard users can reveal the tooltip (may sit inside a button, so it can't be one itself)
				tabIndex={0}
				aria-label={text}
				className="inline-flex cursor-help items-center text-text-muted outline-none focus-visible:text-primary"
			>
				{children ?? <InfoIcon size={15} />}
			</span>
			<span
				role="tooltip"
				className={`glass-strong pointer-events-none absolute z-40 max-w-[80vw] rounded-(--radius-md) px-3 py-2 text-left text-xs font-normal text-text opacity-0 shadow-soft transition-opacity group-hover/tip:opacity-100 group-focus-within/tip:opacity-100 ${
					placement === 'bottom' ? 'top-full mt-2' : 'bottom-full mb-2'
				} ${align === 'end' ? 'right-0' : 'left-0 sm:left-1/2 sm:-translate-x-1/2'} ${
					wide ? 'w-64 sm:w-72' : 'w-56 sm:w-60'
				}`}
			>
				{content ?? text}
			</span>
		</span>
	)
}
