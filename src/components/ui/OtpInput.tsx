import { useRef } from 'react'

/** 6-digit SMS code input: separate boxes, auto-advance, paste support. */
export type OtpInputProps = {
	value: string
	onChange: (code: string) => void
	length?: number
	error?: string
	disabled?: boolean
}

export function OtpInput({ value, onChange, length = 6, error, disabled }: OtpInputProps) {
	const refs = useRef<(HTMLInputElement | null)[]>([])

	const setDigit = (index: number, digit: string) => {
		const chars = value.split('')
		chars[index] = digit
		onChange(chars.join('').slice(0, length))
	}

	return (
		<div className="flex flex-col gap-1.5">
			<fieldset className="m-0 flex gap-2 border-0 p-0" aria-label="Код із SMS">
				{Array.from({ length }, (_, i) => (
					<input
						// biome-ignore lint/suspicious/noArrayIndexKey: fixed-length positional boxes
						key={i}
						ref={(el) => {
							refs.current[i] = el
						}}
						type="text"
						inputMode="numeric"
						autoComplete={i === 0 ? 'one-time-code' : 'off'}
						maxLength={1}
						disabled={disabled}
						aria-invalid={!!error}
						value={value[i] ?? ''}
						onChange={(e) => {
							const d = e.target.value.replace(/\D/g, '').slice(-1)
							setDigit(i, d)
							if (d && i < length - 1) refs.current[i + 1]?.focus()
						}}
						onKeyDown={(e) => {
							if (e.key === 'Backspace' && !value[i] && i > 0) refs.current[i - 1]?.focus()
						}}
						onPaste={(e) => {
							e.preventDefault()
							const pasted = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, length)
							if (pasted) {
								onChange(pasted)
								refs.current[Math.min(pasted.length, length) - 1]?.focus()
							}
						}}
						className={`size-12 rounded-(--radius-md) border bg-surface text-center text-lg font-semibold text-text outline-none transition-colors focus:border-primary focus-visible:ring-2 focus-visible:ring-primary/30 disabled:opacity-50 ${
							error ? 'border-danger' : 'border-border'
						}`}
					/>
				))}
			</fieldset>
			{error && <p className="text-xs text-danger">{error}</p>}
		</div>
	)
}
