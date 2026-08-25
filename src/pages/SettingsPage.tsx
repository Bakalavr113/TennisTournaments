import { useTranslation } from 'react-i18next'
import { BackLink } from '../components/ui'
import { useAuth } from '../lib/auth'
import { SettingsTab } from './profile/SettingsTab'

export function SettingsPage() {
	const { t } = useTranslation()
	const { profile } = useAuth()
	if (!profile) return null
	return (
		<section className="mx-auto flex w-full max-w-2xl flex-col gap-5">
			<BackLink to="/more" className="lg:hidden" />
			<h2 className="text-xl font-semibold">{t('nav.settings')}</h2>
			<SettingsTab profile={profile} />
		</section>
	)
}
