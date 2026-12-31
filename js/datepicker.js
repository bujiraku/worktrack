/**
 * WorkTrack - Custom Date & Time Picker
 *
 * Progressive enhancement for input[type=date], input[type=datetime-local] and
 * input[type=time]. The native inputs stay in the DOM with the same id, classes,
 * attributes and value, so app logic, exports/backups and tests keep working.
 * A styled proxy field, a calendar popover (desktop) and a bottom sheet (mobile)
 * provide the custom UI without any external dependency.
 */
import {
  parseDateInput, toISODate, todayISO, addDays, formatDate, formatDateLong,
  monthLabel, getMonthMatrix,
} from './utils.js';

const SELECTOR = 'input[type="date"], input[type="datetime-local"], input[type="time"]';
const NATIVE_TYPES = ['date', 'datetime-local', 'time'];
let idCounter = 0;

const config = { lang: 'id', dateFormat: 'DD MMM YYYY' };

/* ------------------------------------------------------------------ */
/* Locale helpers                                                      */
/* ------------------------------------------------------------------ */
const MONTHS_SHORT = {
  id: ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'],
  en: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
};
const MONTHS_LONG = {
  id: ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'],
  en: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
};
const WEEKDAYS = {
  id: ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'],
  en: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
};
const CHEV_LEFT = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="m15 18-6-6 6-6"/></svg>';
const CHEV_RIGHT = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>';
const CAL_ICON = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18"/></svg>';
const X_ICON = '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>';

function L(idText, enText) {
  return config.lang === 'id' ? idText : enText;
}
function pad2(n) { return String(n).padStart(2, '0'); }
function esc(value) {
  return String(value === null || value === undefined ? '' : value)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}
function longMonths() { return MONTHS_LONG[config.lang] || MONTHS_LONG.id; }
function shortMonths() { return MONTHS_SHORT[config.lang] || MONTHS_SHORT.id; }
function weekdays() { return WEEKDAYS[config.lang] || WEEKDAYS.id; }
function quickLabel(key) {
  switch (key) {
    case 'tomorrow': return L('Besok', 'Tomorrow');
    case 'yesterday': return L('Kemarin', 'Yesterday');
    case 'plus7': return L('+7 hari', '+7 days');
    case 'today':
    default: return L('Hari ini', 'Today');
  }
}

/* ------------------------------------------------------------------ */
/* Parsing                                                             */
/* ------------------------------------------------------------------ */
function buildISODate(y, m, d) {
  y = Number(y); m = Number(m); d = Number(d);
  if (!Number.isInteger(y) || !Number.isInteger(m) || !Number.isInteger(d)) return { ok: false };
  if (y < 1000 || y > 9999 || m < 1 || m > 12 || d < 1 || d > 31) return { ok: false };
  const dt = new Date(y, m - 1, d);
  if (dt.getFullYear() !== y || dt.getMonth() !== m - 1 || dt.getDate() !== d) return { ok: false };
  return { ok: true, value: toISODate(dt) };
}

function monthNameIndex(name) {
  const key = String(name || '').toLowerCase().replace(/\./g, '').trim();
  if (!key) return -1;
  for (let i = 0; i < 12; i++) {
    const candidates = [
      MONTHS_LONG.id[i], MONTHS_LONG.en[i], MONTHS_SHORT.id[i], MONTHS_SHORT.en[i],
    ].map((s) => s.toLowerCase());
    if (candidates.includes(key)) return i;
  }
  return -1;
}

export function parseFlexibleDate(text) {
  let s = String(text || '').trim().replace(/\s+/g, ' ');
  if (!s) return { ok: true, value: '' };

  // YYYY-MM-DD (also accepts / or . and single-digit month/day)
  let m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/);
  if (m) return buildISODate(+m[1], +m[2], +m[3]);

  // Numeric D/M/Y or M/D/Y depending on date format preference (auto-fix unambiguous input)
  m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})$/);
  if (m) {
    let a = +m[1], b = +m[2], y = +m[3];
    if (m[3].length === 2) y += y >= 70 ? 1900 : 2000;
    let d, mo;
    const preferMDY = config.dateFormat === 'MM/DD/YYYY';
    if (preferMDY) { mo = a; d = b; } else { d = a; mo = b; }
    if (mo > 12 && d <= 12) { const tmp = d; d = mo; mo = tmp; }
    else if (d > 12 && mo <= 12 && preferMDY) { const tmp = d; d = mo; mo = tmp; }
    return buildISODate(y, mo, d);
  }

  // 31 Des 2026 / 31 December 2026
  m = s.match(/^(\d{1,2})[\s.-]+([A-Za-z\u00C0-\u00FF]+)\.?[\s,.-]+(\d{4})$/);
  if (m) {
    const mo = monthNameIndex(m[2]);
    if (mo >= 0) return buildISODate(+m[3], mo + 1, +m[1]);
    return { ok: false };
  }

  // Dec 31, 2026
  m = s.match(/^([A-Za-z\u00C0-\u00FF]+)\.?\s+(\d{1,2}),?\s+(\d{4})$/);
  if (m) {
    const mo = monthNameIndex(m[1]);
    if (mo >= 0) return buildISODate(+m[3], mo + 1, +m[2]);
    return { ok: false };
  }

  // DDMMYYYY / YYYYMMDD compact
  m = s.match(/^(\d{8})$/);
  if (m) {
    const raw = m[1];
    if (config.dateFormat === 'YYYY-MM-DD') {
      return buildISODate(+raw.slice(0, 4), +raw.slice(4, 6), +raw.slice(6, 8));
    }
    return buildISODate(+raw.slice(4, 8), +raw.slice(2, 4), +raw.slice(0, 2));
  }

  return { ok: false };
}

export function parseTimeText(text) {
  const s = String(text || '').trim();
  if (!s) return { ok: true, value: '' };
  let h = 0, mi = 0;
  let m = s.match(/^(\d{1,2})[:.](\d{2})$/);
  if (m) { h = +m[1]; mi = +m[2]; }
  else {
    m = s.match(/^(\d{2})(\d{2})$/);
    if (m) { h = +m[1]; mi = +m[2]; }
    else {
      m = s.match(/^(\d{1,2})$/);
      if (m) { h = +m[1]; mi = 0; }
      else return { ok: false };
    }
  }
  if (h < 0 || h > 23 || mi < 0 || mi > 59) return { ok: false };
  return { ok: true, value: `${pad2(h)}:${pad2(mi)}` };
}

function parseDateTimeText(text, st) {
  const s = String(text || '').trim();
  if (!s) return { ok: true, value: '' };
  // A complete date on its own is valid and keeps the previously selected time.
  const directDate = parseFlexibleDate(s);
  if (directDate.ok && directDate.value) {
    const prevRaw = nativeDesc.get.call(st.el) || '';
    const timePart = prevRaw.slice(11, 16) || '09:00';
    return { ok: true, value: `${directDate.value}T${timePart}` };
  }
  let dateText = s;
  let timePart = '';
  const tm = s.match(/(?:^|[\sT,]+)(\d{1,2}[:.]\d{2}|\d{3,4})$/);
  if (tm && tm.index > 0) {
    const tRes = parseTimeText(tm[1]);
    if (!tRes.ok) return { ok: false };
    timePart = tRes.value;
    dateText = s.slice(0, tm.index).replace(/[,\s]+$/, '').trim();
  }
  const dRes = parseFlexibleDate(dateText);
  if (!dRes.ok || !dRes.value) return { ok: false };
  if (!timePart) {
    const prevRaw = nativeDesc.get.call(st.el) || '';
    timePart = prevRaw.slice(11, 16) || '09:00';
  }
  return { ok: true, value: `${dRes.value}T${timePart}` };
}

/* ------------------------------------------------------------------ */
/* Formatting                                                          */
/* ------------------------------------------------------------------ */
function formatRaw(type, raw) {
  if (type === 'time') return raw ? String(raw).slice(0, 5) : '';
  if (type === 'date') {
    const d = raw ? String(raw).slice(0, 10) : '';
    if (!d) return '';
    return formatDate(d, config.dateFormat, config.lang) || d;
  }
  const d = raw ? String(raw).slice(0, 10) : '';
  const tm = raw ? String(raw).slice(11, 16) : '';
  if (!d) return '';
  const ds = formatDate(d, config.dateFormat, config.lang) || d;
  return tm ? `${ds}, ${tm}` : ds;
}

function dateFormatHint() {
  const fmt = String(config.dateFormat || 'DD MMM YYYY');
  if (fmt === 'YYYY-MM-DD') return 'YYYY-MM-DD';
  if (fmt === 'MM/DD/YYYY') return 'MM/DD/YYYY';
  return 'DD/MM/YYYY';
}

function placeholderFor(type) {
  if (type === 'datetime-local') return `${dateFormatHint()} HH:MM`;
  if (type === 'time') return 'HH:MM';
  return dateFormatHint();
}

/* ------------------------------------------------------------------ */
/* Shared picker state & DOM                                           */
/* ------------------------------------------------------------------ */
const NATIVE_VALUE_DESC = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
const nativeDesc = {
  get: NATIVE_VALUE_DESC.get,
  set: NATIVE_VALUE_DESC.set,
};

const ps = {
  open: false,
  st: null,
  view: 'days', // days | months | years
  year: new Date().getFullYear(),
  month: new Date().getMonth(),
  selected: '',
  time: '09:00',
  mode: 'date',
  focusDay: todayISO(),
  sheet: false,
  lastFocus: null,
};

let panel = null;
let backdrop = null;
let globalListenersBound = false;
let rafScroll = 0;

function isSheetMode() {
  return window.innerWidth <= 720;
}

function ensureDom() {
  if (panel) return;
  backdrop = document.createElement('div');
  backdrop.className = 'dt-backdrop';
  backdrop.hidden = true;
  panel = document.createElement('div');
  panel.className = 'dt-panel';
  panel.id = 'dtPanel';
  panel.hidden = true;
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-modal', 'true');
  panel.setAttribute('tabindex', '-1');
  document.body.appendChild(backdrop);
  document.body.appendChild(panel);

  panel.addEventListener('mousedown', (e) => {
    // Keep focus where it is (usually the text field) while clicking buttons.
    // Text inputs inside the picker (time) still need normal focus behaviour.
    if (e.target.closest('input, textarea, select')) return;
    e.preventDefault();
  });
  panel.addEventListener('click', onPanelClick);
  panel.addEventListener('input', onPanelInput);
  panel.addEventListener('keydown', onPanelKeydown);
  backdrop.addEventListener('click', () => closePicker({ restoreFocus: true }));

  if (!globalListenersBound) {
    globalListenersBound = true;
    document.addEventListener('pointerdown', onDocPointerDown, true);
    document.addEventListener('keydown', onDocKeydown, true);
    window.addEventListener('resize', onViewportChange);
    window.addEventListener('scroll', onViewportScroll, true);
  }
}

function onDocPointerDown(e) {
  if (!ps.open || !panel) return;
  if (panel.contains(e.target)) return;
  const st = ps.st;
  if (st && st.wrap && st.wrap.contains(e.target)) return;
  closePicker({ restoreFocus: false });
}

function onDocKeydown(e) {
  if (!ps.open) return;
  if (e.key === 'Escape') {
    e.preventDefault();
    e.stopPropagation();
    closePicker({ restoreFocus: true });
  }
}

function onViewportScroll() {
  if (!ps.open || !panel || ps.sheet) return;
  if (rafScroll) return;
  rafScroll = requestAnimationFrame(() => {
    rafScroll = 0;
    if (ps.open && !ps.sheet) positionPicker();
  });
}

function onViewportChange() {
  if (!ps.open || !panel) return;
  const sheet = isSheetMode();
  if (sheet !== ps.sheet) {
    ps.sheet = sheet;
    panel.classList.toggle('dt-sheet', sheet);
    panel.classList.toggle('dt-popover', !sheet);
    panel.setAttribute('aria-modal', sheet ? 'true' : 'false');
    backdrop.hidden = !sheet;
    if (sheet) clearPanelPosition();
    renderPicker();
  } else if (!sheet) {
    positionPicker();
  }
}

function clearPanelPosition() {
  if (!panel) return;
  panel.style.left = '';
  panel.style.top = '';
  panel.style.width = '';
  panel.style.maxWidth = '';
  panel.style.maxHeight = '';
  panel.style.bottom = '';
}

function positionPicker() {
  if (!panel || !ps.open || !ps.st) return;
  if (ps.sheet) { clearPanelPosition(); return; }
  const anchor = ps.st.wrap;
  if (!anchor || !anchor.isConnected) { closePicker({ restoreFocus: false }); return; }
  const rect = anchor.getBoundingClientRect();
  const margin = 8;
  const gap = 6;
  const viewportW = window.innerWidth;
  const viewportH = window.innerHeight;
  const width = Math.min(348, Math.max(250, viewportW - margin * 2));
  panel.style.width = `${width}px`;
  panel.style.maxWidth = `${viewportW - margin * 2}px`;
  panel.style.maxHeight = '';
  const measured = panel.getBoundingClientRect();
  const height = Math.min(measured.height || 340, viewportH - margin * 2);

  const left = Math.min(Math.max(rect.left, margin), Math.max(margin, viewportW - width - margin));
  let top = rect.bottom + gap;
  const fitsBelow = top + height <= viewportH - margin;
  const fitsAbove = rect.top - gap - height >= margin;
  if (!fitsBelow && fitsAbove) {
    top = rect.top - gap - height;
  } else if (!fitsBelow) {
    const spaceAbove = rect.top - gap - margin;
    const spaceBelow = viewportH - rect.bottom - gap - margin;
    if (spaceAbove > spaceBelow) top = Math.max(margin, rect.top - gap - height);
    else top = Math.min(top, viewportH - margin - height);
  }
  top = Math.max(margin, Math.min(top, Math.max(margin, viewportH - margin - height)));
  if ((measured.height || 0) > viewportH - margin * 2) {
    panel.style.maxHeight = `${viewportH - margin * 2}px`;
    top = margin;
  }
  panel.style.left = `${Math.round(left)}px`;
  panel.style.top = `${Math.round(top)}px`;
  panel.style.bottom = 'auto';
}

/* ------------------------------------------------------------------ */
/* Field enhancement                                                   */
/* ------------------------------------------------------------------ */
function cleanLabelText(value) {
  return String(value || '').replace(/\s+/g, ' ').replace(/\*+\s*$/, '').trim();
}

function findOriginalLabel(el) {
  if (el.id) {
    try {
      const label = document.querySelector(`label[for="${CSS.escape(el.id)}"]`);
      if (label) return label;
    } catch {}
  }
  return null;
}

function originalLabelText(el, labelEl = null) {
  let text = labelEl ? (labelEl.textContent || '') : '';
  if (!text) text = el.getAttribute('aria-label') || '';
  if (!text) {
    const field = el.closest('.form-group, .pt-field, .subtask-add-row, .comm-add-box');
    if (field) {
      const label = field.querySelector('label');
      if (label) text = label.textContent || '';
    }
  }
  if (!text && el.title) text = el.title;
  return cleanLabelText(text);
}

function ensureErrorEl(st) {
  if (st.errorEl) return st.errorEl;
  const el = document.createElement('span');
  el.className = 'dt-error';
  el.hidden = true;
  el.setAttribute('role', 'alert');
  st.wrap.appendChild(el);
  st.errorEl = el;
  return el;
}

function showFieldError(st, message, { markInvalid = false, autoHide = 0, keepValueClass = true } = {}) {
  const err = ensureErrorEl(st);
  err.textContent = message;
  err.hidden = false;
  if (markInvalid) {
    st.proxy.classList.add('dt-invalid');
    st.proxy.setAttribute('aria-invalid', 'true');
  }
  if (st.errorTimer) clearTimeout(st.errorTimer);
  if (autoHide) {
    st.errorTimer = setTimeout(() => {
      hideFieldError(st);
      if (keepValueClass) st.proxy.classList.remove('dt-invalid');
    }, autoHide);
  }
}

function hideFieldError(st) {
  if (st.errorTimer) { clearTimeout(st.errorTimer); st.errorTimer = 0; }
  if (st.errorEl) { st.errorEl.hidden = true; st.errorEl.textContent = ''; }
  st.proxy.classList.remove('dt-invalid');
  st.proxy.removeAttribute('aria-invalid');
}

function rawSet(st, raw) {
  st.suppressSync = true;
  try { nativeDesc.set.call(st.el, raw == null ? '' : String(raw)); }
  finally { st.suppressSync = false; }
}

function updateFieldUI(st) {
  const el = st.el;
  const raw = nativeDesc.get.call(el) || '';
  const disabled = !!el.disabled;
  st.wrap.classList.toggle('has-value', !!raw);
  st.wrap.classList.toggle('is-disabled', disabled);
  st.proxy.disabled = disabled;
  if (st.type !== 'time') {
    st.proxy.setAttribute('aria-expanded', ps.open && ps.st === st ? 'true' : 'false');
  }
  if (st.trigger) st.trigger.disabled = disabled;
  if (st.clear) st.clear.hidden = disabled || !raw || !!el.required;
}

function syncFromNative(st) {
  const raw = nativeDesc.get.call(st.el) || '';
  st.lastValid = raw;
  st.committed = raw;
  st.dirty = false;
  st.proxy.value = formatRaw(st.type, raw);
  hideFieldError(st);
  updateFieldUI(st);
}

function syncAttrs(st) {
  const el = st.el;
  const disabled = !!el.disabled;
  st.wrap.classList.toggle('is-disabled', disabled);
  st.proxy.disabled = disabled;
  if (st.trigger) st.trigger.disabled = disabled;
  const liveLabel = st.labelEl && st.labelEl.isConnected ? cleanLabelText(st.labelEl.textContent) : '';
  const aria = el.getAttribute('aria-label');
  const label = aria || liveLabel || st.labelText || (st.type === 'time' ? L('Jam', 'Time') : L('Tanggal', 'Date'));
  st.proxy.setAttribute('aria-label', label);
  if (st.trigger) st.trigger.setAttribute('aria-label', `${L('Buka kalender', 'Open calendar')}: ${label}`);
  if (st.clear) st.clear.setAttribute('aria-label', st.type === 'time' ? L('Hapus jam', 'Clear time') : L('Hapus tanggal', 'Clear date'));
  st.proxy.placeholder = placeholderFor(st.type);
  st.el.setAttribute('aria-hidden', 'true');
  st.el.setAttribute('tabindex', '-1');
  updateFieldUI(st);
}

function markInvalid(st) {
  st.proxy.classList.add('dt-invalid');
  st.proxy.setAttribute('aria-invalid', 'true');
}

function clearInvalid(st) {
  st.proxy.classList.remove('dt-invalid');
  st.proxy.removeAttribute('aria-invalid');
  if (st.errorEl) { st.errorEl.hidden = true; st.errorEl.textContent = ''; }
}

function commitValue(st, raw) {
  // Compare against the last committed value, not the native property: valid
  // input typed into the proxy updates the native value live for convenience,
  // but listeners must still receive input/change once the edit is committed.
  const prev = st.committed || '';
  rawSet(st, raw);
  syncFromNative(st);
  if (prev !== raw) {
    st.el.dispatchEvent(new Event('input', { bubbles: true }));
    st.el.dispatchEvent(new Event('change', { bubbles: true }));
  }
}

function commitProxyText(st, { showError = true, restoreOnError = true } = {}) {
  const text = st.proxy.value;
  if (!st.dirty) return true;
  if (String(text).trim() === '') {
    clearInvalid(st);
    commitValue(st, '');
    return true;
  }
  let res;
  if (st.type === 'date') res = parseFlexibleDate(text);
  else if (st.type === 'datetime-local') res = parseDateTimeText(text, st);
  else res = parseTimeText(text);
  if (!res || !res.ok) {
    if (restoreOnError) {
      const committed = st.committed || '';
      rawSet(st, committed);
      st.proxy.value = formatRaw(st.type, committed);
      st.dirty = false;
      updateFieldUI(st);
    }
    if (showError) {
      markInvalid(st);
      const msg = st.type === 'time'
        ? L('Jam tidak valid. Gunakan format HH:MM.', 'Invalid time. Use HH:MM.')
        : L('Tanggal tidak valid. Gunakan format DD/MM/YYYY.', 'Invalid date. Use DD/MM/YYYY.');
      showFieldError(st, msg, { markInvalid: true, autoHide: 3200 });
    }
    return false;
  }
  clearInvalid(st);
  commitValue(st, res.value);
  return true;
}

function updatePickerFromProxy(st, res) {
  if (!ps.open || ps.st !== st || !res || !res.ok || !res.value) return;
  const raw = res.value;
  if (st.type === 'date') {
    ps.selected = raw;
    ps.focusDay = raw;
    const d = parseDateInput(raw);
    if (d) { ps.year = d.getFullYear(); ps.month = d.getMonth(); }
    ps.view = 'days';
    renderPicker();
  } else if (st.type === 'datetime-local') {
    const dPart = raw.slice(0, 10);
    const tPart = raw.slice(11, 16);
    ps.selected = dPart;
    ps.focusDay = dPart;
    ps.time = tPart || ps.time;
    const d = parseDateInput(dPart);
    if (d) { ps.year = d.getFullYear(); ps.month = d.getMonth(); }
    ps.view = 'days';
    renderPicker();
  }
}

function enhanceInput(el) {
  if (!el || !el.matches || !el.matches(SELECTOR)) return;
  if (el.dataset.dtEnhanced === '1') return;
  const type = String(el.getAttribute('type') || '').toLowerCase();
  if (!NATIVE_TYPES.includes(type)) return;
  const parent = el.parentNode;
  if (!parent) return;

  el.dataset.dtEnhanced = '1';
  const labelEl = findOriginalLabel(el);
  const labelText = originalLabelText(el, labelEl);
  const baseId = el.id || `dt-${++idCounter}`;
  const proxyId = `${baseId}-dt`;

  const wrap = document.createElement('div');
  wrap.className = `dt-field dt-${type === 'datetime-local' ? 'datetime' : type}`;
  const extraClasses = String(el.className || '').split(/\s+/).filter((c) => c && c !== 'input');
  if (extraClasses.some((c) => ['pt-input', 'input-sm', 'subtask-date-input'].includes(c))) wrap.classList.add('dt-compact');
  if (extraClasses.includes('subtask-date-input')) wrap.classList.add('dt-subtask');

  const proxy = document.createElement('input');
  proxy.type = 'text';
  proxy.id = proxyId;
  proxy.className = `input dt-input ${el.className || ''}`.trim();
  proxy.autocomplete = 'off';
  proxy.spellcheck = false;
  proxy.setAttribute('autocapitalize', 'off');
  proxy.setAttribute('placeholder', placeholderFor(type));
  if (type !== 'time') {
    proxy.setAttribute('aria-haspopup', 'dialog');
    proxy.setAttribute('aria-expanded', 'false');
  } else {
    proxy.setAttribute('inputmode', 'numeric');
  }

  let trigger = null;
  if (type !== 'time') {
    trigger = document.createElement('button');
    trigger.type = 'button';
    trigger.className = 'dt-trigger';
    trigger.innerHTML = CAL_ICON;
    trigger.tabIndex = -1;
    trigger.setAttribute('aria-label', L('Buka kalender', 'Open calendar'));
  }

  const clear = document.createElement('button');
  clear.type = 'button';
  clear.className = 'dt-clear';
  clear.innerHTML = X_ICON;
  clear.tabIndex = -1;
  clear.hidden = true;
  clear.setAttribute('aria-label', type === 'time' ? L('Hapus jam', 'Clear time') : L('Hapus tanggal', 'Clear date'));

  parent.insertBefore(wrap, el);
  wrap.appendChild(el);
  wrap.appendChild(proxy);
  if (trigger) wrap.appendChild(trigger);
  wrap.appendChild(clear);

  el.classList.add('dt-native');
  el.setAttribute('aria-hidden', 'true');
  el.setAttribute('tabindex', '-1');

  const st = {
    el, type, wrap, proxy, trigger, clear, errorEl: null, errorTimer: 0,
    labelEl, labelText, lastValid: nativeDesc.get.call(el) || '',
    committed: nativeDesc.get.call(el) || '', dirty: false, suppressSync: false,
  };
  el._dtState = st;

  // Keep labels connected to the visible field for accessibility.
  if (el.id) {
    try {
      document.querySelectorAll(`label[for="${CSS.escape(el.id)}"]`).forEach((label) => {
        label.htmlFor = proxyId;
      });
    } catch {}
  }

  // Programmatic `.value = ...` (app code, tests, backups) must update the proxy display.
  try {
    Object.defineProperty(el, 'value', {
      configurable: true,
      enumerable: true,
      get() { return nativeDesc.get.call(this); },
      set(v) {
        nativeDesc.set.call(this, v === null || v === undefined ? '' : String(v));
        if (!st.suppressSync) syncFromNative(st);
      },
    });
  } catch {}
  try {
    el.focus = function focusProxy(opts) {
      if (st.proxy && !st.proxy.disabled) {
        try { st.proxy.focus(opts); } catch { st.proxy.focus(); }
      }
    };
  } catch {}

  // Proxy interactions
  proxy.addEventListener('mousedown', (e) => {
    if (isSheetMode()) e.preventDefault();
  });
  proxy.addEventListener('focus', () => {
    if (isSheetMode()) return;
    try { proxy.select(); } catch {}
  });
  proxy.addEventListener('click', () => {
    if (el.disabled) return;
    if (type === 'time') {
      try { proxy.select(); } catch {}
      return;
    }
    if (ps.open && ps.st === st) return;
    openPicker(st, { focusPicker: false });
  });
  proxy.addEventListener('input', () => {
    if (el.disabled) return;
    st.dirty = true;
    const text = proxy.value;
    if (String(text).trim() === '') {
      rawSet(st, '');
      clearInvalid(st);
      updateFieldUI(st);
      updatePickerFromProxy(st, { ok: true, value: '' });
      return;
    }
    let res;
    if (type === 'date') res = parseFlexibleDate(text);
    else if (type === 'datetime-local') res = parseDateTimeText(text, st);
    else res = parseTimeText(text);
    if (res.ok) {
      rawSet(st, res.value);
      clearInvalid(st);
      updateFieldUI(st);
      updatePickerFromProxy(st, res);
    }
  });
  proxy.addEventListener('keydown', (e) => {
    if (e.isComposing) return;
    if (e.key === 'Enter') {
      e.preventDefault();
      const ok = commitProxyText(st, { showError: true, restoreOnError: true });
      if (ps.open && ps.st === st) closePicker({ restoreFocus: false });
      if (ok) {
        // Preserve legacy Enter handlers attached directly to the native input
        // (e.g. adding a subtask from newSubtaskDueDate).
        const ev = new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true, cancelable: true });
        el.dispatchEvent(ev);
      }
      return;
    }
    if (e.key === 'Escape') {
      if (ps.open && ps.st === st) {
        e.preventDefault();
        e.stopPropagation();
        closePicker({ restoreFocus: true });
      }
      return;
    }
    if (e.key === 'ArrowDown') {
      if (el.disabled) return;
      e.preventDefault();
      if (type === 'time') {
        try { proxy.select(); } catch {}
        return;
      }
      openPicker(st, { focusPicker: true });
      return;
    }
  });
  proxy.addEventListener('blur', (e) => {
    if (ps.open && ps.st === st && e.relatedTarget && panel && panel.contains(e.relatedTarget)) return;
    const hadPicker = ps.open && ps.st === st;
    commitProxyText(st, { showError: true, restoreOnError: true });
    if (hadPicker) closePicker({ restoreFocus: false });
  });

  // Button interactions (mousedown prevented to keep focus & avoid unsafe blur ordering)
  if (trigger) {
    trigger.addEventListener('mousedown', (e) => e.preventDefault());
    trigger.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (el.disabled) return;
      if (ps.open && ps.st === st) closePicker({ restoreFocus: true });
      else openPicker(st, { focusPicker: true });
    });
  }
  clear.addEventListener('mousedown', (e) => e.preventDefault());
  clear.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (el.disabled) return;
    if (ps.open && ps.st === st) closePicker({ restoreFocus: false });
    clearInvalid(st);
    commitValue(st, '');
    if (!isSheetMode()) {
      try { proxy.focus({ preventScroll: true }); } catch { proxy.focus(); }
    }
  });

  // Keep native listeners (tests or app code may dispatch change after setting .value)
  el.addEventListener('change', () => syncFromNative(st));

  // Reflect disabled/min/max/required/label changes made by app code after render.
  try {
    const attrObserver = new MutationObserver(() => syncAttrs(st));
    attrObserver.observe(el, { attributes: true, attributeFilter: ['disabled', 'required', 'min', 'max', 'aria-label', 'title'] });
    st.attrObserver = attrObserver;
  } catch {}

  syncAttrs(st);
  syncFromNative(st);
}

/* ------------------------------------------------------------------ */
/* Picker rendering                                                    */
/* ------------------------------------------------------------------ */
function getMinMax(st) {
  return {
    min: String(st.el.min || '').slice(0, 10),
    max: String(st.el.max || '').slice(0, 10),
  };
}

function isDateDisabled(iso, st) {
  const { min, max } = getMinMax(st);
  if (min && iso < min) return true;
  if (max && iso > max) return true;
  return false;
}

function decadeStart() {
  return Math.floor(ps.year / 12) * 12;
}

function renderDaysHeader() {
  const label = monthLabel(ps.year, ps.month, config.lang);
  return `<div class="dt-head">
    <button type="button" class="dt-nav" data-dt-nav="-1" aria-label="${esc(L('Bulan sebelumnya', 'Previous month'))}">${CHEV_LEFT}</button>
    <button type="button" class="dt-title" data-dt-view="months" aria-label="${esc(L('Pilih bulan dan tahun', 'Choose month and year'))}" title="${esc(L('Pilih bulan dan tahun', 'Choose month and year'))}">${esc(label)}</button>
    <button type="button" class="dt-nav" data-dt-nav="1" aria-label="${esc(L('Bulan berikutnya', 'Next month'))}">${CHEV_RIGHT}</button>
  </div>`;
}

function renderDaysGrid(st) {
  const cells = getMonthMatrix(ps.year, ps.month);
  const today = todayISO();
  const daysHtml = cells.map((cell) => {
    const iso = toISODate(cell.date);
    const isSelected = iso === ps.selected;
    const isTod = iso === today;
    const disabled = isDateDisabled(iso, st);
    const tabindex = iso === ps.focusDay ? '0' : '-1';
    const cls = ['dt-day', cell.inMonth ? '' : 'is-outside', isTod ? 'is-today' : '', isSelected ? 'is-selected' : ''].filter(Boolean).join(' ');
    const fullLabel = formatDateLong(iso, config.lang) || iso;
    return `<button type="button" class="${cls}" data-dt-day="${iso}" tabindex="${tabindex}" aria-label="${esc(fullLabel)}" aria-selected="${isSelected ? 'true' : 'false'}" aria-pressed="${isSelected ? 'true' : 'false'}" ${isTod ? 'aria-current="date"' : ''} ${disabled ? 'disabled' : ''}>${cell.date.getDate()}</button>`;
  }).join('');
  return `<div class="dt-weekdays" aria-hidden="true">${weekdays().map((w) => `<span>${esc(w)}</span>`).join('')}</div>
    <div class="dt-grid" role="group" aria-label="${esc(monthLabel(ps.year, ps.month, config.lang))}">${daysHtml}</div>`;
}

function renderTimeRow() {
  return `<div class="dt-time-row">
    <label for="dtTimeInput">${esc(L('Jam', 'Time'))}</label>
    <input type="text" id="dtTimeInput" class="input dt-time-input" inputmode="numeric" autocomplete="off" spellcheck="false" placeholder="HH:MM" value="${esc(ps.time || '')}" aria-label="${esc(L('Jam (HH:MM)', 'Time (HH:MM)'))}">
    <button type="button" class="dt-now-btn" data-dt-now>${esc(L('Sekarang', 'Now'))}</button>
    <span class="dt-time-error" role="alert"></span>
  </div>`;
}

function renderQuickRow(st) {
  const mode = st.el.getAttribute('data-dt-quick') === 'past' ? 'past' : 'future';
  const items = mode === 'past'
    ? [{ offset: 0, key: 'today' }, { offset: -1, key: 'yesterday' }]
    : [{ offset: 0, key: 'today' }, { offset: 1, key: 'tomorrow' }, { offset: 7, key: 'plus7' }];
  const today = todayISO();
  const chips = items.map((item) => {
    const iso = toISODate(addDays(today, item.offset));
    const disabled = isDateDisabled(iso, st);
    return `<button type="button" class="dt-chip" data-dt-quick="${item.offset}" ${disabled ? 'disabled' : ''}>${esc(quickLabel(item.key))}</button>`;
  }).join('');
  return `<div class="dt-quick" role="group" aria-label="${esc(L('Pilihan cepat', 'Quick picks'))}">${chips}</div>`;
}

function renderFooter(st, showClear) {
  const hasVal = !!nativeDesc.get.call(st.el);
  const canClear = showClear && !st.el.required;
  if (ps.mode === 'date') {
    if (!canClear) return '';
    return `<div class="dt-footer">
      <button type="button" class="btn-ghost btn-sm dt-clear-btn" data-dt-clear ${hasVal ? '' : 'disabled'}>${esc(L('Hapus tanggal', 'Clear date'))}</button>
      <span class="dt-foot-hint">${esc(L('Pilih tanggal atau ketik langsung', 'Pick a date or type it'))}</span>
    </div>`;
  }
  return `<div class="dt-footer">
    <button type="button" class="btn-ghost btn-sm dt-clear-btn" data-dt-clear ${canClear && hasVal ? '' : 'disabled'}>${esc(L('Hapus', 'Clear'))}</button>
    <div class="dt-footer-right">
      <button type="button" class="btn-ghost btn-sm" data-dt-cancel>${esc(L('Batal', 'Cancel'))}</button>
      <button type="button" class="btn-primary btn-sm dt-apply" data-dt-apply ${ps.selected ? '' : 'disabled'}>${esc(L('Terapkan', 'Apply'))}</button>
    </div>
  </div>`;
}

function renderMonthsView() {
  const year = ps.year;
  const now = new Date();
  const monthsHtml = longMonths().map((name, i) => {
    const ym = `${year}-${pad2(i + 1)}`;
    const isSelected = ps.selected && ps.selected.slice(0, 7) === ym;
    const isCurrent = now.getFullYear() === year && now.getMonth() === i;
    const cls = ['dt-month-btn', isSelected ? 'is-selected' : '', isCurrent ? 'is-current' : ''].filter(Boolean).join(' ');
    return `<button type="button" class="${cls}" data-dt-month="${i}" ${isSelected ? 'aria-selected="true"' : ''}>${esc(name)}</button>`;
  }).join('');
  return `<div class="dt-head">
    <button type="button" class="dt-nav" data-dt-nav="-1" aria-label="${esc(L('Tahun sebelumnya', 'Previous year'))}">${CHEV_LEFT}</button>
    <button type="button" class="dt-title" data-dt-view="years" aria-label="${esc(L('Pilih tahun', 'Choose year'))}">${year}</button>
    <button type="button" class="dt-nav" data-dt-nav="1" aria-label="${esc(L('Tahun berikutnya', 'Next year'))}">${CHEV_RIGHT}</button>
  </div>
  <div class="dt-month-grid">${monthsHtml}</div>`;
}

function renderYearsView() {
  const start = decadeStart();
  const nowY = new Date().getFullYear();
  const selectedYear = ps.selected ? Number(ps.selected.slice(0, 4)) : 0;
  let yearsHtml = '';
  for (let i = 0; i < 12; i++) {
    const y = start + i;
    const cls = ['dt-year-btn', y === selectedYear ? 'is-selected' : '', y === nowY ? 'is-current' : ''].filter(Boolean).join(' ');
    yearsHtml += `<button type="button" class="${cls}" data-dt-year="${y}" ${y === selectedYear ? 'aria-selected="true"' : ''}>${y}</button>`;
  }
  return `<div class="dt-head">
    <button type="button" class="dt-nav" data-dt-nav="-1" aria-label="${esc(L('12 tahun sebelumnya', 'Previous 12 years'))}">${CHEV_LEFT}</button>
    <span class="dt-title dt-title-static" aria-live="polite">${start} – ${start + 11}</span>
    <button type="button" class="dt-nav" data-dt-nav="1" aria-label="${esc(L('12 tahun berikutnya', 'Next 12 years'))}">${CHEV_RIGHT}</button>
  </div>
  <div class="dt-year-grid">${yearsHtml}</div>`;
}

function renderPicker() {
  if (!panel || !ps.open || !ps.st) return;
  const st = ps.st;
  panel.setAttribute('aria-label', ps.mode === 'datetime'
    ? L('Pilih tanggal dan jam', 'Choose date and time')
    : L('Pilih tanggal', 'Choose date'));
  let body = '';
  if (ps.view === 'days') {
    body += renderDaysHeader();
    body += renderDaysGrid(st);
    if (ps.mode === 'datetime') body += renderTimeRow();
    body += renderQuickRow(st);
    body += renderFooter(st, true);
  } else if (ps.view === 'months') {
    body += renderMonthsView();
  } else {
    body += renderYearsView();
  }
  panel.innerHTML = `<div class="dt-live sr-only" aria-live="polite" aria-atomic="true"></div><div class="dt-panel-inner">${body}</div>`;
  const liveText = ps.view === 'days'
    ? monthLabel(ps.year, ps.month, config.lang)
    : (ps.view === 'months' ? String(ps.year) : `${decadeStart()} – ${decadeStart() + 11}`);
  // Update the live region on the next frame so assistive tech announces the change.
  requestAnimationFrame(() => {
    if (!panel || panel.hidden) return;
    const live = panel.querySelector('.dt-live');
    if (live) live.textContent = liveText;
  });
  if (!ps.sheet) positionPicker();
}

/* ------------------------------------------------------------------ */
/* Picker navigation & actions                                         */
/* ------------------------------------------------------------------ */
function setFocusDayForMonth() {
  const cur = parseDateInput(ps.focusDay);
  if (cur) {
    const dim = new Date(ps.year, ps.month + 1, 0).getDate();
    const day = Math.min(cur.getDate(), dim);
    ps.focusDay = toISODate(new Date(ps.year, ps.month, day));
  } else {
    ps.focusDay = toISODate(new Date(ps.year, ps.month, 1));
  }
}

function focusActiveDay() {
  if (!panel || !ps.open) return;
  const active = panel.querySelector('[data-dt-day][tabindex="0"]:not([disabled])')
    || panel.querySelector('[data-dt-day]:not([disabled])');
  if (active) { active.focus({ preventScroll: true }); return; }
  const fallback = panel.querySelector('[data-dt-view], [data-dt-month], [data-dt-year], button:not([disabled])');
  if (fallback) fallback.focus({ preventScroll: true });
}

function focusNav(dir) {
  if (!panel) return;
  const btn = panel.querySelector(`[data-dt-nav="${dir}"]`);
  if (btn) btn.focus({ preventScroll: true });
}

function captureDraftTime() {
  if (!panel) return;
  const ti = panel.querySelector('.dt-time-input');
  if (ti) ps.time = ti.value;
}

function focusTimeInput() {
  if (!panel) return;
  const ti = panel.querySelector('.dt-time-input');
  if (ti) {
    ti.focus({ preventScroll: true });
    try { ti.select(); } catch {}
  }
}

function openPicker(st, { focusPicker = false } = {}) {
  if (!st || st.el.disabled || st.type === 'time') return;
  if (ps.open && ps.st === st) {
    if (focusPicker) focusActiveDay();
    return;
  }
  if (ps.open) closePicker({ restoreFocus: false });
  ensureDom();
  ps.open = true;
  ps.st = st;
  const raw = nativeDesc.get.call(st.el) || '';
  ps.mode = st.type === 'datetime-local' ? 'datetime' : 'date';
  ps.view = 'days';
  ps.sheet = isSheetMode();
  if (st.type === 'datetime-local') {
    ps.selected = raw.slice(0, 10) || '';
    ps.time = raw.slice(11, 16) || '09:00';
  } else {
    ps.selected = raw.slice(0, 10) || '';
    ps.time = '09:00';
  }
  const base = (ps.selected && parseDateInput(ps.selected)) || new Date();
  ps.year = base.getFullYear();
  ps.month = base.getMonth();
  ps.focusDay = ps.selected || todayISO();

  panel.hidden = false;
  panel.classList.toggle('dt-sheet', ps.sheet);
  panel.classList.toggle('dt-popover', !ps.sheet);
  panel.setAttribute('aria-modal', ps.sheet ? 'true' : 'false');
  backdrop.hidden = !ps.sheet;
  document.body.classList.add('dt-open');
  clearPanelPosition();
  st.proxy.setAttribute('aria-expanded', 'true');
  renderPicker();
  ps.lastFocus = st.proxy;
  if (focusPicker || ps.sheet) focusActiveDay();
}

function closePicker({ restoreFocus = true } = {}) {
  if (!ps.open) return;
  const st = ps.st;
  const restore = ps.lastFocus || (st ? st.proxy : null);
  ps.open = false;
  ps.st = null;
  ps.lastFocus = null;
  if (panel) {
    panel.hidden = true;
    panel.innerHTML = '';
    panel.classList.remove('dt-sheet', 'dt-popover');
    clearPanelPosition();
  }
  if (backdrop) backdrop.hidden = true;
  document.body.classList.remove('dt-open');
  if (st && st.type !== 'time') st.proxy.setAttribute('aria-expanded', 'false');
  if (restoreFocus && restore && restore.isConnected && !restore.disabled) {
    if (!ps.sheet) {
      requestAnimationFrame(() => {
        if (!restore.isConnected || restore.disabled) return;
        try { restore.focus({ preventScroll: true }); } catch {}
      });
    }
  }
}

export function closeDatePicker(opts = {}) {
  closePicker({ restoreFocus: false, ...opts });
}

function finishDate(st, iso) {
  closePicker({ restoreFocus: true });
  commitValue(st, iso);
}

function applyDatetime() {
  if (!ps.open || !ps.st) return;
  const st = ps.st;
  if (!ps.selected) return;
  const timeInput = panel.querySelector('.dt-time-input');
  const timeText = timeInput ? timeInput.value : ps.time;
  const tRes = parseTimeText(timeText);
  const err = panel.querySelector('.dt-time-error');
  if (!tRes.ok || !tRes.value) {
    if (timeInput) {
      timeInput.classList.add('dt-invalid');
      timeInput.setAttribute('aria-invalid', 'true');
    }
    if (err) err.textContent = L('Jam tidak valid. Gunakan HH:MM.', 'Invalid time. Use HH:MM.');
    if (timeInput) { timeInput.focus({ preventScroll: true }); try { timeInput.select(); } catch {} }
    return;
  }
  ps.time = tRes.value;
  const raw = `${ps.selected}T${tRes.value}`;
  closePicker({ restoreFocus: true });
  commitValue(st, raw);
}

function onPanelClick(e) {
  if (!ps.open || !ps.st || !panel) return;
  const st = ps.st;
  const hadFocusInPanel = panel.contains(document.activeElement);
  const activeEl = document.activeElement;
  const activeWasTime = !!(activeEl && activeEl.classList && activeEl.classList.contains('dt-time-input'));

  const nav = e.target.closest('[data-dt-nav]');
  if (nav) {
    const dir = Number(nav.getAttribute('data-dt-nav')) || 1;
    if (ps.view === 'days') {
      const d = new Date(ps.year, ps.month + dir, 1);
      ps.year = d.getFullYear();
      ps.month = d.getMonth();
      setFocusDayForMonth();
      renderPicker();
      if (hadFocusInPanel) focusNav(dir);
    } else if (ps.view === 'months') {
      ps.year += dir;
      renderPicker();
      if (hadFocusInPanel) focusNav(dir);
    } else {
      ps.year += dir * 12;
      renderPicker();
      if (hadFocusInPanel) focusNav(dir);
    }
    return;
  }

  const viewBtn = e.target.closest('[data-dt-view]');
  if (viewBtn) {
    const target = viewBtn.getAttribute('data-dt-view');
    if (target === 'months') {
      ps.view = 'months';
      renderPicker();
      if (hadFocusInPanel) {
        const t = panel.querySelector('[data-dt-view]');
        if (t) t.focus({ preventScroll: true });
      }
    } else if (target === 'years') {
      ps.view = 'years';
      renderPicker();
      if (hadFocusInPanel) {
        const y = panel.querySelector('.dt-year-btn.is-selected') || panel.querySelector('[data-dt-year]');
        if (y) y.focus({ preventScroll: true });
      }
    }
    return;
  }

  const monthBtn = e.target.closest('[data-dt-month]');
  if (monthBtn) {
    ps.month = Number(monthBtn.getAttribute('data-dt-month')) || 0;
    ps.view = 'days';
    setFocusDayForMonth();
    renderPicker();
    if (hadFocusInPanel) focusActiveDay();
    return;
  }

  const yearBtn = e.target.closest('[data-dt-year]');
  if (yearBtn) {
    ps.year = Number(yearBtn.getAttribute('data-dt-year')) || ps.year;
    ps.view = 'months';
    renderPicker();
    if (hadFocusInPanel) {
      const m = panel.querySelector('.dt-month-btn.is-selected') || panel.querySelector('[data-dt-month]');
      if (m) m.focus({ preventScroll: true });
    }
    return;
  }

  const dayBtn = e.target.closest('[data-dt-day]');
  if (dayBtn) {
    if (dayBtn.disabled) return;
    const iso = dayBtn.getAttribute('data-dt-day');
    if (ps.mode === 'datetime') {
      captureDraftTime();
      ps.selected = iso;
      ps.focusDay = iso;
      const d = parseDateInput(iso);
      if (d) { ps.year = d.getFullYear(); ps.month = d.getMonth(); }
      renderPicker();
      if (activeWasTime) focusTimeInput();
      else if (hadFocusInPanel) focusActiveDay();
      return;
    }
    finishDate(st, iso);
    return;
  }

  const quick = e.target.closest('[data-dt-quick]');
  if (quick) {
    if (quick.disabled) return;
    const offset = Number(quick.getAttribute('data-dt-quick')) || 0;
    const iso = toISODate(addDays(todayISO(), offset));
    if (isDateDisabled(iso, st)) return;
    if (ps.mode === 'datetime') {
      captureDraftTime();
      ps.selected = iso;
      ps.focusDay = iso;
      const d = parseDateInput(iso);
      if (d) { ps.year = d.getFullYear(); ps.month = d.getMonth(); }
      applyDatetime();
    } else {
      finishDate(st, iso);
    }
    return;
  }

  if (e.target.closest('[data-dt-now]')) {
    const now = new Date();
    const raw = `${todayISO()}T${pad2(now.getHours())}:${pad2(now.getMinutes())}`;
    closePicker({ restoreFocus: true });
    commitValue(st, raw);
    return;
  }

  if (e.target.closest('[data-dt-apply]')) {
    if (!ps.selected) return;
    applyDatetime();
    return;
  }

  if (e.target.closest('[data-dt-cancel]')) {
    closePicker({ restoreFocus: true });
    return;
  }

  if (e.target.closest('[data-dt-clear]')) {
    if (e.target.closest('[data-dt-clear]').disabled) return;
    if (ps.mode === 'datetime') captureDraftTime();
    closePicker({ restoreFocus: true });
    commitValue(st, '');
  }
}

function onPanelInput(e) {
  if (!ps.open) return;
  const ti = e.target.closest('.dt-time-input');
  if (!ti) return;
  ps.time = ti.value;
  ti.classList.remove('dt-invalid');
  ti.removeAttribute('aria-invalid');
  const err = panel.querySelector('.dt-time-error');
  if (err) err.textContent = '';
}

function onPanelKeydown(e) {
  if (!ps.open || !panel) return;
  const target = e.target;

  if (e.key === 'Tab') {
    const focusables = [...panel.querySelectorAll('button:not([disabled]), input:not([disabled]), [tabindex="0"]')]
      .filter((el) => el.offsetParent !== null || el === document.activeElement);
    if (!focusables.length) { e.preventDefault(); return; }
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    if (e.shiftKey && target === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && target === last) { e.preventDefault(); first.focus(); }
    e.stopPropagation();
    return;
  }

  if (target && target.classList && target.classList.contains('dt-time-input') && e.key === 'Enter') {
    e.preventDefault();
    e.stopPropagation();
    if (ps.mode === 'datetime') applyDatetime();
    return;
  }

  const dayBtn = target && target.closest ? target.closest('[data-dt-day]') : null;
  if (!dayBtn) return;

  let next = null;
  const base = parseDateInput(dayBtn.getAttribute('data-dt-day')) || new Date();
  if (e.key === 'ArrowLeft') next = addDays(base, -1);
  else if (e.key === 'ArrowRight') next = addDays(base, 1);
  else if (e.key === 'ArrowUp') next = addDays(base, -7);
  else if (e.key === 'ArrowDown') next = addDays(base, 7);
  else if (e.key === 'Home') next = addDays(base, -base.getDay());
  else if (e.key === 'End') next = addDays(base, 6 - base.getDay());
  else if (e.key === 'PageUp' || e.key === 'PageDown') {
    const delta = e.key === 'PageUp' ? -1 : 1;
    const months = e.shiftKey ? delta * 12 : delta;
    const targetDate = new Date(base.getFullYear(), base.getMonth() + months, 1);
    const dim = new Date(targetDate.getFullYear(), targetDate.getMonth() + 1, 0).getDate();
    next = new Date(targetDate.getFullYear(), targetDate.getMonth(), Math.min(base.getDate(), dim));
  } else {
    return;
  }
  e.preventDefault();
  e.stopPropagation();
  if (!next) return;
  const iso = toISODate(next);
  if (isDateDisabled(iso, ps.st)) return;
  ps.focusDay = iso;
  ps.year = next.getFullYear();
  ps.month = next.getMonth();
  ps.view = 'days';
  renderPicker();
  focusActiveDay();
}

/* ------------------------------------------------------------------ */
/* Public API                                                          */
/* ------------------------------------------------------------------ */
export function initDatePickers(root = document) {
  if (!root) return;
  if (root.nodeType === 1 && root.matches && root.matches(SELECTOR)) enhanceInput(root);
  if (root.querySelectorAll) root.querySelectorAll(SELECTOR).forEach(enhanceInput);
  startObserver();
}

let domObserverStarted = false;
function startObserver() {
  if (domObserverStarted || typeof MutationObserver === 'undefined' || !document.body) return;
  domObserverStarted = true;
  const observer = new MutationObserver((mutations) => {
    for (const mutation of mutations) {
      for (const node of mutation.addedNodes) {
        if (!node || node.nodeType !== 1) continue;
        if (node.dataset && node.dataset.dtEnhanced === '1') continue;
        if (node.matches && node.matches(SELECTOR)) enhanceInput(node);
        if (node.querySelectorAll) node.querySelectorAll(SELECTOR).forEach(enhanceInput);
      }
    }
  });
  observer.observe(document.body, { childList: true, subtree: true });
}

export function refreshDatePickers() {
  document.querySelectorAll('input[data-dt-enhanced="1"]').forEach((el) => {
    const st = el._dtState;
    if (!st) return;
    syncAttrs(st);
    syncFromNative(st);
  });
  if (ps.open && ps.st) renderPicker();
}

export function setDatePickerConfig(next = {}) {
  let changed = false;
  if (next.lang && next.lang !== config.lang) { config.lang = next.lang; changed = true; }
  if (next.dateFormat && next.dateFormat !== config.dateFormat) { config.dateFormat = next.dateFormat; changed = true; }
  if (changed) refreshDatePickers();
}

export function openDatePickerFor(el, opts = {}) {
  const st = el && el._dtState;
  if (!st) return;
  openPicker(st, opts);
}
