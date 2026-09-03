import { useMutation } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Button, Modal, RadioCards, ScoreInput } from '../../components/ui'
import { emptySet, formatScore, matchWinner, type SetEntry } from '../../lib/score'
import { supabase } from '../../lib/supabase'
import { useInvalidateFriendly } from './friendlyData'

/**
 * Рахунок товариського матчу: сторони підписані як «ви» / «суперник», бо
 * слот суперника може бути ще не заповнений — тоді він стає «Гравцем».
 */
export function FriendlyResultModal({
	matchId,
	myName,
	opponentName,
	needsConfirm,
	onClose,
}: {
	matchId: string
	myName: string
	opponentName: string
	/** на протилежній стороні є люди → результат піде на підтвердження */
	needsConfirm: boolean
	onClose: () => void
}) {
	const { t } = useTranslation()
	const invalidate = useInvalidateFriendly()
	const [sets, setSets] = useState<SetEntry[]>([emptySet()])
	const [winner, setWinner] = useState<'me' | 'opponent' | null>(null)
	const scoreWinner = matchWinner(sets, 6, 2)
	const effective = winner ?? (scoreWinner === null ? null : scoreWinner === 0 ? 'me' : 'opponent')

	const save = useMutation({
		mutationFn: async () => {
			if (!effective) return
			const { error } = await supabase.rpc('submit_friendly_result', {
				p_match_id: matchId,
				p_i_won: effective === 'me',
				p_score: formatScore(sets, 6),
			})
			if (error) throw error
		},
		onSuccess: async () => {
			await invalidate()
			onClose()
		},
	})

	return (
		<Modal
			open
			onClose={onClose}
			title={t('result.proposeTitle')}
			footer={
				<>
					<Button variant="secondary" onClick={onClose}>
						{t('settings.cancel')}
					</Button>
					<Button loading={save.isPending} disabled={!effective} onClick={() => save.mutate()}>
						{t('result.propose')}
					</Button>
				</>
			}
		>
			<div className="flex flex-col gap-3">
				<p className="text-sm text-text-muted">
					{needsConfirm ? t('result.proposeHint') : t('friendly.resultSoloHint')}
				</p>
				<ScoreInput
					sets={sets}
					onChange={setSets}
					gamesPerSet={6}
					setsToWin={2}
					playerA={myName}
					playerB={opponentName}
				/>
				<RadioCards
					label={t('friendly.whoWon')}
					options={[
						{ value: 'me', label: myName },
						{ value: 'opponent', label: opponentName },
					]}
					value={effective}
					onChange={setWinner}
					columns={2}
				/>
				{save.isError && <p className="text-xs text-danger">{t('common.error')}</p>}
			</div>
		</Modal>
	)
}
