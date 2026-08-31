import type { NameMap } from '../pages/tournaments/Bracket'
import type { Database } from './database.types'

export type ParticipantRow = Pick<
	Database['public']['Tables']['participants']['Row'],
	| 'id'
	| 'kind'
	| 'name'
	| 'seed'
	| 'final_place'
	| 'is_reserve'
	| 'group_no'
	| 'registered_at'
	| 'legacy_pair_id'
>
export type MemberRow = Pick<
	Database['public']['Tables']['participant_members']['Row'],
	'participant_id' | 'user_id' | 'role'
>

/** Members of a side, captain first. */
export function membersOf(members: MemberRow[], participantId: string): MemberRow[] {
	return members
		.filter((m) => m.participant_id === participantId)
		.sort((a, b) => (a.role === 'captain' ? 0 : 1) - (b.role === 'captain' ? 0 : 1))
}

/** The side a user belongs to in this tournament (undefined = not registered). */
export function participantOfUser(members: MemberRow[], userId: string | null | undefined) {
	return userId ? members.find((m) => m.user_id === userId)?.participant_id : undefined
}

/** NameMap keyed by participant id: «Петренко», «Петренко / Іваненко» or a team name. */
export function buildSideNames(
	participants: ParticipantRow[],
	members: MemberRow[],
	userNames: NameMap,
): NameMap {
	const out: NameMap = {}
	for (const p of participants) {
		const ms = membersOf(members, p.id)
		out[p.id] = {
			name: p.name ?? (ms.map((m) => userNames[m.user_id]?.name ?? '—').join(' / ') || '—'),
			// a single face only when the side is one player
			avatar: ms.length === 1 ? (userNames[ms[0].user_id]?.avatar ?? null) : null,
		}
	}
	return out
}
