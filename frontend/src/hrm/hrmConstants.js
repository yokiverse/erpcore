export {
  CURRENCIES,
  getTodayISO,
  formatMoney,
} from '../sales/salesMockData.js';

export const GENDER_OPTIONS = ['Male', 'Female', 'Other', 'Prefer not to say'];
export const EMPLOYMENT_TYPES = ['Full-Time', 'Part-Time', 'Contract', 'Intern'];
export const EMPLOYEE_STATUSES = ['Active', 'On Leave', 'Resigned', 'Terminated'];
export const SALARY_MODES = ['Bank Transfer', 'Cash', 'Cheque'];

export const ATTENDANCE_STATUSES = [
  'Present',
  'Absent',
  'Half Day',
  'Work From Home',
  'On Leave',
];

export const LEAVE_TYPES = [
  'Casual',
  'Sick',
  'Earned',
  'Unpaid',
  'Maternity/Paternity',
];

export const MONTH_OPTIONS = [
  { value: 1, label: 'January' },
  { value: 2, label: 'February' },
  { value: 3, label: 'March' },
  { value: 4, label: 'April' },
  { value: 5, label: 'May' },
  { value: 6, label: 'June' },
  { value: 7, label: 'July' },
  { value: 8, label: 'August' },
  { value: 9, label: 'September' },
  { value: 10, label: 'October' },
  { value: 11, label: 'November' },
  { value: 12, label: 'December' },
];

export function getMonthName(m) {
  return MONTH_OPTIONS.find((x) => x.value === Number(m))?.label || String(m);
}
