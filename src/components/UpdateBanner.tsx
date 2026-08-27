import { useRegisterSW } from 'virtual:pwa-register/react'
import { useTranslation } from 'react-i18next'
import { Button } from './ui'

/** «Доступна нова версія» — shown when a new service worker is waiting; reloads on demand. */
export function UpdateBanner() {
	const { t } = useTranslation()
	const {
		needRefresh: [needRefresh, setNeedRefresh],
		updateServiceWorker,
	} = useRegisterSW({
		onRegisteredSW(_url, registration) {
			// look for a new build every 15 minutes while the tab stays open
			if (registration) setInterval(() => registration.update(), 15 * 60 * 1000)
		},
	})
	if (!needRefresh) return null
	return (
		<div
			role="status"
			className="fixed inset-x-3 bottom-[calc(var(--bottom-nav,0px)+0.75rem)] z-50 mx-auto flex max-w-md items-center gap-3 rounded-(--radius-lg) border border-border bg-surface p-3 shadow-soft lg:inset-x-auto lg:right-4 lg:bottom-4"
		>
			<div className="min-w-0 flex-1">
				<p className="text-sm font-semibold">{t('pwa.updateTitle')}</p>
				<p className="text-xs text-text-muted">{t('pwa.updateHint')}</p>
			</div>
			<Button size="sm" variant="ghost" onClick={() => setNeedRefresh(false)}>
				{t('pwa.later')}
			</Button>
			<Button size="sm" onClick={() => updateServiceWorker(true)}>
				{t('pwa.update')}
			</Button>
		</div>
	)
}
