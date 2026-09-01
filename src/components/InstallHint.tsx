import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Button } from './ui'

const KEY = 'install-hint'

type InstallPrompt = Event & {
	prompt: () => Promise<void>
	userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

const dismissed = () => {
	try {
		return localStorage.getItem(KEY) === '1'
	} catch {
		return false // private mode — just show it
	}
}

/**
 * Install prompt, two paths:
 * • Chromium (Android/desktop) fires `beforeinstallprompt` → real native dialog on tap;
 * • iOS Safari has no such API at all, so we can only show the Share → «На екран Домівка» steps.
 */
export function InstallHint() {
	const { t } = useTranslation()
	const [prompt, setPrompt] = useState<InstallPrompt | null>(null)
	const [iosHint, setIosHint] = useState(false)

	useEffect(() => {
		const standalone =
			window.matchMedia('(display-mode: standalone)').matches ||
			(navigator as { standalone?: boolean }).standalone === true
		if (standalone || dismissed()) return

		const onPrompt = (e: Event) => {
			e.preventDefault()
			setPrompt(e as InstallPrompt)
		}
		window.addEventListener('beforeinstallprompt', onPrompt)

		const ua = navigator.userAgent
		const isIos = /iPad|iPhone|iPod/.test(ua) && !('MSStream' in window)
		if (isIos) setIosHint(true)

		return () => window.removeEventListener('beforeinstallprompt', onPrompt)
	}, [])

	if (!prompt && !iosHint) return null
	const close = () => {
		try {
			localStorage.setItem(KEY, '1')
		} catch {
			/* ignore */
		}
		setPrompt(null)
		setIosHint(false)
	}
	const install = async () => {
		if (!prompt) return
		await prompt.prompt()
		await prompt.userChoice
		close()
	}

	return (
		<div className="glass-strong fixed inset-x-3 bottom-20 z-[80] flex items-center gap-3 rounded-(--radius-lg) p-3 shadow-soft lg:bottom-3 lg:left-auto lg:w-80">
			<div className="flex min-w-0 flex-col">
				<span className="text-sm font-medium">{t('pwa.iosTitle')}</span>
				<span className="text-xs text-text-muted">
					{prompt ? t('pwa.nativeHint') : t('pwa.iosHint')}
				</span>
			</div>
			<span className="ml-auto flex shrink-0 gap-1">
				{prompt && (
					<Button size="sm" onClick={install}>
						{t('pwa.install')}
					</Button>
				)}
				<Button size="sm" variant="ghost" onClick={close}>
					{t('pwa.dismiss')}
				</Button>
			</span>
		</div>
	)
}
