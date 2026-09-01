import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { BackLink, SettingsIcon } from '../../components/ui'
import { useAuth } from '../../lib/auth'
import { FriendlyMatchesCard } from '../friendly/FriendlyPage'
import { ProfileHeader } from './ProfileHeader'
import { RatingChartCard } from './RatingChartCard'
import { StatsTab } from './StatsTab'
import { TrainingsCard } from './TrainingsCard'

export function MyProfilePage() {
	const { t } = useTranslation()
	const { profile } = useAuth()

	if (!profile) return null

	return (
		<section className="flex flex-col gap-5">
			<BackLink to="/more" className="lg:hidden" />
			<ProfileHeader
				profile={profile}
				actions={
					// settings shortcut (main entry lives in the sidebar; needed on mobile)
					<Link
						to="/settings"
						title={t('nav.settings')}
						className="rounded-(--radius-md) p-2.5 text-text-muted transition-colors hover:bg-surface-2 hover:text-text lg:hidden"
					>
						<SettingsIcon size={20} />
					</Link>
				}
			/>
			<FriendlyMatchesCard />
			<TrainingsCard />
			<RatingChartCard userId={profile.id} />
			<StatsTab profile={profile} basePath="/me" />
		</section>
	)
}
