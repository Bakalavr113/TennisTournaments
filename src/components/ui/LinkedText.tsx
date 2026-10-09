import { Fragment } from 'react'

/**
 * Ukrainian phone numbers the way organisers type them: «050 111 22 33», «+380 (95) 222 33 44»,
 * «0953334455». The leading `+38` / `38` is optional; groups may be split by spaces, dashes or
 * brackets.
 */
const PHONE =
	/(?:(?:\+?38[\s-]?)?\(?0\d{2}\)?|\+?380[\s-]?\(?\d{2}\)?)[\s-]?\d{3}[\s-]?\d{2}[\s-]?\d{2}(?!\d)/g

/** «050 111 22 33» → «+380501112233», the form a tel: link needs */
export function phoneHref(raw: string) {
	const digits = raw.replace(/\D/g, '')
	const national = digits.slice(-9)
	return `tel:+380${national}`
}

/** Plain text (description, rules) with every phone number in it turned into a tap-to-call link. */
export function LinkedText({ text }: { text: string }) {
	const parts: (string | { phone: string })[] = []
	let last = 0
	for (const match of text.matchAll(PHONE)) {
		const at = match.index ?? 0
		if (at > last) parts.push(text.slice(last, at))
		parts.push({ phone: match[0] })
		last = at + match[0].length
	}
	if (last < text.length) parts.push(text.slice(last))
	return (
		<>
			{parts.map((part, i) =>
				typeof part === 'string' ? (
					// biome-ignore lint/suspicious/noArrayIndexKey: the split is stable for a given text
					<Fragment key={i}>{part}</Fragment>
				) : (
					<a
						// biome-ignore lint/suspicious/noArrayIndexKey: the split is stable for a given text
						key={i}
						href={phoneHref(part.phone)}
						className="whitespace-nowrap text-primary underline-offset-2 hover:underline"
					>
						{part.phone}
					</a>
				),
			)}
		</>
	)
}
