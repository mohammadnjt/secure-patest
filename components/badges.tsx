import { SEVERITY_STYLE, STATUS_STYLE, cn } from '@/lib/ui';

export function SeverityBadge({ severity }: { severity: string }) {
  return <span className={cn('badge', SEVERITY_STYLE[severity])}>{severity}</span>;
}

export function StatusBadge({ status }: { status: string }) {
  return <span className={cn('badge', STATUS_STYLE[status])}>{status.replace(/_/g, ' ')}</span>;
}
