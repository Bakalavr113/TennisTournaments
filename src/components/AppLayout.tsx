import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Navigate, NavLink, Outlet, useNavigate } from 'react-router'
import { useAuth } from '../lib/auth'
import { Spinner } from './ui'
import {
	ArchiveIcon,
	DotsIcon,
	HelpIcon,
	LogoutIcon,
	MailIcon,
	SettingsIcon,
	TennisBallIcon,
	TrophyIcon,
	UserIcon,
	UsersIcon,
} from './ui/icons'

type NavItem = {
	to: string
	key: string
	icon: typeof TrophyIcon
	/** 'guest' = visible to everyone, 'user' = signed-in, 'admin' = admins only */
	access: 'guest' | 'user' | 'admin'
}

// Grouped navigation (sidebar sections with labels; flat list on mobile bottom nav)
const navGroups: { labelKey: string; items: NavItem[] }[] = [
	{
		labelKey: 'nav.groupTournaments',
		items: [
			{ to: '/', key: 'nav.tournaments', icon: TrophyIcon, access: 'guest' },
			{ to: '/archive', key: 'nav.archive', icon: ArchiveIcon, access: 'guest' },
		],
	},
	{
		labelKey: 'nav.groupCommunity',
		items: [
			{ to: '/players', key: 'nav.players', icon: UsersIcon, access: 'user' },
			{ to: '/me', key: 'nav.profile', icon: UserIcon, access: 'user' },
		],
	},
	{
		labelKey: 'nav.groupManage',
		items: [{ to: '/admin', key: 'nav.admin', icon: SettingsIcon, access: 'admin' }],
	},
]

// bottom utility section (like settings/faq rail in dashboard UIs)
const utilityItems: NavItem[] = [
	{ to: '/faq', key: 'nav.faq', icon: HelpIcon, access: 'guest' },
	{ to: '/contact', key: 'nav.contact', icon: MailIcon, access: 'guest' },
	{ to: '/settings', key: 'nav.settings', icon: SettingsIcon, access: 'user' },
]

function itemVisible(item: NavItem, session: boolean, isAdmin: boolean) {
	return (
		item.access === 'guest' ||
		(item.access === 'user' && session) ||
		(item.access === 'admin' && isAdmin)
	)
}

/** Label that is hidden on the collapsed rail and fades in when the sidebar expands on hover. */
function RailLabel({ children }: { children: string }) {
	return (
		<span className="max-w-0 overflow-hidden whitespace-nowrap opacity-0 transition-all duration-150 group-hover/side:max-w-44 group-hover/side:opacity-100">
			{children}
		</span>
	)
}

function SidebarLink({ item }: { item: NavItem }) {
	const { t } = useTranslation()
	const Icon = item.icon
	return (
		<NavLink
			to={item.to}
			title={t(item.key)}
			className={({ isActive }) =>
				`flex items-center justify-center gap-0 rounded-(--radius-md) px-3.5 py-2.5 text-sm transition-colors group-hover/side:justify-start group-hover/side:gap-3 ${
					isActive
						? 'bg-primary/10 font-medium text-primary'
						: 'text-text-muted hover:bg-surface-2 hover:text-text'
				}`
			}
		>
			<Icon size={19} className="shrink-0" />
			<RailLabel>{t(item.key)}</RailLabel>
		</NavLink>
	)
}

/** Icon-only tab: the selected one sits in a raised capsule (iOS 26 style). */
function TabIcon({ to, label, icon: Icon }: { to: string; label: string; icon: NavItem['icon'] }) {
	return (
		<NavLink
			to={to}
			end={to === '/'}
			aria-label={label}
			title={label}
			className={({ isActive }) =>
				`flex size-12 items-center justify-center rounded-full transition-[background-color,box-shadow,color] duration-200 ${
					isActive ? 'bg-surface text-primary shadow-sm' : 'text-text-muted hover:text-text'
				}`
			}
		>
			<Icon size={22} />
		</NavLink>
	)
}

export function AppLayout() {
	const { t } = useTranslation()
	const navigate = useNavigate()
	const { session, sessionLoading, profile, profileLoading, profileComplete, signOut } = useAuth()

	const groups = navGroups
		.map((group) => ({
			...group,
			items: group.items.filter((item) => itemVisible(item, !!session, profile?.role === 'admin')),
		}))
		.filter((group) => group.items.length > 0)
	const utilities = utilityItems.filter((item) =>
		itemVisible(item, !!session, profile?.role === 'admin'),
	)
	const mobileItems = groups.flatMap((g) => g.items).filter((item) => item.to !== '/admin')
	const [moreOpen, setMoreOpen] = useState(false)

	// Hold rendering until we know whether onboarding is finished — otherwise the app
	// flashes for a moment before redirecting a fresh account to /onboarding.
	if (sessionLoading || profileLoading) {
		return (
			<div className="flex min-h-dvh items-center justify-center text-text-muted">
				<Spinner size={28} />
			</div>
		)
	}
	if (session && !profileComplete) return <Navigate to="/onboarding" replace />

	return (
		<div className="min-h-dvh">
			{/* Left sidebar: collapsed icon rail, expands on hover (laptop & big screens) */}
			<aside className="group/side fixed inset-y-0 left-0 z-20 hidden w-(--sidebar-rail) flex-col overflow-x-hidden border-r border-(--glass-border) glass-strong transition-[width,box-shadow] duration-200 hover:w-(--sidebar-width) hover:shadow-soft lg:flex">
				{/* Brand */}
				<div className="flex items-center justify-center gap-0 px-4 pt-5 pb-4 group-hover/side:justify-start group-hover/side:gap-2.5">
					<span className="flex size-9 shrink-0 items-center justify-center rounded-(--radius-md) bg-primary text-primary-fg">
						<TennisBallIcon size={20} />
					</span>
					<h1 className="flex max-w-0 flex-col overflow-hidden whitespace-nowrap text-[15px] font-bold leading-tight opacity-0 transition-all duration-150 group-hover/side:max-w-44 group-hover/side:opacity-100">
						{t('app.title')
							.split(' ')
							.map((word) => (
								<span key={word}>{word}</span>
							))}
					</h1>
				</div>

				{/* Grouped nav */}
				<nav className="flex flex-1 flex-col gap-4 overflow-y-auto px-3.5 py-3">
					{groups.map((group, index) => (
						<div key={group.labelKey} className="flex flex-col gap-1">
							{index > 0 && <div className="mx-3 mb-2 border-t border-border" />}
							<p className="h-4 px-3 pb-1 text-[11px] font-semibold uppercase tracking-wider text-text-muted opacity-0 transition-opacity duration-150 group-hover/side:opacity-100">
								{t(group.labelKey)}
							</p>
							{group.items.map((item) => (
								<SidebarLink key={item.to} item={item} />
							))}
						</div>
					))}
				</nav>

				{/* Bottom utility: FAQ / settings / user */}
				<div className="flex flex-col gap-1 border-t border-border px-3.5 py-3">
					{utilities.map((item) => (
						<SidebarLink key={item.to} item={item} />
					))}

					{session ? (
						<div className="mt-1 flex items-center justify-center gap-0 px-1.5 group-hover/side:justify-start group-hover/side:gap-2.5">
							{profile?.avatar_url ? (
								<img
									src={profile.avatar_url}
									alt=""
									className="size-9 shrink-0 rounded-full object-cover"
								/>
							) : (
								<span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-surface-2 text-text-muted">
									<UserIcon size={17} />
								</span>
							)}
							<span className="max-w-0 flex-1 truncate text-sm font-medium opacity-0 transition-all duration-150 group-hover/side:max-w-44 group-hover/side:opacity-100">
								{profile?.first_name} {profile?.last_name}
							</span>
							<button
								type="button"
								onClick={() => signOut()}
								title={t('nav.logout')}
								className="max-w-0 overflow-hidden rounded-(--radius-sm) p-0 text-text-muted opacity-0 transition-all duration-150 hover:bg-surface-2 hover:text-text group-hover/side:max-w-10 group-hover/side:p-1.5 group-hover/side:opacity-100"
							>
								<LogoutIcon size={17} />
							</button>
						</div>
					) : (
						<button
							type="button"
							onClick={() => navigate('/login')}
							title={t('nav.login')}
							className="mt-1 flex items-center justify-center gap-0 rounded-(--radius-md) bg-primary px-3 py-2.5 text-sm font-medium text-primary-fg transition-opacity hover:opacity-90 group-hover/side:justify-start group-hover/side:gap-3"
						>
							<UserIcon size={18} className="shrink-0" />
							<RailLabel>{t('nav.login')}</RailLabel>
						</button>
					)}
				</div>
			</aside>

			{/* Main content */}
			<main className="overflow-x-clip pb-28 lg:pb-0 lg:pl-(--sidebar-rail)">
				<div className="mx-auto w-full max-w-6xl 2xl:max-w-7xl p-4 md:p-6">
					<Outlet />
				</div>
			</main>

			{/* Bottom tab bar: mobile & tablet — floating glass capsule, icons only (HIG tab bar) */}
			<nav
				aria-label={t('nav.tournaments')}
				className="pointer-events-none fixed inset-x-0 bottom-0 z-30 flex justify-center px-4 pb-[max(env(safe-area-inset-bottom),0.75rem)] lg:hidden"
			>
				<div className="pointer-events-auto glass-strong flex items-center gap-1 rounded-full p-1.5 shadow-soft">
					{mobileItems.map((item) => (
						<TabIcon key={item.to} to={item.to} label={t(item.key)} icon={item.icon} />
					))}
					{!session && <TabIcon to="/login" label={t('nav.login')} icon={UserIcon} />}
					<button
						type="button"
						aria-label={t('nav.more')}
						aria-expanded={moreOpen}
						onClick={() => setMoreOpen(true)}
						className="flex size-12 items-center justify-center rounded-full text-text-muted transition-colors hover:text-text"
					>
						<DotsIcon size={22} />
					</button>
				</div>
			</nav>

			{/* «Ще» sheet: utilities that do not deserve a tab */}
			{moreOpen && (
				<div
					className="fixed inset-0 z-40 flex items-end justify-center lg:hidden"
					role="dialog"
					aria-modal="true"
				>
					<button
						type="button"
						aria-label={t('settings.cancel')}
						onClick={() => setMoreOpen(false)}
						className="absolute inset-0 bg-black/40"
					/>
					<div className="glass-strong relative mb-[max(env(safe-area-inset-bottom),0.75rem)] w-[calc(100%-2rem)] max-w-sm rounded-(--radius-lg) p-2 shadow-soft">
						{session && (
							<div className="flex items-center gap-3 px-3 py-2.5">
								{profile?.avatar_url ? (
									<img
										src={profile.avatar_url}
										alt=""
										className="size-10 rounded-full object-cover"
									/>
								) : (
									<span className="flex size-10 items-center justify-center rounded-full bg-surface-2 text-text-muted">
										<UserIcon size={18} />
									</span>
								)}
								<span className="truncate text-sm font-medium">
									{profile?.first_name} {profile?.last_name}
								</span>
							</div>
						)}
						{[
							...utilities,
							...(profile?.role === 'admin'
								? [{ to: '/admin', key: 'nav.admin', icon: SettingsIcon }]
								: []),
						].map((item) => {
							const Icon = item.icon
							return (
								<NavLink
									key={item.to}
									to={item.to}
									onClick={() => setMoreOpen(false)}
									className={({ isActive }) =>
										`flex items-center gap-3 rounded-(--radius-md) px-3 py-3 text-sm ${
											isActive ? 'bg-primary/10 text-primary' : 'text-text hover:bg-surface-2'
										}`
									}
								>
									<Icon size={19} />
									{t(item.key)}
								</NavLink>
							)
						})}
						{session ? (
							<button
								type="button"
								onClick={() => {
									setMoreOpen(false)
									signOut()
								}}
								className="flex w-full items-center gap-3 rounded-(--radius-md) px-3 py-3 text-sm text-danger hover:bg-surface-2"
							>
								<LogoutIcon size={19} />
								{t('nav.logout')}
							</button>
						) : (
							<NavLink
								to="/login"
								onClick={() => setMoreOpen(false)}
								className="flex items-center gap-3 rounded-(--radius-md) px-3 py-3 text-sm text-primary hover:bg-surface-2"
							>
								<UserIcon size={19} />
								{t('nav.login')}
							</NavLink>
						)}
					</div>
				</div>
			)}
		</div>
	)
}
