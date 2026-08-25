import type { ButtonHTMLAttributes, ReactNode } from 'react'
import { Spinner } from './Spinner'

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger'
type Size = 'sm' | 'md' | 'lg'

const variants: Record<Variant, string> = {
	primary: 'bg-primary text-primary-fg hover:opacity-90 shadow-sm',
	secondary: 'bg-surface-2 text-text border border-border hover:bg-surface',
	ghost: 'text-text-muted hover:bg-surface-2 hover:text-text',
	danger: 'bg-danger text-primary-fg hover:opacity-90',
}

const sizes: Record<Size, string> = {
	sm: 'min-h-9 px-3 text-sm gap-1.5',
	md: 'min-h-11 px-4 text-sm gap-2',
	lg: 'min-h-12 px-6 text-base gap-2',
}

export type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
	variant?: Variant
	size?: Size
	loading?: boolean
	icon?: ReactNode
}

export function Button({
	variant = 'primary',
	size = 'md',
	loading = false,
	icon,
	className = '',
	children,
	disabled,
	type = 'button',
	...props
}: ButtonProps) {
	return (
		<button
			type={type}
			disabled={disabled || loading}
			className={`inline-flex items-center justify-center rounded-(--radius-md) font-medium transition-colors outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-bg disabled:opacity-50 disabled:pointer-events-none ${variants[variant]} ${sizes[size]} ${className}`}
			{...props}
		>
			{loading ? <Spinner size={16} /> : icon}
			{children}
		</button>
	)
}
