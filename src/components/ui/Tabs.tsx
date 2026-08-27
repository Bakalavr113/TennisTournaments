import { useEffect, useRef } from 'react'

export type Tab<T extends string> = { value: T; label: string }

export function Tabs<T extends string>({
	tabs,
	value,
	onChange,
	scrollable = false,
}: {
	tabs: Tab<T>[]
	value: T
	onChange: (value: T) => void
	/** many tabs (e.g. placement brackets «за 33», «за 45»…): scroll horizontally instead of squeezing */
	scrollable?: boolean
}) {
	const activeRef = useRef<HTMLButtonElement>(null)

	// keep the selected tab in view when the strip scrolls
	// biome-ignore lint/correctness/useExhaustiveDependencies: `value` is the trigger — re-scroll whenever the active tab changes
	useEffect(() => {
		if (scrollable)
			activeRef.current?.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' })
	}, [scrollable, value])

	return (
		<div
			role="tablist"
			className={`flex gap-1 rounded-(--radius-md) bg-surface-2 p-1 ${
				scrollable ? 'overflow-x-auto [scrollbar-width:thin] snap-x' : ''
			}`}
		>
			{tabs.map((tab) => {
				const selected = tab.value === value
				return (
					<button
						key={tab.value}
						ref={selected ? activeRef : undefined}
						type="button"
						role="tab"
						aria-selected={selected}
						onClick={() => onChange(tab.value)}
						className={`min-h-9 rounded-(--radius-sm) px-4 text-sm font-medium transition-colors outline-none focus-visible:ring-2 focus-visible:ring-primary/40 ${
							scrollable ? 'shrink-0 snap-start whitespace-nowrap' : 'flex-1'
						} ${selected ? 'bg-surface text-text shadow-sm' : 'text-text-muted hover:text-text'}`}
					>
						{tab.label}
					</button>
				)
			})}
		</div>
	)
}
