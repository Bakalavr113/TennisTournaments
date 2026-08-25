import type { ReactNode } from 'react'

/** Clay court + bracket illustration (public/empty-state.webp). */
function CourtIllustration({ size = 220 }: { size?: number }) {
	return (
		<img
			src="/empty-state.webp"
			alt=""
			aria-hidden
			width={size}
			height={Math.round((size * 800) / 750)}
			className="h-auto select-none"
			style={{ width: size, maxWidth: '70vw' }}
			draggable={false}
		/>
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
			{illustration ?? <CourtIllustration />}
			<div className="flex flex-col gap-1.5">
				<h3 className="text-2xl font-semibold text-text">{title}</h3>
				{description && <p className="max-w-md text-base text-text-muted">{description}</p>}
			</div>
			{action}
		</div>
	)
}
