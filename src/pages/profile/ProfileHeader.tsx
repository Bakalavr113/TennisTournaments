import { useQuery } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { RatingScaleHint } from '../../components/RatingScaleHint'
import { Badge, UserIcon } from '../../components/ui'
import type { Profile } from '../../lib/auth'
import { FEATURES } from '../../lib/features'
import { supabase } from '../../lib/supabase'

/** UTR-подібний рейтинг гравця (обидва розряди). */
function useRatings(userId: string) {
	return useQuery({
		queryKey: ['ratings', userId],
		queryFn: async () => {
			const { data, error } = await supabase
				.from('player_ratings')
				.select('*')
				.eq('user_id', userId)
			if (error) throw error
			return Object.fromEntries((data ?? []).map((r) => [r.discipline, r]))
		},
	})
}

/** Name, avatar and the singles/doubles level chip — shared by own and public profiles. */
export function ProfileHeader({
	profile,
	actions,
}: {
	profile: Profile
	actions?: React.ReactNode
}) {
	const { t } = useTranslation()
	const { data: ratings } = useRatings(profile.id)
	// no row yet (no rated matches) → show the documented starting point: 8 − кошик
	const fmtR = (d: 'singles' | 'doubles') => {
		const r = ratings?.[d]
		if (r) return `${r.rating.toFixed(2)}${r.provisional ? '*' : ''}`
		const level = d === 'singles' ? profile.level_singles : profile.level_doubles
		return level ? `${(8 - level).toFixed(2)}*` : null
	}
	return (
		<div className="flex flex-wrap items-center gap-x-4 gap-y-3">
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
			<div className="flex min-w-40 flex-1 flex-col gap-1.5">
				<h2 className="flex items-center gap-2 text-xl font-semibold">
					{profile.first_name} {profile.last_name}
					{profile.role === 'admin' && <Badge tone="accent">{t('profile.adminBadge')}</Badge>}
					{profile.is_banned && <Badge tone="danger">{t('adminU.banned')}</Badge>}
				</h2>
				<div className="flex flex-wrap items-center gap-2">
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
					{FEATURES.rating && (fmtR('singles') || fmtR('doubles')) && (
						<span className="inline-flex items-center gap-1.5">
							<Link
								to="/faq#rating"
								className="glass inline-flex w-fit items-center gap-2.5 rounded-full px-3.5 py-1.5 text-sm shadow-soft transition-colors hover:border-primary/40"
								title={`${t('rating.chip')} — ${t('rating.how')} (* — ${t('rating.provisional')})`}
							>
								<span className="text-text-muted">{t('rating.chip')}</span>
								{fmtR('singles') && (
									<span className="text-text-muted">
										{t('rating.singlesShort')} <b className="text-text">{fmtR('singles')}</b>
									</span>
								)}
								{fmtR('doubles') && (
									<span className="text-text-muted">
										{t('rating.doublesShort')} <b className="text-text">{fmtR('doubles')}</b>
									</span>
								)}
							</Link>
							<RatingScaleHint />
						</span>
					)}
				</div>
			</div>
			{actions && <div className="flex w-full justify-end sm:ml-auto sm:w-auto">{actions}</div>}
		</div>
	)
}
