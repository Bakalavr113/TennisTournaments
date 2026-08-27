import { uk } from 'date-fns/locale/uk'
import { forwardRef, useId } from 'react'
import DatePicker, { registerLocale } from 'react-datepicker'
import 'react-datepicker/dist/react-datepicker.css'
import { CalendarPlusIcon } from './icons'

registerLocale('uk', uk)

export type DateTimePickerProps = {
	label?: string
	value: Date | null
	onChange: (date: Date | null) => void
	hint?: string
	error?: string
	/** disallow dates before now (default true) */
	futureOnly?: boolean
	placeholder?: string
}

const Trigger = forwardRef<
	HTMLButtonElement,
	{ value?: string; onClick?: () => void; placeholder?: string; invalid?: boolean; id?: string }
>(({ value, onClick, placeholder, invalid, id }, ref) => (
	<button
		id={id}
		ref={ref}
		type="button"
		onClick={onClick}
		aria-invalid={invalid}
		className={`flex min-h-11 w-full items-center justify-between gap-2 rounded-(--radius-md) border bg-surface px-3 text-left text-sm outline-none transition-colors focus:border-primary focus-visible:ring-2 focus-visible:ring-primary/30 ${
			invalid ? 'border-danger' : 'border-border'
		} ${value ? 'text-text' : 'text-text-muted'}`}
	>
		<span>{value || placeholder}</span>
		<CalendarPlusIcon size={16} className="shrink-0 text-text-muted" />
	</button>
))
Trigger.displayName = 'DateTimePickerTrigger'

/** Date + time picker (uk locale, 24h, 15-min steps), styled like Input. Loaded lazily via DateTimePicker.tsx. */
export default function DateTimePickerImpl({
	label,
	value,
	onChange,
	hint,
	error,
	futureOnly = true,
	placeholder = 'Оберіть дату й час',
}: DateTimePickerProps) {
	const id = useId()
	return (
		<div className="flex flex-col gap-1.5">
			{label && (
				<label htmlFor={id} className="text-sm font-medium text-text">
					{label}
				</label>
			)}
			<DatePicker
				selected={value}
				onChange={onChange}
				locale="uk"
				showTimeSelect
				timeFormat="HH:mm"
				timeIntervals={15}
				timeCaption="Час"
				dateFormat="d MMMM yyyy, HH:mm"
				minDate={futureOnly ? new Date() : undefined}
				isClearable
				placeholderText={placeholder}
				customInput={<Trigger id={id} invalid={!!error} placeholder={placeholder} />}
				popperPlacement="bottom-start"
				calendarClassName="tt-datepicker"
			/>
			{error ? (
				<p className="text-xs text-danger">{error}</p>
			) : hint ? (
				<p className="text-xs text-text-muted">{hint}</p>
			) : null}
		</div>
	)
}
