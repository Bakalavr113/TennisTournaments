import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router'
import { Button, EmptyState } from '../components/ui'

/** Unknown URL — bracket board with a fallen card. Rendered inside AppLayout so the nav stays. */
export function NotFoundPage() {
	const { t } = useTranslation()
	const navigate = useNavigate()
	return (
		<EmptyState
			illustration={
				<img
					src="/not-found.webp"
					alt=""
					aria-hidden
					width={240}
					height={250}
					className="h-auto select-none"
					style={{ width: 240, maxWidth: '70vw' }}
					draggable={false}
				/>
			}
			title={t('notFound.title')}
			description={t('notFound.description')}
			action={<Button onClick={() => navigate('/')}>{t('notFound.home')}</Button>}
		/>
	)
}
