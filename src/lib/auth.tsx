import type { Session } from '@supabase/supabase-js'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { createContext, type ReactNode, useContext, useEffect, useState } from 'react'
import type { Database } from './database.types'
import { supabase } from './supabase'

export type Profile = Database['public']['Tables']['profiles']['Row']

type AuthContextValue = {
	session: Session | null
	/** true while the initial session is being restored */
	sessionLoading: boolean
	profile: Profile | null
	profileLoading: boolean
	isAdmin: boolean
	/** name + gender + level filled — required before registering to tournaments */
	profileComplete: boolean
	signOut: () => Promise<void>
}

const AuthContext = createContext<AuthContextValue | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
	const [session, setSession] = useState<Session | null>(null)
	const [sessionLoading, setSessionLoading] = useState(true)
	const queryClient = useQueryClient()

	useEffect(() => {
		supabase.auth.getSession().then(({ data }) => {
			setSession(data.session)
			setSessionLoading(false)
		})
		const {
			data: { subscription },
		} = supabase.auth.onAuthStateChange((_event, newSession) => {
			setSession(newSession)
		})
		return () => subscription.unsubscribe()
	}, [])

	const userId = session?.user.id
	const { data: profile, isLoading: profileLoading } = useQuery({
		queryKey: ['profile', userId],
		enabled: !!userId,
		queryFn: async () => {
			const { data, error } = await supabase
				.from('profiles')
				.select('*')
				.eq('id', userId as string)
				.single()
			if (error) throw error
			return data
		},
	})

	const signOut = async () => {
		await supabase.auth.signOut()
		queryClient.clear()
	}

	const value: AuthContextValue = {
		session,
		sessionLoading,
		profile: profile ?? null,
		profileLoading: !!session && profileLoading,
		isAdmin: profile?.role === 'admin',
		profileComplete: !!profile?.is_onboarding_finished,
		signOut,
	}

	return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
	const ctx = useContext(AuthContext)
	if (!ctx) throw new Error('useAuth must be used within AuthProvider')
	return ctx
}
