import { type TextareaHTMLAttributes, useId } from 'react'

export type TextareaProps = TextareaHTMLAttributes<HTMLTextAreaElement> & {
	label?: string
	hint?: string
	error?: string
}

/** Multi-line text field — same shell as Input (radius, border, focus ring). */
export function Textarea({
	label,
	hint,
	error,
	className = '',
	rows = 3,
	...props
}: TextareaProps) {
	const id = useId()
	return (
		<div className="flex flex-col gap-1.5">
			{label && (
				<label htmlFor={id} className="text-sm font-medium text-text">
					{label}
				</label>
			)}
			<textarea
				id={id}
				rows={rows}
				aria-invalid={!!error}
				className={`w-full resize-y rounded-(--radius-md) border bg-surface px-3.5 py-2.5 text-sm text-text outline-none transition-colors placeholder:text-text-muted focus:border-primary focus-visible:ring-2 focus-visible:ring-primary/30 ${
					error ? 'border-danger' : 'border-border'
				} ${className}`}
				{...props}
			/>
			{error ? (
				<p className="text-xs text-danger">{error}</p>
			) : hint ? (
				<p className="text-xs text-text-muted">{hint}</p>
			) : null}
		</div>
	)
}
