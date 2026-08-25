export type TrophyKind = 1 | 2 | 3 | 'prize'

const src: Record<TrophyKind, string> = {
	1: '/trophy-1.webp',
	2: '/trophy-2.webp',
	3: '/trophy-3.webp',
	prize: '/trophy-prize.webp',
}

/** Which trophy a finishing place earns; null when the place is outside the prize places. */
export function trophyKind(place: number | null, prizePlaces: number): TrophyKind | null {
	if (place === 1 || place === 2 || place === 3) return place
	return place && place <= prizePlaces ? 'prize' : null
}

/** Illustrated cup for a place (1/2/3) or a generic prize cup. Decorative — pair with text. */
export function Trophy({
	kind,
	size = 32,
	className = '',
}: {
	kind: TrophyKind
	size?: number
	className?: string
}) {
	return (
		<img
			src={src[kind]}
			alt=""
			aria-hidden
			width={size}
			height={size}
			className={`inline-block shrink-0 object-contain select-none ${className}`}
			draggable={false}
		/>
	)
}

/** History-row marker: the place's trophy, or a muted dot when nothing was won. */
export function PlaceMark({
	place,
	prizePlaces,
	size = 24,
}: {
	place: number | null
	prizePlaces: number
	size?: number
}) {
	const kind = trophyKind(place, prizePlaces)
	return (
		<span className="flex w-6 shrink-0 items-center justify-center text-text-muted" aria-hidden>
			{kind ? <Trophy kind={kind} size={size} /> : '·'}
		</span>
	)
}
