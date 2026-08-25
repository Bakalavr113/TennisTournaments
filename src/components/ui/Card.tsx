import type { HTMLAttributes } from 'react'

export function Card({ className = '', ...props }: HTMLAttributes<HTMLDivElement>) {
	return <div className={`glass rounded-(--radius-lg) p-4 shadow-soft ${className}`} {...props} />
}
