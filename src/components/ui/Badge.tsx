import type { HTMLAttributes } from 'react'

type Tone = 'neutral' | 'primary' | 'accent' | 'clay' | 'danger' | 'gold' | 'silver' | 'bronze'

const tones: Record<Tone, string> = {
	neutral: 'bg-surface-2 text-text-muted border-border',
	primary: 'bg-primary/12 text-primary border-primary/25',
	accent: 'bg-accent/20 text-text border-accent/40',
	clay: 'bg-clay/15 text-clay border-clay/35',
	danger: 'bg-danger/12 text-danger border-danger/25',
	gold: 'bg-gold/20 text-text border-gold/50',
	silver: 'bg-silver/25 text-text border-silver/60',
	bronze: 'bg-bronze/20 text-text border-bronze/50',
}

export function Badge({
	tone = 'neutral',
	className = '',
	...props
}: HTMLAttributes<HTMLSpanElement> & { tone?: Tone }) {
	return (
		<span
			className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-medium ${tones[tone]} ${className}`}
			{...props}
		/>
	)
}
