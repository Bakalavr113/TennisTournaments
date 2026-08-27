import { lazy, Suspense } from 'react'
import type { DateTimePickerProps } from './DateTimePicker.impl'
import { CalendarPlusIcon } from './icons'

export type { DateTimePickerProps } from './DateTimePicker.impl'

// react-datepicker + date-fns locale are ~150 KB — only the admin form and a few sub-screens
// need them, so the real picker is a separate chunk; the barrel export stays cheap.
const Impl = lazy(() => import('./DateTimePicker.impl'))

function Skeleton({ label, placeholder }: Pick<DateTimePickerProps, 'label' | 'placeholder'>) {
	return (
		<div className="flex flex-col gap-1.5">
			{label && <span className="text-sm font-medium text-text">{label}</span>}
			<div className="flex min-h-11 w-full items-center justify-between gap-2 rounded-(--radius-md) border border-border bg-surface px-3 text-sm text-text-muted">
				<span>{placeholder ?? 'Оберіть дату й час'}</span>
				<CalendarPlusIcon size={16} className="shrink-0" />
			</div>
		</div>
	)
}

/** Date + time picker (uk locale, 24h, 15-min steps), styled like Input. */
export function DateTimePicker(props: DateTimePickerProps) {
	return (
		<Suspense fallback={<Skeleton label={props.label} placeholder={props.placeholder} />}>
			<Impl {...props} />
		</Suspense>
	)
}
