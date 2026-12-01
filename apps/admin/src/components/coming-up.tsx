import type { ReactNode } from 'react';
import { Card, EmptyState, PageHeader } from '@kfe/ui';

/** Page frame for console sections whose live data lands in a later task. */
export function ComingUp({
  title,
  description,
  emptyTitle,
  emptyText,
  task,
  actions,
}: {
  title: string;
  description: string;
  emptyTitle: string;
  emptyText: string;
  task: string;
  actions?: ReactNode;
}) {
  return (
    <>
      <PageHeader title={title} description={description} actions={actions} />
      <Card>
        <EmptyState
          title={emptyTitle}
          description={emptyText}
          action={<span className="text-xs font-medium text-ink-faint">Built in {task}</span>}
        />
      </Card>
    </>
  );
}
