import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { Button, Card, Spinner } from '../../components/ui'
import { supabase } from '../../lib/supabase'

export function MessagesTab() {
	const { t } = useTranslation()
	const queryClient = useQueryClient()

	const { data: messages, isLoading } = useQuery({
		queryKey: ['admin-messages'],
		queryFn: async () => {
			const { data, error } = await supabase
				.from('contact_messages')
				.select('*')
				.order('created_at', { ascending: false })
			if (error) throw error
			return data
		},
	})

	const remove = useMutation({
		mutationFn: async (id: string) => {
			const { error } = await supabase.from('contact_messages').delete().eq('id', id)
			if (error) throw error
		},
		onSuccess: () => queryClient.invalidateQueries({ queryKey: ['admin-messages'] }),
	})

	if (isLoading) {
		return (
			<div className="flex min-h-[30dvh] items-center justify-center text-text-muted">
				<Spinner size={24} />
			</div>
		)
	}

	return (
		<div className="flex flex-col gap-4">
			{(messages ?? []).length === 0 && (
				<Card className="p-6 text-center text-sm text-text-muted">{t('common.empty')}</Card>
			)}
			{(messages ?? []).map((message) => (
				<Card key={message.id} className="flex flex-col gap-2 p-4">
					<div className="flex flex-wrap items-center gap-2">
						<span className="text-sm font-medium">{message.name}</span>
						{message.contact && <span className="text-xs text-text-muted">{message.contact}</span>}
						<span className="flex-1" />
						<span className="text-xs text-text-muted">
							{new Date(message.created_at).toLocaleString('uk-UA')}
						</span>
					</div>
					<p className="whitespace-pre-wrap text-sm text-text">{message.message}</p>
					<div className="flex justify-end">
						<Button
							size="sm"
							variant="ghost"
							loading={remove.isPending}
							onClick={() => remove.mutate(message.id)}
						>
							{t('adminM.markHandled')}
						</Button>
					</div>
				</Card>
			))}
		</div>
	)
}
