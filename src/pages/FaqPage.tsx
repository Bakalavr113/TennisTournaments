import { useTranslation } from 'react-i18next'
import { BackLink } from '../components/ui'

const FAQ_KEYS = ['register', 'level', 'contact', 'prizes', 'account'] as const

export function FaqPage() {
	const { t } = useTranslation()
	return (
		<section className="mx-auto flex w-full max-w-2xl flex-col gap-5">
			<BackLink to="/more" className="lg:hidden" />
			<h2 className="text-xl font-semibold">{t('faq.title')}</h2>
			<div className="flex flex-col gap-3">
				{FAQ_KEYS.map((key) => (
					<details key={key} className="glass group rounded-(--radius-lg) shadow-soft open:pb-4">
						<summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 px-5 py-3 text-sm font-medium text-text [&::-webkit-details-marker]:hidden">
							{t(`faq.${key}.q`)}
							<span
								aria-hidden
								className="text-text-muted transition-transform group-open:rotate-45"
							>
								+
							</span>
						</summary>
						<p className="px-5 text-sm text-text-muted">{t(`faq.${key}.a`)}</p>
					</details>
				))}
			</div>
		</section>
	)
}
