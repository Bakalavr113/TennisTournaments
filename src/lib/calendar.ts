type CalendarEvent = {
	title: string
	start: Date
	/** defaults to start + 3h */
	end?: Date
	location?: string | null
	description?: string | null
	url?: string
}

function pad(n: number) {
	return String(n).padStart(2, '0')
}

function toUtcStamp(d: Date) {
	return `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}00Z`
}

function endOf(e: CalendarEvent) {
	return e.end ?? new Date(e.start.getTime() + 3 * 60 * 60 * 1000)
}

export function googleCalendarUrl(e: CalendarEvent) {
	const params = new URLSearchParams({
		action: 'TEMPLATE',
		text: e.title,
		dates: `${toUtcStamp(e.start)}/${toUtcStamp(endOf(e))}`,
	})
	if (e.location) params.set('location', e.location)
	const details = [e.description, e.url].filter(Boolean).join('\n\n')
	if (details) params.set('details', details)
	return `https://calendar.google.com/calendar/render?${params.toString()}`
}

function escapeIcs(text: string) {
	return text
		.replace(/\\/g, '\\\\')
		.replace(/\n/g, '\\n')
		.replace(/[,;]/g, (c) => `\\${c}`)
}

export function downloadIcs(e: CalendarEvent, filename = 'tournament.ics') {
	const lines = [
		'BEGIN:VCALENDAR',
		'VERSION:2.0',
		'PRODID:-//Transcarpatia Tennis//UK',
		'BEGIN:VEVENT',
		`UID:${crypto.randomUUID()}@transcarpatia-tennis`,
		`DTSTAMP:${toUtcStamp(new Date())}`,
		`DTSTART:${toUtcStamp(e.start)}`,
		`DTEND:${toUtcStamp(endOf(e))}`,
		`SUMMARY:${escapeIcs(e.title)}`,
		e.location ? `LOCATION:${escapeIcs(e.location)}` : '',
		e.description || e.url
			? `DESCRIPTION:${escapeIcs([e.description, e.url].filter(Boolean).join('\n\n'))}`
			: '',
		e.url ? `URL:${e.url}` : '',
		'END:VEVENT',
		'END:VCALENDAR',
	].filter(Boolean)
	const blob = new Blob([lines.join('\r\n')], { type: 'text/calendar;charset=utf-8' })
	const href = URL.createObjectURL(blob)
	const a = document.createElement('a')
	a.href = href
	a.download = filename
	a.click()
	URL.revokeObjectURL(href)
}
