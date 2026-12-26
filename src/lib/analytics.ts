/** Profile analytics computed client-side from the player's finished matches (any date range). */

export type MatchRecord = {
	match_id: string
	created_at: string
	score: string | null
	won: boolean
	opponent_id: string | null
	opponent_first_name: string | null
	opponent_last_name: string | null
	opponent_level: number | null
	tournament_id: string | null
	tournament_title: string | null
	discipline: 'singles' | 'doubles' | null
}

export type RangeKey = 'month' | '3m' | '6m' | 'year' | 'all' | 'custom'

export type DateRange = { from: Date | null; to: Date | null }

/** Range start for a preset, counted back from `now` (end of day today). */
export function rangeFor(key: RangeKey, now = new Date(), custom?: DateRange): DateRange {
	const to = new Date(now)
	to.setHours(23, 59, 59, 999)
	const from = new Date(to)
	from.setHours(0, 0, 0, 0)
	switch (key) {
		case 'month':
			from.setMonth(from.getMonth() - 1)
			return { from, to }
		case '3m':
			from.setMonth(from.getMonth() - 3)
			return { from, to }
		case '6m':
			from.setMonth(from.getMonth() - 6)
			return { from, to }
		case 'year':
			from.setFullYear(from.getFullYear() - 1)
			return { from, to }
		case 'all':
			return { from: null, to: null }
		case 'custom':
			return custom ?? { from: null, to: null }
	}
}

export function inRange(iso: string, range: DateRange): boolean {
	const t = new Date(iso).getTime()
	if (range.from && t < range.from.getTime()) return false
	if (range.to && t > range.to.getTime()) return false
	return true
}

export type ParsedSet = { me: number; opp: number; tiebreak: boolean; superTiebreak: boolean }

/**
 * Sets of a score string from the player's perspective. Scores are stored side1:side2, as typed,
 * and a match record does not say which side the player was. The score itself does: whoever won the
 * match won more sets, so the numbers are flipped when that contradicts `won`. Tie-break detail
 * «(7-4)» is dropped.
 */
export function parseSets(score: string | null, won: boolean): ParsedSet[] {
	if (!score) return []
	const sets = score
		.trim()
		.split(/\s+/)
		.map((raw) => {
			const clean = raw.replace(/\(.*?\)/g, '')
			const superTiebreak = !clean.includes(':')
			const [a, b] = clean.split(superTiebreak ? '-' : ':').map((n) => Number.parseInt(n, 10))
			const tiebreak = !superTiebreak && Math.max(a, b) === 7 && Math.min(a, b) === 6
			return { a, b, tiebreak, superTiebreak }
		})
		.filter(({ a, b }) => Number.isFinite(a) && Number.isFinite(b))
	const side1Won = sets.reduce((lead, { a, b }) => lead + Math.sign(a - b), 0) >= 0
	return sets.map(({ a, b, ...kind }) =>
		side1Won === won ? { me: a, opp: b, ...kind } : { me: b, opp: a, ...kind },
	)
}

export type Summary = {
	matches: number
	wins: number
	losses: number
	winRate: number
	tournaments: number
	setsWon: number
	setsLost: number
	setRate: number
	gamesWon: number
	gamesLost: number
	gameRate: number
	tiebreaksWon: number
	tiebreaksLost: number
	decidersWon: number
	decidersLost: number
	comebacks: number
	straightSetWins: number
	currentStreak: number // >0 wins in a row, <0 losses in a row
	bestWinStreak: number
	singles: { wins: number; losses: number }
	doubles: { wins: number; losses: number }
}

const pct = (a: number, b: number) => (a + b > 0 ? Math.round((a / (a + b)) * 100) : 0)

export function summarize(matches: MatchRecord[]): Summary {
	const sorted = [...matches].sort((a, b) => a.created_at.localeCompare(b.created_at))
	const s: Summary = {
		matches: sorted.length,
		wins: 0,
		losses: 0,
		winRate: 0,
		tournaments: new Set(sorted.map((m) => m.tournament_id)).size,
		setsWon: 0,
		setsLost: 0,
		setRate: 0,
		gamesWon: 0,
		gamesLost: 0,
		gameRate: 0,
		tiebreaksWon: 0,
		tiebreaksLost: 0,
		decidersWon: 0,
		decidersLost: 0,
		comebacks: 0,
		straightSetWins: 0,
		currentStreak: 0,
		bestWinStreak: 0,
		singles: { wins: 0, losses: 0 },
		doubles: { wins: 0, losses: 0 },
	}
	let run = 0
	for (const m of sorted) {
		if (m.won) s.wins++
		else s.losses++
		const disc = m.discipline === 'doubles' ? s.doubles : s.singles
		if (m.won) disc.wins++
		else disc.losses++

		const sets = parseSets(m.score, m.won)
		let lostFirst = false
		sets.forEach((set, i) => {
			const wonSet = set.me > set.opp
			if (set.superTiebreak) {
				// a super tie-break counts as a set, not as games
				if (wonSet) s.setsWon++
				else s.setsLost++
			} else {
				if (wonSet) s.setsWon++
				else s.setsLost++
				s.gamesWon += set.me
				s.gamesLost += set.opp
				if (set.tiebreak) {
					if (wonSet) s.tiebreaksWon++
					else s.tiebreaksLost++
				}
			}
			if (i === 0 && !wonSet) lostFirst = true
		})
		if (sets.length >= 3 || sets.some((x) => x.superTiebreak)) {
			if (m.won) s.decidersWon++
			else s.decidersLost++
		}
		if (m.won && lostFirst) s.comebacks++
		if (m.won && sets.length > 0 && !lostFirst && sets.every((x) => x.me > x.opp))
			s.straightSetWins++

		// streaks
		if (m.won) {
			run = run > 0 ? run + 1 : 1
			s.bestWinStreak = Math.max(s.bestWinStreak, run)
		} else run = run < 0 ? run - 1 : -1
	}
	s.currentStreak = run
	s.winRate = pct(s.wins, s.losses)
	s.setRate = pct(s.setsWon, s.setsLost)
	s.gameRate = pct(s.gamesWon, s.gamesLost)
	return s
}

export type Rival = {
	opponent_id: string
	name: string
	wins: number
	losses: number
	level: number | null
}

/** Most frequent opponents with the head-to-head balance, most matches first. */
export function rivals(matches: MatchRecord[], limit = 5): Rival[] {
	const map = new Map<string, Rival>()
	for (const m of matches) {
		if (!m.opponent_id) continue
		const r = map.get(m.opponent_id) ?? {
			opponent_id: m.opponent_id,
			name: `${m.opponent_first_name ?? ''} ${m.opponent_last_name ?? ''}`.trim() || '—',
			wins: 0,
			losses: 0,
			level: m.opponent_level,
		}
		if (m.won) r.wins++
		else r.losses++
		map.set(m.opponent_id, r)
	}
	return [...map.values()]
		.sort((a, b) => b.wins + b.losses - (a.wins + a.losses) || b.wins - a.wins)
		.slice(0, limit)
}

export function byLevel(matches: MatchRecord[]) {
	return [1, 2, 3, 4, 5, 6, 7].map((level) => ({
		name: String(level),
		wins: matches.filter((m) => m.opponent_level === level && m.won).length,
		losses: matches.filter((m) => m.opponent_level === level && !m.won).length,
	}))
}

/** Wins/losses per calendar month (chronological), months without matches included in between. */
export function byMonth(matches: MatchRecord[], labels: string[]) {
	if (matches.length === 0) return []
	const keys = new Map<string, { wins: number; losses: number }>()
	for (const m of matches) {
		const d = new Date(m.created_at)
		const k = `${d.getFullYear()}-${String(d.getMonth()).padStart(2, '0')}`
		const row = keys.get(k) ?? { wins: 0, losses: 0 }
		if (m.won) row.wins++
		else row.losses++
		keys.set(k, row)
	}
	const sortedKeys = [...keys.keys()].sort()
	const [fy, fm] = sortedKeys[0].split('-').map(Number)
	const [ly, lm] = sortedKeys[sortedKeys.length - 1].split('-').map(Number)
	const out: { name: string; wins: number; losses: number }[] = []
	for (let y = fy, mo = fm; y < ly || (y === ly && mo <= lm); mo++) {
		if (mo > 11) {
			mo = 0
			y++
		}
		const row = keys.get(`${y}-${String(mo).padStart(2, '0')}`) ?? { wins: 0, losses: 0 }
		out.push({ name: `${labels[mo]} ${String(y).slice(2)}`, ...row })
	}
	return out
}
