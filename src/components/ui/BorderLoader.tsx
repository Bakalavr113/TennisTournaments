import type { ReactNode } from 'react'

/**
 * Card wrapper that runs a light sweep along its border while `loading`.
 * Used for optimistic-feeling actions (join / invite) where the row stays in place.
 */
export function BorderLoader({
	loading,
	className = '',
	children,
}: {
	loading: boolean
	className?: string
	children: ReactNode
}) {
	return (
		<div className={`relative rounded-(--radius-lg) ${className}`}>
			{loading && (
				<span
					aria-hidden
					className="pointer-events-none absolute -inset-px rounded-(--radius-lg) [background:conic-gradient(from_var(--sweep),transparent_0deg,var(--color-primary)_60deg,transparent_120deg)] [mask:linear-gradient(#000_0_0)_content-box,linear-gradient(#000_0_0)] [mask-composite:exclude] p-px motion-safe:animate-[border-sweep_1.1s_linear_infinite]"
				/>
			)}
			{children}
		</div>
	)
}
