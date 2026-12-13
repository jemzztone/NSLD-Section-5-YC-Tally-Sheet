import { Lock, FileEdit, Radio, CheckCircle2, Globe } from 'lucide-react';

const STATUS_META = {
  draft: { label: 'Draft', cls: 'badge-draft', Icon: FileEdit },
  open: { label: 'Open for Judging', cls: 'badge-open', Icon: Radio },
  finalized: { label: 'Finalized', cls: 'badge-finalized', Icon: CheckCircle2 },
  published: { label: 'Published', cls: 'badge-published', Icon: Globe },
};

export function StatusBadge({ status }) {
  const m = STATUS_META[status] || STATUS_META.draft;
  const Icon = m.Icon;
  return (
    <span className={`badge ${m.cls}`}>
      <Icon size={13} aria-hidden="true" />
      {m.label}
    </span>
  );
}

export function LockedBadge() {
  return (
    <span className="badge badge-locked" title="Configuration locked because at least one judge sheet was submitted">
      <Lock size={12} aria-hidden="true" />
      Config Locked
    </span>
  );
}
