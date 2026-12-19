import { createContext, useContext, useMemo, useState } from 'react'
import { useAppStoreFields } from '@/store/use-app-store-keys'
import { useShallow } from '@/store/shallow'
import { folderWorkspaceKey } from '../../../../../../shared/workspace/identity/workspace-scope'
import type { Worktree } from '../../../../../../shared/worktree/types'
import type {
  WorktreeOccurrencePlan,
  OccurrenceSectionPath
} from '../../../../../../shared/sidebar-list/lineage/worktree-occurrence-plan'
import type { GroupHeaderRow } from '../../../../../../shared/sidebar-list/row-types'
import { isProjectSectionGroupKey } from '../../../../../../shared/sidebar-list/sections/group-keys'
import { getRenderRowKey, type RenderRow } from './render-row'
import {
  unreadCompletions,
  CompletionBadge
} from '../../workspace-card/activity/worktree-completions'
import { ChatDisclosure, CHAT_LIMIT } from '../../workspace-card/activity/ChatDisclosure'

type Summary = { count: number; total: number; expanded: boolean; toggle: () => void }
export const ProjectChatContext = createContext<ReadonlyMap<string, Summary>>(new Map())

export function ProjectChatControls({ row }: { row: GroupHeaderRow }): React.JSX.Element | null {
  const summary = useContext(ProjectChatContext).get(getRenderRowKey(row))
  if (!summary) {
    return null
  }
  return (
    <>
      <CompletionBadge count={summary.count} />
      {summary.total > CHAT_LIMIT && <ChatDisclosure {...summary} />}
    </>
  )
}

type Options = {
  rows: RenderRow[]
  plan: WorktreeOccurrencePlan<Worktree>
  collapsed: ReadonlySet<string>
  active: string | null
  enabled: boolean
}

function membership(plan: Options['plan']) {
  // Occurrences retain the full ancestor path even when the virtual list has no children mounted.
  const groups = new Map<string, Set<string>>()
  for (const entries of plan.bySection.values()) {
    for (const { row, sectionPath } of entries) {
      for (let path: OccurrenceSectionPath | undefined = sectionPath; path; path = path.parent) {
        const members = groups.get(path.key) ?? new Set<string>()
        members.add(row.id)
        groups.set(path.key, members)
      }
    }
  }
  return groups
}

export function useProjectChats({ rows, plan, collapsed, active, enabled }: Options) {
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set())
  const groups = useMemo(() => membership(plan), [plan])
  const unread = useAppStoreFields(
    ['agentStatusByPaneKey', 'acknowledgedAgentsByPaneKey'],
    useShallow((state) =>
      unreadCompletions(state).map(
        (key) => state.agentStatusByPaneKey.projection.row(key)?.tab.worktreeId
      )
    )
  )
  const result = useMemo(() => {
    const summaries = new Map<string, Summary>()
    const hidden = new Set<RenderRow>()
    const unreadIds = new Set(unread)
    for (let i = 0; i < rows.length; i++) {
      const header = rows[i]
      if (header.type !== 'header' || !isProjectSectionGroupKey(header.key)) {
        continue
      }
      const key = getRenderRowKey(header)
      const ids = header.worktreeIds ? new Set(header.worktreeIds) : groups.get(header.key)
      const count = unread.filter((id) => id && ids?.has(id)).length
      const items: { index: number; id: string }[] = []
      if (enabled && !collapsed.has(header.collapseKey ?? header.key)) {
        for (let j = i + 1; j < rows.length; j++) {
          const row = rows[j]
          if (row.type === 'header' || row.type === 'host-header') {
            break
          }
          if (row.type === 'item' && row.depth === 0) {
            items.push({ index: j, id: row.worktree.id })
          }
          if (row.type === 'folder-workspace' && row.depth === 0) {
            items.push({ index: j, id: folderWorkspaceKey(row.folderWorkspace.id) })
          }
        }
      }
      const open = expanded.has(key)
      if (!open && items.length > CHAT_LIMIT) {
        const priority = (id: string) => (id === active ? 2 : unreadIds.has(id) ? 1 : 0)
        const keep = new Set(
          [...items].sort((a, b) => priority(b.id) - priority(a.id)).slice(0, CHAT_LIMIT)
        )
        for (const item of items) {
          if (keep.has(item)) {
            continue
          }
          hidden.add(rows[item.index])
          for (let j = item.index + 1; j < rows.length; j++) {
            const child = rows[j]
            if ((child.type !== 'item' && child.type !== 'folder-workspace') || !child.depth) {
              break
            }
            hidden.add(child)
          }
        }
      }
      summaries.set(key, {
        count,
        total: items.length,
        expanded: open,
        toggle: () =>
          setExpanded((prev) => {
            const next = new Set(prev)
            if (next.has(key)) {
              next.delete(key)
            } else {
              next.add(key)
            }
            return next
          })
      })
    }
    return { rows: hidden.size ? rows.filter((row) => !hidden.has(row)) : rows, summaries }
  }, [rows, groups, unread, expanded, enabled, collapsed, active])
  // Forget a closed section before it can be reopened, including when an ancestor hides it.
  if (expanded.size && [...expanded].some((key) => !result.summaries.get(key)?.total)) {
    setExpanded(new Set([...expanded].filter((key) => result.summaries.get(key)?.total)))
  }
  return result
}
