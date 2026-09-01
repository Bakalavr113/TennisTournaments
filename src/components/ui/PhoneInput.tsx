import { useId } from 'react'

/**
 * Ukraine-only phone input: fixed 🇺🇦 +380 prefix block + 9-digit number.
 * `value` is the 9 national digits (e.g. "671234567"); full number = `+380${value}`.
 */
export type PhoneInputProps = {
	value: string
	onChange: (digits: string) => void
	label?: string
	error?: string
	disabled?: boolean
}

function formatUa(digits: string) {
	// XX XXX XX XX
	const parts = [digits.slice(0, 2), digits.slice(2, 5), digits.slice(5, 7), digits.slice(7, 9)]
	return parts.filter(Boolean).join(' ')
}

/**
 * Whatever the keyboard, Contacts autofill or a paste gives us → 9 national digits.
 * iOS suggests the full number ("+380 50 123 45 67"), Android often "0501234567".
 */
export function normalizeUaDigits(raw: string) {
	let digits = raw.replace(/\D/g, '')
	if (digits.startsWith('380')) digits = digits.slice(3)
	else if (digits.length > 9 && digits.startsWith('0')) digits = digits.slice(1)
	else if (digits.length === 10 && digits.startsWith('0')) digits = digits.slice(1)
	return digits.slice(0, 9)
}

export function PhoneInput({ value, onChange, label, error, disabled }: PhoneInputProps) {
	const id = useId()
	return (
		<div className="flex flex-col gap-1.5">
			{label && (
				<label htmlFor={id} className="text-sm font-medium text-text">
					{label}
				</label>
			)}
			<div
				className={`flex items-stretch overflow-hidden rounded-(--radius-md) border bg-surface transition-colors focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/30 ${
					error ? 'border-danger' : 'border-border'
				}`}
			>
				<span className="flex items-center gap-1.5 border-r border-border bg-surface-2 px-3 text-sm font-medium text-text select-none">
					<span aria-hidden>🇺🇦</span>
					+380
				</span>
				<input
					id={id}
					type="tel"
					inputMode="tel"
					// full-number autofill: iOS offers the contact card number, we strip +380 ourselves
					autoComplete="tel"
					name="phone"
					placeholder="67 123 45 67"
					disabled={disabled}
					aria-invalid={!!error}
					value={formatUa(value)}
					onChange={(e) => onChange(normalizeUaDigits(e.target.value))}
					className="min-h-11 flex-1 bg-transparent px-3 text-sm text-text placeholder:text-text-muted outline-none disabled:opacity-50"
				/>
			</div>
			{error && <p className="text-xs text-danger">{error}</p>}
		</div>
	)
}
