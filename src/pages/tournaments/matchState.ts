import type { Database } from '../../lib/database.types'

export type ProposalRow = Database['public']['Tables']['match_result_proposals']['Row']
/** match_id → pending/answered proposal */
export type ProposalMap = Record<string, ProposalRow>

export type ScheduleProposalRow = Database['public']['Tables']['match_schedule_proposals']['Row']
/** match_id → proposed time awaiting the other side */
export type ScheduleProposalMap = Record<string, ScheduleProposalRow>
