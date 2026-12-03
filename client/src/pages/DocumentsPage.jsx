import React, { useEffect, useState, useCallback } from 'react';
import { Upload, Download, Trash2, Search, Eye, FolderLock, Lock } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiRequest, downloadWithAuth, getToken } from '../lib/api';
import { formatBytes, formatDate } from '../lib/format';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  Field,
  Input,
  Modal,
  SectionHeader,
  Select,
} from '../components/UiPrimitives';

export function DocumentsPage() {
  const { assessmentYear, showToast } = useAuth();
  const [docs, setDocs] = useState([]);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('Form 16');
  const [file, setFile] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [previewDoc, setPreviewDoc] = useState(null);

  const load = useCallback(async () => {
    try {
      const res = await apiRequest(`/api/documents?q=${encodeURIComponent(search)}`);
      setDocs(res.documents || []);
    } catch (err) {
      showToast(err.message, 'danger');
    }
  }, [search, showToast]);

  useEffect(() => {
    load();
  }, [load]);

  async function handleUpload(e) {
    e.preventDefault();
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      showToast('File size must be under 5 MB (FR-7.1).', 'danger');
      return;
    }

    setUploading(true);
    try {
      const formData = new FormData();
      formData.append('file', file);
      formData.append('assessment_year', assessmentYear);
      formData.append('category', category);

      await apiRequest('/api/documents/upload', { method: 'POST', body: formData });
      setFile(null);
      e.target.reset();
      showToast('Document encrypted (AES-256-GCM) and stored.');
      load();
    } catch (err) {
      showToast(err.message, 'danger');
    } finally {
      setUploading(false);
    }
  }

  async function handleDelete(id) {
    try {
      await apiRequest(`/api/documents/${id}`, { method: 'DELETE' });
      showToast('Document deleted.');
      load();
    } catch (err) {
      showToast(err.message, 'danger');
    }
  }

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Encrypted Documents Vault"
        subtitle="Upload Form 16, 80C/80D investment proofs & notice attachments (AES-256-GCM encrypted at rest)"
      />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <Card className="p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900">Upload Document</h2>
            <span className="inline-flex items-center gap-1 text-[11px] text-emerald-700 font-medium">
              <Lock className="w-3 h-3" /> AES-256
            </span>
          </div>

          <form onSubmit={handleUpload} className="space-y-3.5">
            <Field label="Document Category">
              <Select value={category} onChange={(e) => setCategory(e.target.value)}>
                <option value="Form 16">Form 16 (Salary TDS Certificate)</option>
                <option value="80C Proof">Section 80C Investment Proof</option>
                <option value="80D Health">Section 80D Health Insurance</option>
                <option value="Home Loan">Home Loan Interest Certificate</option>
                <option value="Notice Response">Notice / Assessment Attachment</option>
                <option value="Other">Other Supporting Document</option>
              </Select>
            </Field>
            <Field label="File (PDF, JPG, PNG up to 5 MB)">
              <input
                type="file"
                accept=".pdf,.jpg,.jpeg,.png"
                onChange={(e) => setFile(e.target.files?.[0] || null)}
                className="w-full text-xs text-slate-600 file:mr-3 file:py-2 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-medium file:bg-slate-100 file:text-slate-800 hover:file:bg-slate-200"
                required
              />
            </Field>
            <Button type="submit" className="w-full" disabled={uploading || !file}>
              <Upload className="w-4 h-4" /> {uploading ? 'Encrypting & Uploading...' : 'Encrypt & Store Document'}
            </Button>
          </form>
        </Card>

        <Card className="lg:col-span-2 overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <h2 className="text-sm font-semibold text-slate-900">Your Stored Documents</h2>
            <div className="relative w-full sm:w-64">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
              <Input
                placeholder="Search name or category..."
                className="pl-8 py-1.5 text-xs"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
          </div>

          {docs.length === 0 ? (
            <EmptyState
              icon={FolderLock}
              title="No documents uploaded"
              description="Upload PDF, JPG, or PNG files up to 5 MB. Only you can decrypt and manage them."
            />
          ) : (
            <div className="divide-y divide-slate-100">
              {docs.map((doc) => (
                <div key={doc.id} className="px-5 py-3.5 flex items-center justify-between gap-4 hover:bg-slate-50/50">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-900 truncate">{doc.original_name}</p>
                    <div className="flex items-center gap-2 mt-1">
                      <Badge tone="neutral">{doc.category}</Badge>
                      <span className="text-[11px] text-slate-400">
                        {doc.assessment_year} · {formatBytes(doc.size_bytes)} · {formatDate(doc.created_at)}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <Button size="sm" variant="ghost" onClick={() => setPreviewDoc(doc)} title="Preview">
                      <Eye className="w-4 h-4" />
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => downloadWithAuth(`/api/documents/${doc.id}/download`, doc.original_name)}
                      title="Download"
                    >
                      <Download className="w-4 h-4" />
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => handleDelete(doc.id)} title="Delete">
                      <Trash2 className="w-4 h-4 text-rose-500" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>

      {/* Document Preview Modal */}
      <Modal
        open={Boolean(previewDoc)}
        onClose={() => setPreviewDoc(null)}
        title={previewDoc?.original_name || 'Document Preview'}
        subtitle={`${previewDoc?.category || ''} · Decrypted temporarily for owner`}
        maxWidth="max-w-3xl"
      >
        {previewDoc && (
          <div className="rounded-lg border border-slate-200 overflow-hidden bg-slate-50">
            {previewDoc.mime_type === 'application/pdf' ? (
              <iframe
                title={previewDoc.original_name}
                src={`/api/documents/${previewDoc.id}/download?inline=1&token=${encodeURIComponent(getToken() || '')}`}
                className="w-full h-[65vh]"
              />
            ) : (
              <img
                alt={previewDoc.original_name}
                src={`/api/documents/${previewDoc.id}/download?inline=1&token=${encodeURIComponent(getToken() || '')}`}
                className="max-h-[65vh] mx-auto object-contain"
              />
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
