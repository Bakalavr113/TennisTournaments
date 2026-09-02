/** Venues a tournament or a friendly match can be held at (stored verbatim in `location`). */
export const CLUB_LIST = [
	{ name: 'Ужгород, ТК «Спартак»', courts: 4 },
	{ name: 'Ужгород, ТК «Дренор»', courts: 3 },
	{ name: 'Ужгород, ТК «Ренесанс»', courts: 2 },
] as const

export const CLUBS = CLUB_LIST.map((c) => c.name)
export type Club = (typeof CLUB_LIST)[number]['name']

/** How many courts a venue has — drives the court picker (0 = unknown venue). */
export function courtsOf(club: string | null | undefined) {
	return CLUB_LIST.find((c) => c.name === club)?.courts ?? 0
}
