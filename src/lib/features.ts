/**
 * Parts of the app the club is not using yet. Hidden, not removed: the pages, the RPCs and the
 * data behind them all stay, so turning one back on is this one line and nothing else.
 *
 * `rating` — the calculated R number, its chart and the sorting by it.
 * `friendly` — the «виклик 1 на 1» board: challenges, open events and joining them.
 */
export const FEATURES = {
	rating: false,
	friendly: false,
} as const
