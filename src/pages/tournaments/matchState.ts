import type { Database } from '../../lib/database.types'

export type ProposalRow = Database['public']['Tables']['match_result_proposals']['Row']
/** match_id → pending/answered proposal */
export type ProposalMap = Record<string, ProposalRow>
