import { useTranslation } from 'react-i18next'
import { Link, useNavigate } from 'react-router'
import {
	ArchiveIcon,
	Card,
	HelpIcon,
	LogoutIcon,
	MailIcon,
	SettingsIcon,
	UserIcon,
} from '../components/ui'
import { useAuth } from '../lib/auth'

type Row = {
	to: string
	label: string
	icon: React.ComponentType<{ size?: number; className?: string }>
}

function RowLink({ to, label, icon: Icon }: Row) {
	return (
		<Link
			to={to}
			className="flex items-center gap-3 px-4 py-3.5 text-sm transition-colors hover:bg-surface-2 active:bg-surface-2"
		>
			<span className="flex size-8 items-center justify-center rounded-(--radius-sm) bg-surface-2 text-text-muted">
				<Icon size={17} />
			</span>
			<span className="flex-1">{label}</span>
			<span aria-hidden className="text-text-muted">
				›
			</span>
		</Link>
	)
}

/** «Ще» — the last mobile tab: profile, settings, admin, help and sign-out as a plain screen. */
export function MorePage() {
	const { t } = useTranslation()
	const navigate = useNavigate()
	const { session, profile, signOut } = useAuth()

	// the bottom bar has no room for the archive, so this screen is its only way in on a phone
	const browse: Row[] = [{ to: '/archive', label: t('nav.archive'), icon: ArchiveIcon }]
	const account: Row[] = session
		? [
				{ to: '/settings', label: t('nav.settings'), icon: SettingsIcon },
				...(profile?.role === 'admin'
					? [{ to: '/admin', label: t('nav.admin'), icon: SettingsIcon }]
					: []),
			]
		: []
	const help: Row[] = [
		{ to: '/faq', label: t('nav.faq'), icon: HelpIcon },
		{ to: '/contact', label: t('nav.contact'), icon: MailIcon },
	]

	return (
		<section className="mx-auto flex w-full max-w-2xl flex-col gap-4">
			<h2 className="text-xl font-semibold">{t('nav.more')}</h2>

			{session ? (
				<Link to="/me" className="block">
					<Card className="flex items-center gap-4 p-4 transition-colors hover:border-primary">
						{profile?.avatar_url ? (
							<img
								src={profile.avatar_url}
								alt=""
								className="size-14 shrink-0 rounded-full object-cover"
							/>
						) : (
							<span className="flex size-14 shrink-0 items-center justify-center rounded-full bg-surface-2 text-text-muted">
								<UserIcon size={26} />
							</span>
						)}
						<div className="flex min-w-0 flex-1 flex-col">
							<span className="truncate text-base font-semibold">
								{profile?.first_name} {profile?.last_name}
							</span>
							<span className="text-sm text-text-muted">
								{t('settings.singles')} {profile?.level_singles ?? '—'} · {t('settings.doubles')}{' '}
								{profile?.level_doubles ?? '—'}
							</span>
						</div>
						<span aria-hidden className="text-text-muted">
							›
						</span>
					</Card>
				</Link>
			) : (
				<Card className="flex items-center justify-between gap-4 p-4">
					<span className="text-sm text-text-muted">{t('tournament.loginToRegister')}</span>
					<button
						type="button"
						onClick={() => navigate('/login')}
						className="rounded-(--radius-md) bg-primary px-4 py-2 text-sm font-medium text-primary-fg"
					>
						{t('nav.login')}
					</button>
				</Card>
			)}

			<Card className="divide-y divide-border p-0">
				{browse.map((r) => (
					<RowLink key={r.to} {...r} />
				))}
			</Card>

			{account.length > 0 && (
				<Card className="divide-y divide-border p-0">
					{account.map((r) => (
						<RowLink key={r.to} {...r} />
					))}
				</Card>
			)}
			<Card className="divide-y divide-border p-0">
				{help.map((r) => (
					<RowLink key={r.to} {...r} />
				))}
			</Card>

			{session && (
				<Card className="p-0">
					<button
						type="button"
						onClick={() => signOut()}
						className="flex w-full items-center gap-3 px-4 py-3.5 text-sm text-danger transition-colors hover:bg-surface-2"
					>
						<span className="flex size-8 items-center justify-center rounded-(--radius-sm) bg-danger/10">
							<LogoutIcon size={17} />
						</span>
						{t('nav.logout')}
					</button>
				</Card>
			)}
		</section>
	)
}
