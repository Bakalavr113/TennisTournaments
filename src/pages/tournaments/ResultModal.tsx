import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Button, Modal, ScoreInput } from '../../components/ui'
import type { MatchRow } from '../../lib/bracket'
import { emptySet, formatScore, matchWinner, type SetEntry } from '../../lib/score'
import { supabase } from '../../lib/supabase'
import type { NameMap } from './Bracket'

export function ResultModal({
	match,
	names,
	gamesPerSet,
	setsToWin,
	onClose,
}: {
	match: MatchRow
	names: NameMap
	gamesPerSet: number
	setsToWin: number
	onClose: () => void
}) {
	const { t } = useTranslation()
	const queryClient = useQueryClient()
	const [sets, setSets] = useState<SetEntry[]>([emptySet()])
	const p1 = match.player1_id ?? ''
	const p2 = match.player2_id ?? ''
	const winnerSide = matchWinner(sets, gamesPerSet, setsToWin)

	const save = useMutation({
		mutationFn: async () => {
			if (winnerSide === null) return
			const { error } = await supabase.rpc('submit_match_result', {
				p_match_id: match.id,
				p_winner: winnerSide === 0 ? p1 : p2,
				p_score: formatScore(sets, gamesPerSet),
			})
			if (error) throw error
		},
		onSuccess: async () => {
			await queryClient.invalidateQueries({ queryKey: ['tournaments'], exact: false })
			onClose()
		},
	})

	return (
		<Modal
			open
			onClose={onClose}
			title={t('admin.enterResult')}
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
						{t('auth.save')}
					</Button>
				</>
			}
		>
			<div className="flex flex-col gap-3">
				<ScoreInput
					sets={sets}
					onChange={setSets}
					gamesPerSet={gamesPerSet}
					setsToWin={setsToWin}
					playerA={names[p1]?.name ?? '—'}
					playerB={names[p2]?.name ?? '—'}
				/>
				<p className="text-xs text-text-muted">{t('score.hint', { g: gamesPerSet })}</p>
				{save.isError && <p className="text-xs text-danger">{t('common.error')}</p>}
			</div>
		</Modal>
	)
}
