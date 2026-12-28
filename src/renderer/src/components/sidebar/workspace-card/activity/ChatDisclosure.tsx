import { ChevronDown, ChevronUp } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'
import {
  stopRepoHeaderKeyboardToggle,
  handleRepoHeaderActionPointerDown
} from '../../worktree-list/rows/header-event-guards'

export const CHAT_LIMIT = 5

export function ChatDisclosure({
  total,
  expanded,
  toggle
}: {
  total: number
  expanded: boolean
  toggle: () => void
}): React.JSX.Element {
  const t = useTranslate()
  const remaining = total - CHAT_LIMIT
  const label = expanded
    ? t('sidebar.completions.less', 'Show less')
    : t('sidebar.completions.more', 'Load more ({{remaining}})', { remaining })
  const Icon = expanded ? ChevronUp : ChevronDown
  return (
    <Button
      type="button"
      size="sm"
      variant="ghost"
      className="h-6 shrink-0"
      aria-expanded={expanded}
      aria-label={label}
      title={label}
      onPointerDown={handleRepoHeaderActionPointerDown}
      onKeyDown={stopRepoHeaderKeyboardToggle}
      onClick={(e) => {
        e.stopPropagation()
        toggle()
      }}
    >
      {!expanded && <span>+{remaining}</span>}
      <Icon className="size-4" aria-hidden />
    </Button>
  )
}
