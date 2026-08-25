import type { SelectHTMLAttributes } from 'react'

export type SelectOption<T extends string | number> = { value: T; label: string }

type Props<T extends string | number> = Omit<
	SelectHTMLAttributes<HTMLSelectElement>,
	'onChange' | 'value'
> & {
	value: T
	options: SelectOption<T>[]
	onChange: (value: string) => void
}

/** Styled native select — same shell as Input (height, radius, border, focus ring). */
export function Select<T extends string | number>({
	value,
	options,
	onChange,
	className = '',
	...props
}: Props<T>) {
	return (
		<div className={`relative ${className}`}>
			<select
				value={value}
				onChange={(e) => onChange(e.target.value)}
				className="min-h-11 w-full cursor-pointer appearance-none rounded-(--radius-md) border border-border bg-surface py-2 pr-11 pl-3.5 text-sm text-text outline-none transition-colors focus:border-primary focus-visible:ring-2 focus-visible:ring-primary/30"
				{...props}
			>
				{options.map((option) => (
					<option key={option.value} value={option.value}>
						{option.label}
					</option>
				))}
			</select>
			{/* chevron */}
			<svg
				aria-hidden
				width="14"
				height="14"
				viewBox="0 0 24 24"
				fill="none"
				stroke="currentColor"
				strokeWidth="2"
				strokeLinecap="round"
				strokeLinejoin="round"
				className="pointer-events-none absolute top-1/2 right-4 -translate-y-1/2 text-text-muted"
			>
				<path d="m6 9 6 6 6-6" />
			</svg>
		</div>
	)
}
