/** biome-ignore-all lint/a11y/useSemanticElements: styled card buttons form the radio group; native <input type=radio> can't carry the tooltip/description layout */
import { Tooltip } from './Tooltip'

export type RadioCardOption<T extends string | number> = {
	value: T
	label: string
	description?: string
	disabled?: boolean
	/** ⓘ with hover tooltip in the card corner */
	tooltip?: string
}

export type RadioCardsProps<T extends string | number> = {
	label?: string
	options: RadioCardOption<T>[]
	value: T | null
	onChange: (value: T) => void
	columns?: 2 | 3 | 4 | 7
	error?: string
}

const gridCols = {
	2: 'grid-cols-2',
	3: 'grid-cols-3',
	4: 'grid-cols-4',
	7: 'grid-cols-7',
} as const

export function RadioCards<T extends string | number>({
	label,
	options,
	value,
	onChange,
	columns = 2,
	error,
}: RadioCardsProps<T>) {
	return (
		<div className="flex flex-col gap-1.5">
			{label && <span className="text-sm font-medium text-text">{label}</span>}
			<div role="radiogroup" aria-label={label} className={`grid gap-2 ${gridCols[columns]}`}>
				{options.map((option) => {
					const selected = option.value === value
					return (
						<button
							key={String(option.value)}
							type="button"
							role="radio"
							aria-checked={selected}
							disabled={option.disabled}
							onClick={() => onChange(option.value)}
							className={`relative flex min-h-11 flex-col items-center justify-center gap-0.5 rounded-(--radius-md) border px-2 py-2.5 text-sm transition-colors outline-none focus-visible:ring-2 focus-visible:ring-primary/40 disabled:opacity-40 disabled:pointer-events-none ${
								selected
									? 'border-primary bg-primary/10 font-medium text-primary'
									: 'border-border bg-surface text-text hover:bg-surface-2'
							}`}
						>
							{option.tooltip && (
								<span className="absolute top-1.5 right-1.5">
									<Tooltip text={option.tooltip} />
								</span>
							)}
							{option.label}
							{option.description && (
								<span className="text-xs font-normal text-text-muted">{option.description}</span>
							)}
						</button>
					)
				})}
			</div>
			{error && <p className="text-xs text-danger">{error}</p>}
		</div>
	)
}
