import { Button } from '@/components/ui/button'
import { useUnreadCompletions } from './worktree-completions'
import { agentRowDisplayDotState } from '../../../../../../shared/agent-row-dot-state'
import type { BranchContext } from './worktree-agent-branch-context'
import React, { useCallback, useMemo } from 'react'
import { useAppStoreEntry } from '@/store/use-app-store-keys'
import { agentAttentionTurnAt } from '@/attention/agent-attention-acknowledgement'
import DashboardAgentRow from '@/components/dashboard/DashboardAgentRow'
import { useAgentPresentation, useWorktreeAgentRow } from './useWorktreeAgentRows'
import { cn } from '@/lib/class-names'
import { CompactAgentExpansion } from './worktree-card-compact-agents'
import { CompactAgentRow } from './worktree-card-compact-agent-row'
import { useTranslate } from '@/i18n/use-translate'
import { opensClaudeParentConversation } from '@/lib/agent-session/navigation/claude-agent-row-view'
import { IdleChildAgentGroupRow } from './worktree-card-idle-child-agents'
import type { AgentChildren } from '@/store/slices/agent-status/projection/agent-row-display-model'
import type { DashboardAgentRow as AgentRow } from '@/components/dashboard/rows/dashboard-agent-row'

const AgentBranches = React.memo(function AgentBranches({
  keysToRender,
  context,
  timerActive,
  root = false
}: {
  keysToRender: readonly string[]
  context: BranchContext
  timerActive: boolean
  root?: boolean
}) {
  return (
    <>
      {keysToRender.map((key) => (
        <AgentBranch
          key={key}
          paneKey={key}
          context={context}
          timerActive={timerActive}
          root={root}
        />
      ))}
    </>
  )
})
const AgentBranch = React.memo(function AgentBranch({
  paneKey,
  context,
  timerActive,
  root
}: {
  paneKey: string
  context: BranchContext
  timerActive: boolean
  root: boolean
}) {
  const row = useWorktreeAgentRow(paneKey)
  const children = useAgentPresentation(
    `children\0${paneKey}`,
    useCallback((p) => p.display.children(paneKey), [paneKey])
  )
  const focusedDescendant = useAgentPresentation(
    `children\0${paneKey}`,
    useCallback(
      (p) => {
        const seen = new Set<string>()
        for (
          let key = context.focusedPaneKey;
          key && !seen.has(key);
          key = p.row(key)?.lineage?.parentPaneKey ?? null
        ) {
          if (key === paneKey) {
            return true
          }
          seen.add(key)
        }
        return false
      },
      [context.focusedPaneKey, paneKey]
    )
  )
  const acknowledgedAt = useAppStoreEntry('acknowledgedAgentsByPaneKey', paneKey) ?? 0
  const t = useTranslate()
  if (!row) {
    return null
  }
  const compact = context.agentActivityDisplayMode === 'compact',
    expanded = Boolean(context.targets) || context.expansion.expandedLineageParents.has(paneKey)
  const hasChildren = children.keys.length > 0,
    idleExpanded = context.expansion.expandedIdleChildGroups.has(paneKey)
  const target = context.targets
    ? (context.targets.get(paneKey) ?? {
        status: 'disabled' as const,
        disabledReason: t(
          'auto.components.sidebar.WorktreeCardAgents.agentUnavailable',
          'Agent is not available'
        )
      })
    : undefined
  const common = {
    agent: row,
    showModel: context.showAgentModels,
    now: context.now,
    isUnvisited: row.rowSource === 'live' && acknowledgedAt < agentAttentionTurnAt(row.entry),
    onActivate: context.onActivate,
    childAgentCount: hasChildren ? children.keys.length : undefined,
    childAgentsExpanded: expanded,
    collapsedChildAgentsState: hasChildren && !expanded ? children.signal : undefined,
    onToggleChildAgents:
      hasChildren && !context.targets ? () => context.toggleLineage(paneKey) : undefined,
    isFocusedPane: paneKey === context.focusedPaneKey || (!expanded && focusedDescendant),
    sendTargetStatus: target?.status,
    sendTargetDisabledReason: target?.disabledReason,
    onSendTargetClick: context.targets ? context.onSend : undefined
  }
  const completed = common.isUnvisited && agentRowDisplayDotState(row) === 'done'
  const childList = (
    <AgentBranchChildren
      row={row}
      childState={children}
      context={context}
      timerActive={timerActive && expanded}
      idleExpanded={idleExpanded}
    />
  )
  return (
    <div
      className={cn(
        compact && 'min-w-0',
        compact && root && 'ms-2',
        completed && 'rounded-md border-s-2 border-destructive bg-destructive/10'
      )}
    >
      {completed && (
        <div className="px-2 text-[11px] font-semibold text-destructive">
          {t('sidebar.completions.done', 'Completed ? Unread')}
        </div>
      )}
      {compact ? (
        <CompactAgentRow
          {...common}
          parentConversationDescription={
            opensClaudeParentConversation(row)
              ? t('auto.lib.claudeAgentRowView.openParentConversation', 'Open parent conversation')
              : undefined
          }
          cacheTimerActive={timerActive}
        />
      ) : (
        <DashboardAgentRow
          {...common}
          onDismiss={context.onDismiss}
          stateDotSize="sm"
          hideExpand
          hideLineageConnectors
        />
      )}
      {hasChildren ? (
        compact ? (
          <CompactAgentExpansion expanded={expanded}>
            <div className="worktree-agent-lineage-children flex flex-col gap-0.5">{childList}</div>
          </CompactAgentExpansion>
        ) : expanded ? (
          <div className="worktree-agent-lineage-children">{childList}</div>
        ) : null
      ) : null}
    </div>
  )
})
const AgentBranchChildren = React.memo(
  function AgentBranchChildren({
    row,
    childState: children,
    context,
    timerActive,
    idleExpanded
  }: {
    row: AgentRow
    childState: AgentChildren
    context: BranchContext
    timerActive: boolean
    idleExpanded: boolean
  }) {
    const compact = context.agentActivityDisplayMode === 'compact',
      active = context.targets ? children.keys : children.active,
      idle = context.targets ? [] : children.idle
    return (
      <>
        <AgentBranches keysToRender={active} context={context} timerActive={timerActive} />
        {idle.length > 0 ? (
          <>
            <IdleChildAgentGroupRow
              count={idle.length}
              expanded={idleExpanded}
              onToggle={() => context.toggleIdle(row.paneKey)}
              layout={compact ? 'compact' : 'full'}
              ariaLevel={(row.lineage?.depth ?? 0) + 2}
            />
            {compact ? (
              <CompactAgentExpansion expanded={idleExpanded}>
                <AgentBranches
                  keysToRender={idle}
                  context={context}
                  timerActive={timerActive && idleExpanded}
                />
              </CompactAgentExpansion>
            ) : idleExpanded ? (
              <AgentBranches keysToRender={idle} context={context} timerActive={timerActive} />
            ) : null}
          </>
        ) : null}
      </>
    )
  },
  (before, after) =>
    before.row.paneKey === after.row.paneKey &&
    before.row.lineage === after.row.lineage &&
    before.childState === after.childState &&
    before.context === after.context &&
    before.timerActive === after.timerActive &&
    before.idleExpanded === after.idleExpanded
)

const PAGE_SIZE = 5

export function PagedChats({
  roots,
  context,
  timerActive
}: {
  roots: readonly string[]
  context: BranchContext
  timerActive: boolean
}) {
  const t = useTranslate()
  const [limit, setLimit] = React.useState(PAGE_SIZE)
  const unread = useUnreadCompletions(roots)
  const ordered = useMemo(() => {
    const first = new Set(unread)
    if (context.focusedPaneKey && roots.includes(context.focusedPaneKey)) {
      first.add(context.focusedPaneKey)
    }
    return [...first, ...roots.filter((key) => !first.has(key))]
  }, [roots, unread, context.focusedPaneKey])
  if (context.targets) {
    return <AgentBranches keysToRender={roots} context={context} timerActive={timerActive} root />
  }
  return (
    <>
      <AgentBranches
        keysToRender={ordered.slice(0, limit)}
        context={context}
        timerActive={timerActive}
        root
      />
      {roots.length > PAGE_SIZE && (
        <div className="flex items-center justify-center gap-1">
          {roots.length > limit && (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="h-6 text-xs"
              onClick={() => setLimit((n) => n + PAGE_SIZE)}
            >
              {t('sidebar.completions.more', 'Load more ({{remaining}})', {
                remaining: roots.length - limit
              })}
            </Button>
          )}
          {limit > PAGE_SIZE && (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="h-6 text-xs"
              onClick={() => setLimit(PAGE_SIZE)}
            >
              {t('sidebar.completions.less', 'Show less')}
            </Button>
          )}
        </div>
      )}
    </>
  )
}
