import { useCallback, useEffect, useState } from 'react';
import {
  fetchCrmLostReasons,
  fetchCrmSources,
  fetchCrmStages,
} from '../components/customer.js';
import { fetchEmployees } from '../components/hrm.js';

export function useCrmLookups() {
  const [stages, setStages] = useState([]);
  const [sources, setSources] = useState([]);
  const [lostReasons, setLostReasons] = useState([]);
  const [employees, setEmployees] = useState([]);

  const reload = useCallback(async () => {
    const [stRes, srcRes, lrRes, empRes] = await Promise.all([
      fetchCrmStages(),
      fetchCrmSources(),
      fetchCrmLostReasons(),
      fetchEmployees(),
    ]);
    if (stRes.ok) setStages(stRes.data?.results || []);
    if (srcRes.ok) setSources(srcRes.data?.results || []);
    if (lrRes.ok) setLostReasons(lrRes.data?.results || []);
    if (empRes.ok) setEmployees(empRes.data || []);
  }, []);

  useEffect(() => {
    let active = true;
    Promise.all([
      fetchCrmStages(),
      fetchCrmSources(),
      fetchCrmLostReasons(),
      fetchEmployees(),
    ]).then(([stRes, srcRes, lrRes, empRes]) => {
      if (!active) return;
      if (stRes.ok) setStages(stRes.data?.results || []);
      if (srcRes.ok) setSources(srcRes.data?.results || []);
      if (lrRes.ok) setLostReasons(lrRes.data?.results || []);
      if (empRes.ok) setEmployees(empRes.data || []);
    });
    return () => {
      active = false;
    };
  }, []);

  const stageOptions = stages.map((s) => ({
    value: s.stage_name,
    label: s.stage_name,
    subtitle: `${s.default_probability}% probability`,
    probability: s.default_probability,
  }));

  const sourceOptions = sources.map((s) => ({
    value: s.name,
    label: s.name,
  }));

  const lostReasonOptions = lostReasons.map((r) => ({
    value: r.name,
    label: r.name,
  }));

  const ownerOptions = employees.map((e) => ({
    value: e.full_name,
    label: `${e.full_name} (${e.employee_code})`,
    subtitle: e.designation || e.department || '',
  }));

  return {
    stages,
    sources,
    lostReasons,
    employees,
    stageOptions,
    sourceOptions,
    lostReasonOptions,
    ownerOptions,
    reload,
  };
}
