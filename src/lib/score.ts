/** One set as entered in the score input. */
export type SetEntry = {
	/** "6:4" style games; for a super tie-break decider: "10-7" */
	games: string
	/** tie-break points when the set reached g:g, e.g. "7-5" */
	tiebreak: string
	superTiebreak: boolean
}

export const emptySet = (): SetEntry => ({ games: '', tiebreak: '', superTiebreak: false })

/** Mask raw typing into "a:b" with each side capped at gamesPerSet + 1. */
export function maskGames(raw: string, gamesPerSet: number) {
	const cap = gamesPerSet + 1
	const digits = raw.replace(/\D/g, '').slice(0, 2)
	if (!digits) return ''
	const a = Math.min(Number(digits[0]), cap)
	if (digits.length === 1) return `${a}:`
	const b = Math.min(Number(digits[1]), cap)
	return `${a}:${b}`
}

export function parsePair(text: string): [number, number] | null {
	const m = text.match(/^(\d+)[:-](\d+)$/)
	return m ? [Number(m[1]), Number(m[2])] : null
}

/** 0 = first player won the set, 1 = second, null = incomplete/invalid. */
export function setWinner(set: SetEntry, gamesPerSet: number): 0 | 1 | null {
	if (set.superTiebreak) {
		const p = parsePair(set.games)
		if (!p) return null
		const [a, b] = p
		if (Math.max(a, b) < 10 || Math.abs(a - b) < 2) return null
		return a > b ? 0 : 1
	}
	const p = parsePair(set.games)
	if (!p) return null
	const [a, b] = p
	const g = gamesPerSet
	if (a === g && b === g) {
		const tb = parsePair(set.tiebreak)
		if (!tb || tb[0] === tb[1]) return null
		return tb[0] > tb[1] ? 0 : 1
	}
	const hi = Math.max(a, b)
	const lo = Math.min(a, b)
	const valid = (hi === g && lo <= g - 2) || (hi === g + 1 && (lo === g - 1 || lo === g))
	if (!valid) return null
	return a > b ? 0 : 1
}

export function needsTiebreak(set: SetEntry, gamesPerSet: number) {
	const p = parsePair(set.games)
	return !set.superTiebreak && !!p && p[0] === gamesPerSet && p[1] === gamesPerSet
}

/** Serialize sets to the stored score string, e.g. "6:4 7:6(7-5) 10-7". */
export function formatScore(sets: SetEntry[], gamesPerSet: number) {
	return sets
		.filter((s) => setWinner(s, gamesPerSet) !== null)
		.map((s) => {
			if (s.superTiebreak) return s.games
			const p = parsePair(s.games)
			if (p && p[0] === gamesPerSet && p[1] === gamesPerSet) {
				const tb = parsePair(s.tiebreak)
				const tbWinner = tb && tb[0] > tb[1] ? 0 : 1
				const games =
					tbWinner === 0 ? `${gamesPerSet + 1}:${gamesPerSet}` : `${gamesPerSet}:${gamesPerSet + 1}`
				return `${games}(${s.tiebreak})`
			}
			return s.games
		})
		.join(' ')
}

/** Overall winner side once someone reaches setsToWin sets. */
export function matchWinner(
	sets: SetEntry[],
	gamesPerSet: number,
	setsToWin: number,
): 0 | 1 | null {
	let a = 0
	let b = 0
	for (const s of sets) {
		const w = setWinner(s, gamesPerSet)
		if (w === null) break
		if (w === 0) a++
		else b++
		if (a === setsToWin) return 0
		if (b === setsToWin) return 1
	}
	return null
}
