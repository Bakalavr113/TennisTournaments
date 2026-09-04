import { useTranslation } from 'react-i18next'
import { Tooltip } from './ui'

/** Рейтинг → кошик старої закарпатської шкали (7 — початківці, 1 — профі). */
export const BUCKET_OF_RATING = [
	{ rating: '7.0', bucket: 1 },
	{ rating: '6.0', bucket: 2 },
	{ rating: '5.0', bucket: 3 },
	{ rating: '4.0', bucket: 4 },
	{ rating: '3.0', bucket: 5 },
	{ rating: '2.0', bucket: 6 },
	{ rating: '1.0', bucket: 7 },
] as const

/** Кошик за рейтингом: кошик ≈ 8 − рейтинг, у межах 1…7. */
export const bucketOf = (rating: number) => Math.min(7, Math.max(1, Math.round(8 - rating)))

/**
 * ⓘ біля рейтингу: пояснює шкалу і показує відповідність старим кошикам,
 * якими в Закарпатті користувалися до рейтингу.
 */
export function RatingScaleHint() {
	const { t } = useTranslation()
	return (
		<Tooltip
			wide
			placement="bottom"
			align="end"
			text={t('rating.scaleAria')}
			content={
				<span className="flex flex-col gap-2">
					<span className="font-medium text-text">{t('rating.scaleTitle')}</span>
					<span className="text-text-muted">{t('rating.scaleIntro')}</span>
					<span className="grid grid-cols-2 gap-x-3 gap-y-0.5 tabular-nums">
						{BUCKET_OF_RATING.map((row) => (
							<span key={row.bucket} className="flex items-baseline justify-between gap-2">
								<span className="font-mono">{row.rating}</span>
								<span className="text-text-muted">
									{t('rating.bucketN', { n: row.bucket })}
									{row.bucket === 1 && ` · ${t('rating.bucketPro')}`}
									{row.bucket === 7 && ` · ${t('rating.bucketBeginner')}`}
								</span>
							</span>
						))}
					</span>
					<span className="text-text-muted">{t('rating.scaleNote')}</span>
				</span>
			}
		/>
	)
}
