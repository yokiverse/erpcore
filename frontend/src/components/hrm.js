import api from './apiClient.js';

function encodeCode(code) {
  return String(code || '')
    .split('/')
    .map(encodeURIComponent)
    .join('/');
}

function extractError(err) {
  if (err?.response?.data?.error) return err.response.data.error;
  if (typeof err?.response?.data === 'string' && err.response.data.trim()) {
    return err.response.data;
  }
  if (err?.code === 'ERR_NETWORK') {
    return 'Cannot reach the server. Ensure Django and MySQL are running.';
  }
  return err?.message || 'Unexpected error communicating with the server.';
}

async function req(promise, isList = false) {
  try {
    const res = await promise;
    return { ok: true, data: isList ? res.data?.results || [] : res.data, error: null };
  } catch (err) {
    return { ok: false, data: isList ? [] : null, error: extractError(err) };
  }
}

// EMPLOYEES
export const fetchEmployees = () => req(api.get('/hrm/employees/'), true);
export const fetchEmployeeDetail = (code) => req(api.get(`/hrm/employees/${encodeCode(code)}/`));
export const createEmployee = (data) => req(api.post('/hrm/employees/', data));
export const updateEmployee = (code, data) => req(api.put(`/hrm/employees/${encodeCode(code)}/`, data));

// ATTENDANCE
export const fetchAttendance = (params = {}) => req(api.get('/hrm/attendance/', { params }), true);
export const saveAttendance = (data) => req(api.post('/hrm/attendance/', data));
export const saveBulkAttendance = (records) => req(api.post('/hrm/attendance/bulk/', { records }));
export const updateAttendance = (id, data) => req(api.put(`/hrm/attendance/${id}/`, data));
export const deleteAttendance = (id) => req(api.delete(`/hrm/attendance/${id}/`));

// LEAVE
export const fetchLeaves = () => req(api.get('/hrm/leaves/'), true);
export const fetchLeaveDetail = (docNo) => req(api.get(`/hrm/leaves/${encodeCode(docNo)}/`));
export const createLeave = (data) => req(api.post('/hrm/leaves/', data));
export const decideLeave = (docNo, action, note = '') =>
  req(api.post(`/hrm/leaves/${encodeCode(docNo)}/decision/`, { action, note }));

// PAYROLL
export const fetchPayrollPreview = (employeeCode, month, year) =>
  req(api.get('/hrm/payroll/preview/', { params: { employee_code: employeeCode, month, year } }));
export const fetchSalarySlips = () => req(api.get('/hrm/salary-slips/'), true);
export const fetchSalarySlipDetail = (docNo) => req(api.get(`/hrm/salary-slips/${encodeCode(docNo)}/`));
export const createSalarySlip = (data) => req(api.post('/hrm/salary-slips/', data));
export const updateSalarySlip = (docNo, data) => req(api.put(`/hrm/salary-slips/${encodeCode(docNo)}/`, data));
export const amendSalarySlip = (docNo, data, reason = '') =>
  req(api.post(`/hrm/salary-slips/${encodeCode(docNo)}/amend/`, { ...data, cancel_reason: reason }));
export const markSalarySlipPaid = (docNo, data = {}) =>
  req(api.post(`/hrm/salary-slips/${encodeCode(docNo)}/mark-paid/`, data));

// SETUP (DEPARTMENTS, DESIGNATIONS, HOLIDAYS)
export const fetchDepartments = () => req(api.get('/hrm/departments/'), true);
export const createDepartment = (data) => req(api.post('/hrm/departments/', data));
export const fetchDesignations = () => req(api.get('/hrm/designations/'), true);
export const createDesignation = (data) => req(api.post('/hrm/designations/', data));
export const fetchHolidays = () => req(api.get('/hrm/holidays/'), true);
export const createHoliday = (data) => req(api.post('/hrm/holidays/', data));
export const deleteHoliday = (id) => req(api.delete(`/hrm/holidays/${id}/`));

const HrmConnector = {
  fetchEmployees, fetchEmployeeDetail, createEmployee, updateEmployee,
  fetchAttendance, saveAttendance, saveBulkAttendance, updateAttendance, deleteAttendance,
  fetchLeaves, fetchLeaveDetail, createLeave, decideLeave,
  fetchPayrollPreview, fetchSalarySlips, fetchSalarySlipDetail, createSalarySlip, updateSalarySlip, amendSalarySlip, markSalarySlipPaid,
  fetchDepartments, createDepartment, fetchDesignations, createDesignation, fetchHolidays, createHoliday, deleteHoliday,
};

export default HrmConnector;
