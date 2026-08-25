import type { ReactNode } from 'react'

/** Tennis racket + ball illustration, token-colored so it adapts to dark/light. */
function RacketIllustration({ size = 140 }: { size?: number }) {
	return (
		<svg width={size} height={size} viewBox="0 0 160 160" fill="none" aria-hidden>
			{/* soft background circle */}
			<circle cx="80" cy="80" r="72" fill="var(--color-surface-2)" />
			{/* racket head */}
			<g transform="rotate(-38 72 62)">
				<ellipse
					cx="72"
					cy="62"
					rx="30"
					ry="38"
					stroke="var(--color-text-muted)"
					strokeWidth="5"
					fill="var(--color-surface)"
				/>
				{/* strings */}
				<g stroke="var(--color-border)" strokeWidth="2">
					<path d="M72 26v72M60 29.5v65M84 29.5v65M50 38v48M94 38v48" />
					<path d="M43 48h58M40 62h64M43 76h58M49 88h46M49 36h46" />
				</g>
				{/* throat + handle */}
				<path
					d="M64 98 L72 112 L80 98"
					stroke="var(--color-text-muted)"
					strokeWidth="5"
					fill="none"
					strokeLinejoin="round"
				/>
				<rect x="67" y="110" width="10" height="34" rx="4" fill="var(--color-text-muted)" />
			</g>
			{/* tennis ball */}
			<circle cx="118" cy="104" r="14" fill="var(--color-accent)" />
			<path
				d="M108 94.5c5 4.2 5 14.8 0 19M128 94.5c-5 4.2-5 14.8 0 19"
				stroke="var(--color-surface)"
				strokeWidth="2.5"
				fill="none"
				strokeLinecap="round"
			/>
			{/* motion lines */}
			<path
				d="M96 122c-3 3-7 5-11 6M100 131c-2 2-4 3-7 4"
				stroke="var(--color-border)"
				strokeWidth="2.5"
				strokeLinecap="round"
			/>
		</svg>
	)
}

export type EmptyStateProps = {
	title: string
	description?: string
	action?: ReactNode
	illustration?: ReactNode
}

export function EmptyState({ title, description, action, illustration }: EmptyStateProps) {
	return (
		<div className="flex min-h-[65dvh] flex-col items-center justify-center gap-5 px-6 text-center">
			{illustration ?? <RacketIllustration />}
			<div className="flex flex-col gap-1.5">
				<h3 className="text-2xl font-semibold text-text">{title}</h3>
				{description && <p className="max-w-md text-base text-text-muted">{description}</p>}
			</div>
			{action}
		</div>
	)
}
