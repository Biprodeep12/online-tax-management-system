export function formatInr(value) {
  const num = Number(value || 0);
  return `₹${num.toLocaleString('en-IN', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  })}`;
}

export function formatDate(dateStr) {
  if (!dateStr) return '—';
  const d = new Date(dateStr.endsWith('Z') || dateStr.includes('T') ? dateStr : `${dateStr}Z`);
  if (Number.isNaN(d.getTime())) return dateStr;
  return d.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function formatDateTime(dateStr) {
  if (!dateStr) return '—';
  const d = new Date(dateStr.endsWith('Z') || dateStr.includes('T') ? dateStr : `${dateStr}Z`);
  if (Number.isNaN(d.getTime())) return dateStr;
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatBytes(bytes) {
  if (!bytes) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const STATUS_TONES = {
  draft: 'neutral',
  submitted: 'info',
  e_verified: 'info',
  under_review: 'warning',
  processed: 'success',
  approved: 'success',
  defective: 'danger',
  rejected: 'danger',
  open: 'warning',
  responded: 'info',
  resolved: 'success',
  closed: 'neutral',
  in_progress: 'info',
  active: 'success',
  locked: 'danger',
  suspended: 'danger',
  pending: 'warning',
  refund_initiated: 'info',
  refund_credited: 'success',
  pending_assessment: 'warning',
  no_demand_no_refund: 'neutral',
  SUCCESS: 'success',
};
