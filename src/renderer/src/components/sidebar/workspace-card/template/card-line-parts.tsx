import type { WorktreeCardController } from '../controller/use-worktree-card-controller'
import { useWorktreeCardTitleStatus } from '../surface/worktree-card-title-status'
import { WorktreeCardLineAgent } from '../surface/WorktreeCardLineAgent'
import { WorktreeCardLineEnd } from '../surface/WorktreeCardLineEnd'

type Card = WorktreeCardController

export function CardLineAgent({ card }: { card: Card }): React.JSX.Element | null {
  const status = useWorktreeCardTitleStatus()
  return status ? <WorktreeCardLineAgent card={card} status={status} /> : null
}

export function CardLineEnd({ card }: { card: Card }): React.JSX.Element | null {
  const status = useWorktreeCardTitleStatus()
  return status ? <WorktreeCardLineEnd card={card} status={status} /> : null
}
