import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Button, Modal, ScoreInput } from '../../components/ui'
import type { MatchRow } from '../../lib/bracket'
import { useRespondResult } from '../../lib/notifications'
import { emptySet, formatScore, matchWinner, type SetEntry } from '../../lib/score'
import { supabase } from '../../lib/supabase'
import type { NameMap } from './Bracket'
import type { ProposalRow } from './matchState'

export function ResultModal({
	match,
	names,
	gamesPerSet,
	setsToWin,
	onClose,
	onSaved,
	mode = 'submit',
	proposal,
	userNames = {},
}: {
	match: MatchRow
	names: NameMap
	/** a player's result awaiting the opponent — an admin may confirm or reject it here */
	proposal?: ProposalRow
	/** names of users (who proposed), as opposed to sides */
	userNames?: NameMap
	gamesPerSet: number
	setsToWin: number
	onClose: () => void
	/** the result landed — the page may have follow-up work, e.g. filling bracket slots */
	onSaved?: () => void
	/** submit = admin records the result; propose = a player proposes it, the opponent confirms */
	mode?: 'submit' | 'propose'
}) {
	const { t } = useTranslation()
	const queryClient = useQueryClient()
	const [sets, setSets] = useState<SetEntry[]>([emptySet()])
	const [walkover, setWalkover] = useState(false)
	const [woWinner, setWoWinner] = useState<0 | 1 | null>(null)
	const p1 = match.side1_id ?? ''
	const p2 = match.side2_id ?? ''
	const scoreWinner = matchWinner(sets, gamesPerSet, setsToWin)
	const winnerSide = walkover ? woWinner : scoreWinner
	const pending = mode === 'submit' && proposal?.status === 'pending' ? proposal : null
	const respond = useRespondResult()
	const decide = (accept: boolean) =>
		respond.mutate(
			{ matchId: match.id, accept },
			{
				onSuccess: () => {
					if (accept) {
						onSaved?.()
						onClose()
					}
				},
			},
		)

	const save = useMutation({
		mutationFn: async () => {
			if (winnerSide === null) return
			const args = {
				p_match_id: match.id,
				p_winner: winnerSide === 0 ? p1 : p2,
				p_score: walkover ? 'w/o' : formatScore(sets, gamesPerSet),
			}
			const { error } =
				mode === 'propose'
					? await supabase.rpc('propose_match_result', args)
					: await supabase.rpc('submit_match_result', args)
			if (error) throw error
		},
		onSuccess: async () => {
			await queryClient.invalidateQueries({ queryKey: ['tournaments'], exact: false })
			await queryClient.invalidateQueries({ queryKey: ['notifications'] })
			onSaved?.()
			onClose()
		},
	})

	return (
		<Modal
			open
			onClose={onClose}
			title={mode === 'propose' ? t('result.proposeTitle') : t('admin.enterResult')}
			footer={
				<>
					<Button variant="secondary" onClick={onClose}>
						{t('settings.cancel')}
					</Button>
					<Button
						loading={save.isPending}
						disabled={winnerSide === null}
						onClick={() => save.mutate()}
					>
						{mode === 'propose' ? t('result.propose') : t('auth.save')}
					</Button>
				</>
			}
		>
			<div className="flex flex-col gap-3">
				{mode === 'propose' && <p className="text-sm text-text-muted">{t('result.proposeHint')}</p>}
				{pending && (
					<div className="flex flex-col gap-2 rounded-(--radius-md) border border-accent/40 bg-accent/10 p-3 text-sm">
						<span>
							{t('result.playerProposed', {
								by: userNames[pending.proposed_by]?.name ?? '—',
								winner: names[pending.winner_side_id]?.name ?? '—',
								score: pending.score ?? 'w/o',
							})}
						</span>
						<span className="text-xs text-text-muted">{t('result.adminDecideHint')}</span>
						<div className="flex gap-2">
							<Button size="sm" loading={respond.isPending} onClick={() => decide(true)}>
								{t('result.confirm')}
							</Button>
							<Button
								size="sm"
								variant="secondary"
								loading={respond.isPending}
								onClick={() => decide(false)}
							>
								{t('result.reject')}
							</Button>
						</div>
						{respond.isError && <span className="text-xs text-danger">{t('common.error')}</span>}
					</div>
				)}
				{!walkover && (
					<ScoreInput
						sets={sets}
						onChange={setSets}
						gamesPerSet={gamesPerSet}
						setsToWin={setsToWin}
						playerA={names[p1]?.name ?? '—'}
						playerB={names[p2]?.name ?? '—'}
					/>
				)}
				{/* admins may award a walkover (no-show, injury, missed deadline in multi-day events) */}
				{mode === 'submit' && (
					<label className="flex items-center gap-2 text-sm">
						<input
							type="checkbox"
							checked={walkover}
							onChange={(e) => setWalkover(e.target.checked)}
							className="size-4 accent-primary"
						/>
						{t('result.walkover')}
					</label>
				)}
				{walkover && (
					<fieldset className="flex flex-col gap-1.5">
						<legend className="mb-1 text-xs text-text-muted">{t('result.walkoverWinner')}</legend>
						{[p1, p2].map((id, side) => (
							<label key={id} className="flex items-center gap-2 text-sm">
								<input
									type="radio"
									name="wo-winner"
									checked={woWinner === side}
									onChange={() => setWoWinner(side as 0 | 1)}
									className="size-4 accent-primary"
								/>
								{names[id]?.name ?? '—'}
							</label>
						))}
					</fieldset>
				)}
				{!walkover && (
					<p className="text-xs text-text-muted">{t('score.hint', { g: gamesPerSet })}</p>
				)}
				{save.isError && <p className="text-xs text-danger">{t('common.error')}</p>}
			</div>
		</Modal>
	)
}
