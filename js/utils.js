/**
 * WorkTrack - Utilities
 */

export function uid() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID();
  // Fallback
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

export function todayISO() {
  return toISODate(new Date());
}

export function toISODate(date) {
  const d = date instanceof Date ? date : new Date(date);
  if (Number.isNaN(d.getTime())) return '';
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function nowISO() {
  return new Date().toISOString();
}

export function parseDateInput(value) {
  if (!value) return null;
  if (value instanceof Date) return new Date(value.getFullYear(), value.getMonth(), value.getDate());
  const parts = String(value).slice(0, 10).split('-');
  if (parts.length !== 3) return null;
  const [y, m, d] = parts.map(Number);
  if (!y || !m || !d) return null;
  return new Date(y, m - 1, d);
}

export function startOfDay(date) {
  const d = date instanceof Date ? new Date(date) : parseDateInput(date) || new Date();
  d.setHours(0, 0, 0, 0);
  return d;
}

export function isSameDay(a, b) {
  const da = parseDateInput(a);
  const db = parseDateInput(b);
  if (!da || !db) return false;
  return da.getFullYear() === db.getFullYear() && da.getMonth() === db.getMonth() && da.getDate() === db.getDate();
}

export function addDays(date, days) {
  const d = startOfDay(date);
  d.setDate(d.getDate() + days);
  return d;
}

export function diffDays(a, b) {
  const da = startOfDay(a);
  const db = startOfDay(b);
  return Math.round((da - db) / 86400000);
}

export function isOverdue(dateStr, referenceDate = new Date()) {
  const d = parseDateInput(dateStr);
  if (!d) return false;
  return startOfDay(d) < startOfDay(referenceDate);
}

export function isToday(dateStr) {
  return isSameDay(dateStr, new Date());
}

export function isWithinNextDays(dateStr, days, referenceDate = new Date()) {
  const d = parseDateInput(dateStr);
  if (!d) return false;
  const ref = startOfDay(referenceDate);
  const end = addDays(ref, days);
  return d >= ref && d <= end;
}

const MONTHS_SHORT = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
const MONTHS_LONG = ['January','February','March','April','May','June','July','August','September','October','November','December'];
const MONTHS_SHORT_ID = ['Jan','Feb','Mar','Apr','Mei','Jun','Jul','Agu','Sep','Okt','Nov','Des'];
const MONTHS_LONG_ID = ['Januari','Februari','Maret','April','Mei','Juni','Juli','Agustus','September','Oktober','November','Desember'];

function shortMonths(lang) { return lang === 'id' ? MONTHS_SHORT_ID : MONTHS_SHORT; }
function longMonths(lang) { return lang === 'id' ? MONTHS_LONG_ID : MONTHS_LONG; }

export function formatDate(dateStr, format = 'DD MMM YYYY', lang = 'en') {
  const d = parseDateInput(dateStr);
  if (!d) return '';
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yyyy = d.getFullYear();
  const mon = shortMonths(lang)[d.getMonth()];
  switch (format) {
    case 'YYYY-MM-DD': return `${yyyy}-${mm}-${dd}`;
    case 'DD/MM/YYYY': return `${dd}/${mm}/${yyyy}`;
    case 'MM/DD/YYYY': return `${mm}/${dd}/${yyyy}`;
    case 'DD MMM YYYY':
    default: return `${dd} ${mon} ${yyyy}`;
  }
}

export function formatDateLong(dateStr, lang = 'en') {
  const d = parseDateInput(dateStr);
  if (!d) return '';
  return `${d.getDate()} ${longMonths(lang)[d.getMonth()]} ${d.getFullYear()}`;
}

export function formatDateTime(isoStr, format = 'DD MMM YYYY', lang = 'en') {
  if (!isoStr) return '';
  const d = new Date(isoStr);
  if (Number.isNaN(d.getTime())) return formatDate(isoStr, format, lang);
  const datePart = formatDate(toISODate(d), format, lang);
  const hh = String(d.getHours()).padStart(2, '0');
  const mi = String(d.getMinutes()).padStart(2, '0');
  return `${datePart}, ${hh}:${mi}`;
}

export function relativeDueLabel(dateStr, lang = 'en') {
  const d = parseDateInput(dateStr);
  if (!d) return '';
  const diff = diffDays(d, new Date());
  const id = lang === 'id';
  if (diff === 0) return id ? 'Hari ini' : 'Today';
  if (diff === 1) return id ? 'Besok' : 'Tomorrow';
  if (diff === -1) return id ? 'Kemarin' : 'Yesterday';
  if (diff < -1) return id ? `${Math.abs(diff)} hari terlambat` : `${Math.abs(diff)} days overdue`;
  if (diff <= 7) return id ? `Dalam ${diff} hari` : `In ${diff} days`;
  return formatDate(dateStr, undefined, lang);
}

export function monthLabel(year, monthIndex, lang = 'en') {
  return `${longMonths(lang)[monthIndex]} ${year}`;
}

export function getMonthMatrix(year, monthIndex) {
  // Returns array of 42 day objects { date: Date, inMonth: bool }
  const first = new Date(year, monthIndex, 1);
  const startDay = first.getDay(); // 0=Sun
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
  const daysInPrev = new Date(year, monthIndex, 0).getDate();
  const cells = [];

  // prev month
  for (let i = startDay - 1; i >= 0; i--) {
    const day = daysInPrev - i;
    const date = new Date(year, monthIndex - 1, day);
    cells.push({ date, inMonth: false });
  }
  // current month
  for (let day = 1; day <= daysInMonth; day++) {
    cells.push({ date: new Date(year, monthIndex, day), inMonth: true });
  }
  // next month
  const remaining = 42 - cells.length;
  for (let day = 1; day <= remaining; day++) {
    cells.push({ date: new Date(year, monthIndex + 1, day), inMonth: false });
  }
  return cells;
}

export function getWeekDates(date) {
  const d = startOfDay(date);
  const day = d.getDay();
  const start = addDays(d, -day);
  const arr = [];
  for (let i = 0; i < 7; i++) arr.push(addDays(start, i));
  return arr;
}

export function escapeHTML(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function truncate(str, n = 80) {
  if (!str) return '';
  const s = String(str);
  return s.length > n ? s.slice(0, n - 1) + '…' : s;
}

export function debounce(fn, delay = 250) {
  let t;
  return (...args) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...args), delay);
  };
}

export function uidShort() {
  return uid().slice(0, 8);
}

export function isValidUrl(str) {
  if (!str) return false;
  try {
    const u = new URL(str);
    return u.protocol === 'http:' || u.protocol === 'https:';
  } catch {
    return false;
  }
}

export function csvEscape(value) {
  if (value === null || value === undefined) return '';
  const s = String(value);
  if (/[",\n\r]/.test(s)) return '"' + s.replace(/"/g, '""') + '"';
  return s;
}

export function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 500);
}

export function timeAgo(isoStr, lang = 'en') {
  if (!isoStr) return '';
  const d = new Date(isoStr);
  if (Number.isNaN(d.getTime())) return '';
  const diffMs = Date.now() - d.getTime();
  const sec = Math.floor(diffMs / 1000);
  const id = lang === 'id';
  if (sec < 60) return id ? 'Baru saja' : 'Just now';
  const min = Math.floor(sec / 60);
  if (min < 60) return id ? `${min} mnt lalu` : `${min}m ago`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return id ? `${hr} jam lalu` : `${hr}h ago`;
  const day = Math.floor(hr / 24);
  if (day < 7) return id ? `${day} hari lalu` : `${day}d ago`;
  return formatDate(toISODate(d), undefined, lang);
}

export function sortBy(arr, key, dir = 'asc') {
  const copy = [...arr];
  copy.sort((a, b) => {
    let va = a[key] ?? '';
    let vb = b[key] ?? '';
    if (typeof va === 'string') va = va.toLowerCase();
    if (typeof vb === 'string') vb = vb.toLowerCase();
    if (va < vb) return dir === 'asc' ? -1 : 1;
    if (va > vb) return dir === 'asc' ? 1 : -1;
    return 0;
  });
  return copy;
}

export function groupBy(arr, keyFn) {
  const map = new Map();
  for (const item of arr) {
    const k = keyFn(item);
    if (!map.has(k)) map.set(k, []);
    map.get(k).push(item);
  }
  return map;
}

export function clamp(n, min, max) {
  return Math.min(max, Math.max(min, n));
}

export function toLocalInputValue(isoStr) {
  if (!isoStr) return '';
  const d = new Date(isoStr);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function fromLocalInputValue(value) {
  if (!value) return '';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  return d.toISOString();
}
