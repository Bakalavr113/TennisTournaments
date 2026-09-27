import { QueryClientProvider } from '@tanstack/react-query'
import { lazy, Suspense } from 'react'
import { BrowserRouter, Route, Routes } from 'react-router'
import { AppLayout } from './components/AppLayout'
import { ErrorBoundary } from './components/ErrorBoundary'
import { RequireAdmin, RequireAuth } from './components/guards'
import { InstallHint } from './components/InstallHint'
import { UpdateBanner } from './components/UpdateBanner'
import { Spinner } from './components/ui'
import { AuthProvider } from './lib/auth'
import { FEATURES } from './lib/features'
import { queryClient } from './lib/queryClient'
import { LoginPage } from './pages/LoginPage'
import { NotFoundPage } from './pages/NotFoundPage'
import { ArchivePage, TournamentsPage } from './pages/tournaments/TournamentsPage'

// Route-level code splitting: the landing (tournaments list) and login stay in the main chunk,
// everything else — especially the tournament page (bracket), stats (recharts) and admin (xlsx) —
// loads on demand.
const TournamentPage = lazy(() =>
	import('./pages/tournaments/TournamentPage').then((m) => ({ default: m.TournamentPage })),
)
const AdminPage = lazy(() =>
	import('./pages/admin/AdminPage').then((m) => ({ default: m.AdminPage })),
)
const ContactPage = lazy(() =>
	import('./pages/ContactPage').then((m) => ({ default: m.ContactPage })),
)
const FaqPage = lazy(() => import('./pages/FaqPage').then((m) => ({ default: m.FaqPage })))
const FriendlyPage = lazy(() =>
	import('./pages/friendly/FriendlyPage').then((m) => ({ default: m.FriendlyPage })),
)
const CreateFriendlyPage = lazy(() =>
	import('./pages/friendly/CreateFriendlyPage').then((m) => ({ default: m.CreateFriendlyPage })),
)
const FriendlyEventPage = lazy(() =>
	import('./pages/friendly/FriendlyEventPage').then((m) => ({ default: m.FriendlyEventPage })),
)
const ResetPasswordPage = lazy(() =>
	import('./pages/ResetPasswordPage').then((m) => ({ default: m.ResetPasswordPage })),
)
const NotificationsPage = lazy(() =>
	import('./pages/NotificationsPage').then((m) => ({ default: m.NotificationsPage })),
)
const MorePage = lazy(() => import('./pages/MorePage').then((m) => ({ default: m.MorePage })))
const OnboardingPage = lazy(() =>
	import('./pages/OnboardingPage').then((m) => ({ default: m.OnboardingPage })),
)
const PlayersPage = lazy(() =>
	import('./pages/players/PlayersPage').then((m) => ({ default: m.PlayersPage })),
)
const MyProfilePage = lazy(() =>
	import('./pages/profile/MyProfilePage').then((m) => ({ default: m.MyProfilePage })),
)
const PlayerProfilePage = lazy(() =>
	import('./pages/profile/PlayerProfilePage').then((m) => ({ default: m.PlayerProfilePage })),
)
const ProfileSectionPage = lazy(() =>
	import('./pages/profile/ProfileSectionPage').then((m) => ({ default: m.ProfileSectionPage })),
)
const SettingsPage = lazy(() =>
	import('./pages/SettingsPage').then((m) => ({ default: m.SettingsPage })),
)

function PageFallback() {
	return (
		<div className="flex min-h-[40dvh] items-center justify-center text-text-muted">
			<Spinner size={26} />
		</div>
	)
}

export default function App() {
	return (
		<QueryClientProvider client={queryClient}>
			<AuthProvider>
				<InstallHint />
				<BrowserRouter>
					<ErrorBoundary>
						<Suspense fallback={<PageFallback />}>
							<Routes>
								<Route path="login" element={<LoginPage />} />
								<Route path="reset-password" element={<ResetPasswordPage />} />
								<Route element={<RequireAuth />}>
									<Route path="onboarding" element={<OnboardingPage />} />
								</Route>
								<Route element={<AppLayout />}>
									{/* public: guests can browse tournaments & archive */}
									<Route index element={<TournamentsPage />} />
									<Route path="archive" element={<ArchivePage />} />
									<Route path="tournaments/:id" element={<TournamentPage />} />
									<Route path="faq" element={<FaqPage />} />
									<Route path="contact" element={<ContactPage />} />
									<Route path="more" element={<MorePage />} />
									{/* members only */}
									<Route element={<RequireAuth />}>
										<Route path="notifications" element={<NotificationsPage />} />
										{FEATURES.friendly && (
											<>
												<Route path="friendly" element={<FriendlyPage />} />
												<Route path="friendly/new" element={<CreateFriendlyPage />} />
												<Route path="friendly/:id" element={<FriendlyEventPage />} />
											</>
										)}
										<Route path="players" element={<PlayersPage />} />
										<Route path="players/:id" element={<PlayerProfilePage />} />
										<Route path="players/:id/:section" element={<ProfileSectionPage />} />
										<Route path="me" element={<MyProfilePage />} />
										<Route path="me/:section" element={<ProfileSectionPage />} />
										<Route path="settings" element={<SettingsPage />} />
										<Route element={<RequireAdmin />}>
											<Route path="admin" element={<AdminPage />} />
										</Route>
									</Route>
									<Route path="*" element={<NotFoundPage />} />
								</Route>
							</Routes>
						</Suspense>
						<UpdateBanner />
					</ErrorBoundary>
				</BrowserRouter>
			</AuthProvider>
		</QueryClientProvider>
	)
}
