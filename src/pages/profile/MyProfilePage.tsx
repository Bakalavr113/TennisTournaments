import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { Badge, SettingsIcon, UserIcon } from '../../components/ui'
import { useAuth } from '../../lib/auth'
import { StatsTab } from './StatsTab'

export function MyProfilePage() {
	const { t } = useTranslation()
	const { profile } = useAuth()

	if (!profile) return null

	return (
		<section className="flex flex-col gap-5">
			{/* header */}
			<div className="flex items-center gap-4">
				{profile.avatar_url ? (
					<img
						src={profile.avatar_url}
						alt=""
						className="size-16 shrink-0 rounded-full object-cover"
					/>
				) : (
					<span className="flex size-16 shrink-0 items-center justify-center rounded-full bg-surface-2 text-text-muted">
						<UserIcon size={30} />
					</span>
				)}
				<div className="flex flex-1 flex-col gap-1.5">
					<h2 className="flex items-center gap-2 text-xl font-semibold">
						{profile.first_name} {profile.last_name}
						{profile.role === 'admin' && <Badge tone="accent">{t('profile.adminBadge')}</Badge>}
					</h2>
					{/* level: singles | doubles */}
					<div className="glass inline-flex w-fit items-center gap-2.5 rounded-full px-3.5 py-1.5 text-sm shadow-soft">
						<span className="text-text-muted">
							{t('settings.singles')} <b className="text-text">{profile.level_singles ?? '—'}</b>
						</span>
						<span aria-hidden className="text-border">
							/
						</span>
						<span className="text-text-muted">
							{t('settings.doubles')} <b className="text-text">{profile.level_doubles ?? '—'}</b>
						</span>
					</div>
				</div>
				{/* settings shortcut (main entry lives in the sidebar; needed on mobile) */}
				<Link
					to="/settings"
					title={t('nav.settings')}
					className="rounded-(--radius-md) p-2.5 text-text-muted transition-colors hover:bg-surface-2 hover:text-text lg:hidden"
				>
					<SettingsIcon size={20} />
				</Link>
			</div>

			<StatsTab profile={profile} />
		</section>
	)
}
