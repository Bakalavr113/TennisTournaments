import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { BackLink, Button } from '../../components/ui'
import { CreateTournamentForm } from './CreateTournamentForm'
import { MessagesTab } from './MessagesTab'

export function AdminPage() {
	const { t } = useTranslation()
	const [creating, setCreating] = useState(false)

	return (
		<section className="flex flex-col gap-6">
			<BackLink to="/more" className="lg:hidden" />
			<div className="flex flex-wrap items-center justify-between gap-3">
				<h2 className="text-xl font-semibold">{t('nav.admin')}</h2>
				{!creating && (
					<Button onClick={() => setCreating(true)}>{t('admin.createTournament')}</Button>
				)}
			</div>

			{creating && <CreateTournamentForm onDone={() => setCreating(false)} />}

			<div className="flex flex-col gap-4">
				<h3 className="text-base font-semibold">{t('adminM.tab')}</h3>
				<MessagesTab />
			</div>
		</section>
	)
}
