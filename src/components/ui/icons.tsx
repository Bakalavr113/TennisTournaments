import type { ReactNode, SVGProps } from 'react'

type IconProps = Omit<SVGProps<SVGSVGElement>, 'children'> & { size?: number }

function Icon({ size = 20, children, ...props }: IconProps & { children: ReactNode }) {
	return (
		<svg
			width={size}
			height={size}
			viewBox="0 0 24 24"
			fill="none"
			stroke="currentColor"
			strokeWidth={1.8}
			strokeLinecap="round"
			strokeLinejoin="round"
			aria-hidden="true"
			{...props}
		>
			{children}
		</svg>
	)
}

export function TrophyIcon(props: IconProps) {
	return (
		<Icon {...props}>
			<path d="M8 21h8M12 17v4M7 4h10v6a5 5 0 0 1-10 0V4Z" />
			<path d="M7 6H4a3 3 0 0 0 3 4M17 6h3a3 3 0 0 1-3 4" />
		</Icon>
	)
}

export function ArchiveIcon(props: IconProps) {
	return (
		<Icon {...props}>
			<rect x="3" y="4" width="18" height="5" rx="1" />
			<path d="M5 9v9a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V9M10 13h4" />
		</Icon>
	)
}

export function UsersIcon(props: IconProps) {
	return (
		<Icon {...props}>
			<circle cx="9" cy="8" r="3.2" />
			<path d="M3.5 19.5c.6-3 2.8-4.7 5.5-4.7s4.9 1.7 5.5 4.7M16 5.2a3.2 3.2 0 0 1 0 5.9M17.5 15c2 .5 3.3 1.9 3.8 4.2" />
		</Icon>
	)
}

export function UserIcon(props: IconProps) {
	return (
		<Icon {...props}>
			<circle cx="12" cy="8" r="3.5" />
			<path d="M5 20c.8-3.4 3.5-5.3 7-5.3s6.2 1.9 7 5.3" />
		</Icon>
	)
}

export function SettingsIcon(props: IconProps) {
	return (
		<Icon {...props}>
			<circle cx="12" cy="12" r="3" />
			<path d="M19.4 15a1.7 1.7 0 0 0 .34 1.87l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.7 1.7 0 0 0-1.87-.34 1.7 1.7 0 0 0-1.03 1.56V21a2 2 0 1 1-4 0v-.09A1.7 1.7 0 0 0 9 19.35a1.7 1.7 0 0 0-1.87.34l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.7 1.7 0 0 0 .34-1.87 1.7 1.7 0 0 0-1.55-1.03H3a2 2 0 1 1 0-4h.09A1.7 1.7 0 0 0 4.65 9a1.7 1.7 0 0 0-.34-1.87l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.7 1.7 0 0 0 9 4.65a1.7 1.7 0 0 0 1.03-1.56V3a2 2 0 1 1 4 0v.09c0 .68.4 1.29 1.03 1.56a1.7 1.7 0 0 0 1.87-.34l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.7 1.7 0 0 0-.34 1.87c.27.62.88 1.03 1.56 1.03H21a2 2 0 1 1 0 4h-.09c-.68 0-1.29.4-1.56 1.03Z" />
		</Icon>
	)
}

export function LogoutIcon(props: IconProps) {
	return (
		<Icon {...props}>
			<path d="M9 21H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h3M16 17l5-5-5-5M21 12H9" />
		</Icon>
	)
}

export function SearchIcon(props: IconProps) {
	return (
		<Icon {...props}>
			<circle cx="11" cy="11" r="7" />
			<path d="m21 21-4.3-4.3" />
		</Icon>
	)
}

export function CalendarPlusIcon(props: IconProps) {
	return (
		<Icon {...props}>
			<rect x="3" y="5" width="18" height="16" rx="2" />
			<path d="M8 3v4M16 3v4M3 10h18M12 13.5v5M9.5 16h5" />
		</Icon>
	)
}

export function HelpIcon(props: IconProps) {
	return (
		<Icon {...props}>
			<circle cx="12" cy="12" r="9" />
			<path d="M9.3 9.2a2.8 2.8 0 0 1 5.5.7c0 1.8-2.8 2.3-2.8 3.9M12 17.2v.1" />
		</Icon>
	)
}

export function MailIcon(props: IconProps) {
	return (
		<Icon {...props}>
			<rect x="3" y="5" width="18" height="14" rx="2" />
			<path d="m4 7 8 6 8-6" />
		</Icon>
	)
}

export function DotsIcon(props: IconProps) {
	return (
		<Icon {...props}>
			<circle cx="12" cy="5.5" r="1" fill="currentColor" />
			<circle cx="12" cy="12" r="1" fill="currentColor" />
			<circle cx="12" cy="18.5" r="1" fill="currentColor" />
		</Icon>
	)
}

export function LocationIcon(props: IconProps) {
	return (
		<Icon {...props}>
			<path d="M12 21s7-5.6 7-11a7 7 0 1 0-14 0c0 5.4 7 11 7 11Z" />
			<circle cx="12" cy="10" r="2.6" />
		</Icon>
	)
}

export function InfoIcon(props: IconProps) {
	return (
		<Icon {...props}>
			<circle cx="12" cy="12" r="9" />
			<path d="M12 11v5M12 8v.1" />
		</Icon>
	)
}

/** Tennis ball — used as the app logo mark. */
export function TennisBallIcon(props: IconProps) {
	return (
		<Icon {...props}>
			<circle cx="12" cy="12" r="9" />
			<path d="M5.6 5.2c3.2 2.7 3.2 10.9 0 13.6M18.4 5.2c-3.2 2.7-3.2 10.9 0 13.6" />
		</Icon>
	)
}

export function BellIcon(props: IconProps) {
	return (
		<Icon {...props}>
			<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
			<path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
		</Icon>
	)
}

export function ClockIcon(props: IconProps) {
	return (
		<Icon {...props}>
			<circle cx="12" cy="12" r="9" />
			<path d="M12 7v5l3 2" />
		</Icon>
	)
}
