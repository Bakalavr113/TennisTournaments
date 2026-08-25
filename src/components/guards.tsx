import { Navigate, Outlet, useLocation } from 'react-router'
import { useAuth } from '../lib/auth'
import { Spinner } from './ui'

function FullScreenSpinner() {
	return (
		<div className="flex min-h-dvh items-center justify-center text-text-muted">
			<Spinner size={28} />
		</div>
	)
}

/** Requires a signed-in user; redirects to /login. Also gates incomplete profiles to /onboarding. */
export function RequireAuth() {
	const { session, sessionLoading, profileLoading, profileComplete } = useAuth()
	const location = useLocation()

	if (sessionLoading || profileLoading) return <FullScreenSpinner />
	if (!session) return <Navigate to="/login" state={{ from: location.pathname }} replace />
	if (!profileComplete && location.pathname !== '/onboarding')
		return <Navigate to="/onboarding" replace />
	return <Outlet />
}

/** Requires admin role; non-admins land on home. */
export function RequireAdmin() {
	const { sessionLoading, profileLoading, isAdmin } = useAuth()
	if (sessionLoading || profileLoading) return <FullScreenSpinner />
	if (!isAdmin) return <Navigate to="/" replace />
	return <Outlet />
}
