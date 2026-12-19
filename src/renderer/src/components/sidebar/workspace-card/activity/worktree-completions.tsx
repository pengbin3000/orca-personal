import { useCallback } from 'react'
import { useAppStoreFields } from '@/store/use-app-store-keys'
import { useShallow } from '@/store/shallow'
import { isAgentSubjectUnread } from '@/attention/agent-attention-acknowledgement'
import type { AppState } from '@/store/types'
import { readAgentRowTurnRecords } from '@/components/dashboard/rows/dashboard-row-bucket'
import { useTranslate } from '@/i18n/use-translate'
import { Badge } from '@/components/ui/badge'
import { useAgentPresentation } from './useWorktreeAgentRows'
import { useHostRootKeys } from './use-worktree-agent-host-roots'
import { agentRowDisplayDotState } from '../../../../../../shared/agent-row-dot-state'
import type { ExecutionHostId } from '../../../../../../shared/execution-host/execution-host'

export function unreadCompletions(
  state: Pick<AppState, 'agentStatusByPaneKey' | 'acknowledgedAgentsByPaneKey'>,
  roots?: readonly string[]
): string[] {
  const records = readAgentRowTurnRecords(state)
  const projection = state.agentStatusByPaneKey.projection
  const unread: string[] = []
  for (const key of roots ?? state.agentStatusByPaneKey.keys()) {
    if (!isAgentSubjectUnread(records, key)) {
      continue
    }
    const row = projection.row(key)
    if (!row || row.rowSource !== 'live' || agentRowDisplayDotState(row) !== 'done') {
      continue
    }
    if (roots || projection.display.roots(row.tab.worktreeId).includes(key)) {
      unread.push(key)
    }
  }
  return unread
}

export function useUnreadCompletions(roots: readonly string[]): string[] {
  return useAppStoreFields(
    ['agentStatusByPaneKey', 'acknowledgedAgentsByPaneKey'],
    useShallow((state) => unreadCompletions(state, roots))
  )
}

export function CompletionCount({
  worktreeId,
  hostId
}: {
  worktreeId: string
  hostId?: ExecutionHostId
}): React.JSX.Element | null {
  const all = useAgentPresentation(
    `roots\0${worktreeId}`,
    useCallback((p) => p.display.roots(worktreeId), [worktreeId])
  )
  const roots = useHostRootKeys(worktreeId, hostId, all)
  const count = useUnreadCompletions(roots).length
  return <CompletionBadge count={count} />
}

export function CompletionBadge({ count }: { count: number }): React.JSX.Element | null {
  const t = useTranslate()
  if (!count) {
    return null
  }
  const title = t('sidebar.completions.unread', '{{count}} completed and unread', { count })
  return (
    <Badge variant="destructive" title={title} aria-label={title}>
      {count}
    </Badge>
  )
}
