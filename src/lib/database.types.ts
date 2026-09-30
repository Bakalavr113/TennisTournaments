export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
	// Allows to automatically instantiate createClient with right options
	// instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
	__InternalSupabase: {
		PostgrestVersion: '14.5'
	}
	public: {
		Tables: {
			contact_messages: {
				Row: {
					contact: string | null
					created_at: string
					id: string
					message: string
					name: string
					user_id: string | null
				}
				Insert: {
					contact?: string | null
					created_at?: string
					id?: string
					message: string
					name: string
					user_id?: string | null
				}
				Update: {
					contact?: string | null
					created_at?: string
					id?: string
					message?: string
					name?: string
					user_id?: string | null
				}
				Relationships: [
					{
						foreignKeyName: 'contact_messages_user_id_fkey'
						columns: ['user_id']
						isOneToOne: false
						referencedRelation: 'profiles'
						referencedColumns: ['id']
					},
					{
						foreignKeyName: 'contact_messages_user_id_fkey'
						columns: ['user_id']
						isOneToOne: false
						referencedRelation: 'public_player_names'
						referencedColumns: ['id']
					},
					{
						foreignKeyName: 'contact_messages_user_id_fkey'
						columns: ['user_id']
						isOneToOne: false
						referencedRelation: 'user_stats'
						referencedColumns: ['user_id']
					},
				]
			}
			friendly_requests: {
				Row: {
					created_at: string
					id: string
					kind: Database['public']['Enums']['friendly_request_kind']
					match_id: string
					requested_by: string
					status: Database['public']['Enums']['proposal_status']
					user_id: string
				}
				Insert: {
					created_at?: string
					id?: string
					kind: Database['public']['Enums']['friendly_request_kind']
					match_id: string
					requested_by: string
					status?: Database['public']['Enums']['proposal_status']
					user_id: string
				}
				Update: {
					created_at?: string
					id?: string
					kind?: Database['public']['Enums']['friendly_request_kind']
					match_id?: string
					requested_by?: string
					status?: Database['public']['Enums']['proposal_status']
					user_id?: string
				}
				Relationships: [
					{
						foreignKeyName: 'friendly_requests_match_id_fkey'
						columns: ['match_id']
						isOneToOne: false
						referencedRelation: 'matches'
						referencedColumns: ['id']
					},
					{
						foreignKeyName: 'friendly_requests_user_id_fkey'
						columns: ['user_id']
						isOneToOne: false
						referencedRelation: 'profiles'
						referencedColumns: ['id']
					},
					{
						foreignKeyName: 'friendly_requests_requested_by_fkey'
						columns: ['requested_by']
						isOneToOne: false
						referencedRelation: 'profiles'
						referencedColumns: ['id']
					},
				]
			}
			match_schedule_proposals: {
				Row: {
					court: number | null
					created_at: string
					location: string | null
					match_id: string
					proposed_by: string
					responded_by: string | null
					scheduled_at: string
					status: Database['public']['Enums']['proposal_status']
					tournament_id: string | null
					updated_at: string
				}
				Insert: {
					court?: number | null
					created_at?: string
					location?: string | null
					match_id: string
					proposed_by: string
					responded_by?: string | null
					scheduled_at: string
					status?: Database['public']['Enums']['proposal_status']
					tournament_id?: string | null
					updated_at?: string
				}
				Update: {
					court?: number | null
					created_at?: string
					location?: string | null
					match_id?: string
					proposed_by?: string
					responded_by?: string | null
					scheduled_at?: string
					status?: Database['public']['Enums']['proposal_status']
					tournament_id?: string | null
					updated_at?: string
				}
				Relationships: [
					{
						foreignKeyName: 'match_schedule_proposals_match_id_fkey'
						columns: ['match_id']
						isOneToOne: true
						referencedRelation: 'matches'
						referencedColumns: ['id']
					},
				]
			}
			match_result_proposals: {
				Row: {
					created_at: string
					match_id: string
					proposed_by: string
					responded_by: string | null
					score: string | null
					status: Database['public']['Enums']['proposal_status']
					tournament_id: string | null
					updated_at: string
					winner_side_id: string
				}
				Insert: {
					created_at?: string
					match_id: string
					proposed_by: string
					responded_by?: string | null
					score?: string | null
					status?: Database['public']['Enums']['proposal_status']
					tournament_id: string | null
					updated_at?: string
					winner_side_id: string
				}
				Update: {
					created_at?: string
					match_id?: string
					proposed_by?: string
					responded_by?: string | null
					score?: string | null
					status?: Database['public']['Enums']['proposal_status']
					tournament_id?: string | null
					updated_at?: string
					winner_side_id?: string
				}
				Relationships: [
					{
						foreignKeyName: 'match_result_proposals_match_id_fkey'
						columns: ['match_id']
						isOneToOne: true
						referencedRelation: 'matches'
						referencedColumns: ['id']
					},
					{
						foreignKeyName: 'match_result_proposals_match_id_fkey'
						columns: ['match_id']
						isOneToOne: true
						referencedRelation: 'user_recent_matches'
						referencedColumns: ['match_id']
					},
					{
						foreignKeyName: 'match_result_proposals_proposed_by_fkey'
						columns: ['proposed_by']
						isOneToOne: false
						referencedRelation: 'profiles'
						referencedColumns: ['id']
					},
					{
						foreignKeyName: 'match_result_proposals_proposed_by_fkey'
						columns: ['proposed_by']
						isOneToOne: false
						referencedRelation: 'public_player_names'
						referencedColumns: ['id']
					},
					{
						foreignKeyName: 'match_result_proposals_proposed_by_fkey'
						columns: ['proposed_by']
						isOneToOne: false
						referencedRelation: 'user_stats'
						referencedColumns: ['user_id']
					},
					{
						foreignKeyName: 'match_result_proposals_responded_by_fkey'
						columns: ['responded_by']
						isOneToOne: false
						referencedRelation: 'profiles'
						referencedColumns: ['id']
					},
					{
						foreignKeyName: 'match_result_proposals_responded_by_fkey'
						columns: ['responded_by']
						isOneToOne: false
						referencedRelation: 'public_player_names'
						referencedColumns: ['id']
					},
					{
						foreignKeyName: 'match_result_proposals_responded_by_fkey'
						columns: ['responded_by']
						isOneToOne: false
						referencedRelation: 'user_stats'
						referencedColumns: ['user_id']
					},
					{
						foreignKeyName: 'match_result_proposals_tournament_id_fkey'
						columns: ['tournament_id']
						isOneToOne: false
						referencedRelation: 'tournaments'
						referencedColumns: ['id']
					},
					{
						foreignKeyName: 'match_result_proposals_winner_side_id_fkey'
						columns: ['winner_side_id']
						isOneToOne: false
						referencedRelation: 'participants'
						referencedColumns: ['id']
					},
				]
			}
			matches: {
				Row: {
					court: number | null
					created_at: string
					deadline_at: string | null
					deadline_reminded_at: string | null
					group_no: number | null
					id: string
					level_max: number | null
					level_min: number | null
					loser_to_match_id: string | null
					duration_minutes: number | null
					loser_to_slot: number | null
					is_open: boolean | null
					location: string | null
					note: string | null
					rated: boolean
					next_match_id: string | null
					overdue_notified_at: string | null
					placement_from: number | null
					position: number
					round: number
					scheduled_at: string | null
					score: string | null
					side1_from: string | null
					side1_id: string | null
					side2_from: string | null
					side2_id: string | null
					stage: Database['public']['Enums']['match_stage']
					status: Database['public']['Enums']['match_status']
					tournament_id: string | null
					winner_side_id: string | null
				}
				Insert: {
					court?: number | null
					created_at?: string
					deadline_at?: string | null
					deadline_reminded_at?: string | null
					group_no?: number | null
					id?: string
					level_max?: number | null
					level_min?: number | null
					loser_to_match_id?: string | null
					duration_minutes?: number | null
					loser_to_slot?: number | null
					is_open?: boolean | null
					location?: string | null
					note?: string | null
					rated?: boolean
					next_match_id?: string | null
					overdue_notified_at?: string | null
					placement_from?: number | null
					position: number
					round: number
					scheduled_at?: string | null
					score?: string | null
					side1_from?: string | null
					side1_id?: string | null
					side2_from?: string | null
					side2_id?: string | null
					stage?: Database['public']['Enums']['match_stage']
					status?: Database['public']['Enums']['match_status']
					tournament_id: string | null
					winner_side_id?: string | null
				}
				Update: {
					court?: number | null
					created_at?: string
					deadline_at?: string | null
					deadline_reminded_at?: string | null
					group_no?: number | null
					id?: string
					level_max?: number | null
					level_min?: number | null
					loser_to_match_id?: string | null
					duration_minutes?: number | null
					loser_to_slot?: number | null
					is_open?: boolean | null
					location?: string | null
					note?: string | null
					rated?: boolean
					next_match_id?: string | null
					overdue_notified_at?: string | null
					placement_from?: number | null
					position?: number
					round?: number
					scheduled_at?: string | null
					score?: string | null
					side1_from?: string | null
					side1_id?: string | null
					side2_from?: string | null
					side2_id?: string | null
					stage?: Database['public']['Enums']['match_stage']
					status?: Database['public']['Enums']['match_status']
					tournament_id?: string | null
					winner_side_id?: string | null
				}
				Relationships: [
					{
						foreignKeyName: 'matches_loser_to_match_id_fkey'
						columns: ['loser_to_match_id']
						isOneToOne: false
						referencedRelation: 'matches'
						referencedColumns: ['id']
					},
					{
						foreignKeyName: 'matches_loser_to_match_id_fkey'
						columns: ['loser_to_match_id']
						isOneToOne: false
						referencedRelation: 'user_recent_matches'
						referencedColumns: ['match_id']
					},
					{
						foreignKeyName: 'matches_next_match_id_fkey'
						columns: ['next_match_id']
						isOneToOne: false
						referencedRelation: 'matches'
						referencedColumns: ['id']
					},
					{
						foreignKeyName: 'matches_next_match_id_fkey'
						columns: ['next_match_id']
						isOneToOne: false
						referencedRelation: 'user_recent_matches'
						referencedColumns: ['match_id']
					},
					{
						foreignKeyName: 'matches_side1_id_fkey'
						columns: ['side1_id']
						isOneToOne: false
						referencedRelation: 'participants'
						referencedColumns: ['id']
					},
					{
						foreignKeyName: 'matches_side2_id_fkey'
						columns: ['side2_id']
						isOneToOne: false
						referencedRelation: 'participants'
						referencedColumns: ['id']
					},
					{
						foreignKeyName: 'matches_tournament_id_fkey'
						columns: ['tournament_id']
						isOneToOne: false
						referencedRelation: 'tournaments'
						referencedColumns: ['id']
					},
					{
						foreignKeyName: 'matches_winner_side_id_fkey'
						columns: ['winner_side_id']
						isOneToOne: false
						referencedRelation: 'participants'
						referencedColumns: ['id']
					},
				]
			}
			notifications: {
				Row: {
					created_at: string
					id: string
					kind: string
					match_id: string | null
					payload: Json
					read_at: string | null
					resolved_at: string | null
					tournament_id: string | null
					type: Database['public']['Enums']['notification_type']
					user_id: string
				}
				Insert: {
					created_at?: string
					id?: string
					kind: string
					match_id?: string | null
					payload?: Json
					read_at?: string | null
					resolved_at?: string | null
					tournament_id?: string | null
					type: Database['public']['Enums']['notification_type']
					user_id: string
				}
				Update: {
					created_at?: string
					id?: string
					kind?: string
					match_id?: string | null
					payload?: Json
					read_at?: string | null
					resolved_at?: string | null
					tournament_id?: string | null
					type?: Database['public']['Enums']['notification_type']
					user_id?: string
				}
				Relationships: [
					{
						foreignKeyName: 'notifications_match_id_fkey'
						columns: ['match_id']
						isOneToOne: false
						referencedRelation: 'matches'
						referencedColumns: ['id']
					},
					{
						foreignKeyName: 'notifications_match_id_fkey'
						columns: ['match_id']
						isOneToOne: false
						referencedRelation: 'user_recent_matches'
						referencedColumns: ['match_id']
					},
					{
						foreignKeyName: 'notifications_tournament_id_fkey'
						columns: ['tournament_id']
						isOneToOne: false
						referencedRelation: 'tournaments'
						referencedColumns: ['id']
					},
					{
						foreignKeyName: 'notifications_user_id_fkey'
						columns: ['user_id']
						isOneToOne: false
						referencedRelation: 'profiles'
						referencedColumns: ['id']
					},
					{
						foreignKeyName: 'notifications_user_id_fkey'
						columns: ['user_id']
						isOneToOne: false
						referencedRelation: 'public_player_names'
						referencedColumns: ['id']
					},
					{
						foreignKeyName: 'notifications_user_id_fkey'
						columns: ['user_id']
						isOneToOne: false
						referencedRelation: 'user_stats'
						referencedColumns: ['user_id']
					},
				]
			}
			participant_members: {
				Row: {
					participant_id: string
					role: string
					tournament_id: string | null
					user_id: string
				}
				Insert: {
					participant_id: string
					role?: string
					tournament_id?: string | null
					user_id: string
				}
				Update: {
					participant_id?: string
					role?: string
					tournament_id?: string | null
					user_id?: string
				}
				Relationships: [
					{
						foreignKeyName: 'participant_members_participant_id_fkey'
						columns: ['participant_id']
						isOneToOne: false
						referencedRelation: 'participants'
						referencedColumns: ['id']
					},
					{
						foreignKeyName: 'participant_members_tournament_id_fkey'
						columns: ['tournament_id']
						isOneToOne: false
						referencedRelation: 'tournaments'
						referencedColumns: ['id']
					},
					{
						foreignKeyName: 'participant_members_user_id_fkey'
						columns: ['user_id']
						isOneToOne: false
						referencedRelation: 'profiles'
						referencedColumns: ['id']
					},
					{
						foreignKeyName: 'participant_members_user_id_fkey'
						columns: ['user_id']
						isOneToOne: false
						referencedRelation: 'public_player_names'
						referencedColumns: ['id']
					},
					{
						foreignKeyName: 'participant_members_user_id_fkey'
						columns: ['user_id']
						isOneToOne: false
						referencedRelation: 'user_stats'
						referencedColumns: ['user_id']
					},
				]
			}
			participants: {
				Row: {
					final_place: number | null
					group_no: number | null
					id: string
					is_reserve: boolean
					kind: Database['public']['Enums']['participant_kind']
					name: string | null
					registered_at: string
					seed: number | null
					tournament_id: string | null
				}
				Insert: {
					final_place?: number | null
					group_no?: number | null
					id?: string
					is_reserve?: boolean
					kind?: Database['public']['Enums']['participant_kind']
					name?: string | null
					registered_at?: string
					seed?: number | null
					tournament_id?: string | null
				}
				Update: {
					final_place?: number | null
					group_no?: number | null
					id?: string
					is_reserve?: boolean
					kind?: Database['public']['Enums']['participant_kind']
					name?: string | null
					registered_at?: string
					seed?: number | null
					tournament_id?: string | null
				}
				Relationships: [
					{
						foreignKeyName: 'participants_tournament_id_fkey'
						columns: ['tournament_id']
						isOneToOne: false
						referencedRelation: 'tournaments'
						referencedColumns: ['id']
					},
				]
			}
			player_ratings: {
				Row: {
					discipline: Database['public']['Enums']['discipline_type']
					matches: number
					provisional: boolean
					rating: number
					updated_at: string
					user_id: string
				}
				Insert: {
					discipline: Database['public']['Enums']['discipline_type']
					matches?: number
					provisional?: boolean
					rating: number
					updated_at?: string
					user_id: string
				}
				Update: {
					discipline?: Database['public']['Enums']['discipline_type']
					matches?: number
					provisional?: boolean
					rating?: number
					updated_at?: string
					user_id?: string
				}
				Relationships: [
					{
						foreignKeyName: 'player_ratings_user_id_fkey'
						columns: ['user_id']
						isOneToOne: false
						referencedRelation: 'profiles'
						referencedColumns: ['id']
					},
				]
			}
			rating_history: {
				Row: {
					created_at: string
					discipline: Database['public']['Enums']['discipline_type']
					id: string
					match_id: string | null
					match_rating: number | null
					rating_after: number
					user_id: string
				}
				Insert: {
					created_at?: string
					discipline: Database['public']['Enums']['discipline_type']
					id?: string
					match_id?: string | null
					match_rating?: number | null
					rating_after: number
					user_id: string
				}
				Update: {
					created_at?: string
					discipline?: Database['public']['Enums']['discipline_type']
					id?: string
					match_id?: string | null
					match_rating?: number | null
					rating_after?: number
					user_id?: string
				}
				Relationships: [
					{
						foreignKeyName: 'rating_history_user_id_fkey'
						columns: ['user_id']
						isOneToOne: false
						referencedRelation: 'profiles'
						referencedColumns: ['id']
					},
				]
			}
			profile_contacts: {
				Row: {
					phone: string | null
					updated_at: string
					user_id: string
				}
				Insert: {
					phone?: string | null
					updated_at?: string
					user_id: string
				}
				Update: {
					phone?: string | null
					updated_at?: string
					user_id?: string
				}
				Relationships: []
			}
			profiles: {
				Row: {
					avatar_url: string | null
					created_at: string
					first_name: string | null
					gender: Database['public']['Enums']['gender_type'] | null
					id: string
					is_banned: boolean
					is_onboarding_finished: boolean
					last_name: string | null
					level_doubles: number | null
					level_singles: number | null
					role: Database['public']['Enums']['user_role']
					updated_at: string
				}
				Insert: {
					avatar_url?: string | null
					created_at?: string
					first_name?: string | null
					gender?: Database['public']['Enums']['gender_type'] | null
					id: string
					is_banned?: boolean
					is_onboarding_finished?: boolean
					last_name?: string | null
					level_doubles?: number | null
					level_singles?: number | null
					role?: Database['public']['Enums']['user_role']
					updated_at?: string
				}
				Update: {
					avatar_url?: string | null
					created_at?: string
					first_name?: string | null
					gender?: Database['public']['Enums']['gender_type'] | null
					id?: string
					is_banned?: boolean
					is_onboarding_finished?: boolean
					last_name?: string | null
					level_doubles?: number | null
					level_singles?: number | null
					role?: Database['public']['Enums']['user_role']
					updated_at?: string
				}
				Relationships: []
			}
			trainings: {
				Row: {
					created_at: string
					id: string
					kind: string
					minutes: number
					note: string | null
					trained_at: string
					user_id: string
				}
				Insert: {
					created_at?: string
					id?: string
					kind?: string
					minutes: number
					note?: string | null
					trained_at?: string
					user_id: string
				}
				Update: {
					created_at?: string
					id?: string
					kind?: string
					minutes?: number
					note?: string | null
					trained_at?: string
					user_id?: string
				}
				Relationships: [
					{
						foreignKeyName: 'trainings_user_id_fkey'
						columns: ['user_id']
						isOneToOne: false
						referencedRelation: 'profiles'
						referencedColumns: ['id']
					},
				]
			}
			tournaments: {
				Row: {
					courts: number | null
					created_at: string
					created_by: string | null
					description: string | null
					discipline: Database['public']['Enums']['discipline_type']
					format: Database['public']['Enums']['tournament_format']
					format_config: Json
					games_per_set: number
					gender_filter: Database['public']['Enums']['gender_type'] | null
					id: string
					level_max: number | null
					level_min: number | null
					location: string | null
					max_participants: number | null
					pair_level_min: number | null
					prize_places: number
					round_deadline_days: number | null
					rules: string | null
					sets_to_win: number
					starts_at: string | null
					status: Database['public']['Enums']['tournament_status']
					title: string
				}
				Insert: {
					courts?: number | null
					created_at?: string
					created_by?: string | null
					description?: string | null
					discipline?: Database['public']['Enums']['discipline_type']
					format?: Database['public']['Enums']['tournament_format']
					format_config?: Json
					games_per_set?: number
					gender_filter?: Database['public']['Enums']['gender_type'] | null
					id?: string
					level_max?: number | null
					level_min?: number | null
					location?: string | null
					max_participants?: number | null
					pair_level_min?: number | null
					prize_places?: number
					round_deadline_days?: number | null
					rules?: string | null
					sets_to_win?: number
					starts_at?: string | null
					status?: Database['public']['Enums']['tournament_status']
					title: string
				}
				Update: {
					courts?: number | null
					created_at?: string
					created_by?: string | null
					description?: string | null
					discipline?: Database['public']['Enums']['discipline_type']
					format?: Database['public']['Enums']['tournament_format']
					format_config?: Json
					games_per_set?: number
					gender_filter?: Database['public']['Enums']['gender_type'] | null
					id?: string
					level_max?: number | null
					level_min?: number | null
					location?: string | null
					max_participants?: number | null
					pair_level_min?: number | null
					prize_places?: number
					round_deadline_days?: number | null
					rules?: string | null
					sets_to_win?: number
					starts_at?: string | null
					status?: Database['public']['Enums']['tournament_status']
					title?: string
				}
				Relationships: [
					{
						foreignKeyName: 'tournaments_created_by_fkey'
						columns: ['created_by']
						isOneToOne: false
						referencedRelation: 'profiles'
						referencedColumns: ['id']
					},
					{
						foreignKeyName: 'tournaments_created_by_fkey'
						columns: ['created_by']
						isOneToOne: false
						referencedRelation: 'public_player_names'
						referencedColumns: ['id']
					},
					{
						foreignKeyName: 'tournaments_created_by_fkey'
						columns: ['created_by']
						isOneToOne: false
						referencedRelation: 'user_stats'
						referencedColumns: ['user_id']
					},
				]
			}
		}
		Views: {
			public_player_names: {
				Row: {
					avatar_url: string | null
					first_name: string | null
					id: string | null
					last_name: string | null
				}
				Insert: {
					avatar_url?: string | null
					first_name?: string | null
					id?: string | null
					last_name?: string | null
				}
				Update: {
					avatar_url?: string | null
					first_name?: string | null
					id?: string | null
					last_name?: string | null
				}
				Relationships: []
			}
			user_awards: {
				Row: {
					bronze: number | null
					gold: number | null
					other_prizes: number | null
					silver: number | null
					user_id: string | null
				}
				Relationships: [
					{
						foreignKeyName: 'participant_members_user_id_fkey'
						columns: ['user_id']
						isOneToOne: false
						referencedRelation: 'profiles'
						referencedColumns: ['id']
					},
					{
						foreignKeyName: 'participant_members_user_id_fkey'
						columns: ['user_id']
						isOneToOne: false
						referencedRelation: 'public_player_names'
						referencedColumns: ['id']
					},
					{
						foreignKeyName: 'participant_members_user_id_fkey'
						columns: ['user_id']
						isOneToOne: false
						referencedRelation: 'user_stats'
						referencedColumns: ['user_id']
					},
				]
			}
			user_recent_matches: {
				Row: {
					created_at: string | null
					discipline: Database['public']['Enums']['discipline_type'] | null
					match_id: string | null
					opponent_first_name: string | null
					opponent_id: string | null
					opponent_last_name: string | null
					opponent_level: number | null
					score: string | null
					stage: Database['public']['Enums']['match_stage'] | null
					tournament_id: string | null
					tournament_title: string | null
					user_id: string | null
					won: boolean | null
				}
				Relationships: [
					{
						foreignKeyName: 'matches_tournament_id_fkey'
						columns: ['tournament_id']
						isOneToOne: false
						referencedRelation: 'tournaments'
						referencedColumns: ['id']
					},
				]
			}
			user_stats: {
				Row: {
					losses: number | null
					matches_played: number | null
					tournaments_played: number | null
					user_id: string | null
					wins: number | null
				}
				Relationships: []
			}
			user_stats_by_level: {
				Row: {
					losses: number | null
					opponent_level: number | null
					user_id: string | null
					wins: number | null
				}
				Relationships: []
			}
			user_stats_monthly: {
				Row: {
					matches: number | null
					month: string | null
					user_id: string | null
					wins: number | null
				}
				Relationships: []
			}
		}
		Functions: {
			add_friendly_player: {
				Args: { p_match_id: string; p_side: number; p_user: string }
				Returns: undefined
			}
			admin_create_player: {
				Args: {
					p_first_name: string
					p_gender: Database['public']['Enums']['gender_type']
					p_last_name: string
					p_phone?: string
				}
				Returns: string
			}
			admin_list_user_phones: {
				Args: never
				Returns: {
					phone: string
					user_id: string
				}[]
			}
			assign_guest_opponent: {
				Args: { p_match_id: string; p_user: string }
				Returns: undefined
			}
			cancel_friendly_match: { Args: { p_match_id: string }; Returns: undefined }
			create_friendly_match: {
				Args: { p_level_max?: number; p_level_min?: number; p_opponent?: string }
				Returns: string
			}
			invite_to_friendly: {
				Args: { p_match_id: string; p_user: string }
				Returns: undefined
			}
			request_join_friendly: { Args: { p_match_id: string }; Returns: undefined }
			respond_friendly_invite: {
				Args: { p_accept: boolean; p_match_id: string }
				Returns: undefined
			}
			respond_friendly_join: {
				Args: { p_accept: boolean; p_request_id: string }
				Returns: undefined
			}
			create_friendly_event: {
				Args: {
					p_court?: number
					p_level_max?: number
					p_level_min?: number
					p_location?: string
					p_note?: string
					p_open: boolean
					p_rated?: boolean
					p_scheduled_at?: string
				}
				Returns: string
			}
			create_friendly: {
				Args: {
					p_court?: number
					p_doubles?: boolean
					p_duration?: number
					p_level_max?: number
					p_level_min?: number
					p_location?: string
					p_note?: string
					p_open?: boolean
					p_opponent?: string
					p_opponent2?: string
					p_partner?: string
					p_rated?: boolean
					p_scheduled_at?: string
				}
				Returns: string
			}
			create_friendly_doubles: {
				Args: { p_opp1: string; p_opp2: string; p_partner: string }
				Returns: string
			}
			delete_own_account: { Args: never; Returns: undefined }
			get_opponent_contact: {
				Args: { p_match_id: string }
				Returns: {
					first_name: string
					last_name: string
					phone: string | null
					user_id: string
				}[]
			}
			join_participant: { Args: { p_participant: string }; Returns: undefined }
			leave_tournament: { Args: { p_tournament: string }; Returns: undefined }
			propose_match_result: {
				Args: { p_match_id: string; p_score: string; p_winner: string }
				Returns: undefined
			}
			propose_match_schedule: {
				Args: {
					p_court?: number | null
					p_location?: string | null
					p_match_id: string
					p_scheduled_at: string
				}
				Returns: undefined
			}
			register_participant: {
				Args: { p_tournament: string; p_user_ids?: string[] }
				Returns: string
			}
			respond_match_result: {
				Args: { p_accept: boolean; p_match_id: string }
				Returns: undefined
			}
			respond_match_schedule: {
				Args: { p_accept: boolean; p_match_id: string }
				Returns: undefined
			}
			run_deadline_notifications: { Args: never; Returns: number }
			submit_friendly_result: {
				Args: { p_i_won: boolean; p_match_id: string; p_score: string }
				Returns: undefined
			}
			submit_match_result: {
				Args: { p_match_id: string; p_score: string; p_winner: string }
				Returns: undefined
			}
		}
		Enums: {
			discipline_type: 'singles' | 'doubles'
			friendly_request_kind: 'invite' | 'join'
			gender_type: 'male' | 'female' | 'other'
			match_stage: 'main' | 'lower' | 'group'
			match_status: 'pending' | 'scheduled' | 'finished' | 'walkover'
			notification_type: 'request' | 'info'
			participant_kind: 'single' | 'pair' | 'team'
			proposal_status: 'pending' | 'confirmed' | 'rejected'
			tournament_format:
				| 'single_elim'
				| 'double_elim'
				| 'groups_knockout'
				| 'swiss'
				| 'round_robin'
				| 'americano'
				| 'mexicano'
				| 'compass'
				| 'ladder'
				| 'elim_consolation'
			tournament_status: 'draft' | 'registration' | 'active' | 'finished' | 'cancelled'
			user_role: 'user' | 'admin'
		}
		CompositeTypes: {
			[_ in never]: never
		}
	}
}

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, 'public'>]

export type Tables<
	DefaultSchemaTableNameOrOptions extends
		| keyof (DefaultSchema['Tables'] & DefaultSchema['Views'])
		| { schema: keyof DatabaseWithoutInternals },
	TableName extends DefaultSchemaTableNameOrOptions extends {
		schema: keyof DatabaseWithoutInternals
	}
		? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'] &
				DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Views'])
		: never = never,
> = DefaultSchemaTableNameOrOptions extends {
	schema: keyof DatabaseWithoutInternals
}
	? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'] &
			DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Views'])[TableName] extends {
			Row: infer R
		}
		? R
		: never
	: DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema['Tables'] & DefaultSchema['Views'])
		? (DefaultSchema['Tables'] & DefaultSchema['Views'])[DefaultSchemaTableNameOrOptions] extends {
				Row: infer R
			}
			? R
			: never
		: never

export type TablesInsert<
	DefaultSchemaTableNameOrOptions extends
		| keyof DefaultSchema['Tables']
		| { schema: keyof DatabaseWithoutInternals },
	TableName extends DefaultSchemaTableNameOrOptions extends {
		schema: keyof DatabaseWithoutInternals
	}
		? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables']
		: never = never,
> = DefaultSchemaTableNameOrOptions extends {
	schema: keyof DatabaseWithoutInternals
}
	? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'][TableName] extends {
			Insert: infer I
		}
		? I
		: never
	: DefaultSchemaTableNameOrOptions extends keyof DefaultSchema['Tables']
		? DefaultSchema['Tables'][DefaultSchemaTableNameOrOptions] extends {
				Insert: infer I
			}
			? I
			: never
		: never

export type TablesUpdate<
	DefaultSchemaTableNameOrOptions extends
		| keyof DefaultSchema['Tables']
		| { schema: keyof DatabaseWithoutInternals },
	TableName extends DefaultSchemaTableNameOrOptions extends {
		schema: keyof DatabaseWithoutInternals
	}
		? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables']
		: never = never,
> = DefaultSchemaTableNameOrOptions extends {
	schema: keyof DatabaseWithoutInternals
}
	? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'][TableName] extends {
			Update: infer U
		}
		? U
		: never
	: DefaultSchemaTableNameOrOptions extends keyof DefaultSchema['Tables']
		? DefaultSchema['Tables'][DefaultSchemaTableNameOrOptions] extends {
				Update: infer U
			}
			? U
			: never
		: never

export type Enums<
	DefaultSchemaEnumNameOrOptions extends
		| keyof DefaultSchema['Enums']
		| { schema: keyof DatabaseWithoutInternals },
	EnumName extends DefaultSchemaEnumNameOrOptions extends {
		schema: keyof DatabaseWithoutInternals
	}
		? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions['schema']]['Enums']
		: never = never,
> = DefaultSchemaEnumNameOrOptions extends {
	schema: keyof DatabaseWithoutInternals
}
	? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions['schema']]['Enums'][EnumName]
	: DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema['Enums']
		? DefaultSchema['Enums'][DefaultSchemaEnumNameOrOptions]
		: never

export type CompositeTypes<
	PublicCompositeTypeNameOrOptions extends
		| keyof DefaultSchema['CompositeTypes']
		| { schema: keyof DatabaseWithoutInternals },
	CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
		schema: keyof DatabaseWithoutInternals
	}
		? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions['schema']]['CompositeTypes']
		: never = never,
> = PublicCompositeTypeNameOrOptions extends {
	schema: keyof DatabaseWithoutInternals
}
	? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions['schema']]['CompositeTypes'][CompositeTypeName]
	: PublicCompositeTypeNameOrOptions extends keyof DefaultSchema['CompositeTypes']
		? DefaultSchema['CompositeTypes'][PublicCompositeTypeNameOrOptions]
		: never

export const Constants = {
	public: {
		Enums: {
			discipline_type: ['singles', 'doubles'],
			friendly_request_kind: ['invite', 'join'],
			gender_type: ['male', 'female', 'other'],
			match_stage: ['main', 'lower', 'group'],
			match_status: ['pending', 'scheduled', 'finished', 'walkover'],
			notification_type: ['request', 'info'],
			participant_kind: ['single', 'pair', 'team'],
			proposal_status: ['pending', 'confirmed', 'rejected'],
			tournament_format: [
				'single_elim',
				'double_elim',
				'groups_knockout',
				'swiss',
				'round_robin',
				'americano',
				'mexicano',
				'compass',
				'ladder',
				'elim_consolation',
			],
			tournament_status: ['draft', 'registration', 'active', 'finished', 'cancelled'],
			user_role: ['user', 'admin'],
		},
	},
} as const
