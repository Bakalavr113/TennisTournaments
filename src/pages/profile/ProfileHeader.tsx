import { useTranslation } from 'react-i18next'
import { Badge, UserIcon } from '../../components/ui'
import type { Profile } from '../../lib/auth'

/** Name, avatar and the singles/doubles level chip — shared by own and public profiles. */
export function ProfileHeader({
	profile,
	actions,
}: {
	profile: Profile
	actions?: React.ReactNode
}) {
	const { t } = useTranslation()
	return (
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
					{profile.is_banned && <Badge tone="danger">{t('adminU.banned')}</Badge>}
				</h2>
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
			{actions}
		</div>
	)
}
