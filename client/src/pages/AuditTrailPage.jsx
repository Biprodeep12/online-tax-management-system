import React, { useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { apiRequest } from '../lib/api';
import { formatDateTime } from '../lib/format';
import { Badge, Button, Card, SectionHeader } from '../components/UiPrimitives';

export function AuditTrailPage() {
  const [logs, setLogs] = useState([]);
  const [loading, setLoading] = useState(true);

  async function load() {
    setLoading(true);
    try {
      const res = await apiRequest('/api/admin/audit-logs?limit=150');
      setLogs(res.logs || []);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  return (
    <div className="space-y-6">
      <SectionHeader
        title="System Audit Trail (FR-9.4)"
        subtitle="Immutable timestamped log of create, update, submit, payment & review events"
        action={
          <Button size="sm" variant="secondary" onClick={load}>
            <RefreshCw className="w-3.5 h-3.5" /> Refresh
          </Button>
        }
      />

      <Card className="overflow-hidden">
        {loading ? (
          <div className="py-12 text-center text-sm text-slate-400">Loading audit logs...</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead>
                <tr className="border-b border-slate-100 text-slate-500">
                  <th className="px-4 py-3 font-medium">Timestamp</th>
                  <th className="px-4 py-3 font-medium">Actor PAN / Role</th>
                  <th className="px-4 py-3 font-medium">Action</th>
                  <th className="px-4 py-3 font-medium">Entity</th>
                  <th className="px-4 py-3 font-medium">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {logs.map((l) => (
                  <tr key={l.id} className="hover:bg-slate-50/50">
                    <td className="px-4 py-2.5 text-slate-500 whitespace-nowrap">
                      {formatDateTime(l.created_at)}
                    </td>
                    <td className="px-4 py-2.5">
                      <span className="font-mono-num font-medium text-slate-900">{l.user_pan || 'SYSTEM'}</span>
                      <span className="ml-1.5 text-slate-400">({l.user_role})</span>
                    </td>
                    <td className="px-4 py-2.5">
                      <Badge tone="neutral">{l.action}</Badge>
                    </td>
                    <td className="px-4 py-2.5 text-slate-600">
                      {l.entity_type} {l.entity_id ? `#${l.entity_id}` : ''}
                    </td>
                    <td className="px-4 py-2.5 font-mono-num text-[11px] text-slate-500 max-w-md truncate">
                      {JSON.stringify(l.details)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
