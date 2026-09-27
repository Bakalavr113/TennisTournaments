import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { useLocation } from 'react-router'
import { BackLink } from '../components/ui'
import { FEATURES } from '../lib/features'

/** Розділи довідки: питання групуються за темою, щоб їх було легше шукати. */
const ALL_SECTIONS = [
	{ key: 'tournaments', items: ['register', 'level', 'contact', 'prizes'] },
	{
		key: 'rating',
		items: ['ratingWhat', 'ratingBase', 'ratingWhich', 'ratingWhy', 'ratingAdmin'],
	},
	{ key: 'friendly', items: ['friendlyHow', 'friendlyScore'] },
	{ key: 'account', items: ['account'] },
] as const

// a section about something the club has switched off only raises questions
const SECTIONS = ALL_SECTIONS.filter(
	(s) => (s.key !== 'rating' || FEATURES.rating) && (s.key !== 'friendly' || FEATURES.friendly),
)

/** Відповідь може бути абзацем або списком: рядки, що починаються з «• », стають пунктами. */
function Answer({ lines }: { lines: string[] }) {
	const blocks: { type: 'p' | 'ul'; items: string[] }[] = []
	for (const line of lines) {
		const isBullet = line.startsWith('• ')
		const last = blocks.at(-1)
		if (isBullet && last?.type === 'ul') last.items.push(line.slice(2))
		else blocks.push({ type: isBullet ? 'ul' : 'p', items: [isBullet ? line.slice(2) : line] })
	}
	return (
		<div className="flex flex-col gap-2 px-5 text-sm text-text-muted">
			{blocks.map((block) =>
				block.type === 'p' ? (
					block.items.map((text) => <p key={text}>{text}</p>)
				) : (
					<ul key={block.items[0]} className="flex flex-col gap-1 pl-4">
						{block.items.map((text) => (
							<li key={text} className="list-disc">
								{text}
							</li>
						))}
					</ul>
				),
			)}
		</div>
	)
}

export function FaqPage() {
	const { t } = useTranslation()
	const { hash } = useLocation()

	// перехід на /faq#rating має відкрити саме той розділ
	useEffect(() => {
		if (!hash) return
		document.getElementById(hash.slice(1))?.scrollIntoView({ block: 'start', behavior: 'smooth' })
	}, [hash])

	return (
		<section className="mx-auto flex w-full max-w-2xl flex-col gap-6">
			<BackLink to="/more" className="lg:hidden" />
			<h2 className="text-xl font-semibold">{t('faq.title')}</h2>
			{SECTIONS.map((section) => (
				<div key={section.key} id={section.key} className="flex scroll-mt-4 flex-col gap-3">
					<h3 className="text-[11px] font-semibold uppercase tracking-wider text-text-muted">
						{t(`faq.section.${section.key}`)}
					</h3>
					{section.items.map((key) => {
						const answer = t(`faq.${key}.a`, { returnObjects: true }) as string | string[]
						return (
							<details
								key={key}
								className="glass group rounded-(--radius-lg) shadow-soft open:pb-4"
							>
								<summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 px-5 py-3 text-sm font-medium text-text [&::-webkit-details-marker]:hidden">
									{t(`faq.${key}.q`)}
									<span
										aria-hidden
										className="shrink-0 text-text-muted transition-transform group-open:rotate-45"
									>
										+
									</span>
								</summary>
								<Answer lines={Array.isArray(answer) ? answer : [answer]} />
							</details>
						)
					})}
				</div>
			))}
		</section>
	)
}
