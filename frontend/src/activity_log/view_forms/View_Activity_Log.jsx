import { useEffect, useState } from 'react';
import { FormSection, Modal, ReadOnlyCell } from '../../components/commonItems.tsx';
import { fetchActivityLogDetail } from '../../components/activityLog.js';

function formatJson(raw) {
  if (!raw) return '—';
  try {
    return JSON.stringify(JSON.parse(raw), null, 2);
  } catch {
    return String(raw);
  }
}

export default function ViewActivityLog({ logId, onClose }) {
  const [doc, setDoc] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    fetchActivityLogDetail(logId).then((res) => {
      if (!active) return;
      if (res.ok) setDoc(res.data);
      else setError(res.error);
      setLoading(false);
    });
    return () => { active = false; };
  }, [logId]);

  return (
    <Modal open onClose={onClose} title={doc ? `Audit Event #${doc.id}` : `Audit Event #${logId}`} subtitle={doc?.summary || 'Immutable activity log entry'} size="lg">
      {loading && <div style={{ padding: '24px', textAlign: 'center', color: '#64748b' }}>Loading event details...</div>}
      {error && <div style={{ padding: '12px', color: '#b91c1c' }}>{error}</div>}
      {doc && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <FormSection title="Who, Where & When" columns={3}>
            <ReadOnlyCell label="User ID" value={doc.user_id ?? 'Anonymous'} />
            <ReadOnlyCell label="User Name" value={doc.user_name || '—'} />
            <ReadOnlyCell label="User Email" value={doc.user_email || '—'} />
            <ReadOnlyCell label="Role" value={doc.user_role || '—'} />
            <ReadOnlyCell label="IP Address" value={doc.ip_address || '—'} emphasis="strong" />
            <ReadOnlyCell label="Timestamp" value={doc.created_at} />
          </FormSection>

          <FormSection title="Operation Details" columns={3}>
            <ReadOnlyCell label="Module" value={doc.module} />
            <ReadOnlyCell label="Table" value={doc.table_name || '—'} />
            <ReadOnlyCell label="Action" value={doc.action} emphasis="strong" />
            <ReadOnlyCell label="Record ID" value={doc.record_id || '—'} />
            <ReadOnlyCell label="HTTP Method" value={doc.http_method} />
            <ReadOnlyCell label="Status Code" value={`${doc.status_code} (${doc.success ? 'Success' : 'Failed'})`} />
          </FormSection>

          <ReadOnlyCell label="Endpoint" value={doc.endpoint} />
          {doc.user_agent && <ReadOnlyCell label="User Agent" value={doc.user_agent} />}

          <FormSection title="Request Payload (Sensitive fields redacted)">
            <pre style={{ margin: 0, padding: '12px', background: '#0f172a', color: '#e2e8f0', borderRadius: 8, fontSize: '0.78rem', overflowX: 'auto', maxHeight: '260px' }}>
              {formatJson(doc.payload_json)}
            </pre>
          </FormSection>

          {doc.response_json && (
            <FormSection title="Response Summary">
              <pre style={{ margin: 0, padding: '12px', background: '#f8fafc', color: '#0f172a', border: '1px solid #e2e8f0', borderRadius: 8, fontSize: '0.78rem', overflowX: 'auto', maxHeight: '180px' }}>
                {formatJson(doc.response_json)}
              </pre>
            </FormSection>
          )}
        </div>
      )}
    </Modal>
  );
}
