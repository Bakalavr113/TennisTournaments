import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import i18n from 'i18next'
import { useState } from 'react'
import { describe, expect, it } from 'vitest'
import { emptySet, type SetEntry } from '../../lib/score'
import { ScoreInput } from './ScoreInput'

function Harness({ setsToWin = 2, gamesPerSet = 6 }: { setsToWin?: number; gamesPerSet?: number }) {
	const [sets, setSets] = useState<SetEntry[]>([emptySet()])
	return (
		<ScoreInput
			sets={sets}
			onChange={setSets}
			gamesPerSet={gamesPerSet}
			setsToWin={setsToWin}
			playerA="Андрій"
			playerB="Богдан"
		/>
	)
}

const setInput = (n: number) => screen.getAllByPlaceholderText('6:4')[n]
const winnerName = (name: string) => screen.getByText(name, { selector: 'b' })

describe('<ScoreInput>', () => {
	it('masks "64" into "6:4" and reveals the next set only when a set is complete', async () => {
		const user = userEvent.setup()
		render(<Harness />)
		expect(screen.getAllByPlaceholderText('6:4')).toHaveLength(1)
		await user.type(setInput(0), '64')
		expect(setInput(0)).toHaveValue('6:4')
		expect(screen.getAllByPlaceholderText('6:4')).toHaveLength(2)
		expect(screen.queryByText(new RegExp(i18n.t('score.winner')))).not.toBeInTheDocument()
	})

	it('asks for a tie-break at 6:6 and names the winner after two sets', async () => {
		const user = userEvent.setup()
		render(<Harness />)
		await user.type(setInput(0), '66')
		const tb = screen.getByPlaceholderText('7-5')
		await user.type(tb, '7-3')
		await user.type(setInput(1), '63')
		expect(screen.getByText(new RegExp(i18n.t('score.winner')))).toBeInTheDocument()
		expect(winnerName('Андрій')).toBeInTheDocument()
	})

	it('caps games at games+1 and offers a super tie-break for the decider', async () => {
		const user = userEvent.setup()
		render(<Harness />)
		await user.type(setInput(0), '99')
		expect(setInput(0)).toHaveValue('7:7')
		await user.clear(setInput(0))
		await user.type(setInput(0), '64')
		await user.type(setInput(1), '46')
		// decider = 3rd set → super tie-break checkbox
		const cb = screen.getByLabelText(i18n.t('score.superTiebreak'))
		await user.click(cb)
		await user.type(screen.getByPlaceholderText('10-7'), '10-8')
		expect(winnerName('Андрій')).toBeInTheDocument()
	})

	it('one-set format (до 4) finishes after a single set', async () => {
		const user = userEvent.setup()
		render(<Harness setsToWin={1} gamesPerSet={4} />)
		await user.type(screen.getByPlaceholderText('4:4'), '24')
		expect(winnerName('Богдан')).toBeInTheDocument()
		expect(screen.getAllByPlaceholderText('4:4')).toHaveLength(1)
	})
})
