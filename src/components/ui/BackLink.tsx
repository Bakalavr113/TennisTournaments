import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router'

/** «← Назад» for sub-screens; goes back in history, or to `to` when the app was opened here directly. */
export function BackLink({ to = '/more', className = '' }: { to?: string; className?: string }) {
	const { t } = useTranslation()
	const navigate = useNavigate()
	return (
		<button
			type="button"
			onClick={() => (window.history.length > 1 ? navigate(-1) : navigate(to))}
			className={`-ml-1 flex w-fit items-center gap-1 rounded-(--radius-sm) px-1 py-0.5 text-sm text-text-muted transition-colors hover:text-text ${className}`}
		>
			← {t('common.back')}
		</button>
	)
}
