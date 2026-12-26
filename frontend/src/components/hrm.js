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
    return 'Cannot reach backend server (http://127.0.0.1:8000). Ensure Django and MySQL are running.';
  }
  return err?.message || 'Unexpected error communicating with the server.';
}

async function req(promise, isList = false) {
  try {
    const res = await promise;
    return {
      ok: true,
      data: isList ? res.data?.results || [] : res.data,
      error: null,
    };
  } catch (err) {
    return { ok: false, data: isList ? [] : null, error: extractError(err) };
  }
}

// Employees
export const fetchEmployees = () => req(api.get('/hrm/employees/', { params: { all: '1' } }), true);
export const fetchEmployeeDetail = (code) => req(api.get(`/hrm/employees/${encodeCode(code)}/`));
export const createEmployee = (payload) => req(api.post('/hrm/employees/', payload));
export const updateEmployee = (code, payload) => req(api.put(`/hrm/employees/${encodeCode(code)}/`, payload));

// Attendance
export const fetchAttendance = (params = {}) => req(api.get('/hrm/attendance/', { params }), true);
export const saveAttendance = (payload) => req(api.post('/hrm/attendance/', payload));
export const saveBulkAttendance = (records) => req(api.post('/hrm/attendance/bulk/', { records }));
export const updateAttendance = (id, payload) => req(api.put(`/hrm/attendance/${id}/`, payload));
export const deleteAttendance = (id) => req(api.delete(`/hrm/attendance/${id}/`));

// Leaves
export const fetchLeaves = () => req(api.get('/hrm/leaves/'), true);
export const fetchLeaveDetail = (docNo) => req(api.get(`/hrm/leaves/${encodeCode(docNo)}/`));
export const createLeave = (payload) => req(api.post('/hrm/leaves/', payload));
export const decideLeave = (docNo, action, note = '') =>
  req(api.post(`/hrm/leaves/${encodeCode(docNo)}/decision/`, { action, note }));

// Payroll & Salary Slips
export const fetchPayrollPreview = (employeeCode, month, year) =>
  req(api.get('/hrm/payroll/preview/', { params: { employee_code: employeeCode, month, year } }));
export const fetchSalarySlips = () => req(api.get('/hrm/salary-slips/'), true);
export const fetchSalarySlipDetail = (docNo) => req(api.get(`/hrm/salary-slips/${encodeCode(docNo)}/`));
export const createSalarySlip = (payload) => req(api.post('/hrm/salary-slips/', payload));
export const updateSalarySlip = (docNo, payload) => req(api.put(`/hrm/salary-slips/${encodeCode(docNo)}/`, payload));
export const amendSalarySlip = (docNo, payload, cancelReason = '') =>
  req(api.post(`/hrm/salary-slips/${encodeCode(docNo)}/amend/`, { ...payload, cancel_reason: cancelReason }));
export const markSalarySlipPaid = (docNo, payload = {}) =>
  req(api.post(`/hrm/salary-slips/${encodeCode(docNo)}/mark-paid/`, payload));

// Setup (Departments, Designations, Holidays)
export const fetchDepartments = () => req(api.get('/hrm/departments/'), true);
export const createDepartment = (payload) => req(api.post('/hrm/departments/', payload));
export const fetchDesignations = () => req(api.get('/hrm/designations/'), true);
export const createDesignation = (payload) => req(api.post('/hrm/designations/', payload));
export const fetchHolidays = () => req(api.get('/hrm/holidays/'), true);
export const createHoliday = (payload) => req(api.post('/hrm/holidays/', payload));
export const deleteHoliday = (id) => req(api.delete(`/hrm/holidays/${id}/`));
