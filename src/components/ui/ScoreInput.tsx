import { useTranslation } from 'react-i18next'
import {
	emptySet,
	maskGames,
	matchWinner,
	needsTiebreak,
	type SetEntry,
	setWinner,
} from '../../lib/score'

export type ScoreInputProps = {
	sets: SetEntry[]
	onChange: (sets: SetEntry[]) => void
	gamesPerSet: number
	setsToWin: number
	playerA: string
	playerB: string
}

const fieldClass =
	'min-h-11 w-full rounded-(--radius-md) border border-border bg-surface px-3 text-center font-mono text-base text-text outline-none transition-colors focus:border-primary focus-visible:ring-2 focus-visible:ring-primary/30'

/** Set-by-set score entry: "6" → "6:", capped at games+1, tie-break at g:g, super tie-break decider. */
export function ScoreInput({
	sets,
	onChange,
	gamesPerSet,
	setsToWin,
	playerA,
	playerB,
}: ScoreInputProps) {
	const { t } = useTranslation()
	const winner = matchWinner(sets, gamesPerSet, setsToWin)
	// show the next set only when the previous one is complete and nobody has won yet
	const visible = sets.filter((_, i) => i === 0 || setWinner(sets[i - 1], gamesPerSet) !== null)
	const maxSets = setsToWin * 2 - 1
	const canAddSet =
		winner === null &&
		visible.length < maxSets &&
		setWinner(visible[visible.length - 1], gamesPerSet) !== null
	const shown = canAddSet && visible.length === sets.length ? [...visible, emptySet()] : visible

	const update = (index: number, patch: Partial<SetEntry>) => {
		const next = shown.map((s, i) => (i === index ? { ...s, ...patch } : s))
		onChange(next)
	}

	return (
		<div className="flex flex-col gap-3">
			<div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 text-xs text-text-muted">
				<span className="truncate text-right">{playerA}</span>
				<span>—</span>
				<span className="truncate">{playerB}</span>
			</div>
			{shown.map((set, index) => {
				const isDecider = index === maxSets - 1 && setsToWin > 1
				const tb = needsTiebreak(set, gamesPerSet)
				return (
					// biome-ignore lint/suspicious/noArrayIndexKey: sets are positional (1st, 2nd, decider) and never reorder
					<div key={`set-${index}`} className="flex flex-col gap-1.5">
						<div className="flex items-center gap-2">
							<span className="w-14 shrink-0 text-xs font-medium text-text-muted">
								{t('score.set', { n: index + 1 })}
							</span>
							<input
								inputMode="numeric"
								value={set.games}
								placeholder={set.superTiebreak ? '10-7' : `${gamesPerSet}:4`}
								onChange={(e) =>
									update(index, {
										games: set.superTiebreak
											? e.target.value.replace(/[^\d-]/g, '').slice(0, 5)
											: maskGames(e.target.value, gamesPerSet),
									})
								}
								className={fieldClass}
							/>
							{isDecider && (
								<label className="flex shrink-0 items-center gap-1.5 text-xs text-text-muted">
									<input
										type="checkbox"
										checked={set.superTiebreak}
										onChange={(e) =>
											update(index, { superTiebreak: e.target.checked, games: '', tiebreak: '' })
										}
									/>
									{t('score.superTiebreak')}
								</label>
							)}
						</div>
						{tb && (
							<div className="flex items-center gap-2 pl-16">
								<span className="text-xs text-text-muted">{t('score.tiebreak')}</span>
								<input
									inputMode="numeric"
									value={set.tiebreak}
									placeholder="7-5"
									onChange={(e) =>
										update(index, { tiebreak: e.target.value.replace(/[^\d-]/g, '').slice(0, 5) })
									}
									className={`${fieldClass} max-w-28`}
								/>
							</div>
						)}
					</div>
				)
			})}
			{winner !== null && (
				<p className="text-sm text-primary">
					{t('score.winner')}: <b>{winner === 0 ? playerA : playerB}</b>
				</p>
			)}
		</div>
	)
}
