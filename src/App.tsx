import { QueryClientProvider } from '@tanstack/react-query'
import { BrowserRouter, Route, Routes } from 'react-router'
import { AppLayout } from './components/AppLayout'
import { ErrorBoundary } from './components/ErrorBoundary'
import { RequireAdmin, RequireAuth } from './components/guards'
import { AuthProvider } from './lib/auth'
import { queryClient } from './lib/queryClient'
import { AdminPage } from './pages/admin/AdminPage'
import { ContactPage } from './pages/ContactPage'
import { FaqPage } from './pages/FaqPage'
import { LoginPage } from './pages/LoginPage'
import { MorePage } from './pages/MorePage'
import { NotFoundPage } from './pages/NotFoundPage'
import { OnboardingPage } from './pages/OnboardingPage'
import { PlayersPage } from './pages/players/PlayersPage'
import { MyProfilePage } from './pages/profile/MyProfilePage'
import { PlayerProfilePage } from './pages/profile/PlayerProfilePage'
import { ProfileSectionPage } from './pages/profile/ProfileSectionPage'
import { SettingsPage } from './pages/SettingsPage'
import { TournamentPage } from './pages/tournaments/TournamentPage'
import { ArchivePage, TournamentsPage } from './pages/tournaments/TournamentsPage'

export default function App() {
	return (
		<QueryClientProvider client={queryClient}>
			<AuthProvider>
				<BrowserRouter>
					<ErrorBoundary>
						<Routes>
							<Route path="login" element={<LoginPage />} />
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
					</ErrorBoundary>
				</BrowserRouter>
			</AuthProvider>
		</QueryClientProvider>
	)
}
