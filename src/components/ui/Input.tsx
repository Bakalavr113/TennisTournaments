import { type InputHTMLAttributes, useId } from 'react'

export type InputProps = InputHTMLAttributes<HTMLInputElement> & {
	label?: string
	error?: string
	hint?: string
}

export function Input({ label, error, hint, className = '', id, ...props }: InputProps) {
	const autoId = useId()
	const inputId = id ?? autoId
	return (
		<div className="flex flex-col gap-1.5">
			{label && (
				<label htmlFor={inputId} className="text-sm font-medium text-text">
					{label}
				</label>
			)}
			<input
				id={inputId}
				aria-invalid={!!error}
				className={`min-h-11 rounded-(--radius-md) border bg-surface px-3 text-sm text-text placeholder:text-text-muted outline-none transition-colors focus:border-primary focus-visible:ring-2 focus-visible:ring-primary/30 ${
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
