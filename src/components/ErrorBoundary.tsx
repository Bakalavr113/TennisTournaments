import { Component, type ErrorInfo, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Button, EmptyState } from './ui'

function ErrorFallback() {
	const { t } = useTranslation()
	return (
		<div className="min-h-dvh bg-bg">
			<EmptyState
				illustration={
					<img
						src="/error.webp"
						alt=""
						aria-hidden
						width={240}
						height={250}
						className="h-auto select-none"
						style={{ width: 240, maxWidth: '70vw' }}
						draggable={false}
					/>
				}
				title={t('errorPage.title')}
				description={t('errorPage.description')}
				action={
					<div className="flex flex-wrap justify-center gap-2">
						<Button onClick={() => window.location.reload()}>{t('errorPage.reload')}</Button>
						<Button variant="secondary" onClick={() => window.location.assign('/')}>
							{t('errorPage.home')}
						</Button>
					</div>
				}
			/>
		</div>
	)
}

type State = { hasError: boolean }

/** Last-resort catch for render errors: shows a friendly screen instead of a blank page. */
export class ErrorBoundary extends Component<{ children: ReactNode }, State> {
	state: State = { hasError: false }

	static getDerivedStateFromError(): State {
		return { hasError: true }
	}

	componentDidCatch(error: Error, info: ErrorInfo) {
		console.error('Unhandled render error', error, info.componentStack)
	}

	render() {
		return this.state.hasError ? <ErrorFallback /> : this.props.children
	}
}
