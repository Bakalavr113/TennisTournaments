/** Venues a tournament can be held at (stored verbatim in `tournaments.location`). */
export const CLUBS = [
	'Ужгород, ТК «Спартак»',
	'Ужгород, ТК «Дренор»',
	'Ужгород, ТК «Ренесанс»',
] as const
export type Club = (typeof CLUBS)[number]
