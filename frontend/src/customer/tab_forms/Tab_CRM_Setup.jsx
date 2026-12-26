import { useCallback, useEffect, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { ActionButton, FormSection, LabelTextBox } from '../../components/commonItems.tsx';
import { usePermissions } from '../../components/permissions.js';
import {
  createCrmLostReason,
  createCrmSource,
  createCrmStage,
  deleteCrmLostReason,
  deleteCrmSource,
  deleteCrmStage,
  fetchCrmLostReasons,
  fetchCrmSources,
  fetchCrmStages,
} from '../../components/customer.js';

export default function TabCrmSetup() {
  const { canCreate, canDelete } = usePermissions();
  const canCreateSetup = canCreate('crm.setup');
  const canDeleteSetup = canDelete('crm.setup');
  const [stages, setStages] = useState([]);
  const [sources, setSources] = useState([]);
  const [reasons, setReasons] = useState([]);
  const [newStage, setNewStage] = useState({ stage_name: '', default_probability: '25', sort_order: '10' });
  const [newSource, setNewSource] = useState('');
  const [newReason, setNewReason] = useState('');
  const [error, setError] = useState('');

  const loadAll = useCallback(async () => {
    const [st, sr, lr] = await Promise.all([fetchCrmStages(), fetchCrmSources(), fetchCrmLostReasons()]);
    if (st.ok) setStages(st.data?.results || []);
    if (sr.ok) setSources(sr.data?.results || []);
    if (lr.ok) setReasons(lr.data?.results || []);
  }, []);

  useEffect(() => {
    let active = true;
    Promise.all([fetchCrmStages(), fetchCrmSources(), fetchCrmLostReasons()]).then(([st, sr, lr]) => {
      if (!active) return;
      if (st.ok) setStages(st.data?.results || []);
      if (sr.ok) setSources(sr.data?.results || []);
      if (lr.ok) setReasons(lr.data?.results || []);
    });
    return () => { active = false; };
  }, []);

  const addStage = async (e) => {
    e.preventDefault();
    setError('');
    const res = await createCrmStage(newStage);
    if (res.ok) {
      setNewStage({ stage_name: '', default_probability: '25', sort_order: '10' });
      loadAll();
    } else setError(res.error);
  };

  const addSource = async (e) => {
    e.preventDefault();
    setError('');
    const res = await createCrmSource({ name: newSource });
    if (res.ok) {
      setNewSource('');
      loadAll();
    } else setError(res.error);
  };

  const addReason = async (e) => {
    e.preventDefault();
    setError('');
    const res = await createCrmLostReason({ name: newReason });
    if (res.ok) {
      setNewReason('');
      loadAll();
    } else setError(res.error);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
      {error && <div style={{ padding: '10px 14px', borderRadius: 6, background: '#fef2f2', color: '#b91c1c', fontSize: '0.85rem' }}>{error}</div>}

      <FormSection title="Sales Pipeline Stages" subtitle="Used in Opportunity Board and weighted revenue forecasts.">
        {canCreateSetup && (
          <form onSubmit={addStage} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: '10px', alignItems: 'end', marginBottom: '12px' }}>
            <LabelTextBox label="Stage Name" required value={newStage.stage_name} onChange={(e) => setNewStage((p) => ({ ...p, stage_name: e.target.value }))} placeholder="e.g., Technical Demo" />
            <LabelTextBox label="Win Probability %" type="number" min="0" max="100" value={newStage.default_probability} onChange={(e) => setNewStage((p) => ({ ...p, default_probability: e.target.value }))} />
            <LabelTextBox label="Sort Order" type="number" value={newStage.sort_order} onChange={(e) => setNewStage((p) => ({ ...p, sort_order: e.target.value }))} />
            <ActionButton type="submit" variant="secondary"><Plus size={14} /> Add Stage</ActionButton>
          </form>
        )}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
          {stages.map((s) => (
            <div key={s.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '8px 12px', background: '#f8fafc', borderRadius: 6, fontSize: '0.84rem' }}>
              <span><strong>{s.stage_name}</strong> · {Number(s.default_probability)}% probability (Order {s.sort_order})</span>
              {canDeleteSetup && <button type="button" onClick={async () => { await deleteCrmStage(s.id); loadAll(); }} style={{ background: 'none', border: 'none', color: '#94a3b8', cursor: 'pointer' }}><Trash2 size={14} /></button>}
            </div>
          ))}
        </div>
      </FormSection>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: '16px' }}>
        <FormSection title="Lead Sources">
          {canCreateSetup && (
            <form onSubmit={addSource} style={{ display: 'flex', gap: '8px', marginBottom: '12px', alignItems: 'end' }}>
              <div style={{ flex: 1 }}>
                <LabelTextBox label="Source Name" required value={newSource} onChange={(e) => setNewSource(e.target.value)} placeholder="e.g., Google Ads" />
              </div>
              <ActionButton type="submit" variant="secondary"><Plus size={14} /> Add</ActionButton>
            </form>
          )}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
            {sources.map((s) => (
              <span key={s.id} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '5px 10px', borderRadius: 999, background: '#f1f5f9', fontSize: '0.8rem' }}>
                {s.name}
                {canDeleteSetup && <button type="button" onClick={async () => { await deleteCrmSource(s.id); loadAll(); }} style={{ background: 'none', border: 'none', color: '#94a3b8', cursor: 'pointer', padding: 0 }}>×</button>}
              </span>
            ))}
          </div>
        </FormSection>

        <FormSection title="Lost Reasons">
          {canCreateSetup && (
            <form onSubmit={addReason} style={{ display: 'flex', gap: '8px', marginBottom: '12px', alignItems: 'end' }}>
              <div style={{ flex: 1 }}>
                <LabelTextBox label="Reason" required value={newReason} onChange={(e) => setNewReason(e.target.value)} placeholder="e.g., Delivery Time" />
              </div>
              <ActionButton type="submit" variant="secondary"><Plus size={14} /> Add</ActionButton>
            </form>
          )}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
            {reasons.map((r) => (
              <span key={r.id} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '5px 10px', borderRadius: 999, background: '#fef2f2', color: '#991b1b', fontSize: '0.8rem' }}>
                {r.name}
                {canDeleteSetup && <button type="button" onClick={async () => { await deleteCrmLostReason(r.id); loadAll(); }} style={{ background: 'none', border: 'none', color: '#dc2626', cursor: 'pointer', padding: 0 }}>×</button>}
              </span>
            ))}
          </div>
        </FormSection>
      </div>
    </div>
  );
}
