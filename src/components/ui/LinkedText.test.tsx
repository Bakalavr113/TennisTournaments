import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { LinkedText, phoneHref } from './LinkedText'

describe('<LinkedText>', () => {
	it('turns the ways organisers write a number into tel: links', () => {
		render(
			<p>
				<LinkedText text={'Запис: 050 111 22 33\nТренер — +380 (95) 222 33 44, або 0953334455.'} />
			</p>,
		)
		const links = screen.getAllByRole('link')
		expect(links.map((a) => a.getAttribute('href'))).toEqual([
			'tel:+380501112233',
			'tel:+380952223344',
			'tel:+380953334455',
		])
		expect(links[0]).toHaveTextContent('050 111 22 33')
	})

	it('leaves prices, dates and short numbers alone', () => {
		render(<LinkedText text="Внесок 3000 грн, 10 жовтня, 1 сет до 6 геймів" />)
		expect(screen.queryByRole('link')).toBeNull()
	})

	it('normalises to +380 and nine digits', () => {
		expect(phoneHref('38 (067) 123-45-67')).toBe('tel:+380671234567')
	})
})
