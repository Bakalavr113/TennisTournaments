import { format } from 'date-fns'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { DateRange, RangeKey } from '../../lib/analytics'
import { Input } from './Input'
import { CalendarPlusIcon } from './icons'

const KEYS: RangeKey[] = ['month', '3m', '6m', 'year', 'all', 'custom']
const LABEL: Record<RangeKey, string> = {
	month: 'profile.rangeMonth',
	'3m': 'profile.range3m',
	'6m': 'profile.range6m',
	year: 'profile.rangeYear',
	all: 'profile.rangeAll',
	custom: 'profile.rangeCustom',
}
const toInput = (d: Date | null) => (d ? format(d, 'yyyy-MM-dd') : '')
const fmt = (d: Date | null) =>
	d ? d.toLocaleDateString('uk-UA', { day: 'numeric', month: 'short', year: '2-digit' }) : '…'

/** Compact «📅 Останні 30 днів» pill with a preset list and a custom from/to range. */
export function RangePicker({
	value,
	custom,
	onChange,
}: {
	value: RangeKey
	custom: DateRange
	onChange: (key: RangeKey, custom: DateRange) => void
}) {
	const { t } = useTranslation()
	const [open, setOpen] = useState(false)
	const ref = useRef<HTMLDivElement>(null)

	useEffect(() => {
		if (!open) return
		const onDown = (e: MouseEvent) => {
			if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false)
		}
		const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
		document.addEventListener('mousedown', onDown)
		document.addEventListener('keydown', onKey)
		return () => {
			document.removeEventListener('mousedown', onDown)
			document.removeEventListener('keydown', onKey)
		}
	}, [open])

	const label =
		value === 'custom' && (custom.from || custom.to)
			? `${fmt(custom.from)} — ${fmt(custom.to)}`
			: t(LABEL[value])

	return (
		<div ref={ref} className="relative">
			<button
				type="button"
				aria-haspopup="listbox"
				aria-expanded={open}
				onClick={() => setOpen((v) => !v)}
				className="glass inline-flex min-h-9 items-center gap-2 rounded-full px-3.5 text-sm font-medium text-text shadow-soft transition-colors hover:border-primary"
			>
				<CalendarPlusIcon size={16} />
				{label}
			</button>
			{open && (
				<div className="glass-strong absolute right-0 top-11 z-50 flex w-64 flex-col gap-1 rounded-(--radius-md) p-1.5 shadow-soft">
					{KEYS.map((key) => (
						<button
							key={key}
							type="button"
							role="option"
							aria-selected={key === value}
							onClick={() => {
								onChange(key, custom)
								if (key !== 'custom') setOpen(false)
							}}
							className={`rounded-(--radius-sm) px-3 py-2 text-left text-sm transition-colors hover:bg-surface-2 ${
								key === value ? 'bg-surface font-medium text-text' : 'text-text-muted'
							}`}
						>
							{t(LABEL[key])}
						</button>
					))}
					{value === 'custom' && (
						<div className="grid grid-cols-2 gap-2 border-t border-border p-2 pt-3">
							<Input
								type="date"
								label={t('profile.rangeFrom')}
								value={toInput(custom.from)}
								max={toInput(custom.to) || undefined}
								onChange={(e) =>
									onChange('custom', {
										...custom,
										from: e.target.value ? new Date(`${e.target.value}T00:00:00`) : null,
									})
								}
							/>
							<Input
								type="date"
								label={t('profile.rangeTo')}
								value={toInput(custom.to)}
								min={toInput(custom.from) || undefined}
								onChange={(e) =>
									onChange('custom', {
										...custom,
										to: e.target.value ? new Date(`${e.target.value}T23:59:59`) : null,
									})
								}
							/>
						</div>
					)}
				</div>
			)}
		</div>
	)
}
