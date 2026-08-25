import confetti from 'canvas-confetti'
import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { Card, Trophy } from '../../components/ui'
import type { NameMap } from './Bracket'

type Placed = { user_id: string; final_place: number | null }

function fireConfetti() {
	const end = Date.now() + 1800
	const frame = () => {
		confetti({ particleCount: 4, angle: 60, spread: 60, origin: { x: 0, y: 0.7 } })
		confetti({ particleCount: 4, angle: 120, spread: 60, origin: { x: 1, y: 0.7 } })
		if (Date.now() < end) requestAnimationFrame(frame)
	}
	frame()
}

/** Finished tournament: 2-1-3 trophy podium + the remaining prize places, confetti on the first 3 visits. */
export function Podium({
	tournamentId,
	players,
	names,
	prizePlaces,
	showOthers,
}: {
	tournamentId: string
	players: Placed[]
	names: NameMap
	prizePlaces: number
	/** places beyond the podium are only meaningful when a lower bracket contested them */
	showOthers: boolean
}) {
	const { t } = useTranslation()

	useEffect(() => {
		const key = `confetti:${tournamentId}`
		try {
			const seen = Number(localStorage.getItem(key) ?? '0')
			if (seen < 3) {
				localStorage.setItem(key, String(seen + 1))
				fireConfetti()
			}
		} catch {
			/* storage unavailable — no confetti, no harm */
		}
	}, [tournamentId])

	const byPlace = (place: number) =>
		players.filter((p) => p.final_place === place).map((p) => names[p.user_id]?.name ?? '—')
	const steps = [
		{ place: 2 as const, size: 64, height: 'h-24' },
		{ place: 1 as const, size: 80, height: 'h-32' },
		{ place: 3 as const, size: 56, height: 'h-20' },
	]
	const others = Array.from(new Set(players.map((p) => p.final_place)))
		.filter((p): p is number => p !== null && p > 3 && p <= prizePlaces)
		.sort((a, b) => a - b)

	return (
		<Card className="flex flex-col gap-5 p-5 md:p-6">
			<h3 className="text-sm font-semibold">{t('podium.title')}</h3>
			<div className="grid grid-cols-3 items-end gap-3">
				{steps.map((step) => {
					const who = byPlace(step.place)
					return (
						<div key={step.place} className="flex flex-col items-center gap-2">
							<Trophy kind={step.place} size={step.size} className="drop-shadow-md" />
							<div className="flex flex-col items-center text-center">
								{who.length === 0 ? (
									<span className="text-sm text-text-muted">—</span>
								) : (
									who.map((name) => (
										<span key={name} className="text-sm font-semibold leading-tight">
											{name}
										</span>
									))
								)}
							</div>
							<div
								className={`${step.height} flex w-full items-start justify-center rounded-t-(--radius-md) border border-b-0 border-border bg-linear-to-b from-surface-2 to-transparent pt-2 text-lg font-bold text-text-muted`}
							>
								{step.place}
							</div>
						</div>
					)
				})}
			</div>
			{showOthers && others.length > 0 && (
				<div className="flex flex-col gap-2 border-t border-border pt-4">
					{others.map((place) => (
						<div key={place} className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-sm">
							<span className="w-20 shrink-0 font-semibold">
								{t('bracket.place', { n: place })}
							</span>
							<span className="text-text-muted">{byPlace(place).join(', ')}</span>
						</div>
					))}
				</div>
			)}
		</Card>
	)
}
