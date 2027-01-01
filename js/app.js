/**
 * WorkTrack - App (main)
 * Single-module app that wires UI to IndexedDB.
 */
import {
  openDB, dbGet, dbGetAll, dbPut, dbDelete, dbBulkPut, dbBulkDelete,
  dbClearMany, dbExportAll, dbImportAll, STORES
} from './db.js';
import {
  uid, todayISO, toISODate, nowISO, parseDateInput, startOfDay, isSameDay,
  addDays, diffDays, isOverdue, isToday, isWithinNextDays, formatDate,
  formatDateLong, formatDateTime, relativeDueLabel, monthLabel, getMonthMatrix,
  getWeekDates, escapeHTML, truncate, debounce, isValidUrl, csvEscape,
  downloadBlob, timeAgo, toLocalInputValue, fromLocalInputValue
} from './utils.js';
import {
  initDatePickers, closeDatePicker, setDatePickerConfig
} from './datepicker.js';

/* ------------------------------------------------------------------ */
/* Constants & State                                                  */
/* ------------------------------------------------------------------ */
const APP_VERSION = '1.0.0';
const DB_SCHEMA_VERSION = 1;

const DEFAULT_STAGES = [
  'Registration',
  'Document Preparation',
  'Language Examination',
  'Skill Examination',
  'Interview',
  'Employment Contract',
  'COE / Visa',
  'Departure Preparation',
  'Departed'
];

// Keep these as a superset of values the app already uses so existing data stays selectable.
const DEFAULT_DOCUMENT_TYPES = ['雇用契約書', '雇用条件書', '推薦状', 'COE', '1号特定技能外国人支援計画書', 'パスポート', 'パスポート関連書類', '在留カード', '住民票', '写真', '履歴書', '卒業証明書', 'その他'];
const DEFAULT_DOCUMENT_STATUSES = ['Not Requested', 'Requested', 'Waiting', 'Submitted', 'Received', 'Under Review', 'Revision Required', 'Completed'];
const DEFAULT_FOLLOWUP_TYPES = ['Email', 'Phone', 'WhatsApp', 'LINE', 'Meeting', 'Document Request', 'Other'];
const DEFAULT_FOLLOWUP_STATUSES = ['Waiting Response', 'Follow-up Due', 'In Progress', 'Response Received', 'No Response', 'Completed', 'Cancelled'];

const DEFAULT_CATEGORIES = [
  { id: uid(), name: 'Administrative', color: '#3b82f6' },
  { id: uid(), name: 'Operational', color: '#10b981' },
  { id: uid(), name: 'Documents', color: '#f59e0b' },
  { id: uid(), name: 'Communication', color: '#8b5cf6' },
  { id: uid(), name: 'Student', color: '#ec4899' },
  { id: uid(), name: 'Personal', color: '#64748b' }
];

const DEFAULT_CUSTOM_FIELDS = {
  tasks: [],
  projects: [],
  followups: [],
  documents: [],
  students: [],
};

const RECRUITMENT_TYPES = ['Magang', 'Ikusei Shuro', 'TG'];
const WORKFLOW_STAGES = ['Rekrutmen', 'Dokumen', 'Penerbangan'];
const SIM_TYPES = ['SIM A', 'SIM B', 'SIM C', 'SIM Internasional'];
const DEFAULT_SIM_WARNING = 'SIM harus sudah dibuat 3 bulan sebelum keberangkatan.';
const PROJECT_TRACK_VERSION = 3;
const WORKFLOW_EXTRA_TYPES = ['none', 'kontrak', 'sim', 'surat_rekomendasi', 'jpets', 'kirim_dokumen_asli', 'perbaikan', 'resi', 'deadline', 'wawancara', 'kandidat'];
const WORKFLOW_EXTRA_LABELS = {
  none: 'Tidak ada',
  kontrak: 'Rencana keberangkatan (Kontrak Turun)',
  sim: 'Jenis SIM',
  surat_rekomendasi: 'Surat Rekomendasi (Jadi/Proses)',
  jpets: 'JPETS (Perlu/Tidak perlu)',
  kirim_dokumen_asli: 'Kirim Dokumen Asli (Khusus TG: Perlu Kirim/Tidak Perlu)',
  perbaikan: 'Perbaikan (Ada/Tidak)',
  resi: 'Nomor resi',
  deadline: 'Deadline (tanggal)',
  wawancara: 'Tanggal wawancara',
  kandidat: 'Daftar kandidat lulus',
};
const INTERVIEW_TIMEZONES = [
  { code: 'WIB', offsetMinutes: 7 * 60 },
  { code: 'WITA', offsetMinutes: 8 * 60 },
  { code: 'JST', offsetMinutes: 9 * 60 },
];
const INTERVIEW_ZONE_OFFSETS = Object.fromEntries(INTERVIEW_TIMEZONES.map((z) => [z.code, z.offsetMinutes]));
const DEFAULT_PROJECT_WORKFLOW_TEMPLATE = [
  // Rekrutmen (7)
  { id: 'wf_to_turun', stage: 'Rekrutmen', group: '', key: 'to_turun', label: 'TO Turun', extraType: 'none', onlyFor: [], hint: 'TO belum turun, konfirmasi ke Kumiai.', hintAlt: '', warning: '' },
  { id: 'wf_terjemah_to', stage: 'Rekrutmen', group: '', key: 'terjemah_to', label: 'Terjemah TO', extraType: 'none', onlyFor: [], hint: 'TO belum diterjemahkan, segera terjemahkan.', hintAlt: '', warning: '' },
  { id: 'wf_rekrutmen', stage: 'Rekrutmen', group: '', key: 'rekrutmen', label: 'Rekrutmen', extraType: 'none', onlyFor: [], hint: 'Rekrutmen kandidat belum selesai, lanjutkan pencarian kandidat.', hintAlt: '', warning: '' },
  { id: 'wf_kirim_data_kandidat', stage: 'Rekrutmen', group: '', key: 'kirim_data_kandidat', label: 'Kirim Data Kandidat', extraType: 'deadline', onlyFor: [], hint: 'Data kandidat belum dikirim, followup ke tim rekrutmen.', hintAlt: '', warning: '' },
  { id: 'wf_wawancara', stage: 'Rekrutmen', group: '', key: 'wawancara', label: 'Wawancara', extraType: 'wawancara', onlyFor: [], hint: 'Wawancara kandidat belum selesai, cek jadwal wawancara.', hintAlt: '', warning: '' },
  { id: 'wf_pengumuman', stage: 'Rekrutmen', group: '', key: 'pengumuman', label: 'Pengumuman', extraType: 'kandidat', onlyFor: [], hint: 'Pengumuman hasil belum keluar, followup ke Kumiai.', hintAlt: '', warning: '' },
  { id: 'wf_sim', stage: 'Rekrutmen', group: '', key: 'sim', label: 'SIM', extraType: 'sim', onlyFor: [], hint: 'Belum dicek apakah kandidat perlu SIM dan jenisnya.', hintAlt: 'SIM tidak perlu dibuat — konfirmasi lalu centang selesai.', warning: DEFAULT_SIM_WARNING },
  // Dokumen (17)
  { id: 'wf_kontrak_turun', stage: 'Dokumen', group: '', key: 'kontrak_turun', label: 'Kontrak Turun', extraType: 'kontrak', onlyFor: [], hint: 'Kontrak kerja belum turun, followup ke Kumiai.', hintAlt: '', warning: '' },
  { id: 'wf_surat_rekomendasi', stage: 'Dokumen', group: 'Pengurusan Dokumen', key: 'surat_rekomendasi', label: 'Surat Rekomendasi', extraType: 'surat_rekomendasi', onlyFor: ['Magang', 'Ikusei Shuro'], hint: 'Surat Rekomendasi belum diurus, segera proses.', hintAlt: 'Surat Rekomendasi masih Proses, followup ke pihak terkait.', warning: '' },
  { id: 'wf_ttd_kontrak', stage: 'Dokumen', group: 'Pengurusan Dokumen', key: 'ttd_kontrak', label: 'TTD Kontrak', extraType: 'none', onlyFor: [], hint: 'Kontrak belum ditandatangani, segera proses TTD.', hintAlt: '', warning: '' },
  { id: 'wf_paspor', stage: 'Dokumen', group: 'Pengurusan Dokumen', key: 'paspor', label: 'Paspor', extraType: 'none', onlyFor: [], hint: 'Paspor belum diurus, segera proses.', hintAlt: '', warning: '' },
  { id: 'wf_jpets', stage: 'Dokumen', group: 'Pengurusan Dokumen', key: 'jpets', label: 'JPETS', extraType: 'jpets', onlyFor: [], hint: 'JPETS perlu diurus, segera proses.', hintAlt: 'JPETS tidak perlu — pastikan sudah dikonfirmasi.', warning: '' },
  { id: 'wf_double_check', stage: 'Dokumen', group: 'Pengurusan Dokumen', key: 'double_check', label: 'Double Check', extraType: 'none', onlyFor: [], hint: 'Dokumen belum di-double check, periksa kembali.', hintAlt: '', warning: '' },
  { id: 'wf_kirim_scan', stage: 'Dokumen', group: 'Kirim Dokumen', key: 'kirim_scan', label: 'Kirim Scan', extraType: 'none', onlyFor: [], hint: 'Scan dokumen belum dikirim, segera kirim.', hintAlt: '', warning: '' },
  { id: 'wf_perbaikan', stage: 'Dokumen', group: 'Kirim Dokumen', key: 'perbaikan', label: 'Perbaikan', extraType: 'perbaikan', onlyFor: [], hint: 'Perbaikan dokumen belum selesai, cek ke tim.', hintAlt: 'Ada perbaikan dokumen, segera lengkapi.', warning: '' },
  { id: 'wf_kirim_dokumen_asli', stage: 'Dokumen', group: 'Kirim Dokumen', key: 'kirim_dokumen_asli', label: 'Kirim Dokumen Asli', extraType: 'kirim_dokumen_asli', onlyFor: [], hint: 'Dokumen asli belum dikirim, segera kirim.', hintAlt: 'Dokumen asli tidak perlu dikirim — pastikan sudah dikonfirmasi.', warning: '' },
  { id: 'wf_kirim_resi', stage: 'Dokumen', group: 'Kirim Dokumen', key: 'kirim_resi', label: 'Kirim Resi', extraType: 'resi', onlyFor: [], hint: 'Nomor resi belum diinput, cek pengiriman.', hintAlt: '', warning: '' },
  { id: 'wf_coe_turun', stage: 'Dokumen', group: '', key: 'coe_turun', label: 'COE Turun', extraType: 'none', onlyFor: [], hint: 'COE belum turun, cek progres ke PIC.', hintAlt: '', warning: '' },
  { id: 'wf_e_ktkln', stage: 'Dokumen', group: '', key: 'e_ktkln', label: 'Pengurusan E-KTKLN', extraType: 'none', onlyFor: ['TG'], hint: 'E-KTKLN belum diurus — wajib untuk TG, segera proses.', hintAlt: '', warning: '' },
  { id: 'wf_visa', stage: 'Dokumen', group: '', key: 'visa', label: 'Pengurusan Visa', extraType: 'none', onlyFor: [], hint: 'Visa belum jadi, cek progres ke PIC.', hintAlt: '', warning: '' },
  { id: 'wf_kirim_visa', stage: 'Dokumen', group: '', key: 'kirim_visa', label: 'Kirim Visa Terbit', extraType: 'none', onlyFor: [], hint: 'Visa sudah terbit? Segera kirim ke kandidat.', hintAlt: '', warning: '' },
  { id: 'wf_tiket', stage: 'Dokumen', group: '', key: 'tiket', label: 'Tiket', extraType: 'none', onlyFor: [], hint: 'Tiket keberangkatan belum dipesan, segera proses.', hintAlt: '', warning: '' },
  { id: 'wf_dokumen_keberangkatan', stage: 'Dokumen', group: '', key: 'dokumen_keberangkatan', label: 'Dokumen Keberangkatan', extraType: 'none', onlyFor: [], hint: 'Dokumen keberangkatan belum lengkap, segera siapkan.', hintAlt: '', warning: '' },
  { id: 'wf_japan_visit', stage: 'Dokumen', group: '', key: 'japan_visit', label: 'Japan Visit', extraType: 'none', onlyFor: [], hint: 'Japan Visit belum selesai, cek jadwal.', hintAlt: '', warning: '' },
  // Penerbangan (1)
  { id: 'wf_penerbangan', stage: 'Penerbangan', group: '', key: 'penerbangan', label: 'Penerbangan', extraType: 'none', onlyFor: [], hint: 'Penerbangan belum selesai, cek jadwal keberangkatan.', hintAlt: '', warning: '' },
];

const DEFAULT_SETTINGS = {
  profileName: '',
  theme: 'light',
  defaultPriority: 'Medium',
  studentStages: [...DEFAULT_STAGES],
  documentTypes: [...DEFAULT_DOCUMENT_TYPES],
  documentStatuses: [...DEFAULT_DOCUMENT_STATUSES],
  followupTypes: [...DEFAULT_FOLLOWUP_TYPES],
  followupStatuses: [...DEFAULT_FOLLOWUP_STATUSES],
  dateFormat: 'DD MMM YYYY',
  language: 'id',
  holidayCountry: 'none', // legacy single-select (compat)
  holidayCountries: [], // ['ID','JP']
  holidayCache: {}, // { ID: {year:{date:name}}, JP: ... } cached locally (offline-first)
  notifTasks: true,
  notifFollowups: true,
  notifEvents: true,
  lastBackupAt: '',
  checklistDismissed: false,
  backupReminderEnabled: true,
  notifiedReminderKeys: {}, // { reminderKey: isoString }
  customFieldDefs: JSON.parse(JSON.stringify(DEFAULT_CUSTOM_FIELDS)),
  projectWorkflowTemplate: JSON.parse(JSON.stringify(DEFAULT_PROJECT_WORKFLOW_TEMPLATE)),
  kumiaiList: [], // Kumiai (lembaga) names ever entered, for quick select
  projectTrackVersion: 1, // bumped to 2 after workflow migration
};

const state = {
  page: 'dashboard',
  tasks: [],
  subtasks: [],
  projects: [],
  documents: [],
  docChecklists: [],
  students: [],
  followups: [],
  communications: [],
  events: [],
  recurring: [],
  activity: [],
  categories: [],
  reviews: [],
  settings: { ...DEFAULT_SETTINGS },
  // UI
  taskView: 'list',
  taskFilters: { search: '', status: 'active', priority: 'all', category: 'all', project: 'all', sort: 'dueDate' },
  taskSelection: new Set(),
  followupFilters: { search: '', status: 'active', type: 'all', quick: 'all' },
  projectFilters: { search: '', status: 'active', recruitmentType: 'all', stage: 'all', sort: 'urgent', quick: 'all', view: 'list' },
  documentFilters: { search: '', status: 'all', type: 'all', quick: 'all' },
  studentFilters: { search: '', company: 'all', stage: 'all', status: 'all' },
  archiveSearch: '',
  activityFilters: { type: 'all', date: '' },
  calendar: { year: new Date().getFullYear(), month: new Date().getMonth(), view: 'month', selected: todayISO() },
  pendingRestore: null,
  confirmResolver: null,
  inputResolver: null,
  settingsTab: 'general',
  _openProjectId: null,
  _projectDetailStage: 'all',
  _projectExpandedSteps: new Set(),
  _projectNameTouched: false,
  _editingWorkflowStepIndex: null,
  reviewDraft: { type: 'morning', date: todayISO(), notes: '', priorities: ['', '', ''], reschedule: '' },
};

/* ------------------------------------------------------------------ */
/* Bootstrap                                                          */
/* ------------------------------------------------------------------ */
document.addEventListener('DOMContentLoaded', init);

async function init() {
  try {
    await openDB();
    await ensureDefaults();
    await loadAll();
    const migrated = await migrateProjectTrackData();
    if (migrated) await loadAll();
    loadProjectFilterPrefs();
    setDatePickerConfig({ lang: currentLang(), dateFormat: state.settings.dateFormat || 'DD MMM YYYY' });
    initDatePickers(document);
    bindEvents();
    applyTheme();
    applySettingsToUI();
    renderAll();
    routeFromHash();
    registerServiceWorker();
    handleInstallPrompt();
    requestPersistentStorage();
    runReminderCheck('startup');
    setInterval(() => runReminderCheck('interval'), 60000);
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) { runReminderCheck('visible'); refreshAll(); }
    });
    // daily rollover check for recurring
    setInterval(generateRecurringIfDue, 5 * 60 * 1000);
    generateRecurringIfDue();
    // live dashboard clock (WIB/JST)
    updateDashboardClock();
    setInterval(updateDashboardClock, 30000);
  } catch (err) {
    console.error('WorkTrack init failed', err);
    showToast('Gagal memuat aplikasi. Lihat konsol untuk detail.', 'error');
  }
}

async function ensureDefaults() {
  const settingsRows = await dbGetAll('settings');
  if (settingsRows.length === 0) {
    // first run
    for (const [key, value] of Object.entries(DEFAULT_SETTINGS)) {
      await dbPut('settings', { key, value });
    }
    for (const cat of DEFAULT_CATEGORIES) {
      await dbPut('categories', cat);
    }
    await dbPut('settings', { key: 'studentStages', value: DEFAULT_STAGES });
    await logActivity('system', 'system', 'initialized', 'WorkTrack diinisialisasi', 'Ruang kerja siap');
  } else {
    // ensure studentStages exist
    const hasStages = settingsRows.find((r) => r.key === 'studentStages');
    if (!hasStages) await dbPut('settings', { key: 'studentStages', value: DEFAULT_STAGES });
    // ensure new settings keys exist
    for (const [key, value] of Object.entries(DEFAULT_SETTINGS)) {
      if (!settingsRows.find((r) => r.key === key)) {
        await dbPut('settings', { key, value });
      }
    }
  }
}

async function loadAll() {
  const [tasks, subtasks, projects, documents, docChecklists, students, followups, communications, events, recurring, activity, categories, reviews, settingsRows] = await Promise.all([
    dbGetAll('tasks'), dbGetAll('subtasks'), dbGetAll('projects'), dbGetAll('documents'), dbGetAll('doc_checklists'),
    dbGetAll('students'), dbGetAll('followups'), dbGetAll('communications'), dbGetAll('events'), dbGetAll('recurring'),
    dbGetAll('activity'), dbGetAll('categories'), dbGetAll('reviews'), dbGetAll('settings')
  ]);
  state.tasks = tasks;
  state.subtasks = subtasks;
  // Kumiai is a name (lembaga). Legacy checkbox `true` is kept as "Kumiai".
  state.projects = projects.map((p) => ({
    ...p,
    kumiai: getProjectKumiai(p),
    workflow: Array.isArray(p.workflow) ? p.workflow.map(normalizeProjectWorkflowStep).filter(Boolean) : [],
  }));
  state.documents = documents;
  state.docChecklists = docChecklists;
  state.students = students;
  state.followups = followups;
  state.communications = communications;
  state.events = events;
  state.recurring = recurring;
  state.activity = activity;
  state.categories = categories;
  state.reviews = reviews;
  // settings
  const s = { ...DEFAULT_SETTINGS };
  for (const row of settingsRows) s[row.key] = row.value;
  // Merge notifiedReminderKeys safely
  if (!s.notifiedReminderKeys || typeof s.notifiedReminderKeys !== 'object') s.notifiedReminderKeys = {};
  // Normalize custom field definitions (backward compatible)
  const cf = (s.customFieldDefs && typeof s.customFieldDefs === 'object') ? s.customFieldDefs : {};
  const normalizedCf = {};
  for (const key of Object.keys(DEFAULT_CUSTOM_FIELDS)) {
    const list = Array.isArray(cf[key]) ? cf[key] : [];
    normalizedCf[key] = list
      .filter((d) => d && typeof d === 'object' && String(d.label || '').trim())
      .map((d) => ({
        id: String(d.id || uid()),
        label: String(d.label || '').trim(),
        type: ['text','textarea','number','date','select','checkbox'].includes(d.type) ? d.type : 'text',
        options: typeof d.options === 'string' ? d.options : '',
        required: !!d.required,
        placeholder: typeof d.placeholder === 'string' ? d.placeholder : '',
      }));
  }
  s.customFieldDefs = normalizedCf;
  // Normalize Project Track workflow template (backward compatible)
  if (!Array.isArray(s.projectWorkflowTemplate)) {
    s.projectWorkflowTemplate = JSON.parse(JSON.stringify(DEFAULT_PROJECT_WORKFLOW_TEMPLATE));
  } else {
    s.projectWorkflowTemplate = s.projectWorkflowTemplate.map(normalizeWorkflowTemplateStep).filter(Boolean);
  }
  // Normalize saved Kumiai name list (backward compatible)
  s.kumiaiList = normalizeKumiaiList(s.kumiaiList);
  state.settings = s;
}

async function refreshAll() {
  await loadAll();
  renderAll();
}

function saveSetting(key, value) {
  state.settings[key] = value;
  return dbPut('settings', { key, value });
}
/* ------------------------------------------------------------------ */
/* Event binding                                                      */
/* ------------------------------------------------------------------ */
function bindEvents() {
  // Sidebar nav
  document.getElementById('mainNav').addEventListener('click', onNavClick);
  document.getElementById('mobileNav').addEventListener('click', onNavClick);
  document.getElementById('brandHome').addEventListener('click', () => navigate('dashboard'));
  document.getElementById('brandHome').addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); navigate('dashboard'); } });

  // Mobile sidebar
  const sidebar = document.getElementById('sidebar');
  const overlay = document.getElementById('sidebarOverlay');
  document.getElementById('mobileMenuBtn').addEventListener('click', () => { sidebar.classList.add('open'); overlay.classList.add('show'); });
  document.getElementById('sidebarClose').addEventListener('click', closeSidebar);
  overlay.addEventListener('click', closeSidebar);

  // Topbar & mobile primary action: new project
  document.getElementById('btnQuickAddTop').addEventListener('click', () => openProjectModal());
  document.getElementById('mobileQuickAdd').addEventListener('click', () => openProjectModal());
  document.getElementById('btnInboxQuickAdd').addEventListener('click', () => openTaskModal(null, { status: 'Inbox' }));

  // Global search
  const globalSearchInput = document.getElementById('globalSearchInput');
  const globalSearchResults = document.getElementById('globalSearchResults');
  const closeGlobalSearch = () => {
    if (!globalSearchResults) return;
    globalSearchResults.hidden = true;
    globalSearchResults.innerHTML = '';
  };
  const runGlobalSearch = debounce((q) => {
    renderGlobalSearchResults(q);
  }, 180);
  globalSearchInput.addEventListener('input', (e) => {
    const q = e.target.value.trim();
    if (!q) { closeGlobalSearch(); return; }
    runGlobalSearch(q);
  });
  globalSearchInput.addEventListener('focus', (e) => {
    const q = e.target.value.trim();
    if (q) renderGlobalSearchResults(q);
  });
  const setActiveSearchItem = (next) => {
    if (!globalSearchResults) return;
    const items = [...globalSearchResults.querySelectorAll('.gs-item')];
    if (!items.length) return;
    let idx = items.findIndex((it) => it.classList.contains('active'));
    idx = Math.max(0, Math.min(items.length - 1, next < 0 ? items.length - 1 : next));
    items.forEach((it, i) => it.classList.toggle('active', i === idx));
    items[idx].scrollIntoView({ block: 'nearest' });
  };
  const openSearchResultClick = (btn) => {
    if (!btn) return;
    const kind = btn.getAttribute('data-search-kind');
    const id = btn.getAttribute('data-search-id');
    closeGlobalSearch();
    if (kind === 'task') openTaskModal(id);
    else if (kind === 'project') openProjectDetail(id);
    else if (kind === 'student') openStudentDetail(id);
    else if (kind === 'document') openDocumentModal(id);
    else if (kind === 'followup' && id) openFollowupModal(id);
    else if (kind === 'event') openEventModal(id);
    else if (kind === 'activity') navigate('activity');
    else if (kind === 'settings') {
      navigate('settings');
      setSettingsTab(id || 'general');
    }
  };
  globalSearchInput.addEventListener('keydown', (e) => {
    const items = globalSearchResults ? [...globalSearchResults.querySelectorAll('.gs-item')] : [];
    if (e.key === 'ArrowDown' && items.length) { e.preventDefault(); setActiveSearchItem(items.findIndex((it) => it.classList.contains('active')) + 1); return; }
    if (e.key === 'ArrowUp' && items.length) { e.preventDefault(); setActiveSearchItem(items.findIndex((it) => it.classList.contains('active')) - 1); return; }
    if (e.key === 'Enter') {
      const active = globalSearchResults?.querySelector('.gs-item.active');
      if (active) { e.preventDefault(); openSearchResultClick(active); return; }
      const q = e.target.value.trim();
      if (q) {
        closeGlobalSearch();
        state.taskFilters.search = q;
        state.taskFilters.status = 'all';
        navigate('tasks');
        document.getElementById('taskSearch').value = q;
        renderTasks();
      }
    }
    if (e.key === 'Escape') { closeGlobalSearch(); globalSearchInput.blur(); }
  });
  if (globalSearchResults) {
    globalSearchResults.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-search-kind]');
      if (btn) openSearchResultClick(btn);
    });
  }
  document.addEventListener('click', (e) => {
    if (!e.target.closest('.global-search')) closeGlobalSearch();
  });
  const searchKbd = document.getElementById('searchKbd');
  if (searchKbd) searchKbd.textContent = /Mac|iPhone|iPad/.test(navigator.platform || '') ? '⌘K' : 'Ctrl K';
  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && !e.altKey && String(e.key || '').toLowerCase() === 'k') {
      e.preventDefault();
      const g = document.getElementById('globalSearchInput');
      if (g) { g.focus(); g.select(); }
      return;
    }
    if (e.key === '/' && !isFormField(document.activeElement)) {
      e.preventDefault();
      const g = document.getElementById('globalSearchInput');
      if (g && window.innerWidth > 720) g.focus();
    }
    if (e.key === 'Tab') {
      const openModals = [...document.querySelectorAll('.modal-overlay.show')];
      if (openModals.length) {
        const top = openModals[openModals.length - 1];
        const focusables = getFocusableIn(top);
        if (!focusables.length) { e.preventDefault(); return; }
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        const active = document.activeElement;
        if (!top.contains(active)) { e.preventDefault(); first.focus(); return; }
        if (e.shiftKey && active === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && active === last) { e.preventDefault(); first.focus(); }
      }
    }
    if (e.key === 'Escape') { closeGlobalSearch(); closeTopModal(); }
  });

  // Tasks
  document.getElementById('btnNewTask').addEventListener('click', () => openTaskModal());
  document.getElementById('btnEmptyNewTask').addEventListener('click', () => openTaskModal());
  document.getElementById('btnSaveTask').addEventListener('click', saveTask);
  document.getElementById('btnDeleteTask').addEventListener('click', deleteTaskFromModal);
  document.getElementById('taskSearch').addEventListener('input', debounce((e) => { state.taskFilters.search = e.target.value; renderTasks(); }, 250));
  document.getElementById('taskFilterStatus').addEventListener('change', (e) => { state.taskFilters.status = e.target.value; state.taskFilters._quick = null; renderTasks(); });
  document.getElementById('taskFilterPriority').addEventListener('change', (e) => { state.taskFilters.priority = e.target.value; renderTasks(); });
  document.getElementById('taskFilterCategory').addEventListener('change', (e) => { state.taskFilters.category = e.target.value; renderTasks(); });
  document.getElementById('taskFilterProject').addEventListener('change', (e) => { state.taskFilters.project = e.target.value; renderTasks(); });
  document.getElementById('taskSort').addEventListener('change', (e) => { state.taskFilters.sort = e.target.value; renderTasks(); });
  document.getElementById('taskQuickBar')?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-task-quick]');
    if (!btn) return;
    const quick = btn.getAttribute('data-task-quick') || 'all';
    state.taskFilters.status = 'active';
    state.taskFilters._quick = quick === 'all' ? null : quick;
    renderTasks();
  });
  document.getElementById('taskViewToggle').addEventListener('click', onTaskViewToggle);
  document.getElementById('taskSelectAll').addEventListener('change', onTaskSelectAll);
  document.getElementById('bulkStatusSelect').addEventListener('change', onBulkStatus);
  document.getElementById('bulkArchiveBtn').addEventListener('click', onBulkArchive);
  document.getElementById('bulkDeleteBtn').addEventListener('click', onBulkDelete);
  document.getElementById('bulkClearBtn').addEventListener('click', clearTaskSelection);
  document.getElementById('btnAddSubtask').addEventListener('click', addSubtaskFromModal);
  document.getElementById('newSubtaskInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); addSubtaskFromModal(); } });
  document.getElementById('newSubtaskDueDate')?.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); addSubtaskFromModal(); } });

  // Follow-ups
  document.getElementById('btnNewFollowup').addEventListener('click', () => openFollowupModal());
  document.getElementById('btnSaveFollowup').addEventListener('click', saveFollowup);
  document.getElementById('btnDeleteFollowup').addEventListener('click', deleteFollowupFromModal);
  document.getElementById('btnAddCommLog').addEventListener('click', addCommLogFromModal);
  document.getElementById('followupSearch').addEventListener('input', debounce((e) => { state.followupFilters.search = e.target.value; renderFollowups(); }, 250));
  document.getElementById('followupFilterStatus').addEventListener('change', (e) => { state.followupFilters.status = e.target.value; state.followupFilters.quick = 'all'; renderFollowups(); });
  document.getElementById('followupFilterType').addEventListener('change', (e) => { state.followupFilters.type = e.target.value; state.followupFilters.quick = 'all'; renderFollowups(); });
  document.getElementById('followupQuickBar')?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-followup-quick]');
    if (!btn) return;
    state.followupFilters.status = 'active';
    state.followupFilters.quick = btn.getAttribute('data-followup-quick') || 'all';
    const st = document.getElementById('followupFilterStatus'); if (st) st.value = 'active';
    renderFollowups();
  });

  // Projects / Project Track
  document.getElementById('btnNewProject').addEventListener('click', () => openProjectModal());
  document.getElementById('btnSaveProject').addEventListener('click', saveProject);
  document.getElementById('btnDeleteProject').addEventListener('click', deleteProjectFromModal);
  document.getElementById('projectSearch').addEventListener('input', debounce((e) => { state.projectFilters.search = e.target.value; saveProjectFilterPrefs(); renderProjects(); }, 250));
  document.getElementById('projectFilterStatus').addEventListener('change', (e) => { state.projectFilters.status = e.target.value; saveProjectFilterPrefs(); renderProjects(); });
  document.getElementById('projectFilterRecruitment')?.addEventListener('change', (e) => { state.projectFilters.recruitmentType = e.target.value; saveProjectFilterPrefs(); renderProjects(); });
  document.getElementById('projectFilterStage')?.addEventListener('change', (e) => { state.projectFilters.stage = e.target.value; saveProjectFilterPrefs(); renderProjects(); });
  document.getElementById('projectSort')?.addEventListener('change', (e) => { state.projectFilters.sort = e.target.value; saveProjectFilterPrefs(); renderProjects(); });
  document.getElementById('projectQuickFilters')?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-project-quick]');
    if (!btn) return;
    state.projectFilters.quick = btn.getAttribute('data-project-quick') || 'all';
    saveProjectFilterPrefs();
    renderProjects();
  });
  document.getElementById('projectViewToggle')?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-project-view]');
    if (!btn) return;
    state.projectFilters.view = btn.getAttribute('data-project-view') || 'list';
    saveProjectFilterPrefs();
    renderProjects();
  });
  document.getElementById('btnResetProjectFilters')?.addEventListener('click', resetProjectFilters);
  document.getElementById('projectRecruitmentType')?.addEventListener('change', updateProjectNamePreview);
  document.getElementById('projectCompanyName')?.addEventListener('input', updateProjectNamePreview);
  document.getElementById('projectToDate')?.addEventListener('change', updateProjectNamePreview);
  document.getElementById('projectKumiai')?.addEventListener('input', updateProjectNamePreview);
  setupComboInput({
    inputId: 'projectKumiai',
    menuId: 'projectKumiaiMenu',
    toggleId: 'projectKumiaiToggle',
    getOptions: getKumiaiOptions,
    createLabel: 'Buat Kumiai baru',
    emptyText: 'Belum ada Kumiai tersimpan. Ketik nama baru untuk membuat.',
  });
  document.getElementById('projectName')?.addEventListener('input', (e) => { state._projectNameTouched = e.target.value.trim() !== ''; });
  // Project workflow template settings
  document.getElementById('btnAddWorkflowStep')?.addEventListener('click', () => openWorkflowStepModal());
  document.getElementById('btnSaveWorkflowStep')?.addEventListener('click', saveWorkflowStepFromModal);
  document.getElementById('workflowTemplateList')?.addEventListener('change', (e) => {
    const sel = e.target.closest('[data-wf-move-stage]');
    if (!sel) return;
    moveWorkflowStepToStage(Number(sel.getAttribute('data-wf-move-stage')), sel.value);
  });
  document.getElementById('btnApplyWorkflowTemplate')?.addEventListener('click', async () => {
    const sel = document.getElementById('wfApplyProject');
    const id = sel ? sel.value : '';
    if (!id) { showToast('Pilih project aktif terlebih dahulu.', 'warning'); sel?.focus(); return; }
    const p = getProject(id);
    if (!p) return;
    const ok = await confirmDialog({
      title: 'Terapkan template alur?',
      message: `Terapkan template alur (${getProjectWorkflowTemplate().length} langkah) ke "${p.name}"? Alur project ini akan dibuat ulang dari template; data task dan dokumen tetap aman.`,
      okText: 'Terapkan',
      danger: false,
    });
    if (!ok) return;
    await applyWorkflowTemplateToProject(id);
  });

  // Documents
  document.getElementById('btnNewDocument').addEventListener('click', () => openDocumentModal());
  document.getElementById('btnSaveDocument').addEventListener('click', saveDocument);
  document.getElementById('btnDeleteDocument').addEventListener('click', deleteDocumentFromModal);
  document.getElementById('btnAddDocCheck').addEventListener('click', addDocCheckFromModal);
  document.getElementById('newDocCheckInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); addDocCheckFromModal(); } });
  document.getElementById('documentSearch').addEventListener('input', debounce((e) => { state.documentFilters.search = e.target.value; renderDocuments(); }, 250));
  document.getElementById('documentFilterStatus').addEventListener('change', (e) => { state.documentFilters.status = e.target.value; state.documentFilters.quick = 'all'; renderDocuments(); });
  document.getElementById('documentFilterType').addEventListener('change', (e) => { state.documentFilters.type = e.target.value; state.documentFilters.quick = 'all'; renderDocuments(); });
  document.getElementById('documentQuickBar')?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-document-quick]');
    if (!btn) return;
    const quick = btn.getAttribute('data-document-quick') || 'all';
    state.documentFilters.quick = quick;
    state.documentFilters.status = 'all';
    state.documentFilters.type = 'all';
    const st = document.getElementById('documentFilterStatus'); if (st) st.value = 'all';
    const ty = document.getElementById('documentFilterType'); if (ty) ty.value = 'all';
    renderDocuments();
  });

  // Students
  document.getElementById('btnNewStudent').addEventListener('click', () => openStudentModal());
  document.getElementById('btnSaveStudent').addEventListener('click', saveStudent);
  document.getElementById('btnDeleteStudent').addEventListener('click', deleteStudentFromModal);
  document.getElementById('studentSearch').addEventListener('input', debounce((e) => { state.studentFilters.search = e.target.value; renderStudents(); }, 250));
  document.getElementById('studentFilterCompany').addEventListener('change', (e) => { state.studentFilters.company = e.target.value; renderStudents(); });
  document.getElementById('studentFilterStage').addEventListener('change', (e) => { state.studentFilters.stage = e.target.value; renderStudents(); });
  document.getElementById('studentFilterStatus').addEventListener('change', (e) => { state.studentFilters.status = e.target.value; renderStudents(); });
  document.getElementById('studentQuickBar')?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-student-quick]');
    if (!btn) return;
    state.studentFilters.status = btn.getAttribute('data-student-quick') || 'all';
    renderStudents();
  });

  // Calendar
  document.getElementById('btnNewEvent').addEventListener('click', () => openEventModal());
  document.getElementById('btnSaveEvent').addEventListener('click', saveEvent);
  document.getElementById('btnDeleteEvent').addEventListener('click', deleteEventFromModal);
  document.getElementById('calPrev').addEventListener('click', () => shiftCalendar(-1));
  document.getElementById('calNext').addEventListener('click', () => shiftCalendar(1));
  document.getElementById('calToday').addEventListener('click', () => { const n = new Date(); state.calendar.year = n.getFullYear(); state.calendar.month = n.getMonth(); state.calendar.selected = todayISO(); renderCalendar(); });
  document.getElementById('calViewToggle').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-calview]');
    if (!btn) return;
    state.calendar.view = btn.dataset.calview;
    document.querySelectorAll('[data-calview]').forEach((b) => b.classList.toggle('active', b === btn));
    renderCalendar();
  });

  // Recurring
  document.getElementById('btnNewRecurring').addEventListener('click', () => openRecurringModal());
  document.getElementById('btnSaveRecurring').addEventListener('click', saveRecurring);
  document.getElementById('btnDeleteRecurring').addEventListener('click', deleteRecurringFromModal);
  document.getElementById('recurringFrequency').addEventListener('change', syncRecurringForm);

  // Activity
  document.getElementById('activityFilterType').addEventListener('change', (e) => { state.activityFilters.type = e.target.value; renderActivity(); });
  document.getElementById('activityFilterDate').addEventListener('change', (e) => { state.activityFilters.date = e.target.value; renderActivity(); });
  document.getElementById('btnClearActivityFilter').addEventListener('click', () => {
    state.activityFilters = { type: 'all', date: '' };
    document.getElementById('activityFilterType').value = 'all';
    document.getElementById('activityFilterDate').value = '';
    renderActivity();
  });

  // Archive
  document.getElementById('archiveSearch').addEventListener('input', debounce((e) => { state.archiveSearch = e.target.value; renderArchive(); }, 250));
  document.getElementById('btnClearInboxDone').addEventListener('click', clearInboxDone);

  // Settings
  document.getElementById('btnSaveProfile').addEventListener('click', saveProfile);
  document.getElementById('btnSavePreferences').addEventListener('click', savePreferences);
  document.getElementById('btnEnableNotifs').addEventListener('click', requestNotificationPermission);
  document.getElementById('settingNotifTasks').addEventListener('change', (e) => saveSetting('notifTasks', e.target.checked));
  document.getElementById('settingNotifFollowups').addEventListener('change', (e) => saveSetting('notifFollowups', e.target.checked));
  document.getElementById('settingNotifEvents').addEventListener('change', (e) => saveSetting('notifEvents', e.target.checked));
  document.getElementById('settingBackupReminder')?.addEventListener('change', async (e) => {
    state.settings.backupReminderEnabled = !!e.target.checked;
    await saveSetting('backupReminderEnabled', !!e.target.checked);
    updateBackupReminder();
  });
  document.getElementById('btnAddCategory').addEventListener('click', addCategory);
  document.getElementById('btnAddStage').addEventListener('click', addStage);
  for (const entity of Object.keys(CUSTOM_FIELD_ENTITIES)) {
    const btn = document.getElementById(`btnAddCf_${entity}`);
    if (btn) btn.addEventListener('click', () => addCustomFieldDef(entity));
  }
  // Editable option lists
  document.getElementById('btnAddDocumentType')?.addEventListener('click', () => addOptionItem('documentTypes', 'newDocumentTypeName'));
  document.getElementById('newDocumentTypeName')?.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); addOptionItem('documentTypes', 'newDocumentTypeName'); } });
  document.getElementById('btnAddDocumentStatus')?.addEventListener('click', () => addOptionItem('documentStatuses', 'newDocumentStatusName'));
  document.getElementById('newDocumentStatusName')?.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); addOptionItem('documentStatuses', 'newDocumentStatusName'); } });
  document.getElementById('btnAddFollowupType')?.addEventListener('click', () => addOptionItem('followupTypes', 'newFollowupTypeName'));
  document.getElementById('newFollowupTypeName')?.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); addOptionItem('followupTypes', 'newFollowupTypeName'); } });
  document.getElementById('btnAddFollowupStatus')?.addEventListener('click', () => addOptionItem('followupStatuses', 'newFollowupStatusName'));
  document.getElementById('newFollowupStatusName')?.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); addOptionItem('followupStatuses', 'newFollowupStatusName'); } });
  document.getElementById('btnExportJson').addEventListener('click', exportJSON);
  document.getElementById('btnBackupNow')?.addEventListener('click', exportJSON);
  document.getElementById('btnExportCsv').addEventListener('click', exportCSV);
  document.getElementById('btnImportJson').addEventListener('click', () => document.getElementById('importFileInput').click());
  document.getElementById('importFileInput').addEventListener('change', handleImportFile);
  document.getElementById('btnConfirmRestore').addEventListener('click', confirmRestore);

  // Reviews
  document.getElementById('btnMorningReview').addEventListener('click', () => openReview('morning'));
  document.getElementById('btnEodReview').addEventListener('click', () => openReview('evening'));
  document.getElementById('btnSaveReview').addEventListener('click', saveReview);

  // Modals generic close
  document.body.addEventListener('click', (e) => {
    const closeBtn = e.target.closest('[data-close-modal]');
    if (closeBtn) closeModal(closeBtn.getAttribute('data-close-modal'));
    if (e.target.classList.contains('modal-overlay')) {
      if (e.target.id === 'confirmModal') resolveConfirm(false);
      else if (e.target.id === 'inputModal') resolveInput(false);
      else closeModal(e.target.id);
    }
  });

  // Confirm modal
  document.getElementById('confirmCancel').addEventListener('click', () => resolveConfirm(false));
  document.getElementById('confirmOk').addEventListener('click', () => resolveConfirm(true));
  document.getElementById('inputModalCancel')?.addEventListener('click', () => resolveInput(false));
  document.getElementById('inputModalOk')?.addEventListener('click', () => resolveInput(true));
  for (const id of ['inputModalField', 'inputModalField2']) {
    document.getElementById(id)?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); resolveInput(true); }
    });
  }
  document.getElementById('inputModalTextarea')?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); resolveInput(true); }
  });
  // Settings tabs
  document.getElementById('settingsTabs')?.addEventListener('click', (e) => {
    const tab = e.target.closest('[data-settings-tab]');
    if (!tab) return;
    setSettingsTab(tab.getAttribute('data-settings-tab'));
  });
  // First-run checklist
  document.getElementById('btnDismissChecklist')?.addEventListener('click', async () => {
    await saveSetting('checklistDismissed', true);
    state.settings.checklistDismissed = true;
    renderFirstRunChecklist();
    showToast('Panduan awal disembunyikan.', 'success');
  });
  // Notification modal actions
  document.getElementById('btnNotificationSettings')?.addEventListener('click', () => {
    closeModal('notificationModal');
    navigate('settings');
    setSettingsTab('general');
    setTimeout(() => document.getElementById('btnEnableNotifs')?.focus(), 100);
  });
  document.getElementById('notificationModalBody')?.addEventListener('click', (e) => {
    const item = e.target.closest('[data-notif-open]');
    if (!item) return;
    const kind = item.getAttribute('data-notif-open');
    const id = item.getAttribute('data-notif-id');
    closeModal('notificationModal');
    if (kind === 'task') openTaskModal(id);
    else if (kind === 'followup') openFollowupModal(id);
    else if (kind === 'event') openEventModal(id);
    else if (kind === 'project') openProjectDetail(id);
    else if (kind === 'settings') { navigate('settings'); setSettingsTab('backup'); }
  });

  // Delegated clicks inside main content
  const mainContent = document.getElementById('mainContent');
  mainContent.addEventListener('click', onMainContentClick);
  mainContent.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    if (isFormField(e.target)) return;
    const roleBtn = e.target.closest('[role="button"]');
    if (roleBtn && roleBtn === e.target) {
      e.preventDefault();
      roleBtn.click();
      return;
    }
    const gotoEl = e.target.closest('[data-goto]');
    if (gotoEl && gotoEl === e.target) {
      e.preventDefault();
      gotoEl.click();
      return;
    }
    const openProject = e.target.closest('[data-open-project]');
    if (openProject && e.target === openProject) {
      e.preventDefault();
      openProjectDetail(openProject.getAttribute('data-open-project'));
    }
  });
  // Make data-goto cards keyboard accessible
  document.querySelectorAll('.stat-card[data-goto]').forEach((el) => {
    if (!el.hasAttribute('role')) el.setAttribute('role', 'button');
    if (!el.hasAttribute('tabindex')) el.setAttribute('tabindex', '0');
  });

  // Dashboard goto
  document.body.addEventListener('click', (e) => {
    const goto = e.target.closest('[data-goto]');
    if (goto && !e.target.closest('.modal-overlay')) {
      const page = goto.getAttribute('data-goto');
      const filter = goto.getAttribute('data-filter');
      handleGoto(page, filter);
    }
  });

  // hash routing
  window.addEventListener('hashchange', routeFromHash);

  // Notification button
  document.getElementById('notificationBtn').addEventListener('click', handleNotificationBell);

  // Delegated subtask/comm actions inside modals
  document.getElementById('subtaskList').addEventListener('click', onSubtaskListClick);
  document.getElementById('subtaskList').addEventListener('change', onSubtaskListChange);
  document.getElementById('docChecklistList').addEventListener('click', onDocChecklistClick);
  // Project Track detail actions (delegated; detail modal is outside mainContent)
  document.getElementById('detailModalBody').addEventListener('click', onDetailModalClick);
  document.getElementById('detailModalBody').addEventListener('change', onDetailModalChange);
  document.getElementById('detailModalBody').addEventListener('keydown', onDetailModalKeydown);
  bindBulkImportEvents();
}

function isFormField(el) {
  if (!el) return false;
  const tag = el.tagName.toLowerCase();
  return tag === 'input' || tag === 'textarea' || tag === 'select' || el.isContentEditable;
}

function onNavClick(e) {
  const btn = e.target.closest('[data-page]');
  if (!btn) return;
  navigate(btn.dataset.page);
}

function handleGoto(page, filter) {
  if (page === 'tasks') {
    if (filter) {
      if (filter === 'active') { state.taskFilters.status = 'active'; }
      else if (filter === 'today') { state.taskFilters.status = 'active'; state.taskFilters._quick = 'today'; }
      else if (filter === 'overdue') { state.taskFilters.status = 'active'; state.taskFilters._quick = 'overdue'; }
      else if (filter === 'waiting') { state.taskFilters.status = 'Waiting'; state.taskFilters._quick = null; }
      else if (filter === 'completed') { state.taskFilters.status = 'Done'; state.taskFilters._quick = null; }
      syncTaskFilterUI();
    }
    navigate('tasks');
    renderTasks();
  } else if (page === 'followups') {
    navigate('followups');
    renderFollowups();
  } else {
    navigate(page);
  }
}

function closeSidebar() {
  document.getElementById('sidebar').classList.remove('open');
  document.getElementById('sidebarOverlay').classList.remove('show');
}
/* ------------------------------------------------------------------ */
/* Navigation / routing                                               */
/* ------------------------------------------------------------------ */
const PAGE_TITLES = {
  dashboard: 'Dashboard',
  inbox: 'Inbox',
  tasks: 'My Tasks',
  followups: 'Follow-ups',
  projects: 'Project Track',
  documents: 'Documents',
  students: 'Students',
  calendar: 'Calendar',
  recurring: 'Recurring Tasks',
  activity: 'Activity Log',
  archive: 'Archive',
  settings: 'Settings'
};

function navigate(page) {
  if (!PAGE_TITLES[page]) page = 'dashboard';
  closeDatePicker({ restoreFocus: false });
  state.page = page;
  document.querySelectorAll('.page').forEach((p) => p.classList.toggle('active', p.id === `page-${page}`));
  const navPage = (page === 'inbox' || page === 'recurring') ? 'tasks' : page;
  document.querySelectorAll('.nav-item[data-page]').forEach((btn) => btn.classList.toggle('active', btn.dataset.page === navPage));
  document.querySelectorAll('.mobile-nav-item[data-page]').forEach((btn) => btn.classList.toggle('active', btn.dataset.page === navPage));
  document.querySelectorAll('.task-tab[data-task-tab]').forEach((btn) => {
    const active = btn.getAttribute('data-task-tab') === page;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-selected', active ? 'true' : 'false');
  });
  const title = t(PAGE_TITLES[page]);
  document.getElementById('pageTitle').textContent = title;
  document.getElementById('pageBreadcrumb').textContent = page === 'dashboard' ? t('Workspace') : `${t('Workspace')} / ${title}`;
  closeSidebar();
  if (location.hash !== `#${page}`) history.replaceState(null, '', `#${page}`);
  renderPage(page);
  window.scrollTo({ top: 0, behavior: 'instant' });
}

function routeFromHash() {
  const page = (location.hash || '#dashboard').replace('#', '').trim();
  navigate(PAGE_TITLES[page] ? page : 'dashboard');
}

function renderAll() {
  applyLanguage();
  renderBadges();
  renderDashboard();
  renderPage(state.page);
  refreshSelectOptions();
  applyLanguage();
}

function renderPage(page) {
  switch (page) {
    case 'dashboard': renderDashboard(); break;
    case 'inbox': renderInbox(); break;
    case 'tasks': renderTasks(); break;
    case 'followups': renderFollowups(); break;
    case 'projects': renderProjects(); break;
    case 'documents': renderDocuments(); break;
    case 'students': renderStudents(); break;
    case 'calendar': renderCalendar(); break;
    case 'recurring': renderRecurring(); break;
    case 'activity': renderActivity(); break;
    case 'archive': renderArchive(); break;
    case 'settings': renderSettings(); break;
  }
}

/* ------------------------------------------------------------------ */
/* UI helpers                                                         */
/* ------------------------------------------------------------------ */
function showToast(message, type = 'info', options = {}) {
  const container = document.getElementById('toastContainer');
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  if (options.action) el.classList.add('has-action');
  const text = document.createElement('span');
  text.textContent = message;
  el.appendChild(text);
  const duration = options.action ? (options.duration || 7000) : 3400;
  let timer = null;
  if (options.action && options.action.label && typeof options.action.onClick === 'function') {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'toast-action';
    btn.textContent = options.action.label;
    btn.addEventListener('click', () => {
      if (timer) clearTimeout(timer);
      el.remove();
      options.action.onClick();
    });
    el.appendChild(btn);
  }
  container.appendChild(el);
  timer = setTimeout(() => el.remove(), duration);
}

const modalFocusStack = [];

function isStackableModal(id) { return id === 'confirmModal' || id === 'inputModal' || id === 'candidateBulkModal'; }

function getFocusableIn(container) {
  if (!container) return [];
  const selector = 'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
  return [...container.querySelectorAll(selector)].filter((el) => el.getClientRects().length > 0 && el.tabIndex >= 0);
}

function openModal(id) {
  const el = document.getElementById(id);
  if (!el) return;
  closeDatePicker({ restoreFocus: false });
  // Close other modals, except when stacking confirm/input above the current modal.
  const stackable = isStackableModal(id);
  document.querySelectorAll('.modal-overlay.show').forEach((m) => {
    if (m.id !== id && !stackable && !isStackableModal(m.id)) {
      m.classList.remove('show');
      for (let i = modalFocusStack.length - 1; i >= 0; i -= 1) {
        if (modalFocusStack[i].id === m.id) modalFocusStack.splice(i, 1);
      }
    }
  });
  if (!el.classList.contains('show')) {
    const prev = document.activeElement;
    if (isStackableModal(id)) {
      const top = modalFocusStack[modalFocusStack.length - 1];
      modalFocusStack.push({ id, prev, returnTo: top ? top.prev : prev });
    } else {
      modalFocusStack.push({ id, prev });
    }
  }
  el.classList.add('show');
  document.body.style.overflow = 'hidden';
  // focus first input
  requestAnimationFrame(() => {
    const first = el.querySelector('input:not([type="hidden"]):not([type="checkbox"]):not([type="radio"]):not([type="file"]), textarea, select');
    if (first) first.focus({ preventScroll: true });
    else {
      const dialog = el.querySelector('.modal');
      if (dialog) { dialog.setAttribute('tabindex', '-1'); dialog.focus({ preventScroll: true }); }
    }
  });
}

function closeModal(id) {
  const el = document.getElementById(id);
  if (!el) return;
  closeDatePicker({ restoreFocus: false });
  const wasOpen = el.classList.contains('show');
  el.classList.remove('show');
  if (!document.querySelectorAll('.modal-overlay.show').length) document.body.style.overflow = '';
  if (id === 'taskModal') resetTaskModal();
  if (id === 'followupModal') resetFollowupModal();
  if (id === 'documentModal') resetDocumentModal();
  if (id === 'detailModal') state._openProjectId = null;
  if (id === 'candidateBulkModal') {
    state._candidateBulk = null;
    state._candidateBulkPreview = null;
    state._candidateBulkBusy = false;
    const bulkText = document.getElementById('candidateBulkText');
    if (bulkText) bulkText.value = '';
    const bulkPrev = document.getElementById('candidateBulkPreview');
    if (bulkPrev) bulkPrev.innerHTML = '';
    const bulkConfirm = document.getElementById('btnConfirmCandidateBulk');
    if (bulkConfirm) bulkConfirm.disabled = true;
  }
  if (id === 'restoreModal') { state.pendingRestore = null; document.getElementById('importFileInput').value = ''; }
  if (id === 'inputModal' && state.inputResolver) {
    const resolver = state.inputResolver;
    state.inputResolver = null;
    resolver(null);
  }
  if (wasOpen) {
    const idx = modalFocusStack.map((m) => m.id).lastIndexOf(id);
    let restoreTo = null;
    if (idx >= 0) {
      const [entry] = modalFocusStack.splice(idx, 1);
      if (isStackableModal(id) && entry && entry.returnTo) restoreTo = entry.returnTo;
      else restoreTo = entry ? entry.prev : null;
    }
    if (restoreTo && typeof restoreTo.focus === 'function' && document.contains(restoreTo)) {
      requestAnimationFrame(() => { try { restoreTo.focus({ preventScroll: true }); } catch {} });
    }
  }
}

function closeTopModal() {
  const open = [...document.querySelectorAll('.modal-overlay.show')];
  if (open.length === 0) return;
  // close last shown (confirm/input take priority)
  const input = open.find((m) => m.id === 'inputModal');
  if (input) { resolveInput(null); return; }
  const confirm = open.find((m) => m.id === 'confirmModal');
  if (confirm) { resolveConfirm(false); return; }
  closeModal(open[open.length - 1].id);
}

function confirmDialog({ title, message, okText = 'Konfirmasi', danger = true }) {
  document.getElementById('confirmTitle').textContent = title;
  document.getElementById('confirmMessage').textContent = message;
  const okBtn = document.getElementById('confirmOk');
  okBtn.textContent = okText;
  okBtn.className = danger ? 'btn-danger' : 'btn-primary';
  openModal('confirmModal');
  return new Promise((resolve) => { state.confirmResolver = resolve; });
}

function resolveConfirm(result) {
  const resolver = state.confirmResolver;
  state.confirmResolver = null;
  closeModal('confirmModal');
  if (resolver) resolver(result);
}

function inputDialog({
  title = 'Edit',
  label = 'Nilai',
  value = '',
  hint = '',
  placeholder = '',
  okText = 'Simpan',
  multiline = false,
  showSecond = false,
  label2 = '',
  value2 = '',
  placeholder2 = '',
} = {}) {
  document.getElementById('inputModalTitle').textContent = title;
  const hintEl = document.getElementById('inputModalHint');
  hintEl.textContent = hint || '';
  hintEl.style.display = hint ? '' : 'none';
  document.getElementById('inputModalLabel').textContent = label;
  const field = document.getElementById('inputModalField');
  const area = document.getElementById('inputModalTextarea');
  if (multiline) {
    field.style.display = 'none';
    area.style.display = '';
    area.value = value || '';
    area.placeholder = placeholder || '';
  } else {
    area.style.display = 'none';
    field.style.display = '';
    field.value = value || '';
    field.placeholder = placeholder || '';
  }
  const wrap2 = document.getElementById('inputModalField2Wrap');
  const field2 = document.getElementById('inputModalField2');
  wrap2.hidden = !showSecond;
  document.getElementById('inputModalLabel2').textContent = label2 || '';
  field2.value = value2 || '';
  field2.placeholder = placeholder2 || '';
  document.getElementById('inputModalOk').textContent = okText;
  openModal('inputModal');
  return new Promise((resolve) => { state.inputResolver = resolve; });
}

function resolveInput(ok) {
  const resolver = state.inputResolver;
  if (!resolver) { closeModal('inputModal'); return; }
  state.inputResolver = null;
  const result = ok ? {
    value: (document.getElementById('inputModalTextarea').style.display === 'none'
      ? document.getElementById('inputModalField').value
      : document.getElementById('inputModalTextarea').value),
    value2: document.getElementById('inputModalField2').value,
  } : null;
  closeModal('inputModal');
  resolver(result);
}

function toastUndo(message, restoreFn) {
  showToast(message, 'success', {
    action: {
      label: 'Urungkan',
      onClick: async () => {
        try {
          await restoreFn();
          await loadAll();
          renderAll();
          showToast('Penghapusan dibatalkan.', 'success');
        } catch (err) {
          console.error(err);
          showToast('Gagal mengurungkan penghapusan.', 'error');
        }
      },
    },
  });
}

function cloneData(value) {
  return JSON.parse(JSON.stringify(value));
}

function setBadge(id, count, danger = false) {
  const el = document.getElementById(id);
  if (!el) return;
  if (count > 0) {
    el.textContent = count > 99 ? '99+' : String(count);
    el.classList.add('show');
    el.classList.toggle('badge-danger', !!danger);
  } else {
    el.textContent = '';
    el.classList.remove('show', 'badge-danger');
  }
}

const PRIORITY_LABELS_ID = {
  Urgent: 'Mendesak',
  High: 'Tinggi',
  Medium: 'Sedang',
  Low: 'Rendah',
};

const STATUS_LABELS_ID = {
  'Inbox': 'Kotak Masuk',
  'To Do': 'Belum Dikerjakan',
  'In Progress': 'Sedang Dikerjakan',
  'Waiting': 'Menunggu',
  'Done': 'Selesai',
  'Completed': 'Selesai',
  'Cancelled': 'Dibatalkan',
  'Planning': 'Perencanaan',
  'Active': 'Aktif',
  'On Hold': 'Ditunda',
  'Waiting Response': 'Menunggu Respons',
  'Follow-up Due': 'Jatuh Tempo',
  'Response Received': 'Respons Diterima',
  'No Response': 'Tidak Ada Respons',
  'Not Requested': 'Belum Diminta',
  'Requested': 'Diminta',
  'Submitted': 'Sudah Dikirim',
  'Received': 'Diterima',
  'Under Review': 'Sedang Ditinjau',
  'Revision Required': 'Perlu Revisi',
  'Withdrawn': 'Mundur',
};

function statusLabel(status, lang = currentLang()) {
  if (lang === 'id') return STATUS_LABELS_ID[status] || status || '';
  return status || '';
}

function priorityLabel(priority, lang = currentLang()) {
  if (lang === 'id') return PRIORITY_LABELS_ID[priority] || priority || '';
  return priority || '';
}

const STAGE_LABELS_ID = {
  'Registration': 'Pendaftaran',
  'Document Preparation': 'Persiapan Dokumen',
  'Language Examination': 'Ujian Bahasa',
  'Skill Examination': 'Ujian Keterampilan',
  'Interview': 'Wawancara',
  'Employment Contract': 'Kontrak Kerja',
  'COE / Visa': 'COE / Visa',
  'Departure Preparation': 'Persiapan Keberangkatan',
  'Departed': 'Berangkat',
};
const STAGE_LABELS_EN = Object.fromEntries(Object.entries(STAGE_LABELS_ID).map(([en, id]) => [id, en]));

function stageLabel(stage, lang = currentLang()) {
  if (!stage) return '';
  if (lang === 'en') return stage === 'Selesai' ? 'Completed' : (STAGE_LABELS_EN[stage] || stage);
  return STAGE_LABELS_ID[stage] || stage;
}

function optionLabel(value) {
  return escapeHTML(statusLabel(value) || value || '');
}

function statusPill(status) {
  const map = {
    'Inbox': 'pill-gray',
    'To Do': 'pill-blue',
    'In Progress': 'pill-amber',
    'Waiting': 'pill-violet',
    'Done': 'pill-green',
    'Completed': 'pill-green',
    'Cancelled': 'pill-gray',
    'Planning': 'pill-slate',
    'Active': 'pill-blue',
    'On Hold': 'pill-amber',
    'Waiting Response': 'pill-violet',
    'Follow-up Due': 'pill-amber',
    'Response Received': 'pill-green',
    'Not Requested': 'pill-gray',
    'Requested': 'pill-blue',
    'Received': 'pill-green',
    'Under Review': 'pill-amber',
    'Revision Required': 'pill-red',
    'Withdrawn': 'pill-gray',
  };
  return `<span class="pill ${map[status] || 'pill-gray'}">${escapeHTML(statusLabel(status) || status || '')}</span>`;
}

function priorityPill(priority) {
  const map = { Low: 'pill-gray', Medium: 'pill-blue', High: 'pill-amber', Urgent: 'pill-red' };
  return `<span class="pill ${map[priority] || 'pill-gray'}"><span class="priority-dot ${String(priority||'').toLowerCase()}" style="margin-right:5px;"></span>${escapeHTML(priorityLabel(priority))}</span>`;
}

function currentLang() { return state.settings.language || 'id'; }

function dueCell(dateStr, status) {
  if (!dateStr) return '<span class="td-muted">—</span>';
  const overdue = isOverdue(dateStr) && status !== 'Done' && status !== 'Completed' && status !== 'Cancelled';
  const today = isToday(dateStr);
  const cls = overdue ? 'overdue' : (today ? 'today' : '');
  const lang = currentLang();
  const overdueLabel = lang === 'id' ? 'terlambat' : 'overdue';
  const todayLabel = lang === 'id' ? 'Hari ini' : 'Today';
  const label = overdue ? `${formatDate(dateStr, state.settings.dateFormat, lang)} (${overdueLabel})` : (today ? todayLabel : formatDate(dateStr, state.settings.dateFormat, lang));
  return `<span class="${cls}">${escapeHTML(label)}</span>`;
}

function fmtDate(dateStr) {
  return dateStr ? formatDate(dateStr, state.settings.dateFormat, currentLang()) : '';
}

function fmtDateTime(isoStr) {
  return isoStr ? formatDateTime(isoStr, state.settings.dateFormat, currentLang()) : '';
}

function getCategory(id) { return state.categories.find((c) => c.id === id) || null; }
function getProject(id) { return state.projects.find((p) => p.id === id) || null; }
function getFollowup(id) { return state.followups.find((f) => f.id === id) || null; }
function getStudent(id) { return state.students.find((s) => s.id === id) || null; }
function getDocument(id) { return state.documents.find((d) => d.id === id) || null; }
function getTask(id) { return state.tasks.find((t) => t.id === id) || null; }

function activeTasks() { return state.tasks.filter((t) => !t.archivedAt); }
function isTaskActive(t) { return !t.archivedAt && t.status !== 'Done' && t.status !== 'Cancelled'; }

function taskDueTone(t) {
  if (!t.dueDate) return '';
  if (isTaskActive(t) && isOverdue(t.dueDate)) return 'overdue';
  if (isTaskActive(t) && isToday(t.dueDate)) return 'today';
  return '';
}

function escapeAttr(str) {
  return escapeHTML(str).replace(/`/g, '&#96;');
}
/* ------------------------------------------------------------------ */
/* Data helpers / activity                                            */
/* ------------------------------------------------------------------ */
async function logActivity(entityType, entityId, action, message, detail = '') {
  const entry = {
    id: uid(),
    entityType,
    entityId: entityId || '',
    action,
    message,
    detail,
    timestamp: nowISO(),
  };
  await dbPut('activity', entry);
  state.activity.push(entry);
  return entry;
}

function activityIcon(type) {
  const map = { task: '✓', followup: '↻', project: '◫', document: '▤', student: '◉', system: '⚙', recurring: '⟳' };
  return map[type] || '•';
}

function relativeActivityTime(iso) {
  return timeAgo(iso, currentLang());
}

/* ------------------------------------------------------------------ */
/* Dashboard                                                          */
/* ------------------------------------------------------------------ */
function renderBadges() {
  const inboxCount = activeTasks().filter((t) => t.status === 'Inbox').length;
  const activeCount = activeTasks().filter(isTaskActive).length;
  const followupPending = state.followups.filter((f) => f.status === 'Waiting Response' || f.status === 'Follow-up Due' || (f.nextFollowUpDate && isOverdue(f.nextFollowUpDate) && f.status !== 'Completed' && f.status !== 'Cancelled')).length;
  setBadge('badgeInbox', inboxCount);
  setBadge('badgeTasks', activeCount);
  const overdueFollowups = state.followups.filter((f) => f.nextFollowUpDate && isOverdue(f.nextFollowUpDate) && f.status !== 'Completed' && f.status !== 'Cancelled').length;
  setBadge('badgeFollowups', followupPending, overdueFollowups > 0);
  updateNotificationDot();
}

function getAgendaItems(daysAhead = 7) {
  const today = todayISO();
  const endISO = toISODate(addDays(parseDateInput(today) || new Date(), daysAhead));
  const inRange = (d) => !!d && (isOverdue(d) || (d >= today && d <= endISO));
  const items = [];
  for (const t of activeTasks()) {
    if (!isTaskActive(t) || !t.dueDate || !inRange(t.dueDate)) continue;
    const proj = getProject(t.projectId);
    items.push({
      kind: 'task', id: t.id, date: t.dueDate, title: t.title,
      meta: `Tugas · ${t.status}${proj ? ' · ' + proj.name : ''}`,
      openAttr: `data-open-task="${escapeAttr(t.id)}"`,
    });
  }
  for (const f of state.followups) {
    if (f.status === 'Completed' || f.status === 'Cancelled' || !f.nextFollowUpDate || !inRange(f.nextFollowUpDate)) continue;
    items.push({
      kind: 'followup', id: f.id, date: f.nextFollowUpDate, title: f.title || '(Untitled follow-up)',
      meta: `Follow-up${f.companyName ? ' · ' + f.companyName : ''}`,
      openAttr: `data-open-followup="${escapeAttr(f.id)}"`,
    });
  }
  for (const ev of state.events) {
    if (!ev.date) continue;
    const evEnd = ev.endDate || ev.date;
    if (evEnd < today || ev.date > endISO) continue;
    items.push({
      kind: 'event', id: ev.id, date: ev.date, endDate: evEnd, title: ev.title,
      meta: `Event${ev.time ? ' · ' + ev.time : ''}`,
      openAttr: `data-open-event="${escapeAttr(ev.id)}"`,
    });
  }
  for (const it of getWorkflowDateItems()) {
    // Milestones (TO Turun, Keberangkatan) that already happened are history, not overdue work.
    if (isWorkflowMilestone(it)) {
      if (!it.date || it.date < today || it.date > endISO) continue;
    } else if (!inRange(it.date)) {
      continue;
    }
    items.push({
      kind: 'workflow', id: it.projectId, date: it.date, title: it.title,
      meta: `Project · ${it.label}`,
      openAttr: `data-open-project="${escapeAttr(it.projectId)}"`,
    });
  }
  items.sort((a, b) => (a.date || '').localeCompare(b.date || ''));
  return items;
}

function agendaDateLabel(dateStr, { endDate = '' } = {}) {
  const today = todayISO();
  if (endDate && dateStr < today && endDate >= today) {
    return endDate === today ? 'Berlangsung' : `Berlangsung s.d. ${fmtDate(endDate)}`;
  }
  const info = getDeadlineInfo(dateStr);
  if (!info.has) return '';
  if (info.level === 'overdue') {
    const days = Math.abs(info.daysLeft);
    return currentLang() === 'id' ? `Terlambat ${days} hari` : `${days} day${days === 1 ? '' : 's'} overdue`;
  }
  if (info.daysLeft === 0) return currentLang() === 'id' ? 'Hari ini' : 'Today';
  if (info.daysLeft === 1) return currentLang() === 'id' ? 'Besok' : 'Tomorrow';
  return fmtDate(dateStr);
}

function renderDashAgenda() {
  const el = document.getElementById('dashAgendaList');
  if (!el) return;
  const items = getAgendaItems(7);
  const countEl = document.getElementById('dashAgendaCount');
  if (countEl) countEl.textContent = String(items.length);
  const lang = currentLang();
  const agendaLimit = 5;
  const footerText = document.getElementById('dashAgendaFooterText');
  if (footerText) {
    const remaining = Math.max(0, items.length - agendaLimit);
    footerText.textContent = lang === 'id'
      ? (remaining ? `Lihat ${remaining} agenda lainnya di Kalender` : 'Buka kalender lengkap')
      : (remaining ? `View ${remaining} more agenda items in Calendar` : 'Open full calendar');
  }
  if (!items.length) {
    el.innerHTML = '<div class="empty-state small"><p>Tidak ada agenda dalam 7 hari ke depan.</p></div>';
    return;
  }
  const today = todayISO();
  const visible = items.slice(0, agendaLimit);
  el.innerHTML = `<div class="dash-list">${visible.map((it) => {
    const dueRef = it.endDate || it.date;
    const overdue = it.date && isOverdue(dueRef);
    const isTodayItem = it.date === today;
    const tone = overdue ? 'overdue' : (isTodayItem ? 'today' : '');
    return `
      <div class="dash-item dash-agenda-item">
        <span class="agenda-dot ${it.kind}"></span>
        <div class="dash-item-main">
          <div class="dash-item-title" ${it.openAttr} style="cursor:pointer;">${escapeHTML(it.title)}</div>
          <div class="dash-item-meta"><span>${escapeHTML(it.meta)}</span></div>
        </div>
        <div class="dash-item-side">
          <span class="dash-agenda-date ${tone}">${escapeHTML(agendaDateLabel(it.date, { endDate: it.endDate || '' }))}</span>
        </div>
      </div>`;
  }).join('')}</div>`;
}

function renderDashboard() {
  const tasks = activeTasks();
  const today = todayISO();
  const active = tasks.filter(isTaskActive);
  const dueToday = active.filter((t) => t.dueDate === today);
  const overdue = active.filter((t) => t.dueDate && isOverdue(t.dueDate));
  const waiting = tasks.filter((t) => t.status === 'Waiting' && !t.archivedAt);
  const completed = tasks.filter((t) => t.status === 'Done');
  const pendingFollowups = state.followups.filter((f) => f.status !== 'Completed' && f.status !== 'Cancelled');
  const dueFollowups = pendingFollowups.filter((f) => f.nextFollowUpDate && (isToday(f.nextFollowUpDate) || isOverdue(f.nextFollowUpDate) || isWithinNextDays(f.nextFollowUpDate, 7)));

  document.getElementById('statActive').textContent = active.length;
  document.getElementById('statToday').textContent = dueToday.length;
  document.getElementById('statOverdue').textContent = overdue.length;
  document.getElementById('statFollowups').textContent = pendingFollowups.length;
  document.getElementById('statWaiting').textContent = waiting.length;
  document.getElementById('statCompleted').textContent = completed.length;
  const dashOverdueCount = document.getElementById('dashOverdueCount');
  if (dashOverdueCount) dashOverdueCount.textContent = String(overdue.length);

  const greeting = getGreeting();
  const name = state.settings.profileName ? `, ${escapeHTML(state.settings.profileName)}` : '';
  const lead = currentLang() === 'id' ? 'Berikut yang perlu dikerjakan hari ini.' : "Here's what's on your plate.";
  document.getElementById('dashboardGreeting').innerHTML = `${greeting}${name}. ${lead}`;
  updateDashboardClock();
  updateBackupReminder();

  renderFirstRunChecklist();
  renderDashAgenda();
  renderDashTaskList('dashTodayList', sortTasksForDashboard(dueToday), t('Nothing due today'));
  renderDashTaskList('dashOverdueList', sortTasksForDashboard(overdue), t('No overdue tasks'));
  renderDashTaskList('dashWaitingList', sortTasksForDashboard(waiting).slice(0, 8), t('Nothing is waiting on others'));
  renderDashFollowups(dueFollowups);
  renderDashActivity();
  renderProjectActionList('dashProjectActionsList', { limit: 3 });
  renderBadges();
}

function renderFirstRunChecklist() {
  const panel = document.getElementById('firstRunChecklist');
  const body = document.getElementById('firstRunChecklistBody');
  if (!panel || !body) return;
  if (state.settings.checklistDismissed) { panel.hidden = true; return; }
  const steps = [
    { done: state.projects.length > 0, label: 'Buat project pertama di Project Track', hint: 'Lacak alur dari TO turun sampai penerbangan.', goto: 'projects' },
    { done: state.tasks.length > 0, label: 'Tambahkan task pertama', hint: 'Catat pekerjaan dan tenggatnya.', goto: 'tasks' },
    { done: state.students.length > 0, label: 'Tambahkan siswa / kandidat', hint: 'Simpan progres peserta tanpa data sensitif.', goto: 'students' },
    { done: !!state.settings.lastBackupAt, label: 'Buat backup JSON pertama', hint: 'Amankan data WorkTrack di perangkat Anda.', goto: 'settings' },
  ];
  const doneCount = steps.filter((s) => s.done).length;
  if (doneCount >= steps.length) { panel.hidden = true; return; }
  panel.hidden = false;
  body.innerHTML = `
    <div class="checklist-progress-row">
      <span class="checklist-progress-text">${doneCount}/${steps.length} langkah selesai</span>
      <div class="progress-bar checklist-progress-bar"><div class="progress-bar-fill" style="width:${Math.round((doneCount / steps.length) * 100)}%"></div></div>
    </div>
    <ul class="checklist-list">
      ${steps.map((s) => `
        <li class="checklist-item ${s.done ? 'done' : ''}">
          <span class="checklist-mark" aria-hidden="true">${s.done
            ? '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><path d="m5 12 5 5 9-10"/></svg>'
            : '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="8"/></svg>'}</span>
          <div class="checklist-item-main">
            <div class="checklist-item-label">${escapeHTML(s.label)}</div>
            <div class="checklist-item-hint">${escapeHTML(s.hint)}</div>
          </div>
          ${s.done ? '<span class="pill pill-green">Selesai</span>' : `<button type="button" class="btn-ghost btn-sm" data-goto="${s.goto}">Buka</button>`}
        </li>`).join('')}
    </ul>`;
}

function getGreeting() {
  const h = new Date().getHours();
  if (currentLang() === 'id') {
    if (h < 11) return 'Selamat pagi';
    if (h < 15) return 'Selamat siang';
    if (h < 18) return 'Selamat sore';
    return 'Selamat malam';
  }
  if (h < 12) return 'Good morning';
  if (h < 18) return 'Good afternoon';
  return 'Good evening';
}

function updateDashboardClock() {
  const dateEl = document.getElementById('dashboardDateText');
  const wibEl = document.getElementById('clockWIB');
  const jstEl = document.getElementById('clockJST');
  const lang = currentLang();
  if (dateEl) dateEl.textContent = formatDateLong(todayISO(), lang);
  const fmt = (tz) => {
    try {
      return new Intl.DateTimeFormat(lang === 'id' ? 'id-ID' : 'en-GB', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: tz }).format(new Date());
    } catch { return '--:--'; }
  };
  if (wibEl) wibEl.textContent = fmt('Asia/Jakarta');
  if (jstEl) jstEl.textContent = fmt('Asia/Tokyo');
}

function sortTasksForDashboard(list) {
  return [...list].sort((a, b) => {
    const ad = a.dueDate || '9999-12-31';
    const bd = b.dueDate || '9999-12-31';
    if (ad !== bd) return ad < bd ? -1 : 1;
    return priorityRank(b.priority) - priorityRank(a.priority);
  });
}

function priorityRank(p) {
  return ({ Urgent: 4, High: 3, Medium: 2, Low: 1 })[p] || 0;
}

function renderDashTaskList(containerId, tasks, emptyText) {
  const el = document.getElementById(containerId);
  if (!el) return;
  if (!tasks.length) {
    el.innerHTML = `<div class="empty-state small"><p>${escapeHTML(emptyText)}</p></div>`;
    return;
  }
  const lang = currentLang();
  el.innerHTML = `<div class="dash-list">${tasks.map((t) => {
    const proj = getProject(t.projectId);
    const due = t.dueDate ? fmtDate(t.dueDate) : (lang === 'id' ? 'Tanpa tenggat' : 'No due date');
    const overdue = t.dueDate && isOverdue(t.dueDate) && isTaskActive(t);
    const metaParts = [];
    if (proj) metaParts.push(`<span>${lang === 'id' ? 'Proyek' : 'Project'}: ${escapeHTML(truncate(proj.name, 24))}</span>`);
    metaParts.push(`<span class="${overdue ? 'meta-overdue' : ''}">${escapeHTML(due)}</span>`);
    return `
      <div class="dash-item" data-open-task="${t.id}">
        <button class="dash-item-check ${t.status === 'Done' ? 'checked' : ''}" data-toggle-task="${t.id}" aria-label="${lang === 'id' ? 'Tandai selesai' : 'Toggle complete'}">
          ${t.status === 'Done' ? '<svg width="10" height="8" viewBox="0 0 12 10" fill="none" stroke="currentColor" stroke-width="1.8"><path d="m1 5 3 3 7-7"/></svg>' : ''}
        </button>
        <div class="dash-item-main">
          <div class="dash-item-title ${t.status === 'Done' ? 'done' : ''}">${escapeHTML(t.title)}</div>
          <div class="dash-item-meta">${metaParts.join('')}</div>
        </div>
        <div class="dash-item-side">
          ${priorityPill(t.priority)}
        </div>
      </div>`;
  }).join('')}</div>`;
}

function renderDashFollowups(list) {
  const el = document.getElementById('dashFollowupList');
  if (!el) return;
  const items = [...list].sort((a, b) => (a.nextFollowUpDate || '9999-12-31').localeCompare(b.nextFollowUpDate || '9999-12-31')).slice(0, 6);
  if (!items.length) {
    el.innerHTML = `<div class="empty-state small"><p>${currentLang() === 'id' ? 'Tidak ada follow-up jatuh tempo. Semua aman.' : 'No follow-ups due. All clear.'}</p></div>`;
    return;
  }
  el.innerHTML = `<div class="dash-list">${items.map((f) => {
    const overdue = f.nextFollowUpDate && isOverdue(f.nextFollowUpDate) && f.status !== 'Completed' && f.status !== 'Cancelled';
    return `
      <div class="dash-item" data-open-followup="${f.id}">
        <div class="dash-item-main">
          <div class="dash-item-title">${escapeHTML(f.title || (currentLang() === 'id' ? '(Tindak lanjut tanpa judul)' : '(Untitled follow-up)'))}</div>
          <div class="dash-item-meta">
            ${f.companyName ? `<span>${escapeHTML(truncate(f.companyName, 28))}</span>` : ''}
            <span class="${overdue ? 'meta-overdue' : ''}">${escapeHTML(f.nextFollowUpDate ? fmtDate(f.nextFollowUpDate) : 'Tanpa tanggal')}</span>
          </div>
        </div>
        <div class="dash-item-side">${statusPill(f.status)}</div>
      </div>`;
  }).join('')}</div>`;
}

function renderDashActivity() {
  const el = document.getElementById('dashActivityList');
  if (!el) return;
  const items = [...state.activity].sort((a, b) => (b.timestamp || '').localeCompare(a.timestamp || '')).slice(0, 8);
  if (!items.length) {
    el.innerHTML = `<div class="empty-state small"><p>${currentLang() === 'id' ? 'Aktivitas akan muncul di sini saat Anda bekerja.' : 'Activity will appear here as you work.'}</p></div>`;
    return;
  }
  el.innerHTML = `<div class="dash-list">${items.map((a) => `
    <div class="activity-item" style="padding:10px 0;">
      <div class="activity-icon ${escapeHTML(a.entityType || 'system')}">${activityIcon(a.entityType)}</div>
      <div class="activity-main">
        <div class="activity-text">${escapeHTML(a.message || a.action)}</div>
        <div class="activity-time">${escapeHTML(relativeActivityTime(a.timestamp))}</div>
      </div>
    </div>`).join('')}</div>`;
}

/* ------------------------------------------------------------------ */
/* Inbox                                                              */
/* ------------------------------------------------------------------ */
function renderInbox() {
  const list = activeTasks().filter((t) => t.status === 'Inbox').sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
  document.getElementById('inboxSubtitle').textContent = `${list.length} item`;
  const container = document.getElementById('inboxList');
  if (!list.length) {
    container.innerHTML = `
      <div class="empty-state">
        <div class="empty-icon" aria-hidden="true"><svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M4 5h16v11H8l-4 4V5Z"/><path d="M8 9h8M8 12h5"/></svg></div>
        <h3>Kotak masuk kosong</h3>
        <p>Tangkap ide dan tugas dengan cepat lewat Tambah cepat.</p>
      </div>`;
    return;
  }
  container.innerHTML = `<div class="dash-list" style="padding:8px 0;">${list.map((t) => `
    <div class="list-row" style="align-items:center;">
      <div style="display:flex;align-items:flex-start;gap:12px;flex:1;min-width:0;">
        <button class="dash-item-check ${t.status === 'Done' ? 'checked' : ''}" data-toggle-task="${t.id}" aria-label="${currentLang() === 'id' ? 'Tandai selesai' : 'Mark as done'}">
          ${t.status === 'Done' ? '<svg width="10" height="8" viewBox="0 0 12 10" fill="none" stroke="currentColor" stroke-width="1.8"><path d="m1 5 3 3 7-7"/></svg>' : ''}
        </button>
        <div class="list-row-main">
          <div class="list-row-title" style="cursor:pointer;" data-open-task="${t.id}">${escapeHTML(t.title)}</div>
          <div class="list-row-meta">
            <span>Ditangkap ${escapeHTML(timeAgo(t.createdAt, currentLang()))}</span>
            ${t.dueDate ? `<span>Tenggat ${escapeHTML(fmtDate(t.dueDate))}</span>` : ''}
            ${t.priority ? `<span>Prioritas ${escapeHTML(priorityLabel(t.priority))}</span>` : ''}
          </div>
        </div>
      </div>
      <div class="list-row-actions">
        <button class="btn-ghost btn-sm" data-promote-task="${t.id}">Atur</button>
        <button class="btn-ghost btn-sm" data-open-task="${t.id}">Edit</button>
        <button class="row-action-btn danger" data-delete-task="${t.id}" title="${currentLang() === 'id' ? 'Hapus' : 'Delete'}">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M3 6h18M8 6V4h8v2M7 6l1 14h8l1-14"/></svg>
        </button>
      </div>
    </div>`).join('')}</div>`;
}

async function clearInboxDone() {
  // "Clear completed" archives completed (Done) tasks so the workspace stays tidy.
  const doneTasks = state.tasks.filter((t) => !t.archivedAt && t.status === 'Done');
  if (!doneTasks.length) { showToast('Tidak ada task selesai untuk diarsipkan.', 'warning'); return; }
  const ok = await confirmDialog({
    title: 'Arsipkan task selesai',
    message: `Arsipkan ${doneTasks.length} task selesai? Anda dapat memulihkannya dari Arsip.`,
    okText: 'Arsipkan',
    danger: false
  });
  if (!ok) return;
  for (const t of doneTasks) {
    t.archivedAt = nowISO();
    t.updatedAt = nowISO();
    await dbPut('tasks', t);
  }
  await logActivity('task', '', 'bulk_archive', `Mengarsipkan ${doneTasks.length} tugas selesai`);
  state.taskSelection.clear();
  await loadAll();
  renderAll();
  showToast(`${doneTasks.length} task selesai diarsipkan.`, 'success');
}
/* ------------------------------------------------------------------ */
/* Main content delegated actions                                     */
/* ------------------------------------------------------------------ */
function onMainContentClick(e) {
  const taskTab = e.target.closest('[data-task-tab]');
  if (taskTab) { navigate(taskTab.getAttribute('data-task-tab')); return; }
  const toggleTask = e.target.closest('[data-toggle-task]');
  if (toggleTask) {
    e.preventDefault(); e.stopPropagation();
    toggleTaskDone(toggleTask.getAttribute('data-toggle-task'));
    return;
  }
  const openTask = e.target.closest('[data-open-task]');
  if (openTask) {
    e.preventDefault();
    openTaskModal(openTask.getAttribute('data-open-task'));
    return;
  }
  const editTask = e.target.closest('[data-edit-task]');
  if (editTask) { openTaskModal(editTask.getAttribute('data-edit-task')); return; }
  const deleteTask = e.target.closest('[data-delete-task]');
  if (deleteTask) { deleteTaskById(deleteTask.getAttribute('data-delete-task')); return; }
  const promoteTask = e.target.closest('[data-promote-task]');
  if (promoteTask) { promoteInboxTask(promoteTask.getAttribute('data-promote-task')); return; }

  const openFollowup = e.target.closest('[data-open-followup]');
  if (openFollowup) { openFollowupModal(openFollowup.getAttribute('data-open-followup')); return; }
  const editFollowup = e.target.closest('[data-edit-followup]');
  if (editFollowup) { openFollowupModal(editFollowup.getAttribute('data-edit-followup')); return; }
  const deleteFollowup = e.target.closest('[data-delete-followup]');
  if (deleteFollowup) { deleteFollowupById(deleteFollowup.getAttribute('data-delete-followup')); return; }
  const contactFollowup = e.target.closest('[data-contact-followup]');
  if (contactFollowup) { quickContactFollowup(contactFollowup.getAttribute('data-contact-followup')); return; }

  const editProject = e.target.closest('[data-edit-project]');
  if (editProject) { e.preventDefault(); e.stopPropagation(); openProjectModal(editProject.getAttribute('data-edit-project')); return; }
  const deleteProject = e.target.closest('[data-delete-project]');
  if (deleteProject) { e.preventDefault(); e.stopPropagation(); deleteProjectById(deleteProject.getAttribute('data-delete-project')); return; }
  const openProject = e.target.closest('[data-open-project]');
  if (openProject) { openProjectDetail(openProject.getAttribute('data-open-project')); return; }
  if (e.target.closest('[data-new-project]')) { openProjectModal(); return; }
  if (e.target.closest('[data-reset-project-filters]')) { resetProjectFilters(); return; }

  const wfUp = e.target.closest('[data-wf-up]');
  if (wfUp) { moveWorkflowStep(Number(wfUp.getAttribute('data-wf-up')), -1); return; }
  const wfDown = e.target.closest('[data-wf-down]');
  if (wfDown) { moveWorkflowStep(Number(wfDown.getAttribute('data-wf-down')), 1); return; }
  const wfEdit = e.target.closest('[data-wf-edit]');
  if (wfEdit) { openWorkflowStepModal(Number(wfEdit.getAttribute('data-wf-edit'))); return; }
  const wfDelete = e.target.closest('[data-wf-delete]');
  if (wfDelete) { deleteWorkflowStep(Number(wfDelete.getAttribute('data-wf-delete'))); return; }

  const openDoc = e.target.closest('[data-open-document]');
  if (openDoc) { openDocumentModal(openDoc.getAttribute('data-open-document')); return; }
  const deleteDoc = e.target.closest('[data-delete-document]');
  if (deleteDoc) { deleteDocumentById(deleteDoc.getAttribute('data-delete-document')); return; }

  const openStudent = e.target.closest('[data-open-student]');
  if (openStudent) { openStudentDetail(openStudent.getAttribute('data-open-student')); return; }
  const editStudent = e.target.closest('[data-edit-student]');
  if (editStudent) { e.stopPropagation(); openStudentModal(editStudent.getAttribute('data-edit-student')); return; }
  const deleteStudent = e.target.closest('[data-delete-student]');
  if (deleteStudent) { e.stopPropagation(); deleteStudentById(deleteStudent.getAttribute('data-delete-student')); return; }

  const editEvent = e.target.closest('[data-open-event]');
  if (editEvent) { openEventModal(editEvent.getAttribute('data-open-event')); return; }

  const editRecurring = e.target.closest('[data-edit-recurring]');
  if (editRecurring) { openRecurringModal(editRecurring.getAttribute('data-edit-recurring')); return; }
  const toggleRecurring = e.target.closest('[data-toggle-recurring]');
  if (toggleRecurring) { toggleRecurringActive(toggleRecurring.getAttribute('data-toggle-recurring')); return; }
  const deleteRecurring = e.target.closest('[data-delete-recurring]');
  if (deleteRecurring) { deleteRecurringById(deleteRecurring.getAttribute('data-delete-recurring')); return; }
  const runRecurring = e.target.closest('[data-run-recurring]');
  if (runRecurring) { runRecurringNow(runRecurring.getAttribute('data-run-recurring')); return; }

  const unarchive = e.target.closest('[data-unarchive-task]');
  if (unarchive) { unarchiveTask(unarchive.getAttribute('data-unarchive-task')); return; }
  const archiveDelete = e.target.closest('[data-delete-archived]');
  if (archiveDelete) { deleteArchivedTask(archiveDelete.getAttribute('data-delete-archived')); return; }

  const calCell = e.target.closest('[data-cal-date]');
  if (calCell) {
    state.calendar.selected = calCell.getAttribute('data-cal-date');
    renderCalendar();
    return;
  }
}

/* ------------------------------------------------------------------ */
/* Select options / settings helpers                                  */
/* ------------------------------------------------------------------ */
function getListSetting(key, fallback) {
  const v = state.settings[key];
  // An intentionally emptied list must stay empty; only fall back for missing/corrupt data.
  return Array.isArray(v) ? v : [...fallback];
}
function getDocumentTypes() { return getListSetting('documentTypes', DEFAULT_DOCUMENT_TYPES); }
function getDocumentStatuses() { return getListSetting('documentStatuses', DEFAULT_DOCUMENT_STATUSES); }
function getFollowupTypes() { return getListSetting('followupTypes', DEFAULT_FOLLOWUP_TYPES); }
function getFollowupStatuses() { return getListSetting('followupStatuses', DEFAULT_FOLLOWUP_STATUSES); }

const OPTION_LIST_META = {
  documentTypes:     { listId: 'documentTypeList',     label: 'Document type',   defaults: DEFAULT_DOCUMENT_TYPES,    store: 'documents', field: 'documentType' },
  documentStatuses:  { listId: 'documentStatusList',  label: 'Document status',  defaults: DEFAULT_DOCUMENT_STATUSES, store: 'documents', field: 'status' },
  followupTypes:     { listId: 'followupTypeList',    label: 'Follow-up type',   defaults: DEFAULT_FOLLOWUP_TYPES,    store: 'followups', field: 'communicationType' },
  followupStatuses:  { listId: 'followupStatusList',  label: 'Follow-up status', defaults: DEFAULT_FOLLOWUP_STATUSES, store: 'followups', field: 'status' },
};

function unionValues(list, records, field) {
  const used = records.map((r) => (r[field] || '').trim()).filter(Boolean);
  return [...new Set([...list, ...used])];
}

function renderGlobalSearchResults(rawQuery) {
  const el = document.getElementById('globalSearchResults');
  if (!el) return;
  const q = String(rawQuery || '').trim().toLowerCase();
  if (!q) { el.hidden = true; el.innerHTML = ''; return; }
  const hit = (...vals) => vals.filter(Boolean).join(' ').toLowerCase().includes(q);
  const groups = [];
  const tasks = state.tasks.filter((t) => !t.archivedAt && hit(
    t.title, t.description, t.tags, t.relatedPerson, t.notes,
    getProject(t.projectId)?.name, getCategory(t.categoryId)?.name,
    statusLabel(t.status), statusLabel(t.status, 'en'), priorityLabel(t.priority),
  )).slice(0, 5);
  if (tasks.length) groups.push({
    label: t('Tasks'),
    items: tasks.map((t) => {
      const meta = [statusLabel(t.status), getProject(t.projectId)?.name, t.dueDate ? fmtDate(t.dueDate) : ''].filter(Boolean).join(' · ');
      return { kind: 'task', id: t.id, title: t.title, meta };
    }),
  });
  const projects = state.projects.filter((p) => hit(
    p.name, p.companyName, p.kumiai, p.recruitmentType, p.description, p.notes, p.toDate,
    ...(p.workflow || []).flatMap((s) => [s.label, s.hint, s.notes, ...(s.candidates || []).map((c) => c.name)]),
  )).slice(0, 5);
  if (projects.length) groups.push({
    label: t('Projects'),
    items: projects.map((p) => {
      const meta = [p.recruitmentType, statusLabel(p.status), p.kumiai].filter(Boolean).join(' · ');
      return { kind: 'project', id: p.id, title: p.name, meta };
    }),
  });
  const students = state.students.filter((s) => hit(
    s.name, s.internalCode, s.companyName, s.kumiai, s.jobCategory, s.programType,
    s.origin, s.originSchool, s.school, s.status, s.notes, s.currentStage,
    statusLabel(s.status), statusLabel(s.status, 'en'),
  )).slice(0, 5);
  if (students.length) groups.push({
    label: t('Students'),
    items: students.map((s) => {
      const meta = [s.companyName, s.kumiai, statusLabel(s.status)].filter(Boolean).join(' · ');
      return { kind: 'student', id: s.id, title: s.name, meta };
    }),
  });
  const documents = state.documents.filter((d) => hit(
    d.documentName, d.documentType, d.companyName, d.notes, d.status, d.dueDate,
    getStudent(d.studentId)?.name, getProject(d.projectId)?.name, statusLabel(d.status),
  )).slice(0, 5);
  if (documents.length) groups.push({
    label: t('Documents'),
    items: documents.map((d) => {
      const meta = [d.documentType, statusLabel(d.status), d.dueDate ? fmtDate(d.dueDate) : ''].filter(Boolean).join(' · ');
      return { kind: 'document', id: d.id, title: d.documentName, meta };
    }),
  });
  const followups = state.followups.filter((f) => hit(
    f.title, f.companyName, f.contactPerson, f.notes, f.communicationType, f.status,
    statusLabel(f.status), statusLabel(f.status, 'en'),
  )).slice(0, 5);
  if (followups.length) groups.push({
    label: t('Follow-ups'),
    items: followups.map((f) => {
      const meta = [f.companyName, f.contactPerson, statusLabel(f.status)].filter(Boolean).join(' · ');
      return { kind: 'followup', id: f.id, title: f.title, meta };
    }),
  });
  const events = state.events.filter((ev) => hit(ev.title, ev.description, ev.notes, ev.date)).slice(0, 5);
  if (events.length) groups.push({
    label: t('Events'),
    items: events.map((ev) => ({ kind: 'event', id: ev.id, title: ev.title, meta: ev.date || '' })),
  });
  const comms = (state.communications || []).filter((c) => hit(c.note, c.communicationType, c.date, c.type, getFollowup(c.followupId)?.title, getFollowup(c.followupId)?.companyName)).slice(0, 5);
  if (comms.length) groups.push({
    label: t('Communication'),
    items: comms.map((c) => {
      const f = getFollowup(c.followupId);
      const meta = [f?.title, c.communicationType, c.date].filter(Boolean).join(' · ');
      return { kind: 'followup', id: c.followupId || '', title: truncate(c.note || t('Communication note'), 70), meta };
    }),
  });
  const acts = (state.activity || []).filter((a) => hit(a.message, a.detail, a.entityType, a.action)).slice(0, 4);
  if (acts.length) groups.push({
    label: t('Activity'),
    items: acts.map((a) => ({ kind: 'activity', id: a.id || '', title: a.message, meta: [a.entityType, a.timestamp ? fmtDateTime(a.timestamp) : ''].filter(Boolean).join(' · ') })),
  });

  if (!groups.length) {
    const emptyMsg = currentLang() === 'id'
      ? `Tidak ada hasil untuk "${rawQuery.trim()}".`
      : `No results for "${rawQuery.trim()}".`;
    el.innerHTML = `<div class="gs-empty">${escapeHTML(emptyMsg)}</div>`;
    el.hidden = false;
    return;
  }
  el.innerHTML = groups.map((g) => `
    <div class="gs-group">
      <div class="gs-group-label">${escapeHTML(g.label)}</div>
      ${g.items.map((it) => `
        <button type="button" class="gs-item" data-search-kind="${it.kind}" data-search-id="${escapeAttr(it.id)}">
          <span class="gs-item-title">${escapeHTML(it.title || '—')}</span>
          ${it.meta ? `<span class="gs-item-meta">${escapeHTML(it.meta)}</span>` : ''}
        </button>`).join('')}
    </div>`).join('');
  el.hidden = false;
}

function renderOptionList(key) {
  const meta = OPTION_LIST_META[key];
  const el = meta ? document.getElementById(meta.listId) : null;
  if (!el) return;
  const items = getListSetting(key, meta.defaults);
  if (!items.length) {
    el.innerHTML = '<p class="form-hint">Belum ada opsi. Tambahkan satu di bawah.</p>';
    return;
  }
  el.innerHTML = items.map((name, index) => `
    <div class="category-item">
      <span class="category-count" style="width:22px;text-align:center;">${index + 1}</span>
      <span class="category-name">${escapeHTML(name)}</span>
      <div class="cat-actions">
        <button class="row-action-btn" data-opt-edit="${key}" data-opt-index="${index}" title="${escapeAttr(t('Edit'))}" aria-label="${escapeAttr(t('Edit'))}"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 1 1 3 3L7 19l-4 1 1-4 12.5-12.5Z"/></svg></button>
        <button class="row-action-btn danger" data-opt-del="${key}" data-opt-index="${index}" title="${escapeAttr(t('Delete'))}" aria-label="${escapeAttr(t('Delete'))}"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M3 6h18M8 6V4h8v2M7 6l1 14h8l1-14"/></svg></button>
      </div>
    </div>`).join('');
  el.querySelectorAll('[data-opt-edit]').forEach((b) => b.addEventListener('click', () => editOptionItem(key, Number(b.getAttribute('data-opt-index')))));
  el.querySelectorAll('[data-opt-del]').forEach((b) => b.addEventListener('click', () => deleteOptionItem(key, Number(b.getAttribute('data-opt-index')))));
}

async function persistOptionList(key, items) {
  await saveSetting(key, items);
  renderOptionList(key);
  refreshSelectOptions();
}

async function addOptionItem(key, inputId) {
  const meta = OPTION_LIST_META[key];
  if (!meta) return;
  const input = document.getElementById(inputId);
  if (!input) return;
  const name = input.value.trim();
  if (!name) { showToast('Nilai wajib diisi.', 'error'); input.focus(); return; }
  const items = getListSetting(key, meta.defaults);
  if (items.some((x) => x.toLowerCase() === name.toLowerCase())) { showToast('Opsi sudah ada.', 'warning'); return; }
  items.push(name);
  input.value = '';
  await persistOptionList(key, items);
  showToast(`${t(meta.label)} ditambahkan.`, 'success');
}

async function editOptionItem(key, index) {
  const meta = OPTION_LIST_META[key];
  if (!meta) return;
  const items = getListSetting(key, meta.defaults);
  if (!items[index]) return;
  const answer = await inputDialog({ title: `Ubah ${t(meta.label)}`, label: t(meta.label), value: items[index], okText: 'Simpan' });
  if (!answer) return;
  const name = answer.value.trim();
  if (!name) return;
  if (items.some((x, i) => i !== index && x.toLowerCase() === name.toLowerCase())) { showToast('Opsi sudah ada.', 'warning'); return; }
  const old = items[index];
  items[index] = name;
  await persistOptionList(key, items);
  // Keep records that used the old value consistent with the renamed option.
  let changed = 0;
  for (const rec of state[meta.store].filter((r) => (r[meta.field] || '') === old)) {
    rec[meta.field] = name;
    await dbPut(meta.store, rec);
    changed++;
  }
  if (changed) { await loadAll(); renderAll(); }
}

async function deleteOptionItem(key, index) {
  const meta = OPTION_LIST_META[key];
  if (!meta) return;
  const items = getListSetting(key, meta.defaults);
  if (!items[index]) return;
  const removed = items[index];
  const used = state[meta.store].filter((r) => (r[meta.field] || '') === removed).length;
  const ok = await confirmDialog({
    title: `Hapus ${t(meta.label)}`,
    message: `Hapus "${removed}"?${used ? ` ${used} data masih memakai nilai ini dan akan tetap menyimpannya.` : ''}`,
    okText: 'Hapus',
    danger: true,
  });
  if (!ok) return;
  const snapshot = [...items];
  items.splice(index, 1);
  await persistOptionList(key, items);
  showToast(`${t(meta.label)} dihapus.`, 'success', {
    action: {
      label: 'Urungkan',
      onClick: async () => {
        await persistOptionList(key, snapshot);
        showToast('Penghapusan dibatalkan.', 'success');
      },
    },
  });
}

function refreshSelectOptions() {
  const catOptions = '<option value="">No category</option>' + state.categories.map((c) => `<option value="${c.id}">${escapeHTML(c.name)}</option>`).join('');
  const catFilterOptions = '<option value="all">All categories</option>' + state.categories.map((c) => `<option value="${c.id}">${escapeHTML(c.name)}</option>`).join('');
  const projOptions = '<option value="">No project</option>' + state.projects.filter(p => p.status !== 'Cancelled').map((p) => `<option value="${p.id}">${escapeHTML(p.name)}</option>`).join('');
  const projFilterOptions = '<option value="all">All projects</option>' + state.projects.map((p) => `<option value="${p.id}">${escapeHTML(p.name)}</option>`).join('');
  const studentOptions = '<option value="">None</option>' + state.students.map((s) => `<option value="${s.id}">${escapeHTML(s.name)}${s.internalCode ? ' (' + escapeHTML(s.internalCode) + ')' : ''}</option>`).join('');
  const docOptions = '<option value="">None</option>' + state.documents.map((d) => `<option value="${d.id}">${escapeHTML(d.documentName)}</option>`).join('');
  const taskOptions = '<option value="">None</option>' + activeTasks().filter(t => t.status !== 'Done' && t.status !== 'Cancelled').map((t) => `<option value="${t.id}">${escapeHTML(truncate(t.title, 60))}</option>`).join('');

  const setHTML = (id, html) => { const el = document.getElementById(id); if (el) { const v = el.value; el.innerHTML = html; if (v && [...el.options].some(o=>o.value===v)) el.value = v; } };
  setHTML('taskCategory', catOptions);
  setHTML('taskFilterCategory', catFilterOptions);
  setHTML('taskProject', projOptions);
  setHTML('taskFilterProject', projFilterOptions);
  setHTML('taskStudent', studentOptions);
  setHTML('taskDocument', docOptions);
  setHTML('followupRelatedTask', taskOptions);
  setHTML('documentStudent', studentOptions);
  setHTML('documentProject', projOptions);
  setHTML('recurringCategory', catOptions);

  // student stage filter
  const stages = getStages();
  const stageOptions = '<option value="all">All stages</option>' + stages.map((s) => `<option value="${escapeAttr(s)}">${escapeHTML(stageLabel(s))}</option>`).join('');
  setHTML('studentFilterStage', stageOptions);
  const stageSelect = document.getElementById('studentStage');
  if (stageSelect) { const v = stageSelect.value; stageSelect.innerHTML = stages.map((s) => `<option value="${escapeAttr(s)}">${escapeHTML(stageLabel(s))}</option>`).join(''); if (v && stages.includes(v)) stageSelect.value = v; }

  // student program type (synced with recruitment types, keeps legacy values selectable)
  const programSelect = document.getElementById('studentProgram');
  if (programSelect) {
    const v = programSelect.value;
    const opts = ['<option value="">—</option>'].concat(RECRUITMENT_TYPES.map((t) => `<option value="${escapeAttr(t)}">${escapeHTML(t)}</option>`));
    if (v && !RECRUITMENT_TYPES.includes(v)) opts.push(`<option value="${escapeAttr(v)}">${escapeHTML(v)}</option>`);
    programSelect.innerHTML = opts.join('');
    if (v) programSelect.value = v;
  }

  // company filter
  const companies = [...new Set(state.students.map(s => (s.companyName || '').trim()).filter(Boolean))].sort((a,b)=>a.localeCompare(b));
  const companyOptions = '<option value="all">All companies</option>' + companies.map((c) => `<option value="${escapeAttr(c)}">${escapeHTML(c)}</option>`).join('');
  setHTML('studentFilterCompany', companyOptions);

  // document/followup dynamic option lists (include values already used by records)
  const docTypes = unionValues(getDocumentTypes(), state.documents, 'documentType');
  const docStatuses = unionValues(getDocumentStatuses(), state.documents, 'status');
  const fuTypes = unionValues(getFollowupTypes(), state.followups, 'communicationType');
  const fuStatuses = unionValues(getFollowupStatuses(), state.followups, 'status');
  const commTypes = unionValues(unionValues(getFollowupTypes(), state.communications, 'communicationType'), state.communications, 'type');
  const setSelectList = (id, items, {all=false, allLabel='All'}={}) => {
    const el = document.getElementById(id); if (!el) return;
    const v = el.value;
    const opts = (all ? [`<option value="all">${escapeHTML(allLabel)}</option>`] : []) + items.map(x => `<option value="${escapeAttr(x)}">${escapeHTML(x)}</option>`).join('');
    el.innerHTML = opts;
    if (v && [...el.options].some(o=>o.value===v)) el.value = v;
  };
  setSelectList('documentType', docTypes);
  setSelectList('documentStatus', docStatuses);
  setSelectList('documentFilterType', docTypes, {all:true, allLabel:'All types'});
  // preserve special "All statuses" default in HTML only for filter; rebuild with All
  const docFilterStatus = document.getElementById('documentFilterStatus');
  if (docFilterStatus) {
    const v = docFilterStatus.value || 'all';
    docFilterStatus.innerHTML = '<option value="all">All statuses</option>' + docStatuses.map(x=>`<option value="${escapeAttr(x)}">${escapeHTML(x)}</option>`).join('');
    if ([...docFilterStatus.options].some(o=>o.value===v)) docFilterStatus.value = v;
  }
  setSelectList('followupType', fuTypes);
  setSelectList('followupStatus', fuStatuses);
  const commType = document.getElementById('commType');
  if (commType) {
    const v = commType.value;
    commType.innerHTML = commTypes.map(x=>`<option value="${escapeAttr(x)}">${escapeHTML(x)}</option>`).join('');
    if ([...commType.options].some(o=>o.value===v)) commType.value = v;
  }
  const fuFilterType = document.getElementById('followupFilterType');
  if (fuFilterType) {
    const v = fuFilterType.value || 'all';
    fuFilterType.innerHTML = '<option value="all">All types</option>' + fuTypes.map(x=>`<option value="${escapeAttr(x)}">${escapeHTML(x)}</option>`).join('');
    if ([...fuFilterType.options].some(o=>o.value===v)) fuFilterType.value = v;
  }
  const fuFilterStatus = document.getElementById('followupFilterStatus');
  if (fuFilterStatus) {
    const v = fuFilterStatus.value || 'active';
    const base = ['<option value="all">All statuses</option>','<option value="active">Active (not completed)</option>'];
    fuFilterStatus.innerHTML = base.concat(fuStatuses.map(x=>`<option value="${escapeAttr(x)}">${escapeHTML(x)}</option>`)).join('');
    if ([...fuFilterStatus.options].some(o=>o.value===v)) fuFilterStatus.value = v;
  }
  translateStaticDom();
}

function getStages() {
  const s = state.settings.studentStages;
  return Array.isArray(s) && s.length ? s : DEFAULT_STAGES;
}

function syncTaskFilterUI() {
  document.getElementById('taskSearch').value = state.taskFilters.search || '';
  document.getElementById('taskFilterStatus').value = state.taskFilters.status || 'active';
  document.getElementById('taskFilterPriority').value = state.taskFilters.priority || 'all';
  document.getElementById('taskFilterCategory').value = state.taskFilters.category || 'all';
  document.getElementById('taskFilterProject').value = state.taskFilters.project || 'all';
  document.getElementById('taskSort').value = state.taskFilters.sort || 'dueDate';
}

/* Shared quick-filter chip bar helper */
function updateQuickChips(barId, attr, activeValue, counts) {
  const bar = document.getElementById(barId);
  if (!bar) return;
  bar.querySelectorAll(`[data-${attr}]`).forEach((btn) => {
    const on = btn.getAttribute(`data-${attr}`) === activeValue;
    btn.classList.toggle('active', on);
    btn.setAttribute('aria-pressed', on ? 'true' : 'false');
  });
  if (counts) {
    Object.keys(counts).forEach((key) => {
      const el = bar.querySelector(`[data-${attr}-count="${key}"]`);
      if (el) el.textContent = String(counts[key]);
    });
  }
}

function resetTaskFilters() {
  state.taskFilters = { search: '', status: 'active', priority: 'all', category: 'all', project: 'all', sort: 'dueDate', _quick: null };
  if (state.taskSelection && state.taskSelection.clear) state.taskSelection.clear();
  renderTasks();
}
/* ------------------------------------------------------------------ */
/* Tasks rendering                                                    */
/* ------------------------------------------------------------------ */
function renderTasks() {
  syncTaskFilterUI();
  renderBadges();
  const container = document.getElementById('taskList');
  let tasks = activeTasks();
  const activeNow = tasks.filter(isTaskActive);

  // quick filter from dashboard or chip bar
  const quick = state.taskFilters._quick;
  if (quick === 'today') tasks = tasks.filter((t) => isTaskActive(t) && isToday(t.dueDate));
  else if (quick === 'overdue') tasks = tasks.filter((t) => isTaskActive(t) && t.dueDate && isOverdue(t.dueDate));
  updateQuickChips('taskQuickBar', 'task-quick', state.taskFilters.status === 'active' ? (quick || 'all') : '', {
    all: activeNow.length,
    today: activeNow.filter((t) => isToday(t.dueDate)).length,
    overdue: activeNow.filter((t) => t.dueDate && isOverdue(t.dueDate)).length,
  });

  // search
  const q = (state.taskFilters.search || '').trim().toLowerCase();
  if (q) {
    tasks = tasks.filter((t) => {
      const hay = [t.title, t.description, t.notes, t.relatedPerson, t.tags, getProject(t.projectId)?.name, getCategory(t.categoryId)?.name].filter(Boolean).join(' ').toLowerCase();
      return hay.includes(q);
    });
  }

  // status
  const statusFilter = state.taskFilters.status;
  if (statusFilter === 'active') tasks = tasks.filter(isTaskActive);
  else if (statusFilter && statusFilter !== 'all') tasks = tasks.filter((t) => t.status === statusFilter);

  // priority
  if (state.taskFilters.priority && state.taskFilters.priority !== 'all') {
    tasks = tasks.filter((t) => t.priority === state.taskFilters.priority);
  }
  // category
  if (state.taskFilters.category && state.taskFilters.category !== 'all') {
    tasks = tasks.filter((t) => t.categoryId === state.taskFilters.category);
  }
  // project
  if (state.taskFilters.project && state.taskFilters.project !== 'all') {
    tasks = tasks.filter((t) => t.projectId === state.taskFilters.project);
  }

  // sort
  tasks = sortTasks(tasks, state.taskFilters.sort);

  // store last rendered ids for select all
  state._lastRenderedTaskIds = tasks.map((t) => t.id);

  const hasFilter = !!(q || statusFilter !== 'active' || quick
    || (state.taskFilters.priority && state.taskFilters.priority !== 'all')
    || (state.taskFilters.category && state.taskFilters.category !== 'all')
    || (state.taskFilters.project && state.taskFilters.project !== 'all'));
  if (!tasks.length) {
    container.innerHTML = `
      <div class="empty-state">
        <div class="empty-icon" aria-hidden="true"><svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/></svg></div>
        <h3>${hasFilter ? 'Tidak ada tugas yang cocok' : 'Belum ada tugas'}</h3>
        <p>${hasFilter ? 'Coba sesuaikan filter atau pencarian.' : 'Buat tugas untuk mulai melacak pekerjaan Anda.'}</p>
        ${hasFilter ? '<button class="btn-secondary" id="btnEmptyResetTask">Reset filter</button>' : '<button class="btn-primary" id="btnEmptyNewTask2">Buat tugas</button>'}
      </div>`;
    const btn = document.getElementById('btnEmptyNewTask2');
    if (btn) btn.addEventListener('click', () => openTaskModal());
    const resetBtn = document.getElementById('btnEmptyResetTask');
    if (resetBtn) resetBtn.addEventListener('click', resetTaskFilters);
  } else {
    container.innerHTML = tasks.map((t) => taskRowHTML(t)).join('');
  }

  renderKanban();
  updateBulkBar();
  // reset quick filter once used for render (keep it sticky only while set; allow clearing)
}

function sortTasks(tasks, sort) {
  const arr = [...tasks];
  arr.sort((a, b) => {
    if (sort === 'priority') {
      const diff = priorityRank(b.priority) - priorityRank(a.priority);
      if (diff !== 0) return diff;
      return (a.dueDate || '9999-12-31').localeCompare(b.dueDate || '9999-12-31');
    }
    if (sort === 'createdAt') {
      return (b.createdAt || '').localeCompare(a.createdAt || '');
    }
    if (sort === 'title') {
      return (a.title || '').localeCompare(b.title || '', undefined, { sensitivity: 'base' });
    }
    // dueDate default
    const ad = a.dueDate || '9999-12-31';
    const bd = b.dueDate || '9999-12-31';
    if (ad !== bd) return ad < bd ? -1 : 1;
    return priorityRank(b.priority) - priorityRank(a.priority);
  });
  return arr;
}

function taskRowHTML(t) {
  const proj = getProject(t.projectId);
  const cat = getCategory(t.categoryId);
  const subs = state.subtasks.filter((s) => s.taskId === t.id);
  const subDone = subs.filter((s) => s.isCompleted).length;
  const overdue = t.dueDate && isOverdue(t.dueDate) && isTaskActive(t);
  const today = t.dueDate && isToday(t.dueDate) && isTaskActive(t);
  const dueClass = overdue ? 'overdue' : (today ? 'today' : '');
  const dueLabel = t.dueDate ? (overdue ? `${fmtDate(t.dueDate)} (terlambat)` : (today ? 'Hari ini' : fmtDate(t.dueDate))) : '—';
  const checked = state.taskSelection.has(t.id);
  return `
    <div class="task-row ${t.status === 'Done' ? 'completed' : ''}" data-task-row="${t.id}">
      <div class="tl-col tl-check">
        <label class="checkbox-wrap" title="${currentLang() === 'id' ? 'Pilih' : 'Select'}">
          <input type="checkbox" data-select-task="${t.id}" ${checked ? 'checked' : ''}>
          <span class="checkbox-custom"></span>
        </label>
      </div>
      <div class="tl-col task-title-cell">
        <div class="task-title-text" data-open-task="${t.id}">${escapeHTML(t.title || '(Tanpa judul)')}</div>
        <div class="task-subline">
          ${cat ? `<span><span style="width:7px;height:7px;border-radius:50%;background:${escapeAttr(cat.color)};display:inline-block;"></span>${escapeHTML(cat.name)}</span>` : ''}
          ${subs.length ? `<span><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M9 11l3 3 8-9"/><path d="M20 12v6a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h9"/></svg> ${subDone}/${subs.length}</span>` : ''}
          ${t.relatedPerson ? `<span><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/></svg> ${escapeHTML(truncate(t.relatedPerson, 20))}</span>` : ''}
        </div>
        <div class="task-mobile-meta" style="display:none;gap:6px;flex-wrap:wrap;margin-top:8px;">
          ${priorityPill(t.priority)}
          ${statusPill(t.status)}
          ${t.dueDate ? `<span class="pill ${overdue ? 'pill-red' : (today ? 'pill-amber' : 'pill-gray')}">${escapeHTML(dueLabel)}</span>` : ''}
        </div>
      </div>
      <div class="tl-col task-project-cell" title="${escapeAttr(proj ? proj.name : '')}">${proj ? escapeHTML(proj.name) : '<span class="td-muted">—</span>'}</div>
      <div class="tl-col task-priority-cell">${priorityPill(t.priority)}</div>
      <div class="tl-col task-due-cell ${dueClass}">${escapeHTML(dueLabel)}</div>
      <div class="tl-col task-status-cell">${statusPill(t.status)}</div>
      <div class="tl-col task-actions-cell">
        <button class="row-action-btn" data-toggle-task="${t.id}" title="${t.status === 'Done' ? (currentLang() === 'id' ? 'Tandai belum selesai' : 'Mark as not done') : (currentLang() === 'id' ? 'Tandai selesai' : 'Mark as done')}">
          ${t.status === 'Done'
            ? '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M3 12a9 9 0 1 0 3-6.7"/><path d="M3 4v5h5"/><path d="m9 12 2 2 4-5"/></svg>'
            : '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M20 6 9 17l-5-5"/></svg>'}
        </button>
        <button class="row-action-btn" data-edit-task="${t.id}" title="Edit">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 1 1 3 3L7 19l-4 1 1-4 12.5-12.5Z"/></svg>
        </button>
        <button class="row-action-btn danger" data-delete-task="${t.id}" title="${currentLang() === 'id' ? 'Hapus' : 'Delete'}">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M3 6h18M8 6V4h8v2M7 6l1 14h8l1-14"/></svg>
        </button>
      </div>
    </div>`;
}

function onTaskViewToggle(e) {
  const btn = e.target.closest('[data-view]');
  if (!btn) return;
  state.taskView = btn.dataset.view;
  document.querySelectorAll('#taskViewToggle .view-toggle-btn').forEach((b) => b.classList.toggle('active', b.dataset.view === state.taskView));
  document.getElementById('taskListView').style.display = state.taskView === 'list' ? '' : 'none';
  document.getElementById('taskKanbanView').style.display = state.taskView === 'kanban' ? '' : 'none';
  if (state.taskView === 'kanban') renderKanban();
}

function renderKanban() {
  const lang = currentLang();
  let filtered = activeTasks();
  const q = (state.taskFilters.search || '').trim().toLowerCase();
  if (q) {
    filtered = filtered.filter((t) => {
      const hay = [t.title, t.description, t.notes, t.relatedPerson, t.tags, getProject(t.projectId)?.name, getCategory(t.categoryId)?.name, statusLabel(t.status, 'en'), statusLabel(t.status)].filter(Boolean).join(' ').toLowerCase();
      return hay.includes(q);
    });
  }
  const statusFilter = state.taskFilters.status;
  if (statusFilter === 'active') filtered = filtered.filter(isTaskActive);
  else if (statusFilter && statusFilter !== 'all') filtered = filtered.filter((t) => t.status === statusFilter);
  if (state.taskFilters.priority && state.taskFilters.priority !== 'all') filtered = filtered.filter((t) => t.priority === state.taskFilters.priority);
  if (state.taskFilters.category && state.taskFilters.category !== 'all') filtered = filtered.filter((t) => t.categoryId === state.taskFilters.category);
  if (state.taskFilters.project && state.taskFilters.project !== 'all') filtered = filtered.filter((t) => t.projectId === state.taskFilters.project);
  if (state.taskFilters._quick === 'today') filtered = filtered.filter((t) => isTaskActive(t) && isToday(t.dueDate));
  if (state.taskFilters._quick === 'overdue') filtered = filtered.filter((t) => isTaskActive(t) && t.dueDate && isOverdue(t.dueDate));

  const columns = [
    ['Inbox', 'kanbanInbox', 'kanbanCountInbox'],
    ['To Do', 'kanbanToDo', 'kanbanCountToDo'],
    ['In Progress', 'kanbanInProgress', 'kanbanCountInProgress'],
    ['Waiting', 'kanbanWaiting', 'kanbanCountWaiting'],
    ['Done', 'kanbanDone', 'kanbanCountDone'],
    ['Cancelled', 'kanbanCancelled', 'kanbanCountCancelled'],
  ];
  const cols = {};
  const countEls = {};
  const counts = {};
  for (const [status, bodyId, countId] of columns) {
    const body = document.getElementById(bodyId);
    const countEl = document.getElementById(countId);
    cols[status] = body;
    countEls[status] = countEl;
    counts[status] = 0;
    if (body) body.innerHTML = '';
  }

  const todayText = lang === 'id' ? 'Hari ini' : 'Today';
  for (const t of sortTasks(filtered, state.taskFilters.sort || 'dueDate')) {
    if (!cols[t.status]) continue;
    counts[t.status]++;
    const proj = getProject(t.projectId);
    const cat = getCategory(t.categoryId);
    const subs = state.subtasks.filter((s) => s.taskId === t.id);
    const subDone = subs.filter((s) => s.isCompleted).length;
    const overdue = t.dueDate && isOverdue(t.dueDate) && isTaskActive(t);
    const statusOptions = ['Inbox', 'To Do', 'In Progress', 'Waiting', 'Done', 'Cancelled'].map((s) =>
      `<option value="${s}" ${t.status === s ? 'selected' : ''}>${escapeHTML(statusLabel(s))}</option>`).join('');
    cols[t.status].insertAdjacentHTML('beforeend', `
      <div class="kanban-card" data-open-task="${t.id}">
        <div class="kanban-card-title">${escapeHTML(t.title || '(Untitled)')}</div>
        <div class="kanban-card-meta">
          ${priorityPill(t.priority)}
          ${t.dueDate ? `<span class="pill ${overdue ? 'pill-red' : (isToday(t.dueDate) ? 'pill-amber' : 'pill-gray')}">${escapeHTML(isToday(t.dueDate) ? todayText : fmtDate(t.dueDate))}</span>` : ''}
        </div>
        <div class="kanban-card-footer">
          ${proj ? `<span><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M3 7.5 12 3l9 4.5-9 4.5-9-4.5Z"/><path d="m3 12 9 4.5 9-4.5"/></svg>${escapeHTML(truncate(proj.name, 20))}</span>` : ''}
          ${cat ? `<span><span style="width:7px;height:7px;border-radius:50%;background:${escapeAttr(cat.color)};display:inline-block;"></span>${escapeHTML(cat.name)}</span>` : ''}
          ${subs.length ? `<span><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M9 11l3 3 8-9"/><path d="M20 12v6a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h9"/></svg>${subDone}/${subs.length}</span>` : ''}
        </div>
        <div class="kanban-move" onclick="event.stopPropagation()">
          <select data-kanban-move="${t.id}" aria-label="${lang === 'id' ? 'Pindahkan status' : 'Move status'}">
            ${statusOptions}
          </select>
        </div>
      </div>`);
  }
  const emptyText = lang === 'id' ? 'Tidak ada task' : 'No tasks';
  for (const [status] of columns) {
    const el = cols[status];
    if (el && !el.children.length) el.innerHTML = `<div class="kanban-empty">${emptyText}</div>`;
    if (countEls[status]) countEls[status].textContent = String(counts[status]);
  }

  // bind kanban move selects
  document.querySelectorAll('[data-kanban-move]').forEach((sel) => {
    sel.onchange = async (e) => {
      e.stopPropagation();
      await updateTaskStatus(sel.getAttribute('data-kanban-move'), sel.value);
    };
  });
}
/* ------------------------------------------------------------------ */
/* Task selection / bulk                                              */
/* ------------------------------------------------------------------ */
function onTaskSelectAll(e) {
  const checked = e.target.checked;
  const ids = state._lastRenderedTaskIds || [];
  if (checked) ids.forEach((id) => state.taskSelection.add(id));
  else ids.forEach((id) => state.taskSelection.delete(id));
  document.querySelectorAll('[data-select-task]').forEach((cb) => { cb.checked = checked; });
  updateBulkBar();
}

function getSelectedTaskIds() {
  return [...state.taskSelection];
}

function updateBulkBar() {
  const bar = document.getElementById('taskBulkBar');
  const count = state.taskSelection.size;
  document.getElementById('taskBulkCount').textContent = String(count);
  bar.classList.toggle('show', count > 0);
  // sync select all
  const ids = state._lastRenderedTaskIds || [];
  const allChecked = ids.length > 0 && ids.every((id) => state.taskSelection.has(id));
  const selAll = document.getElementById('taskSelectAll');
  if (selAll) { selAll.checked = allChecked; selAll.indeterminate = count > 0 && !allChecked; }
}

function clearTaskSelection() {
  state.taskSelection.clear();
  document.querySelectorAll('[data-select-task]').forEach((cb) => { cb.checked = false; });
  const selAll = document.getElementById('taskSelectAll');
  if (selAll) { selAll.checked = false; selAll.indeterminate = false; }
  updateBulkBar();
}

async function onBulkStatus(e) {
  const status = e.target.value;
  if (!status) return;
  const ids = getSelectedTaskIds();
  if (!ids.length) { e.target.value = ''; return; }
  for (const id of ids) await updateTaskStatus(id, status, { silent: true });
  await logActivity('task', '', 'bulk_status', `${ids.length} tugas diubah statusnya menjadi ${statusLabel(status)}`, status);
  clearTaskSelection();
  e.target.value = '';
  await refreshAll();
  showToast(`${ids.length} task diperbarui.`, 'success');
}

async function onBulkArchive() {
  const ids = getSelectedTaskIds();
  if (!ids.length) return;
  const ok = await confirmDialog({ title: 'Arsipkan task', message: `Arsipkan ${ids.length} task terpilih? Anda dapat memulihkannya dari Arsip.`, okText: 'Arsipkan', danger: false });
  if (!ok) return;
  for (const id of ids) {
    const t = getTask(id);
    if (!t) continue;
    t.archivedAt = nowISO();
    t.updatedAt = nowISO();
    await dbPut('tasks', t);
  }
  await logActivity('task', '', 'bulk_archive', `${ids.length} tugas diarsipkan`);
  clearTaskSelection();
  await refreshAll();
  showToast(`${ids.length} task diarsipkan.`, 'success');
}

async function onBulkDelete() {
  const ids = getSelectedTaskIds();
  if (!ids.length) return;
  const ok = await confirmDialog({ title: 'Hapus task', message: `Hapus ${ids.length} task terpilih? Subtask ikut terhapus. Tindakan ini tidak dapat dibatalkan.`, okText: 'Hapus', danger: true });
  if (!ok) return;
  for (const id of ids) await deleteTaskById(id, true, { silent: true });
  await logActivity('task', '', 'bulk_delete', `${ids.length} tugas dihapus`);
  clearTaskSelection();
  await refreshAll();
  showToast(`${ids.length} task dihapus.`, 'success');
}

// delegated checkbox change for task selection
document.addEventListener('change', (e) => {
  const cb = e.target.closest('[data-select-task]');
  if (cb) {
    const id = cb.getAttribute('data-select-task');
    if (cb.checked) state.taskSelection.add(id); else state.taskSelection.delete(id);
    updateBulkBar();
  }
});
/* ------------------------------------------------------------------ */
/* Task CRUD                                                          */
/* ------------------------------------------------------------------ */
function resetTaskModal() {
  document.getElementById('taskId').value = '';
  document.getElementById('taskTitle').value = '';
  document.getElementById('taskDescription').value = '';
  document.getElementById('taskStatus').value = 'To Do';
  document.getElementById('taskPriority').value = state.settings.defaultPriority || 'Medium';
  document.getElementById('taskCategory').value = '';
  document.getElementById('taskProject').value = '';
  document.getElementById('taskStartDate').value = '';
  document.getElementById('taskDueDate').value = '';
  document.getElementById('taskReminder').value = '';
  document.getElementById('taskRelatedPerson').value = '';
  document.getElementById('taskStudent').value = '';
  document.getElementById('taskDocument').value = '';
  document.getElementById('taskTags').value = '';
  document.getElementById('taskNotes').value = '';
  document.getElementById('subtaskList').innerHTML = '';
  document.getElementById('newSubtaskInput').value = '';
  const newSubtaskDue = document.getElementById('newSubtaskDueDate');
  if (newSubtaskDue) newSubtaskDue.value = '';
  updateSubtaskProgressUI([]);
  document.getElementById('btnDeleteTask').style.display = 'none';
  document.getElementById('taskModalTitle').textContent = t('New task');
  state._editingTaskSubtasks = [];
  const cf = document.getElementById('taskCustomFields'); if (cf) { cf.innerHTML = ''; cf.style.display = 'none'; }
}

function openTaskModal(taskId = null, preset = null) {
  refreshSelectOptions();
  resetTaskModal();
  state._editingTaskSubtasks = [];
  if (taskId) {
    const t = getTask(taskId);
    if (!t) { showToast('Task tidak ditemukan.', 'error'); return; }
    document.getElementById('taskModalTitle').textContent = t('Edit task');
    document.getElementById('taskId').value = t.id;
    document.getElementById('taskTitle').value = t.title || '';
    document.getElementById('taskDescription').value = t.description || '';
    document.getElementById('taskStatus').value = t.status || 'To Do';
    document.getElementById('taskPriority').value = t.priority || 'Medium';
    document.getElementById('taskCategory').value = t.categoryId || '';
    document.getElementById('taskProject').value = t.projectId || '';
    document.getElementById('taskStartDate').value = t.startDate || '';
    document.getElementById('taskDueDate').value = t.dueDate || '';
    document.getElementById('taskReminder').value = toLocalInputValue(t.reminderDate);
    document.getElementById('taskRelatedPerson').value = t.relatedPerson || '';
    document.getElementById('taskStudent').value = t.studentId || '';
    document.getElementById('taskDocument').value = t.documentId || '';
    document.getElementById('taskTags').value = t.tags || '';
    document.getElementById('taskNotes').value = t.notes || '';
    document.getElementById('btnDeleteTask').style.display = '';
    // load subtasks
    state._editingTaskSubtasks = state.subtasks
      .filter((s) => s.taskId === t.id)
      .sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
      .map((s) => ({ ...s, dueDate: s.dueDate || '' }));
  } else {
    document.getElementById('taskStatus').value = (preset && preset.status) || 'To Do';
  }
  renderSubtaskModalList();
  renderCustomFieldsForm('tasks', taskId ? (getTask(taskId)?.customFields || {}) : {});
  openModal('taskModal');
}

function renderSubtaskModalList() {
  const list = state._editingTaskSubtasks || [];
  const container = document.getElementById('subtaskList');
  if (!list.length) {
    container.innerHTML = '<p class="form-hint" id="noSubtasksHint">Belum ada subtask. Pecah tugas ini menjadi langkah kecil.</p>';
  } else {
    container.innerHTML = list.map((s) => `
      <div class="subtask-item ${s.isCompleted ? 'completed' : ''}" data-subtask-id="${s.id}">
        <button class="subtask-check ${s.isCompleted ? 'checked' : ''}" data-subtask-toggle="${s.id}" aria-label="Ubah status subtask">
          ${s.isCompleted ? '<svg width="10" height="8" viewBox="0 0 12 10" fill="none" stroke="currentColor" stroke-width="1.8"><path d="m1 5 3 3 7-7"/></svg>' : ''}
        </button>
        <span class="subtask-title">${escapeHTML(s.title)}</span>
        <input type="date" class="input subtask-date-input" data-subtask-date="${escapeAttr(s.id)}" value="${escapeAttr(s.dueDate || '')}" aria-label="Tenggat subtask" title="Tenggat">
        <div class="subtask-actions">
          <button class="row-action-btn" data-subtask-up="${s.id}" title="Naik" aria-label="Naik"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="m6 15 6-6 6 6"/></svg></button>
          <button class="row-action-btn" data-subtask-down="${s.id}" title="Turun" aria-label="Turun"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="m6 9 6 6 6-6"/></svg></button>
          <button class="row-action-btn" data-subtask-edit="${s.id}" title="${escapeAttr(t('Edit'))}" aria-label="${escapeAttr(t('Edit'))}"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 1 1 3 3L7 19l-4 1 1-4 12.5-12.5Z"/></svg></button>
          <button class="row-action-btn danger" data-subtask-delete="${s.id}" title="${escapeAttr(t('Delete'))}" aria-label="${escapeAttr(t('Delete'))}"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M3 6h18M8 6V4h8v2M7 6l1 14h8l1-14"/></svg></button>
        </div>
      </div>`).join('');
  }
  updateSubtaskProgressUI(list);
}

function updateSubtaskProgressUI(list) {
  const total = list.length;
  const done = list.filter((s) => s.isCompleted).length;
  const pct = total ? Math.round((done / total) * 100) : 0;
  document.getElementById('subtaskProgressText').textContent = `${done} dari ${total} selesai`;
  document.getElementById('subtaskPercent').textContent = `${pct}%`;
  document.getElementById('subtaskProgressBar').style.width = `${pct}%`;
}

function addSubtaskFromModal() {
  const input = document.getElementById('newSubtaskInput');
  const title = input.value.trim();
  if (!title) { input.focus(); return; }
  const list = state._editingTaskSubtasks || [];
  const dueInput = document.getElementById('newSubtaskDueDate');
  list.push({
    id: uid(),
    taskId: document.getElementById('taskId').value || '__draft__',
    title,
    isCompleted: false,
    dueDate: dueInput ? (dueInput.value || '') : '',
    order: list.length,
  });
  state._editingTaskSubtasks = list;
  input.value = '';
  if (dueInput) dueInput.value = '';
  renderSubtaskModalList();
  input.focus();
}

function onSubtaskListChange(e) {
  const dateInput = e.target.closest('[data-subtask-date]');
  if (!dateInput) return;
  const list = state._editingTaskSubtasks || [];
  const s = list.find((x) => x.id === dateInput.getAttribute('data-subtask-date'));
  if (!s) return;
  s.dueDate = dateInput.value || '';
}

function onSubtaskListClick(e) {
  const toggle = e.target.closest('[data-subtask-toggle]');
  if (toggle) { toggleSubtask(toggle.getAttribute('data-subtask-toggle')); return; }
  const del = e.target.closest('[data-subtask-delete]');
  if (del) { deleteSubtask(del.getAttribute('data-subtask-delete')); return; }
  const edit = e.target.closest('[data-subtask-edit]');
  if (edit) { editSubtask(edit.getAttribute('data-subtask-edit')); return; }
  const up = e.target.closest('[data-subtask-up]');
  if (up) { moveSubtask(up.getAttribute('data-subtask-up'), -1); return; }
  const down = e.target.closest('[data-subtask-down]');
  if (down) { moveSubtask(down.getAttribute('data-subtask-down'), 1); return; }
}

function toggleSubtask(id) {
  const list = state._editingTaskSubtasks || [];
  const s = list.find((x) => x.id === id);
  if (!s) return;
  s.isCompleted = !s.isCompleted;
  renderSubtaskModalList();
}

async function deleteSubtask(id) {
  const list = state._editingTaskSubtasks || [];
  const removed = list.find((x) => x.id === id);
  if (!removed) return;
  state._editingTaskSubtasks = list.filter((x) => x.id !== id).map((s, i) => ({ ...s, order: i }));
  renderSubtaskModalList();
  showToast('Subtask dihapus.', 'success', {
    action: {
      label: 'Urungkan',
      onClick: () => {
        if (!document.getElementById('taskModal')?.classList.contains('show')) return;
        const cur = [...(state._editingTaskSubtasks || [])];
        cur.push({ ...removed });
        state._editingTaskSubtasks = cur.map((s, i) => ({ ...s, order: i }));
        renderSubtaskModalList();
      },
    },
  });
}

async function editSubtask(id) {
  const list = state._editingTaskSubtasks || [];
  const s = list.find((x) => x.id === id);
  if (!s) return;
  const next = await inputDialog({ title: 'Ubah subtask', label: 'Judul subtask', value: s.title, okText: 'Simpan' });
  if (!next) return;
  const trimmed = next.value.trim();
  if (!trimmed) return;
  s.title = trimmed;
  renderSubtaskModalList();
}

function moveSubtask(id, dir) {
  const list = state._editingTaskSubtasks || [];
  const idx = list.findIndex((x) => x.id === id);
  if (idx < 0) return;
  const next = idx + dir;
  if (next < 0 || next >= list.length) return;
  const [item] = list.splice(idx, 1);
  list.splice(next, 0, item);
  state._editingTaskSubtasks = list.map((s, i) => ({ ...s, order: i }));
  renderSubtaskModalList();
}

async function saveTask() {
  const id = document.getElementById('taskId').value.trim();
  const title = document.getElementById('taskTitle').value.trim();
  if (!title) { showToast('Judul task wajib diisi.', 'error'); document.getElementById('taskTitle').focus(); return; }
  if (!validateCustomFields('tasks')) return;
  const existing = id ? getTask(id) : null;
  const now = nowISO();
  const status = document.getElementById('taskStatus').value;
  const prevStatus = existing ? existing.status : null;
  const task = {
    id: id || uid(),
    title,
    description: document.getElementById('taskDescription').value.trim(),
    categoryId: document.getElementById('taskCategory').value || '',
    priority: document.getElementById('taskPriority').value || 'Medium',
    status,
    createdAt: existing ? existing.createdAt : now,
    updatedAt: now,
    startDate: document.getElementById('taskStartDate').value || '',
    dueDate: document.getElementById('taskDueDate').value || '',
    completedAt: status === 'Done' ? (existing && existing.completedAt ? existing.completedAt : now) : '',
    projectId: document.getElementById('taskProject').value || '',
    studentId: document.getElementById('taskStudent').value || '',
    documentId: document.getElementById('taskDocument').value || '',
    relatedPerson: document.getElementById('taskRelatedPerson').value.trim(),
    notes: document.getElementById('taskNotes').value.trim(),
    reminderDate: fromLocalInputValue(document.getElementById('taskReminder').value),
    tags: document.getElementById('taskTags').value.trim(),
    archivedAt: existing ? existing.archivedAt || '' : '',
    customFields: normalizeCustomValues('tasks', collectCustomFieldsForm('tasks')),
  };
  if (status !== 'Done') task.completedAt = '';

  await dbPut('tasks', task);

  // subtasks
  const draftSubs = (state._editingTaskSubtasks || []).map((s, i) => ({ ...s, dueDate: s.dueDate || '', taskId: task.id, order: i }));
  const existingSubs = state.subtasks.filter((s) => s.taskId === task.id);
  const draftIds = new Set(draftSubs.map((s) => s.id));
  const toDelete = existingSubs.filter((s) => !draftIds.has(s.id)).map((s) => s.id);
  if (toDelete.length) await dbBulkDelete('subtasks', toDelete);
  if (draftSubs.length) await dbBulkPut('subtasks', draftSubs);

  await loadAll();
  await logActivity('task', task.id, existing ? 'updated' : 'created', existing ? `Tugas "${task.title}" diperbarui` : `Tugas "${task.title}" dibuat`, status);
  if (existing && prevStatus !== status) {
    await logActivity('task', task.id, 'status_changed', `Status "${task.title}" diubah menjadi ${statusLabel(status)}`, `${statusLabel(prevStatus)} → ${statusLabel(status)}`);
  }
  if (!existing && status === 'Done') {
    await logActivity('task', task.id, 'completed', `Tugas "${task.title}" selesai`);
  }

  closeModal('taskModal');
  renderAll();
  showToast(existing ? 'Task diperbarui.' : 'Task dibuat.', 'success');
}

async function deleteTaskById(id, skipConfirm = false, opts = {}) {
  const t = getTask(id);
  if (!t) return false;
  if (!skipConfirm) {
    const ok = await confirmDialog({ title: 'Hapus task', message: `Hapus "${t.title}"? Subtasknya juga akan dihapus.`, okText: 'Hapus', danger: true });
    if (!ok) return false;
  }
  const snap = { task: cloneData(t), subtasks: state.subtasks.filter((s) => s.taskId === id).map(cloneData) };
  const subs = snap.subtasks.map((s) => s.id);
  if (subs.length) await dbBulkDelete('subtasks', subs);
  await dbDelete('tasks', id);
  state.taskSelection.delete(id);
  if (!opts.silent) {
    await logActivity('task', id, 'deleted', `Tugas "${t.title}" dihapus`);
    await loadAll();
    renderAll();
    toastUndo('Task dihapus.', async () => {
      await dbPut('tasks', snap.task);
      if (snap.subtasks.length) await dbBulkPut('subtasks', snap.subtasks);
    });
  }
  return true;
}

async function deleteTaskFromModal() {
  const id = document.getElementById('taskId').value;
  if (!id) return;
  const deleted = await deleteTaskById(id);
  if (deleted) closeModal('taskModal');
}

async function toggleTaskDone(id) {
  const t = getTask(id);
  if (!t) return;
  if (t.status === 'Done') {
    await updateTaskStatus(id, 'To Do');
  } else {
    await updateTaskStatus(id, 'Done');
  }
}

async function updateTaskStatus(id, status, opts = {}) {
  const t = getTask(id);
  if (!t) return;
  const prev = t.status;
  if (prev === status) return;
  t.status = status;
  t.updatedAt = nowISO();
  if (status === 'Done') t.completedAt = t.completedAt || nowISO();
  else if (prev === 'Done') t.completedAt = '';
  await dbPut('tasks', t);
  const idx = state.tasks.findIndex((x) => x.id === id);
  if (idx >= 0) state.tasks[idx] = t;
  if (!opts.silent) {
    await logActivity('task', t.id, 'status_changed', `Status "${t.title}" diubah menjadi ${statusLabel(status)}`, `${statusLabel(prev)} → ${statusLabel(status)}`);
    if (status === 'Done') await logActivity('task', t.id, 'completed', `Tugas "${t.title}" selesai`);
    await loadAll();
    renderAll();
  }
}

async function promoteInboxTask(id) {
  const t = getTask(id);
  if (!t) return;
  openTaskModal(id);
  // suggest status
  setTimeout(() => {
    const statusEl = document.getElementById('taskStatus');
    if (statusEl && statusEl.value === 'Inbox') statusEl.value = 'To Do';
  }, 50);
}
/* ------------------------------------------------------------------ */
/* Follow-ups                                                         */
/* ------------------------------------------------------------------ */
function renderFollowups() {
  renderBadges();
  const container = document.getElementById('followupList');
  const today = todayISO();
  let list = [...state.followups];
  const q = (state.followupFilters.search || '').trim().toLowerCase();
  if (q) {
    list = list.filter((f) => [f.title, f.companyName, f.contactPerson, f.notes, f.status].filter(Boolean).join(' ').toLowerCase().includes(q));
  }
  const st = state.followupFilters.status;
  if (st === 'active') list = list.filter((f) => f.status !== 'Completed' && f.status !== 'Cancelled');
  else if (st && st !== 'all') list = list.filter((f) => f.status === st);
  if (state.followupFilters.type && state.followupFilters.type !== 'all') list = list.filter((f) => f.communicationType === state.followupFilters.type);

  // summary counts (always over all pending follow-ups)
  const pending = state.followups.filter((f) => f.status !== 'Completed' && f.status !== 'Cancelled');
  const isPending = (f) => f.status !== 'Completed' && f.status !== 'Cancelled';
  const dueToday = pending.filter((f) => f.nextFollowUpDate === today);
  const overdue = pending.filter((f) => f.nextFollowUpDate && isOverdue(f.nextFollowUpDate));
  const upcoming = pending.filter((f) => f.nextFollowUpDate && isWithinNextDays(f.nextFollowUpDate, 7) && !isOverdue(f.nextFollowUpDate));
  const waiting = pending.filter((f) => f.status === 'Waiting Response');
  const fuQuick = state.followupFilters.quick || 'all';
  if (fuQuick === 'today') list = list.filter((f) => isPending(f) && f.nextFollowUpDate === today);
  else if (fuQuick === 'overdue') list = list.filter((f) => isPending(f) && f.nextFollowUpDate && isOverdue(f.nextFollowUpDate));
  else if (fuQuick === 'upcoming') list = list.filter((f) => isPending(f) && f.nextFollowUpDate && isWithinNextDays(f.nextFollowUpDate, 7) && !isOverdue(f.nextFollowUpDate));
  else if (fuQuick === 'waiting') list = list.filter((f) => f.status === 'Waiting Response');
  updateQuickChips('followupQuickBar', 'followup-quick', st === 'active' ? fuQuick : '', {
    all: pending.length,
    today: dueToday.length,
    overdue: overdue.length,
    upcoming: upcoming.length,
    waiting: waiting.length,
  });

  list.sort((a, b) => {
    const ad = a.nextFollowUpDate || '9999-12-31';
    const bd = b.nextFollowUpDate || '9999-12-31';
    if (ad !== bd) return ad < bd ? -1 : 1;
    return (b.createdAt || '').localeCompare(a.createdAt || '');
  });

  const fuType = state.followupFilters.type || 'all';
  const hasFilter = !!(q || st !== 'active' || fuType !== 'all' || fuQuick !== 'all');
  if (!list.length) {
    container.innerHTML = `
      <div class="empty-state">
        <div class="empty-icon" aria-hidden="true"><svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M17 2v6l-5 4 5 4v6"/><path d="M7 22v-6l5-4-5-4V2"/></svg></div>
        <h3>${hasFilter ? 'Tidak ada follow-up yang cocok' : 'Belum ada follow-up'}</h3>
        <p>${hasFilter ? 'Coba sesuaikan filter atau pencarian.' : 'Catat percakapan dengan perusahaan dan mitra agar tidak terlupakan.'}</p>
        ${hasFilter ? '<button class="btn-secondary" id="btnResetFollowupFilters">Reset filter</button>' : '<button class="btn-primary" id="btnEmptyNewFollowup">Tambah follow-up</button>'}
      </div>`;
    const resetBtn = document.getElementById('btnResetFollowupFilters');
    if (resetBtn) resetBtn.addEventListener('click', resetFollowupFilters);
    const newBtn = document.getElementById('btnEmptyNewFollowup');
    if (newBtn) newBtn.addEventListener('click', () => openFollowupModal());
    return;
  }

  container.innerHTML = list.map((f) => {
    const overdueFlag = f.nextFollowUpDate && isOverdue(f.nextFollowUpDate) && f.status !== 'Completed' && f.status !== 'Cancelled';
    const commCount = state.communications.filter((c) => c.followupId === f.id).length;
    return `
      <div class="followup-item ${overdueFlag ? 'overdue' : ''}">
        <div>
          <div class="followup-title" data-open-followup="${f.id}">${escapeHTML(f.title || t('(Untitled follow-up)'))}</div>
          <div class="followup-meta">
            <span class="pill pill-slate">${escapeHTML(t(f.communicationType || 'Other'))}</span>
            ${statusPill(f.status)}
            ${commCount ? `<span>${commCount} catatan</span>` : ''}
          </div>
        </div>
        <div>
          <div class="followup-company">${escapeHTML(f.companyName || '-')}</div>
          <div class="followup-person">${escapeHTML(f.contactPerson || '')}</div>
        </div>
        <div>
          <span class="followup-date-label">${escapeHTML(t('Next follow-up'))}</span>
          <div class="followup-date ${overdueFlag ? 'overdue' : ''}">${f.nextFollowUpDate ? escapeHTML(fmtDate(f.nextFollowUpDate)) + (overdueFlag ? ` (${t('overdue')})` : '') : '-'}</div>
        </div>
        <div>
          <span class="followup-date-label">${escapeHTML(t('Last contact'))}</span>
          <div class="followup-date">${f.lastContactDate ? escapeHTML(fmtDate(f.lastContactDate)) : '-'}</div>
        </div>
        <div class="followup-actions">
          <button class="row-action-btn" data-contact-followup="${f.id}" title="${escapeAttr(t('Log contact now'))}">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07A19.5 19.5 0 0 1 4.15 12.81 19.79 19.79 0 0 1 1.11 4.14 2 2 0 0 1 3.09 2h3a2 2 0 0 1 2 1.72c.13 1 .37 1.98.72 2.92a2 2 0 0 1-.45 2.11L7.09 10a16 16 0 0 0 6.91 6.91l1.27-1.27a2 2 0 0 1 2.11-.45c.94.35 1.92.59 2.92.72A2 2 0 0 1 22 17.92Z"/></svg>
          </button>
          <button class="row-action-btn" data-edit-followup="${f.id}" title="${escapeAttr(t('Edit'))}">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 1 1 3 3L7 19l-4 1 1-4 12.5-12.5Z"/></svg>
          </button>
          <button class="row-action-btn danger" data-delete-followup="${f.id}" title="${escapeAttr(t('Delete'))}">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M3 6h18M8 6V4h8v2M7 6l1 14h8l1-14"/></svg>
          </button>
        </div>
      </div>`;
  }).join('');
}

function resetFollowupFilters() {
  state.followupFilters = { search: '', status: 'active', type: 'all', quick: 'all' };
  const s = document.getElementById('followupSearch');
  if (s) s.value = '';
  const st = document.getElementById('followupFilterStatus');
  if (st) st.value = 'active';
  const ty = document.getElementById('followupFilterType');
  if (ty) ty.value = 'all';
  renderFollowups();
}

function resetFollowupModal() {
  document.getElementById('followupId').value = '';
  document.getElementById('followupTitle').value = '';
  document.getElementById('followupCompany').value = '';
  document.getElementById('followupContact').value = '';
  document.getElementById('followupType').value = 'Email';
  document.getElementById('followupStatus').value = 'Waiting Response';
  document.getElementById('followupLastContact').value = '';
  document.getElementById('followupNextDate').value = '';
  document.getElementById('followupRelatedTask').value = '';
  document.getElementById('followupNotes').value = '';
  document.getElementById('commDate').value = todayISO();
  document.getElementById('commType').value = 'Email';
  document.getElementById('commNote').value = '';
  document.getElementById('commHistoryList').innerHTML = `<p class="form-hint">${escapeHTML(t('No communication recorded yet.'))}</p>`;
  document.getElementById('btnDeleteFollowup').style.display = 'none';
  document.getElementById('followupModalTitle').textContent = t('New follow-up');
}

function openFollowupModal(id = null) {
  refreshSelectOptions();
  resetFollowupModal();
  if (id) {
    const f = state.followups.find((x) => x.id === id);
    if (!f) { showToast('Follow-up tidak ditemukan.', 'error'); return; }
    document.getElementById('followupModalTitle').textContent = t('Edit follow-up');
    document.getElementById('followupId').value = f.id;
    document.getElementById('followupTitle').value = f.title || '';
    document.getElementById('followupCompany').value = f.companyName || '';
    document.getElementById('followupContact').value = f.contactPerson || '';
    document.getElementById('followupType').value = f.communicationType || 'Email';
    document.getElementById('followupStatus').value = f.status || 'Waiting Response';
    document.getElementById('followupLastContact').value = f.lastContactDate || '';
    document.getElementById('followupNextDate').value = f.nextFollowUpDate || '';
    document.getElementById('followupRelatedTask').value = f.relatedTaskId || '';
    document.getElementById('followupNotes').value = f.notes || '';
    document.getElementById('btnDeleteFollowup').style.display = '';
    renderCommHistory(f.id);
  }
  renderCustomFieldsForm('followups', (id ? (state.followups.find((x)=>x.id===id)?.customFields||{}) : {}));
  openModal('followupModal');
}

function renderCommHistory(followupId) {
  const list = state.communications.filter((c) => c.followupId === followupId).sort((a,b) => (b.date || b.createdAt || '').localeCompare(a.date || a.createdAt || ''));
  const el = document.getElementById('commHistoryList');
  if (!list.length) { el.innerHTML = `<p class="form-hint">${escapeHTML(t('No communication recorded yet.'))}</p>`; return; }
  el.innerHTML = list.map((c) => `
    <div class="comm-item">
      <div class="comm-item-header">
        <span class="pill pill-slate">${escapeHTML(t(c.communicationType || c.type || 'Other'))}</span>
        <span class="comm-date">${escapeHTML(c.date ? fmtDate(c.date) : (c.createdAt ? fmtDateTime(c.createdAt) : ''))}</span>
      </div>
      <div class="comm-note">${escapeHTML(c.note || '')}</div>
    </div>`).join('');
}

async function saveFollowup() {
  const id = document.getElementById('followupId').value.trim();
  const title = document.getElementById('followupTitle').value.trim();
  if (!title) { showToast('Judul follow-up wajib diisi.', 'error'); document.getElementById('followupTitle').focus(); return; }
  if (!validateCustomFields('followups')) return;
  const existing = id ? state.followups.find((f) => f.id === id) : null;
  const now = nowISO();
  const f = {
    id: id || uid(),
    title,
    companyName: document.getElementById('followupCompany').value.trim(),
    contactPerson: document.getElementById('followupContact').value.trim(),
    communicationType: document.getElementById('followupType').value,
    lastContactDate: document.getElementById('followupLastContact').value || '',
    nextFollowUpDate: document.getElementById('followupNextDate').value || '',
    status: document.getElementById('followupStatus').value,
    relatedTaskId: document.getElementById('followupRelatedTask').value || '',
    notes: document.getElementById('followupNotes').value.trim(),
    createdAt: existing ? existing.createdAt : now,
    updatedAt: now,
    customFields: normalizeCustomValues('followups', collectCustomFieldsForm('followups')),
  };
  await dbPut('followups', f);
  await logActivity('followup', f.id, existing ? 'updated' : 'created', existing ? `Tindak lanjut "${f.title}" diperbarui` : `Tindak lanjut "${f.title}" dibuat`);
  await loadAll();
  closeModal('followupModal');
  renderAll();
  showToast(existing ? 'Follow-up diperbarui.' : 'Follow-up dibuat.', 'success');
}

async function addCommLogFromModal() {
  const followupId = document.getElementById('followupId').value.trim();
  if (!followupId) { showToast('Simpan follow-up terlebih dahulu, lalu catat riwayat komunikasi.', 'warning'); return; }
  const note = document.getElementById('commNote').value.trim();
  const date = document.getElementById('commDate').value || todayISO();
  const type = document.getElementById('commType').value || 'Other';
  if (!note) { showToast('Tambahkan catatan singkat tentang komunikasi.', 'error'); return; }
  const comm = { id: uid(), followupId, date, communicationType: type, note, createdAt: nowISO() };
  await dbPut('communications', comm);
  // update follow-up last contact & optionally status
  const f = state.followups.find((x) => x.id === followupId);
  if (f) {
    f.lastContactDate = date;
    f.updatedAt = nowISO();
    await dbPut('followups', f);
  }
  await logActivity('followup', followupId, 'communication', `Komunikasi dicatat: "${f ? f.title : 'Tindak lanjut'}"`, note);
  await loadAll();
  renderCommHistory(followupId);
  document.getElementById('commNote').value = '';
  document.getElementById('followupLastContact').value = date;
  renderAll();
  showToast('Komunikasi dicatat.', 'success');
}

async function quickContactFollowup(id) {
  const f = state.followups.find((x) => x.id === id);
  if (!f) return;
  const res = await inputDialog({
    title: 'Catat komunikasi',
    label: 'Apa yang dibahas/dikirim?',
    hint: f.title || '',
    value: '',
    okText: 'Simpan',
    multiline: true,
    placeholder: 'Tulis ringkasan komunikasi...',
  });
  if (!res) return;
  const trimmed = res.value.trim();
  if (!trimmed) return;
  const comm = { id: uid(), followupId: id, date: todayISO(), communicationType: f.communicationType || 'Other', note: trimmed, createdAt: nowISO() };
  await dbPut('communications', comm);
  f.lastContactDate = todayISO();
  f.updatedAt = nowISO();
  await dbPut('followups', f);
  await logActivity('followup', id, 'communication', `Komunikasi dicatat untuk "${f.title}"`, trimmed);
  await loadAll();
  renderAll();
  showToast('Komunikasi dicatat.', 'success');
}

async function deleteFollowupById(id) {
  const f = state.followups.find((x) => x.id === id);
  if (!f) return;
  const ok = await confirmDialog({ title: 'Hapus follow-up', message: `Hapus "${f.title}" beserta riwayat komunikasinya?`, okText: 'Hapus', danger: true });
  if (!ok) return;
  await performFollowupDelete(f, null);
}

async function performFollowupDelete(f, closeModalId) {
  const snap = { followup: cloneData(f), comms: state.communications.filter((c) => c.followupId === f.id).map(cloneData) };
  if (snap.comms.length) await dbBulkDelete('communications', snap.comms.map((c) => c.id));
  await dbDelete('followups', f.id);
  await logActivity('followup', f.id, 'deleted', `Tindak lanjut "${f.title}" dihapus`);
  await loadAll();
  if (closeModalId) closeModal(closeModalId);
  renderAll();
  toastUndo('Follow-up dihapus.', async () => {
    await dbPut('followups', snap.followup);
    if (snap.comms.length) await dbBulkPut('communications', snap.comms);
  });
}

async function deleteFollowupFromModal() {
  const id = document.getElementById('followupId').value;
  if (!id) return;
  const f = state.followups.find((x) => x.id === id);
  if (!f) return;
  const ok = await confirmDialog({ title: 'Hapus follow-up', message: `Hapus "${f.title}" beserta riwayat komunikasinya?`, okText: 'Hapus', danger: true });
  if (!ok) return;
  await performFollowupDelete(f, 'followupModal');
}
/* ------------------------------------------------------------------ */
/* Project Track                                                      */
/* ------------------------------------------------------------------ */
function slugifyKey(text) {
  return String(text || '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
}

function normalizeWorkflowTemplateStep(step) {
  if (!step || typeof step !== 'object') return null;
  const label = String(step.label || '').trim();
  if (!label) return null;
  const stage = WORKFLOW_STAGES.includes(step.stage) ? step.stage : WORKFLOW_STAGES[0];
  const extraType = WORKFLOW_EXTRA_TYPES.includes(step.extraType) ? step.extraType : 'none';
  const onlyFor = Array.isArray(step.onlyFor) ? step.onlyFor.filter((t) => RECRUITMENT_TYPES.includes(t)) : [];
  return {
    id: String(step.id || `wf_${uid()}`),
    stage,
    group: String(step.group || '').trim(),
    key: String(step.key || slugifyKey(label) || `step_${uid()}`),
    label,
    extraType,
    onlyFor,
    hint: typeof step.hint === 'string' ? step.hint : '',
    hintAlt: typeof step.hintAlt === 'string' ? step.hintAlt : '',
    warning: typeof step.warning === 'string' ? step.warning : '',
  };
}

function normalizeProjectWorkflowStep(step) {
  if (!step || typeof step !== 'object') return null;
  const stage = WORKFLOW_STAGES.includes(step.stage) ? step.stage : WORKFLOW_STAGES[0];
  const extraType = WORKFLOW_EXTRA_TYPES.includes(step.extraType) ? step.extraType : 'none';
  const label = String(step.label || '').trim() || 'Langkah';
  const candidates = Array.isArray(step.candidates)
    ? step.candidates
      .filter((c) => c && c.id && String(c.name || '').trim())
      .map((c) => ({
        id: String(c.id),
        name: String(c.name).trim(),
        studentId: String(c.studentId || ''),
        addedAt: String(c.addedAt || ''),
      }))
    : [];
  return {
    id: String(step.id || `pt_${uid()}`),
    stage,
    group: String(step.group || '').trim(),
    key: String(step.key || slugifyKey(label) || `step_${uid()}`),
    label,
    extraType,
    onlyFor: Array.isArray(step.onlyFor) ? step.onlyFor.filter((t) => RECRUITMENT_TYPES.includes(t)) : [],
    hint: typeof step.hint === 'string' ? step.hint : '',
    hintAlt: typeof step.hintAlt === 'string' ? step.hintAlt : '',
    warning: typeof step.warning === 'string' ? step.warning : '',
    done: !!step.done,
    date: String(step.date || ''),
    value: String(step.value || ''),
    notes: String(step.notes || ''),
    deadline: String(step.deadline || ''),
    interviewDate: String(step.interviewDate || ''),
    interviewAt: String(step.interviewAt || ''),
    interviewTimezone: normalizeInterviewTimezone(step.interviewTimezone),
    candidates,
  };
}

function getProjectWorkflowTemplate() {
  const raw = state.settings && state.settings.projectWorkflowTemplate;
  const list = Array.isArray(raw) ? raw : DEFAULT_PROJECT_WORKFLOW_TEMPLATE;
  return list.map(normalizeWorkflowTemplateStep).filter(Boolean);
}

/* Project Track v2 migration: Paspor step, JPETS reorder, and new step fields. */
function migrateTemplateSteps(list) {
  const steps = list.map((s) => normalizeWorkflowTemplateStep(s)).filter(Boolean);
  const byKey = (k) => steps.find((s) => s.key === k);

  if (!byKey('paspor')) {
    const def = DEFAULT_PROJECT_WORKFLOW_TEMPLATE.find((s) => s.key === 'paspor');
    const paspor = def ? normalizeWorkflowTemplateStep(JSON.parse(JSON.stringify(def))) : null;
    if (paspor) {
      const anchor = byKey('ttd_kontrak') || byKey('surat_rekomendasi') || byKey('kontrak_turun');
      if (anchor) steps.splice(steps.indexOf(anchor) + 1, 0, paspor);
      else steps.push(paspor);
    }
  }

  const jpetsIdx = steps.findIndex((s) => s.key === 'jpets');
  if (jpetsIdx >= 0) {
    const [jpets] = steps.splice(jpetsIdx, 1);
    const pasporIdx = steps.findIndex((s) => s.key === 'paspor');
    if (pasporIdx >= 0) steps.splice(pasporIdx + 1, 0, jpets);
    else steps.push(jpets);
  }

  const setExtra = (key, extraType) => { const s = byKey(key); if (s) s.extraType = extraType; };
  setExtra('kirim_data_kandidat', 'deadline');
  setExtra('wawancara', 'wawancara');
  setExtra('pengumuman', 'kandidat');
  setExtra('kirim_dokumen_asli', 'kirim_dokumen_asli');
  const kirimAsliTpl = byKey('kirim_dokumen_asli');
  if (kirimAsliTpl && !kirimAsliTpl.hintAlt) kirimAsliTpl.hintAlt = 'Dokumen asli tidak perlu dikirim — pastikan sudah dikonfirmasi.';
  const paspor = byKey('paspor');
  if (paspor) paspor.group = 'Pengurusan Dokumen';
  const jpets = byKey('jpets');
  if (jpets) jpets.group = 'Pengurusan Dokumen';
  return steps;
}

function migrateProjectWorkflow(workflow, { addMissing = false } = {}) {
  let steps = (Array.isArray(workflow) ? workflow : []).map((s) => normalizeProjectWorkflowStep(s)).filter(Boolean);
  const template = getProjectWorkflowTemplate();
  const templateByKey = new Map(template.map((s) => [s.key, s]));

  for (const s of steps) {
    const t = templateByKey.get(s.key);
    if (!t) continue;
    if (['kirim_data_kandidat', 'wawancara', 'pengumuman', 'kirim_dokumen_asli'].includes(s.key)) s.extraType = t.extraType;
    if (s.key === 'jpets' || s.key === 'paspor') s.group = t.group;
    if (!s.hint && t.hint) s.hint = t.hint;
    if (s.key === 'kirim_dokumen_asli' && !s.hintAlt && t.hintAlt) s.hintAlt = t.hintAlt;
  }

  if (addMissing) {
    if (!steps.some((s) => s.key === 'paspor')) {
      const t = templateByKey.get('paspor') || DEFAULT_PROJECT_WORKFLOW_TEMPLATE.find((s) => s.key === 'paspor');
      if (t) {
        const paspor = normalizeProjectWorkflowStep({
          id: `pt_${uid()}`,
          stage: t.stage,
          group: t.group,
          key: t.key,
          label: t.label,
          extraType: t.extraType,
          onlyFor: t.onlyFor,
          hint: t.hint,
          hintAlt: t.hintAlt,
          warning: t.warning,
          done: false,
          date: '',
          value: '',
          notes: '',
        });
        const anchorIdx = steps.findIndex((s) => s.key === 'ttd_kontrak');
        if (anchorIdx >= 0) steps.splice(anchorIdx + 1, 0, paspor);
        else steps.push(paspor);
      }
    }
    const jpetsIdx = steps.findIndex((s) => s.key === 'jpets');
    const pasporIdx = steps.findIndex((s) => s.key === 'paspor');
    if (jpetsIdx >= 0 && pasporIdx >= 0 && jpetsIdx !== pasporIdx + 1) {
      const [jpets] = steps.splice(jpetsIdx, 1);
      const newPasporIdx = steps.findIndex((s) => s.key === 'paspor');
      steps.splice(newPasporIdx + 1, 0, jpets);
    }
  }

  return steps.map((s) => normalizeProjectWorkflowStep(s)).filter(Boolean);
}

async function migrateProjectTrackData() {
  const version = Number(state.settings.projectTrackVersion) || 1;
  if (version >= PROJECT_TRACK_VERSION) return false;

  const template = migrateTemplateSteps(getProjectWorkflowTemplate());
  state.settings.projectWorkflowTemplate = template;
  await dbPut('settings', { key: 'projectWorkflowTemplate', value: template });

  const activeStatuses = ['Planning', 'Active', 'On Hold'];
  for (const p of state.projects) {
    if (!Array.isArray(p.workflow) || !p.workflow.length) continue;
    const next = migrateProjectWorkflow(p.workflow, { addMissing: activeStatuses.includes(p.status) });
    if (JSON.stringify(next) !== JSON.stringify(p.workflow)) {
      p.workflow = next;
      await dbPut('projects', p);
    }
  }

  await dbPut('settings', { key: 'projectTrackVersion', value: PROJECT_TRACK_VERSION });
  return true;
}

function getRecruitmentType(p) {
  return p && RECRUITMENT_TYPES.includes(p.recruitmentType) ? p.recruitmentType : 'Magang';
}

function getProjectKumiai(p) {
  if (!p) return '';
  if (typeof p.kumiai === 'string') return p.kumiai.trim();
  if (p.kumiai === true) return 'Kumiai'; // legacy checkbox value from earlier version
  return '';
}

function normalizeKumiaiList(list) {
  const out = [];
  const seen = new Set();
  for (const raw of (Array.isArray(list) ? list : [])) {
    const name = String(raw || '').trim();
    if (!name) continue;
    const key = name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(name);
  }
  return out;
}

function getKumiaiOptions() {
  const fromProjects = state.projects.map((p) => getProjectKumiai(p));
  return normalizeKumiaiList([...(state.settings.kumiaiList || []), ...fromProjects])
    .sort((a, b) => a.localeCompare(b, 'id', { sensitivity: 'base' }));
}

async function rememberKumiaiName(name) {
  const clean = String(name || '').trim();
  if (!clean) return;
  const list = normalizeKumiaiList([...(state.settings.kumiaiList || []), clean]);
  state.settings.kumiaiList = list;
  await dbPut('settings', { key: 'kumiaiList', value: list });
}

const RECRUITMENT_TYPE_CLASS = {
  'Magang': 'pt-type-magang',
  'TG': 'pt-type-tg',
  'Ikusei Shuro': 'pt-type-ikusei',
};

function recruitmentTypeClass(type) {
  return RECRUITMENT_TYPE_CLASS[type] || 'pt-type-magang';
}

function normalizeRecruitmentTypeLabel(value) {
  const v = String(value || '').trim().toLowerCase();
  if (v === 'tg') return 'TG';
  if (v === 'ikusei shuro') return 'Ikusei Shuro';
  if (v === 'magang') return 'Magang';
  return '';
}

function recruitmentTypePill(p) {
  const type = getRecruitmentType(p);
  return `<span class="pill pt-type-pill ${recruitmentTypeClass(type)}">${escapeHTML(type)}</span>`;
}

function recruitmentTypeTagHTML(value) {
  const text = String(value || '').trim();
  if (!text) return '<span class="td-muted">—</span>';
  const key = normalizeRecruitmentTypeLabel(text);
  if (!key) return escapeHTML(text);
  return `<span class="pt-type-tag ${recruitmentTypeClass(key)}">${escapeHTML(text)}</span>`;
}

function recruitmentTypeBadgeHTML(value) {
  const text = String(value || '').trim();
  if (!text) return '<span class="td-muted">—</span>';
  const key = normalizeRecruitmentTypeLabel(text);
  if (!key) return escapeHTML(text);
  return `<span class="pill pt-type-pill ${recruitmentTypeClass(key)}">${escapeHTML(text)}</span>`;
}

function isStepApplicable(step, recruitmentType) {
  if (!step || !Array.isArray(step.onlyFor) || !step.onlyFor.length) return true;
  return step.onlyFor.includes(recruitmentType);
}

function getOnlyForLabel(onlyFor) {
  if (!Array.isArray(onlyFor) || !onlyFor.length) return '';
  if (onlyFor.length === 1 && onlyFor[0] === 'TG') return 'Khusus TG';
  if (onlyFor.includes('Magang') && onlyFor.includes('Ikusei Shuro') && !onlyFor.includes('TG')) return 'Non-TG';
  return onlyFor.join(' / ');
}

function onlyForToSelect(onlyFor) {
  if (!Array.isArray(onlyFor) || !onlyFor.length) return 'all';
  if (onlyFor.length === 1 && onlyFor[0] === 'TG') return 'tg';
  if (onlyFor.includes('Magang') && onlyFor.includes('Ikusei Shuro') && !onlyFor.includes('TG')) return 'non_tg';
  return 'all';
}

function selectToOnlyFor(value) {
  if (value === 'tg') return ['TG'];
  if (value === 'non_tg') return ['Magang', 'Ikusei Shuro'];
  return [];
}

function getStepById(project, stepId) {
  if (!project || !Array.isArray(project.workflow)) return null;
  return project.workflow.find((s) => s.id === stepId) || null;
}

function normalizeInterviewTimezone(zone) {
  return Object.prototype.hasOwnProperty.call(INTERVIEW_ZONE_OFFSETS, zone) ? zone : 'WIB';
}

function isValidISODateOnly(value) {
  const str = String(value || '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(str)) return false;
  const [y, m, d] = str.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

function isValidClockTime(value) {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(String(value || ''));
}

// WIB = UTC+7, WITA = UTC+8, JST = UTC+9 (all fixed offsets, no DST).
function composeInterviewAt(dateStr, timeStr, zone = 'WIB') {
  if (!isValidISODateOnly(dateStr) || !isValidClockTime(timeStr)) return '';
  const [y, m, d] = dateStr.split('-').map(Number);
  const [hh, mm] = timeStr.split(':').map(Number);
  const offset = INTERVIEW_ZONE_OFFSETS[normalizeInterviewTimezone(zone)];
  const dt = new Date(Date.UTC(y, m - 1, d, hh, mm) - offset * 60000);
  return Number.isNaN(dt.getTime()) ? '' : dt.toISOString();
}

function getInterviewZoneParts(interviewAt, zone = 'WIB') {
  const dt = new Date(interviewAt || '');
  if (Number.isNaN(dt.getTime())) return { date: '', time: '' };
  const shifted = new Date(dt.getTime() + INTERVIEW_ZONE_OFFSETS[normalizeInterviewTimezone(zone)] * 60000);
  const pad = (n) => String(n).padStart(2, '0');
  return {
    date: `${shifted.getUTCFullYear()}-${pad(shifted.getUTCMonth() + 1)}-${pad(shifted.getUTCDate())}`,
    time: `${pad(shifted.getUTCHours())}:${pad(shifted.getUTCMinutes())}`,
  };
}

function getInterviewSchedule(step) {
  const safeStep = step || {};
  const at = safeStep.interviewAt ? getInterviewZoneParts(safeStep.interviewAt, 'WIB') : null;
  const hasTime = !!(at && at.date);
  const date = isValidISODateOnly(safeStep.interviewDate) ? safeStep.interviewDate : (hasTime ? at.date : '');
  const zones = {};
  for (const tz of INTERVIEW_TIMEZONES) {
    zones[tz.code] = hasTime ? getInterviewZoneParts(safeStep.interviewAt, tz.code) : { date, time: '' };
  }
  return {
    date,
    hasTime,
    primaryZone: normalizeInterviewTimezone(safeStep.interviewTimezone),
    zones,
  };
}

function formatInterviewTimes(step) {
  const sched = getInterviewSchedule(step);
  if (!sched.hasTime || !sched.date) return '';
  return INTERVIEW_TIMEZONES.map((tz) => {
    const z = sched.zones[tz.code];
    if (!z.time) return '';
    const dayNote = z.date !== sched.date ? ` (${fmtDate(z.date)})` : '';
    return `${z.time} ${tz.code}${dayNote}`;
  }).filter(Boolean).join(' / ');
}

function formatInterviewSchedule(step) {
  const sched = getInterviewSchedule(step);
  if (!sched.date) return '';
  const dateLabel = fmtDate(sched.date);
  const times = formatInterviewTimes(step);
  return times ? `${dateLabel} · ${times}` : dateLabel;
}

function getInterviewDayOffsetNote(sched, zone) {
  if (!sched || !sched.hasTime || !sched.date) return '';
  const z = sched.zones[zone];
  if (!z || !z.date || z.date === sched.date) return '';
  return fmtDate(z.date);
}

function buildWorkflowForProject(project) {
  const template = getProjectWorkflowTemplate();
  const type = getRecruitmentType(project);
  const today = todayISO();
  const steps = template.map((t) => ({
    id: `pt_${uid()}`,
    stage: t.stage,
    group: t.group,
    key: t.key,
    label: t.label,
    extraType: t.extraType,
    onlyFor: [...t.onlyFor],
    hint: t.hint,
    hintAlt: t.hintAlt,
    warning: t.warning,
    done: false,
    date: '',
    value: '',
    notes: '',
    deadline: '',
    interviewDate: '',
    interviewAt: '',
    interviewTimezone: 'WIB',
    candidates: [],
  }));
  const toStep = steps.find((s) => s.key === 'to_turun');
  if (toStep && project.toDate) { toStep.done = true; toStep.date = project.toDate; }
  const jpets = steps.find((s) => s.extraType === 'jpets' || s.key === 'jpets');
  if (jpets) {
    if (type === 'TG') {
      jpets.value = 'Tidak perlu';
      jpets.done = true;
      jpets.date = today;
    } else {
      jpets.value = 'Perlu';
    }
  }
  const kirimAsli = steps.find((s) => s.key === 'kirim_dokumen_asli' || s.extraType === 'kirim_dokumen_asli');
  if (kirimAsli) {
    if (type === 'TG') {
      kirimAsli.extraType = 'kirim_dokumen_asli';
      kirimAsli.value = 'Perlu Kirim';
    } else {
      kirimAsli.extraType = 'none';
      kirimAsli.value = '';
    }
  }
  return steps;
}

function syncWorkflowBasicsForProject(p, existing) {
  if (!Array.isArray(p.workflow) || !p.workflow.length) return;
  const type = getRecruitmentType(p);
  const oldType = existing ? getRecruitmentType(existing) : type;
  const today = todayISO();
  const toStep = p.workflow.find((s) => s.key === 'to_turun');
  if (toStep) {
    if (p.toDate) {
      const wasAutoFromOldToDate = existing && existing.toDate && toStep.date === existing.toDate;
      if (!toStep.done || !toStep.date || wasAutoFromOldToDate) {
        toStep.done = true;
        toStep.date = p.toDate;
      }
    } else if (existing && existing.toDate && toStep.done && toStep.date === existing.toDate) {
      toStep.done = false;
      toStep.date = '';
    }
  }
  const kirimAsli = p.workflow.find((s) => s.key === 'kirim_dokumen_asli' || s.extraType === 'kirim_dokumen_asli');
  if (kirimAsli) {
    if (type === 'TG') {
      kirimAsli.extraType = 'kirim_dokumen_asli';
      if (!['Perlu Kirim', 'Tidak Perlu'].includes(kirimAsli.value)) kirimAsli.value = 'Perlu Kirim';
    } else {
      kirimAsli.extraType = 'none';
      if (oldType === 'TG' && kirimAsli.value === 'Tidak Perlu') {
        kirimAsli.done = false;
        kirimAsli.date = '';
      }
      kirimAsli.value = '';
    }
  }
  if (existing && oldType !== type) {
    const jpets = p.workflow.find((s) => s.extraType === 'jpets' || s.key === 'jpets');
    if (jpets) {
      if (type === 'TG') {
        jpets.value = 'Tidak perlu';
        if (!jpets.done) { jpets.done = true; jpets.date = jpets.date || today; }
      } else if (oldType === 'TG' && jpets.value === 'Tidak perlu') {
        jpets.value = 'Perlu';
        jpets.done = false;
        jpets.date = '';
      }
    }
  }
}

function getStaleDays(p) {
  if (!p || !p.updatedAt) return 0;
  const updatedDate = new Date(p.updatedAt);
  if (Number.isNaN(updatedDate.getTime())) return 0;
  return Math.max(0, diffDays(todayISO(), toISODate(updatedDate)));
}

function subtractMonthsISO(dateStr, months) {
  const d = parseDateInput(dateStr);
  if (!d) return '';
  const day = d.getDate();
  const target = new Date(d.getFullYear(), d.getMonth() - months, 1);
  const lastDay = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();
  target.setDate(Math.min(day, lastDay));
  return toISODate(target);
}

function getProjectDepartureDate(p) {
  if (p && p.departureDate) return p.departureDate;
  const wf = p && Array.isArray(p.workflow) ? p.workflow : [];
  const flight = wf.find((s) => s.key === 'penerbangan');
  if (flight && flight.date) return flight.date;
  const depDoc = wf.find((s) => s.key === 'dokumen_keberangkatan');
  if (depDoc && depDoc.date) return depDoc.date;
  return '';
}

function getSimWarning(project, step = null) {
  const wf = project && Array.isArray(project.workflow) ? project.workflow : [];
  const simStep = step || wf.find((s) => s.extraType === 'sim' || s.key === 'sim') || null;
  const value = simStep ? (simStep.value || '') : '';
  const needsSim = SIM_TYPES.includes(value);
  const done = !!(simStep && simStep.done);
  const active = project && project.status !== 'Completed' && project.status !== 'Cancelled';
  const departureDate = getProjectDepartureDate(project);
  const deadline = departureDate ? subtractMonthsISO(departureDate, 3) : '';
  let daysLeft = null;
  let level = 'nodate';
  if (deadline) {
    daysLeft = diffDays(deadline, todayISO());
    level = daysLeft < 0 ? 'overdue' : (daysLeft <= 30 ? 'soon' : 'ok');
  }
  return { show: needsSim && !done && active, needsSim, done, value, departureDate, deadline, daysLeft, level, step: simStep };
}

function getDeadlineInfo(dateStr) {
  const d = parseDateInput(dateStr);
  if (!d) return { has: false, level: 'none', daysLeft: null, label: '' };
  const daysLeft = diffDays(d, new Date());
  let level = 'ok';
  if (daysLeft < 0) level = 'overdue';
  else if (daysLeft <= 2) level = 'urgent';
  else if (daysLeft <= 7) level = 'soon';
  const label = daysLeft < 0
    ? `Terlambat ${Math.abs(daysLeft)} hari`
    : (daysLeft === 0 ? 'Hari ini' : `${daysLeft} hari lagi`);
  return { has: true, level, daysLeft, label };
}

/* Single source of truth for project workflow dates used by calendar, dashboard, and notifications. */
function getWorkflowDateItems() {
  const items = [];
  const add = (p, extraType, date, label, step) => {
    if (!date) return;
    items.push({
      type: 'workflow',
      extraType,
      date,
      projectId: p.id,
      projectName: p.name,
      stepId: step ? step.id : '',
      label,
      title: `${label}: ${p.name}`,
      meta: label,
    });
  };
  for (const p of state.projects) {
    if (!p || p.status === 'Completed' || p.status === 'Cancelled') continue;
    const type = getRecruitmentType(p);
    const wf = Array.isArray(p.workflow) ? p.workflow : [];
    if (p.dueDate) add(p, 'project_due', p.dueDate, 'Deadline project', null);
    for (const step of wf) {
      if (!isStepApplicable(step, type)) continue;
      if (step.extraType === 'deadline' && step.deadline && !step.done) {
        add(p, 'deadline', step.deadline, `Deadline kirim data (${step.label})`, step);
      } else if (step.extraType === 'wawancara' && step.interviewDate && !step.done) {
        add(p, 'wawancara', step.interviewDate, `Wawancara (${step.label})`, step);
      } else if (step.key === 'to_turun') {
        const d = step.date || p.toDate || '';
        if (d) add(p, 'to_turun', d, 'TO Turun', step);
      }
    }
    const dep = getProjectDepartureDate(p);
    if (dep) add(p, 'departure', dep, 'Keberangkatan', null);
    const sim = getSimWarning(p);
    if (sim.show && sim.deadline) add(p, 'sim', sim.deadline, 'Deadline SIM', sim.step || null);
  }
  return items;
}

function isWorkflowMilestone(it) {
  return !!it && (it.extraType === 'to_turun' || it.extraType === 'departure');
}

const WORKFLOW_DATE_LABELS = {
  project_due: 'Deadline project',
  deadline: 'Deadline kirim data',
  wawancara: 'Wawancara',
  to_turun: 'TO Turun',
  departure: 'Keberangkatan',
  sim: 'Deadline SIM',
};

function deadlineBadgeHTML(dateStr, { short = false } = {}) {
  const info = getDeadlineInfo(dateStr);
  if (!info.has) return '';
  const dateLabel = fmtDate(dateStr);
  const text = short ? info.label : `Deadline: ${dateLabel} · ${info.label}`;
  return `<span class="pt-deadline-badge ${info.level}" title="Deadline ${escapeAttr(dateLabel)}"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true" style="vertical-align:-2px;margin-right:4px"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>${escapeHTML(text)}</span>`;
}

function getStepSummaryExtra(project, step) {
  const val = step.value || '';
  switch (step.extraType) {
    case 'sim': return val ? `SIM: ${val}` : '';
    case 'surat_rekomendasi': return val ? `Surat Rek: ${val}` : '';
    case 'jpets': return val ? `JPETS: ${val}` : '';
    case 'kirim_dokumen_asli': return getRecruitmentType(project) === 'TG' && val ? `Dokumen asli: ${val}` : '';
    case 'perbaikan': return val ? `Perbaikan: ${val}` : '';
    case 'resi': return val ? `Resi: ${val}` : '';
    case 'kontrak': return project.departureDate ? `Berangkat: ${fmtDate(project.departureDate)}` : '';
    case 'deadline': return step.deadline ? `Deadline: ${fmtDate(step.deadline)}` : '';
    case 'wawancara': return step.interviewDate ? `Wawancara: ${formatInterviewSchedule(step)}` : '';
    case 'kandidat': {
      const n = (step.candidates || []).length;
      return n ? `${n} kandidat lulus` : '';
    }
    default: return '';
  }
}

function getCandidateStudent(candidate) {
  if (!candidate || !candidate.studentId) return null;
  return state.students.find((s) => s.id === candidate.studentId) || null;
}

function getCandidateStatus(candidate) {
  const student = getCandidateStudent(candidate);
  return student ? (student.status || 'Active') : 'Active';
}

function candidateStatusClass(status) {
  const map = { Active: 'pill-green', 'On Hold': 'pill-amber', Completed: 'pill-blue', Withdrawn: 'pill-gray', Cancelled: 'pill-red' };
  return map[status] || 'pill-gray';
}

function getStagePct(counts) {
  return counts && counts.total ? Math.round((counts.done / counts.total) * 100) : 0;
}

function getStagePctSummary(info) {
  if (!info || !info.hasWorkflow) return '';
  const short = { Rekrutmen: 'R', Dokumen: 'D', Penerbangan: 'P' };
  return WORKFLOW_STAGES.map((st) => {
    const counts = info.stageCounts[st] || { done: 0, total: 0 };
    return `${short[st] || st.slice(0, 1)} ${getStagePct(counts)}%`;
  }).join(' · ');
}

function getNextDeadlineStep(project) {
  const type = getRecruitmentType(project);
  const wf = project && Array.isArray(project.workflow) ? project.workflow : [];
  return wf.find((s) => isStepApplicable(s, type) && !s.done && s.extraType === 'deadline' && s.deadline) || null;
}

function deadlineCardChip(project) {
  const step = getNextDeadlineStep(project);
  if (!step) return '';
  const info = getDeadlineInfo(step.deadline);
  if (!info.has) return '';
  return `<span class="pt-deadline-chip ${info.level}" title="Deadline ${escapeAttr(fmtDate(step.deadline))}"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true" style="vertical-align:-2px;margin-right:4px"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>${escapeHTML(step.label)}: ${escapeHTML(info.label)}</span>`;
}

function findStudentByNameCompany(name, company) {
  const n = String(name || '').trim().toLowerCase();
  const c = String(company || '').trim().toLowerCase();
  return state.students.find((s) => String(s.name || '').trim().toLowerCase() === n && String(s.companyName || '').trim().toLowerCase() === c) || null;
}

async function addCandidateToStep(project, step, rawName) {
  const name = String(rawName || '').trim();
  if (!name) { showToast('Nama kandidat wajib diisi.', 'error'); return; }
  if ((step.candidates || []).some((c) => String(c.name || '').trim().toLowerCase() === name.toLowerCase())) {
    showToast('Kandidat sudah ada di daftar.', 'error');
    return;
  }
  const company = project.companyName || '';
  let student = findStudentByNameCompany(name, company);
  if (!student) {
    const now = nowISO();
    const stages = getStages();
    student = {
      id: uid(),
      name,
      internalCode: '',
      companyName: company,
      jobCategory: '',
      programType: getRecruitmentType(project),
      currentStage: stages[0] || '',
      status: 'Active',
      notes: `Kandidat lulus dari project: ${project.name}`,
      projectId: project.id,
      kumiai: project.kumiai || '',
      createdAt: now,
      updatedAt: now,
      customFields: {},
    };
    await dbPut('students', student);
    await logActivity('student', student.id, 'created', `Siswa "${name}" ditambahkan dari project "${project.name}"`);
  }
  const candidate = { id: `cand_${uid()}`, name, studentId: student.id, addedAt: nowISO() };
  step.candidates = [...(step.candidates || []), candidate];
  await persistProjectChange(project, { toast: true, message: `${name} ditambahkan ke Students.` });
  await loadAll();
  renderAll();
  if (state._openProjectId === project.id && document.getElementById('detailModal').classList.contains('show')) {
    renderProjectDetailBody(project.id, { preserveScroll: true });
  }
}

async function toggleCandidateStatus(project, step, candidate) {
  const student = getCandidateStudent(candidate);
  if (!student) { showToast('Data siswa kandidat tidak ditemukan.', 'error'); return; }
  const next = student.status === 'Cancelled' ? 'Active' : 'Cancelled';
  const prev = student.status || 'Active';
  student.status = next;
  student.updatedAt = nowISO();
  await dbPut('students', student);
  await logActivity('student', student.id, 'status_changed', `Status siswa "${student.name}": ${statusLabel(next)}`, `${statusLabel(prev)} → ${statusLabel(next)}`);
  await loadAll();
  renderAll();
  if (state._openProjectId === project.id && document.getElementById('detailModal').classList.contains('show')) {
    renderProjectDetailBody(project.id, { preserveScroll: true });
  }
  showToast(`Status kandidat: ${next}.`, 'success');
}

function snapshotStudentDeletion(studentId) {
  const student = getStudent(studentId);
  return {
    student: student ? JSON.parse(JSON.stringify(student)) : null,
    projects: state.projects
      .filter((p) => (p.workflow || []).some((st) => (st.candidates || []).some((c) => c.studentId === studentId)))
      .map((p) => JSON.parse(JSON.stringify(p))),
    tasks: state.tasks.filter((t) => t.studentId === studentId).map((t) => ({ ...t })),
    documents: state.documents.filter((d) => d.studentId === studentId).map((d) => ({ ...d })),
  };
}

async function restoreStudentDeletion(snap) {
  if (!snap) return;
  if (snap.student) await dbPut('students', snap.student);
  for (const t of snap.tasks || []) await dbPut('tasks', t);
  for (const d of snap.documents || []) await dbPut('documents', d);
  for (const p of snap.projects || []) await dbPut('projects', p);
  await loadAll();
  renderAll();
  if (state._openProjectId && document.getElementById('detailModal').classList.contains('show')) {
    renderProjectDetailBody(state._openProjectId, { preserveScroll: true });
  }
  showToast('Penghapusan dibatalkan.', 'success');
}

async function removeCandidateFromStep(project, step, candidate) {
  const student = getCandidateStudent(candidate);
  const ok = await confirmDialog({
    title: 'Hapus kandidat?',
    message: `Hapus "${candidate.name}" dari daftar kandidat lulus?${student ? ' Data siswa juga akan dihapus dan tautan task/dokumennya dilepas.' : ''}`,
    okText: 'Hapus',
    danger: true,
  });
  if (!ok) return;
  const snap = {
    student: student ? JSON.parse(JSON.stringify(student)) : null,
    projects: state.projects
      .filter((p) => (p.workflow || []).some((st) => (st.candidates || []).some((c) => c.id === candidate.id || (student && c.studentId === student.id))))
      .map((p) => JSON.parse(JSON.stringify(p))),
    tasks: student ? state.tasks.filter((t) => t.studentId === student.id).map((t) => ({ ...t })) : [],
    documents: student ? state.documents.filter((d) => d.studentId === student.id).map((d) => ({ ...d })) : [],
  };
  if (student) {
    await removeStudentReferences(student.id);
    await dbDelete('students', student.id);
    await logActivity('student', student.id, 'deleted', `Siswa "${student.name}" dihapus (dari daftar kandidat project)`);
  }
  step.candidates = (step.candidates || []).filter((c) => c.id !== candidate.id);
  project.updatedAt = nowISO();
  await dbPut('projects', project);
  await loadAll();
  renderAll();
  if (state._openProjectId === project.id && document.getElementById('detailModal').classList.contains('show')) {
    renderProjectDetailBody(project.id, { preserveScroll: true });
  }
  showToast('Kandidat dihapus.', 'success', {
    action: { label: 'Urungkan', onClick: () => restoreStudentDeletion(snap) },
  });
}

function getStepHint(step, project) {
  const fallback = `Langkah "${step && step.label ? step.label : 'ini'}" belum selesai, segera proses.`;
  if (!step) return fallback;
  if (step.extraType === 'deadline') {
    const base = step.hint || fallback;
    if (!step.deadline) return base;
    const d = getDeadlineInfo(step.deadline);
    if (d.level === 'overdue') return `Deadline kirim data kandidat sudah lewat ${Math.abs(d.daysLeft)} hari (batas ${fmtDate(step.deadline)}). Segera kirim.`;
    if (d.level === 'urgent' || d.level === 'soon') {
      const when = d.daysLeft === 0 ? 'hari ini' : `tinggal ${d.daysLeft} hari`;
      return `Deadline kirim data kandidat ${when} (batas ${fmtDate(step.deadline)}). Segera kirim.`;
    }
    return `${base} Deadline: ${fmtDate(step.deadline)} (${d.label}).`;
  }
  if (step.extraType === 'wawancara') {
    const base = step.hint || fallback;
    if (!step.interviewDate) return base;
    const schedule = formatInterviewSchedule(step);
    const d = getDeadlineInfo(step.interviewDate);
    if (d.level === 'overdue') return `Jadwal wawancara sudah lewat (${schedule}). Cek hasil wawancara.`;
    if (d.daysLeft === 0) return `Wawancara dijadwalkan hari ini (${schedule}).`;
    return `${base} Jadwal wawancara: ${schedule} (${d.label}).`;
  }
  if (step.extraType === 'kandidat') {
    const n = (step.candidates || []).length;
    const base = step.hint || fallback;
    return n ? `${base} ${n} kandidat lulus sudah dicatat.` : base;
  }
  if (step.extraType === 'sim') {
    const value = step.value || '';
    if (SIM_TYPES.includes(value)) {
      const w = getSimWarning(project, step);
      let text = step.warning || DEFAULT_SIM_WARNING;
      if (w.departureDate && w.deadline) {
        if (w.daysLeft < 0) text += ` Deadline sudah lewat ${Math.abs(w.daysLeft)} hari (batas akhir ${fmtDate(w.deadline)}).`;
        else if (w.daysLeft <= 30) text += ` Deadline tinggal ${w.daysLeft} hari (batas akhir ${fmtDate(w.deadline)}).`;
        else text += ` Batas akhir: ${fmtDate(w.deadline)}.`;
      }
      return text;
    }
    if (value === 'Tidak perlu') return step.hintAlt || 'SIM tidak perlu dibuat — konfirmasi lalu centang selesai.';
    return step.hint || 'Belum dicek apakah kandidat perlu SIM dan jenisnya.';
  }
  if (step.extraType === 'surat_rekomendasi' && step.value === 'Proses') return step.hintAlt || step.hint || fallback;
  if (step.extraType === 'perbaikan' && step.value === 'Ada') return step.hintAlt || step.hint || fallback;
  if (step.extraType === 'jpets' && step.value === 'Tidak perlu') return step.hintAlt || step.hint || fallback;
  if (step.extraType === 'kirim_dokumen_asli' && getRecruitmentType(project) === 'TG' && step.value === 'Tidak Perlu') return step.hintAlt || step.hint || fallback;
  return step.hint || fallback;
}

function getProjectWorkflowInfo(project) {
  const hasWorkflow = Array.isArray(project.workflow) && project.workflow.length > 0;
  const tasks = state.tasks.filter((t) => t.projectId === project.id && !t.archivedAt);
  const taskDone = tasks.filter((t) => t.status === 'Done').length;
  const staleDays = getStaleDays(project);
  if (!hasWorkflow) {
    const pct = tasks.length ? Math.round((taskDone / tasks.length) * 100) : 0;
    let statusText = 'Belum ada alur';
    if (project.status === 'Completed') statusText = 'Selesai';
    else if (project.status === 'Cancelled') statusText = 'Dibatalkan';
    let hint = 'Belum ada alur — terapkan template alur untuk mulai melacak langkah project.';
    if (project.status === 'Completed') hint = 'Project sudah selesai.';
    else if (project.status === 'Cancelled') hint = 'Project dibatalkan.';
    return { hasWorkflow: false, pct, done: taskDone, total: tasks.length, nextStep: null, statusText, hint, currentStage: null, stageCounts: {}, staleDays, applicable: [] };
  }
  const type = getRecruitmentType(project);
  const applicable = project.workflow.filter((s) => isStepApplicable(s, type));
  const total = applicable.length;
  const done = applicable.filter((s) => s.done).length;
  const pct = total ? Math.round((done / total) * 100) : 0;
  const nextStep = applicable.find((s) => !s.done) || null;
  let statusText;
  if (project.status === 'Completed') statusText = 'Selesai';
  else if (project.status === 'Cancelled') statusText = 'Dibatalkan';
  else if (nextStep) statusText = `Menunggu ${nextStep.label}`;
  else statusText = 'Selesai';
  let hint;
  if (project.status === 'Completed') hint = 'Project sudah selesai.';
  else if (project.status === 'Cancelled') hint = 'Project dibatalkan.';
  else if (nextStep) hint = getStepHint(nextStep, project);
  else hint = 'Semua langkah selesai. Tandai project sebagai Completed.';
  const stageCounts = {};
  for (const stage of WORKFLOW_STAGES) stageCounts[stage] = { done: 0, total: 0 };
  for (const s of applicable) {
    if (!stageCounts[s.stage]) stageCounts[s.stage] = { done: 0, total: 0 };
    stageCounts[s.stage].total += 1;
    if (s.done) stageCounts[s.stage].done += 1;
  }
  const currentStage = (project.status === 'Completed' || !nextStep) ? 'Selesai' : nextStep.stage;
  return { hasWorkflow: true, pct, done, total, nextStep, statusText, hint, currentStage, stageCounts, staleDays, applicable };
}

const PROJECT_DUE_KIND_ORDER = { project_due: 0, deadline: 1, interview: 2, sim: 3, departure: 4 };

function isProjectOpen(project) {
  return !!project && project.status !== 'Completed' && project.status !== 'Cancelled';
}

/* Single source of truth for the Project Track urgency queue.
   Dates mirror the calendar/dashboard helpers: project target, workflow deadline,
   interview, SIM deadline, and departure date. */
function getProjectAttentionData(project, info = getProjectWorkflowInfo(project)) {
  const open = isProjectOpen(project);
  const staleDays = info && Number.isFinite(info.staleDays) ? info.staleDays : 0;
  const stale = open && staleDays > 7;
  let nextDue = null;
  if (open) {
    const candidates = [];
    const addCandidate = (date, kind, label) => {
      const deadline = getDeadlineInfo(date);
      const parsed = parseDateInput(date);
      if (!deadline.has || !parsed) return;
      candidates.push({
        date: toISODate(parsed),
        kind,
        label,
        daysLeft: deadline.daysLeft,
        level: deadline.level,
        info: deadline,
      });
    };
    if (project.dueDate) addCandidate(project.dueDate, 'project_due', 'Target selesai');
    const type = getRecruitmentType(project);
    const wf = Array.isArray(project.workflow) ? project.workflow : [];
    for (const step of wf) {
      if (!step || step.done || !isStepApplicable(step, type)) continue;
      if (step.extraType === 'deadline' && step.deadline) addCandidate(step.deadline, 'deadline', step.label || 'Deadline');
      else if (step.extraType === 'wawancara' && step.interviewDate) addCandidate(step.interviewDate, 'interview', step.label || 'Wawancara');
    }
    const sim = getSimWarning(project);
    if (sim.show && sim.deadline) addCandidate(sim.deadline, 'sim', 'Deadline SIM');
    const dep = getProjectDepartureDate(project);
    if (dep) addCandidate(dep, 'departure', 'Keberangkatan');
    candidates.sort((a, b) => {
      const cmp = a.date.localeCompare(b.date);
      if (cmp !== 0) return cmp;
      return (PROJECT_DUE_KIND_ORDER[a.kind] || 0) - (PROJECT_DUE_KIND_ORDER[b.kind] || 0);
    });
    nextDue = candidates[0] || null;
  }
  const overdue = !!(nextDue && nextDue.daysLeft < 0);
  const soon = !!(nextDue && nextDue.daysLeft >= 0 && nextDue.daysLeft <= 7);
  const attention = open && (overdue || soon || stale);
  let rank = 5;
  if (open) {
    if (overdue) rank = 0;
    else if (soon && nextDue.daysLeft <= 2) rank = 1;
    else if (soon) rank = 2;
    else if (stale) rank = 3;
    else rank = 4;
  }
  const level = overdue ? 'overdue' : (soon ? 'soon' : (stale ? 'stale' : 'normal'));
  return { open, staleDays, stale, nextDue, overdue, soon, attention, rank, level };
}

function projectMatchesQuickFilter(attention, quick) {
  if (!quick || quick === 'all') return true;
  if (quick === 'attention') return !!attention.attention;
  if (quick === 'overdue') return !!attention.overdue;
  if (quick === 'soon') return !!attention.soon;
  if (quick === 'stale') return !!attention.stale;
  return true;
}

function formatProjectUpdateAge(days) {
  if (!days) return 'Hari ini';
  if (days === 1) return '1 hari lalu';
  return `${days} hari lalu`;
}

function getProjectActionItems() {
  const items = [];
  for (const p of state.projects) {
    if (p.status === 'Completed' || p.status === 'Cancelled') continue;
    const info = getProjectWorkflowInfo(p);
    items.push({
      project: p,
      info,
      priority: priorityRank(p.priority),
      toDate: p.toDate || '9999-12-31',
      updatedAt: p.updatedAt || p.createdAt || '',
    });
  }
  items.sort((a, b) => {
    if (b.priority !== a.priority) return b.priority - a.priority;
    const td = a.toDate.localeCompare(b.toDate);
    if (td !== 0) return td;
    return a.updatedAt.localeCompare(b.updatedAt);
  });
  return items;
}

function renderProjectActionList(containerId, { limit = 3 } = {}) {
  const el = document.getElementById(containerId);
  if (!el) return;
  const items = getProjectActionItems();
  const isDash = containerId === 'dashProjectActionsList';
  const countEl = document.getElementById(isDash ? 'dashProjectActionsCount' : 'projectActionCount');
  if (countEl) countEl.textContent = String(items.length);
  const footer = isDash ? document.getElementById('dashProjectActionsFooter') : null;
  const footerText = isDash ? document.getElementById('dashProjectActionsFooterText') : null;
  if (footer) footer.hidden = !items.length;
  if (footerText && items.length) {
    const remaining = Math.max(0, items.length - limit);
    const lang = currentLang();
    footerText.textContent = lang === 'id'
      ? (remaining ? `Lihat ${remaining} project lainnya di Project Track` : 'Buka Project Track')
      : (remaining ? `View ${remaining} more projects in Project Track` : 'Open Project Track');
  }
  if (!items.length) {
    el.innerHTML = '<div class="empty-state small"><p>Belum ada project aktif yang perlu dicek. Tambahkan project baru untuk mulai melacak alur.</p></div>';
    return;
  }
  const visible = items.slice(0, limit);
  const nextLabel = currentLang() === 'id' ? 'Langkah berikutnya:' : 'Next step:';
  el.innerHTML = `<div class="pt-action-list pt-action-list-compact">${visible.map(({ project: p, info }) => {
    const stale = info.staleDays > 7 ? `Belum update ${info.staleDays} hari` : '';
    const pct = Math.max(0, Math.min(100, info.pct));
    const deadlineChip = deadlineCardChip(p);
    return `
      <div class="pt-action-item" data-open-project="${p.id}" role="button" tabindex="0">
        <div class="pt-action-main">
          <div class="pt-action-title-row">
            <span class="pt-action-title">${escapeHTML(p.name)}</span>
            ${recruitmentTypePill(p)}
            ${deadlineChip}
            ${stale ? `<span class="pt-stale">${escapeHTML(stale)}</span>` : ''}
          </div>
          <div class="pt-action-hint"><strong>${nextLabel}</strong> ${escapeHTML(info.hint)}</div>
          <div class="pt-action-progress">
            <div class="progress-bar pt-action-bar"><div class="progress-bar-fill ${info.pct >= 100 && info.total > 0 ? 'green' : ''}" style="width:${pct}%"></div></div>
            <span class="pt-action-pct">${info.pct}%</span>
            <span class="pt-action-state">${escapeHTML(info.statusText)}</span>
          </div>
        </div>
        <span class="pt-action-arrow" aria-hidden="true">›</span>
      </div>`;
  }).join('')}</div>`;
}

function buildProjectTitle({ kumiai, companyName, toDate }) {
  const kumiaiName = String(kumiai || '').trim();
  let base = kumiaiName ? `[${kumiaiName}]` : '';
  const company = String(companyName || '').trim();
  if (company) base += (base ? ' ' : '') + company;
  const parts = [];
  if (base) parts.push(base);
  if (toDate) parts.push(formatDate(toDate, state.settings.dateFormat || 'DD MMM YYYY', currentLang()));
  return parts.join(' — ');
}

function updateProjectNamePreview() {
  if (state._projectNameTouched) return;
  const nameEl = document.getElementById('projectName');
  if (!nameEl) return;
  const kumiaiEl = document.getElementById('projectKumiai');
  const companyEl = document.getElementById('projectCompanyName');
  const toDateEl = document.getElementById('projectToDate');
  nameEl.value = buildProjectTitle({
    kumiai: kumiaiEl ? kumiaiEl.value : '',
    companyName: companyEl ? companyEl.value : '',
    toDate: toDateEl ? toDateEl.value : '',
  });
}

/* Combobox: text input + searchable select of previously used values (e.g. Kumiai). */
const comboControllers = {};

function setupComboInput({ inputId, menuId, toggleId, getOptions, createLabel = 'Buat baru', emptyText = 'Belum ada pilihan tersimpan.' }) {
  const input = document.getElementById(inputId);
  const menu = document.getElementById(menuId);
  const toggle = document.getElementById(toggleId);
  if (!input || !menu) return null;
  const wrap = input.closest('.combo-wrap') || menu.parentElement;
  let activeIndex = -1;
  let items = [];
  let isOpen = false;

  const normalize = (s) => String(s || '').trim();
  const filter = (query) => {
    const q = normalize(query).toLowerCase();
    const opts = normalizeKumiaiList(getOptions ? getOptions() : []);
    return opts
      .filter((o) => !q || o.toLowerCase().includes(q))
      .sort((a, b) => a.localeCompare(b, 'id', { sensitivity: 'base' }));
  };
  const updateActive = () => {
    menu.querySelectorAll('.combo-option').forEach((el) => {
      const idx = Number(el.getAttribute('data-combo-index'));
      const active = idx === activeIndex;
      el.classList.toggle('active', active);
      el.setAttribute('aria-selected', active ? 'true' : 'false');
    });
    const activeEl = menu.querySelector('.combo-option.active');
    if (activeEl && activeEl.scrollIntoView) activeEl.scrollIntoView({ block: 'nearest' });
  };
  const close = () => {
    if (!isOpen) return;
    isOpen = false;
    menu.hidden = true;
    input.setAttribute('aria-expanded', 'false');
    activeIndex = -1;
  };
  const render = () => {
    const query = normalize(input.value);
    items = filter(query);
    const exact = items.some((o) => o.toLowerCase() === query.toLowerCase());
    const showCreate = !!query && !exact;
    let html = '';
    if (items.length) {
      html += items.map((o, i) => `<button type="button" class="combo-option ${i === activeIndex ? 'active' : ''}" data-combo-index="${i}" role="option" aria-selected="${i === activeIndex}">${escapeHTML(o)}</button>`).join('');
    }
    if (showCreate) {
      html += `<button type="button" class="combo-option combo-create" data-combo-create="1" role="option" aria-selected="false"><span>＋ ${escapeHTML(createLabel)}:</span> <strong>${escapeHTML(query)}</strong></button>`;
    }
    if (!html) html = `<div class="combo-empty">${escapeHTML(emptyText)}</div>`;
    menu.innerHTML = html;
    menu.hidden = false;
    isOpen = true;
    input.setAttribute('aria-expanded', 'true');
  };
  const open = () => render();
  const choose = (value) => {
    input.value = value;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    close();
    input.focus();
  };
  input.addEventListener('focus', open);
  input.addEventListener('click', open);
  input.addEventListener('input', () => { activeIndex = -1; render(); });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (!isOpen) render();
      if (items.length) { activeIndex = (activeIndex + 1) % items.length; updateActive(); }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (!isOpen) render();
      if (items.length) { activeIndex = (activeIndex - 1 + items.length) % items.length; updateActive(); }
    } else if (e.key === 'Enter') {
      if (isOpen) {
        e.preventDefault();
        if (activeIndex >= 0 && items[activeIndex]) choose(items[activeIndex]);
        else close();
      }
    } else if (e.key === 'Escape') {
      if (isOpen) { e.preventDefault(); e.stopPropagation(); close(); }
    } else if (e.key === 'Tab') {
      close();
    }
  });
  toggle?.addEventListener('click', () => {
    if (isOpen) close();
    else { input.focus(); render(); }
  });
  menu.addEventListener('mousedown', (e) => e.preventDefault());
  menu.addEventListener('click', (e) => {
    const opt = e.target.closest('[data-combo-index]');
    if (opt) { choose(items[Number(opt.getAttribute('data-combo-index'))]); return; }
    const create = e.target.closest('[data-combo-create]');
    if (create) {
      input.value = normalize(input.value);
      input.dispatchEvent(new Event('input', { bubbles: true }));
      close();
      input.focus();
    }
  });
  document.addEventListener('click', (e) => {
    if (isOpen && wrap && !wrap.contains(e.target)) close();
  });
  const controller = { close, refresh: () => { if (isOpen) render(); } };
  comboControllers[inputId] = controller;
  return controller;
}

function simWarningHTML(project, step) {
  const w = getSimWarning(project, step);
  if (!w.show) return '';
  const rule = step.warning || DEFAULT_SIM_WARNING;
  let detail = '';
  if (w.departureDate && w.deadline) {
    const dep = fmtDate(w.departureDate);
    const dl = fmtDate(w.deadline);
    if (w.level === 'overdue') detail = `Deadline SIM sudah lewat ${Math.abs(w.daysLeft)} hari. Batas akhir: <strong>${escapeHTML(dl)}</strong> (3 bulan sebelum keberangkatan ${escapeHTML(dep)}).`;
    else if (w.level === 'soon') detail = `Deadline SIM tinggal <strong>${w.daysLeft} hari</strong>. Batas akhir: <strong>${escapeHTML(dl)}</strong> (3 bulan sebelum keberangkatan ${escapeHTML(dep)}).`;
    else detail = `Batas akhir pembuatan SIM: <strong>${escapeHTML(dl)}</strong> (3 bulan sebelum keberangkatan ${escapeHTML(dep)}).`;
  } else {
    detail = 'Isi rencana keberangkatan di langkah Kontrak Turun atau Edit project untuk menghitung deadline.';
  }
  return `<div class="pt-sim-warning ${w.level}"><span class="pt-sim-warning-icon" aria-hidden="true"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 3 2 21h20L12 3Z"/><path d="M12 10v4M12 17.5v.5"/></svg></span><div><div class="pt-sim-warning-rule">${escapeHTML(rule)}</div><div class="pt-sim-warning-detail">${detail}</div></div></div>`;
}

function renderCandidatesBlock(p, step) {
  const list = Array.isArray(step.candidates) ? step.candidates : [];
  return `<div class="pt-candidates-wrap">
    <div class="pt-candidates-head"><span>Kandidat lulus</span><span class="pt-candidates-count">${list.length}</span></div>
    ${list.length ? `<div class="pt-candidate-list">${list.map((c) => {
      const status = getCandidateStatus(c);
      const student = getCandidateStudent(c);
      const displayName = student && student.name ? student.name : c.name;
      return `<div class="pt-candidate-row">
        <button type="button" class="pt-candidate-name" ${c.studentId ? `data-open-student="${escapeAttr(c.studentId)}"` : 'disabled'} title="Buka data siswa">${escapeHTML(displayName)}</button>
        <button type="button" class="pill ${candidateStatusClass(status)} pt-candidate-status" data-pt-candidate-status="${escapeAttr(c.id)}" data-step-id="${escapeAttr(step.id)}" title="Klik untuk ubah status Active/Cancelled">${escapeHTML(status)}</button>
        <button type="button" class="icon-btn pt-candidate-remove" data-pt-candidate-remove="${escapeAttr(c.id)}" data-step-id="${escapeAttr(step.id)}" title="Hapus kandidat" aria-label="Hapus kandidat"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button>
      </div>`;
    }).join('')}</div>` : '<div class="pt-candidate-empty">Belum ada kandidat lulus.</div>'}
    <div class="pt-candidate-add">
      <input type="text" class="input pt-input" data-pt-candidate-input="${escapeAttr(step.id)}" placeholder="Nama kandidat lulus">
      <button type="button" class="btn-secondary btn-sm" data-pt-candidate-add="${escapeAttr(step.id)}">Tambah</button>
      <button type="button" class="btn-ghost btn-sm pt-candidate-bulk-btn" data-pt-candidate-bulk="${escapeAttr(step.id)}" title="Tambahkan banyak kandidat sekaligus">Tambah massal</button>
    </div>
  </div>`;
}

function renderProjectStepHTML(p, step, applicable, simWarn) {
  const badges = [];
  if (!applicable) badges.push(`<span class="pill pill-slate">Tidak perlu untuk ${escapeHTML(getRecruitmentType(p))}</span>`);
  if (step.onlyFor && step.onlyFor.length) {
    const onlyLabel = getOnlyForLabel(step.onlyFor);
    if (onlyLabel) badges.push(`<span class="pill ${onlyLabel === 'Khusus TG' ? 'pill-amber' : 'pill-gray'}">${escapeHTML(onlyLabel)}</span>`);
  }
  if (!applicable) {
    return `<div class="pt-step na" data-step-id="${escapeAttr(step.id)}">
      <span class="pt-check disabled" aria-hidden="true"></span>
      <div class="pt-step-main">
        <div class="pt-step-label-row"><span class="pt-step-label">${escapeHTML(step.label)}</span>${badges.join('')}</div>
      </div>
    </div>`;
  }

  // Completed steps collapse to one line until the user expands them.
  const isExpanded = state._projectExpandedSteps.has(step.id);
  if (step.done && !isExpanded) {
    const extraText = getStepSummaryExtra(p, step);
    const notesText = String(step.notes || '').trim();
    const summaryDate = step.extraType === 'wawancara' ? '' : step.date;
    return `<div class="pt-step done collapsed" data-step-id="${escapeAttr(step.id)}">
      <button class="pt-check checked" data-pt-toggle="${escapeAttr(step.id)}" aria-label="Tandai belum selesai" aria-pressed="true"><svg width="12" height="10" viewBox="0 0 12 10" fill="none" stroke="currentColor" stroke-width="2"><path d="m1 5 3 3 7-7"/></svg></button>
      <button type="button" class="pt-step-summary" data-pt-expand="${escapeAttr(step.id)}" aria-expanded="false" title="Klik untuk buka detail langkah">
        <span class="pt-step-label">${escapeHTML(step.label)}</span>
        ${badges.join('')}
        ${summaryDate ? `<span class="pt-step-summary-date">${escapeHTML(fmtDate(summaryDate))}</span>` : ''}
        ${extraText ? `<span class="pt-step-summary-extra">${escapeHTML(extraText)}</span>` : ''}
        ${notesText ? `<span class="pt-step-summary-notes" title="${escapeAttr(notesText)}">${escapeHTML(notesText)}</span>` : ''}
        <span class="pt-expand-icon" aria-hidden="true">▾</span>
      </button>
    </div>`;
  }

  const val = step.value || '';
  const hint = step.done ? '' : `<div class="pt-step-hint">${escapeHTML(getStepHint(step, p))}</div>`;
  let extra = '';
  let extraBadge = '';
  if (step.extraType === 'sim') {
    const opts = ['SIM A', 'SIM B', 'SIM C', 'SIM Internasional', 'Tidak perlu'];
    extra = `<div class="pt-field"><label>Jenis SIM</label><select class="input input-select pt-input" data-pt-value="${escapeAttr(step.id)}"><option value="">Belum dipilih</option>${opts.map((o) => `<option value="${o}" ${val === o ? 'selected' : ''}>${o}</option>`).join('')}</select></div>`;
  } else if (step.extraType === 'surat_rekomendasi') {
    const opts = ['Proses', 'Jadi'];
    extra = `<div class="pt-field"><label>Surat Rekomendasi</label><select class="input input-select pt-input" data-pt-value="${escapeAttr(step.id)}"><option value="">Belum ada</option>${opts.map((o) => `<option value="${o}" ${val === o ? 'selected' : ''}>${o}</option>`).join('')}</select></div>`;
  } else if (step.extraType === 'jpets') {
    const jp = val === 'Tidak perlu' ? 'Tidak perlu' : 'Perlu';
    extra = `<div class="pt-field"><label>JPETS</label><select class="input input-select pt-input" data-pt-value="${escapeAttr(step.id)}">${['Perlu', 'Tidak perlu'].map((o) => `<option value="${o}" ${jp === o ? 'selected' : ''}>${o}</option>`).join('')}</select></div>`;
  } else if (step.extraType === 'kirim_dokumen_asli' && getRecruitmentType(p) === 'TG') {
    const ka = val === 'Tidak Perlu' ? 'Tidak Perlu' : 'Perlu Kirim';
    extra = `<div class="pt-field"><label>Kirim Dokumen Asli (TG)</label><select class="input input-select pt-input" data-pt-value="${escapeAttr(step.id)}">${['Perlu Kirim', 'Tidak Perlu'].map((o) => `<option value="${o}" ${ka === o ? 'selected' : ''}>${o}</option>`).join('')}</select></div>`;
  } else if (step.extraType === 'perbaikan') {
    const opts = ['Ada', 'Tidak'];
    extra = `<div class="pt-field"><label>Perbaikan</label><select class="input input-select pt-input" data-pt-value="${escapeAttr(step.id)}"><option value="">Belum dicek</option>${opts.map((o) => `<option value="${o}" ${val === o ? 'selected' : ''}>${o}</option>`).join('')}</select></div>`;
  } else if (step.extraType === 'resi') {
    extra = `<div class="pt-field"><label>No. resi</label><input type="text" class="input pt-input" data-pt-value="${escapeAttr(step.id)}" value="${escapeAttr(val)}" placeholder="No. resi"></div>`;
  } else if (step.extraType === 'kontrak') {
    extra = `<div class="pt-field"><label>Rencana keberangkatan</label><input type="date" class="input pt-input" data-pt-departure="${escapeAttr(p.id)}" value="${escapeAttr(p.departureDate || '')}"></div>`;
  } else if (step.extraType === 'deadline') {
    extra = `<div class="pt-field"><label>Deadline kirim data</label><input type="date" class="input pt-input" data-pt-deadline="${escapeAttr(step.id)}" value="${escapeAttr(step.deadline || '')}"></div>`;
    if (step.deadline) extraBadge = deadlineBadgeHTML(step.deadline);
  } else if (step.extraType === 'wawancara') {
    const sched = getInterviewSchedule(step);
    const iDate = sched.date;
    const timeFields = INTERVIEW_TIMEZONES.map((tz) => {
      const z = sched.zones[tz.code] || { date: '', time: '' };
      const dayNote = getInterviewDayOffsetNote(sched, tz.code);
      return `<div class="pt-field pt-interview-time-field">
        <label>Jam ${tz.code}</label>
        <input type="time" class="input pt-input" data-pt-interview-time="${tz.code}" data-pt-interview-step="${escapeAttr(step.id)}" value="${escapeAttr(z.time || '')}" aria-label="Jam wawancara ${tz.code}" ${iDate ? '' : 'disabled'}>
        ${dayNote ? `<span class="pt-interview-day-offset">${escapeHTML(dayNote)}</span>` : ''}
      </div>`;
    }).join('');
    const interviewHint = iDate
      ? 'Cukup isi salah satu jam WIB/WITA/JST, zona lain menyesuaikan otomatis.'
      : 'Isi tanggal wawancara dulu, lalu cukup isi salah satu jam WIB/WITA/JST; zona lain menyesuaikan otomatis.';
    extra = `<div class="pt-interview-section">
      <div class="pt-interview-fields">
        <div class="pt-field"><label>Tanggal wawancara</label><input type="date" class="input pt-input" data-pt-interview="${escapeAttr(step.id)}" value="${escapeAttr(iDate)}" aria-label="Tanggal wawancara"></div>
        ${timeFields}
      </div>
      <div class="pt-interview-hint">${interviewHint}</div>
    </div>`;
    if (sched.date) {
      const d = getDeadlineInfo(sched.date);
      extraBadge = `<span class="pt-interview-badge ${d.level}" title="Jadwal wawancara">Wawancara: ${escapeHTML(formatInterviewSchedule(step))}</span>`;
    }
  }

  let tone = '';
  if (!step.done) {
    if (step.extraType === 'deadline' && step.deadline) {
      tone = `deadline-${getDeadlineInfo(step.deadline).level}`;
    } else if (step.extraType === 'wawancara' && step.interviewDate) {
      const d = getDeadlineInfo(step.interviewDate);
      if (d.level !== 'ok') tone = `deadline-${d.level}`;
    }
  }
  const warning = step.extraType === 'sim' ? simWarningHTML(p, step) : '';
  const candidates = step.extraType === 'kandidat' ? renderCandidatesBlock(p, step) : '';
  return `<div class="pt-step ${step.done ? 'done expanded' : ''} ${tone}" data-step-id="${escapeAttr(step.id)}">
    <button class="pt-check ${step.done ? 'checked' : ''}" data-pt-toggle="${escapeAttr(step.id)}" aria-label="${step.done ? 'Tandai belum selesai' : 'Tandai selesai'}" aria-pressed="${step.done ? 'true' : 'false'}">${step.done ? '<svg width="12" height="10" viewBox="0 0 12 10" fill="none" stroke="currentColor" stroke-width="2"><path d="m1 5 3 3 7-7"/></svg>' : ''}</button>
    <div class="pt-step-main">
      <div class="pt-step-label-row">
        <span class="pt-step-label">${escapeHTML(step.label)}</span>${badges.join('')}
        ${step.done ? `<button type="button" class="pt-step-collapse" data-pt-expand="${escapeAttr(step.id)}" aria-expanded="true" title="Ringkas langkah">▴ Ringkas</button>` : ''}
      </div>
      ${hint}
      ${extraBadge ? `<div class="pt-step-badges">${extraBadge}</div>` : ''}
      ${warning}
    </div>
    <div class="pt-step-controls">
      ${step.extraType === 'wawancara' ? '' : `<div class="pt-field"><label>Tanggal aktual</label><input type="date" class="input pt-input" data-pt-date="${escapeAttr(step.id)}" data-dt-quick="past" value="${escapeAttr(step.date || '')}"></div>`}
      ${extra}
    </div>
    ${candidates}
    <div class="pt-step-notes-row"><input type="text" class="input pt-input pt-notes-input" data-pt-notes="${escapeAttr(step.id)}" value="${escapeAttr(step.notes || '')}" placeholder="Catatan langkah ini..."></div>
  </div>`;
}

function renderProjectDetailBody(id, { preserveScroll = false } = {}) {
  const p = getProject(id);
  if (!p) return;
  const body = document.getElementById('detailModalBody');
  const prevScroll = preserveScroll ? body.scrollTop : 0;
  const info = getProjectWorkflowInfo(p);
  const tasks = state.tasks.filter((t) => t.projectId === id && !t.archivedAt).sort((a, b) => (a.dueDate || '9999-12-31').localeCompare(b.dueDate || '9999-12-31'));
  const docs = state.documents.filter((d) => d.projectId === id);
  const dep = getProjectDepartureDate(p);
  const stale = info.staleDays > 7 ? `Belum update ${info.staleDays} hari` : '';
  const pct = Math.max(0, Math.min(100, info.pct));
  const type = getRecruitmentType(p);
  const activeStage = state._projectDetailStage || 'all';
  let html = `
    <div class="pt-detail-banner">
      <div class="pt-detail-badges">
        ${recruitmentTypePill(p)}
        ${statusPill(p.status)}
        ${getProjectKumiai(p) ? `<span class="pill pill-slate" title="Kumiai">Kumiai: ${escapeHTML(getProjectKumiai(p))}</span>` : ''}
        <span class="pill pill-gray">Prioritas: ${escapeHTML(p.priority || 'Medium')}</span>
      </div>
      <div class="pt-detail-progress">
        <div class="pt-detail-progress-head"><strong>${info.pct}%</strong><span>${escapeHTML(info.statusText)}</span></div>
        <div class="progress-bar progress-bar-lg"><div class="progress-bar-fill ${info.pct >= 100 && info.total > 0 ? 'green' : ''}" style="width:${pct}%"></div></div>
        <div class="pt-detail-progress-sub">${info.hasWorkflow ? `${info.done}/${info.total} langkah berlaku selesai` : (info.total ? `${info.done}/${info.total} task selesai` : 'Belum ada alur / task')}</div>
        ${info.hasWorkflow ? `<div class="pt-stage-mini-bars">${WORKFLOW_STAGES.map((st) => {
          const counts = info.stageCounts[st] || { done: 0, total: 0 };
          const pctStage = getStagePct(counts);
          return `<div class="pt-mini-bar" title="${escapeAttr(st)}: ${counts.done}/${counts.total} langkah (${pctStage}%)"><span class="pt-mini-bar-label">${escapeHTML(st)}</span><div class="progress-bar pt-mini-bar-track"><div class="progress-bar-fill ${pctStage >= 100 && counts.total > 0 ? 'green' : ''}" style="width:${pctStage}%"></div></div><span class="pt-mini-bar-pct">${pctStage}%</span></div>`;
        }).join('')}</div>` : ''}
      </div>
      <div class="pt-next-box ${p.status === 'Completed' || p.status === 'Cancelled' ? 'muted' : ''}">
        <div class="pt-next-box-main">
          <div class="pt-next-label">Perlu dilakukan / dicek</div>
          <div class="pt-next-text">${escapeHTML(info.hint)}</div>
        </div>
        ${info.nextStep && p.status !== 'Completed' && p.status !== 'Cancelled' ? `<button type="button" class="btn-secondary btn-sm pt-next-jump" data-pt-jump-next="${escapeAttr(info.nextStep.id)}">Lompat ke langkah</button>` : ''}
      </div>
      <div class="pt-detail-meta">
        ${p.companyName ? `<span>Perusahaan: ${escapeHTML(p.companyName)}</span>` : ''}
        ${p.toDate ? `<span>TO: ${escapeHTML(fmtDate(p.toDate))}</span>` : ''}
        ${dep ? `<span>Rencana berangkat: ${escapeHTML(fmtDate(dep))}</span>` : ''}
        ${p.dueDate ? `<span>Target selesai: ${escapeHTML(fmtDate(p.dueDate))}</span>` : ''}
        ${stale ? `<span class="pt-stale">${escapeHTML(stale)}</span>` : ''}
      </div>
    </div>
    ${p.description ? `<div class="pt-desc">${escapeHTML(p.description)}</div>` : ''}
    ${renderCustomFieldsDetail('projects', p)}`;
  if (!info.hasWorkflow) {
    html += `
      <div class="pt-apply-box">
        <div>
          <strong>Project ini belum memiliki alur Project Track.</strong>
          <p>Terapkan template alur (${getProjectWorkflowTemplate().length} langkah) agar progress, status saat ini, dan langkah berikutnya bisa dilacak otomatis. Data task dan dokumen tetap aman.</p>
        </div>
        <button class="btn-primary" data-pt-apply-template="${p.id}">Terapkan template alur</button>
      </div>`;
  } else {
    const tab = (key, label, counts) => {
      const c = counts || { done: 0, total: 0 };
      const pctTab = getStagePct(c);
      return `<button class="pt-stage-tab ${activeStage === key ? 'active' : ''}" data-pt-stage-tab="${escapeAttr(key)}" role="tab" aria-selected="${activeStage === key}" title="${c.done}/${c.total} langkah selesai"><span>${escapeHTML(label)}</span><span class="pt-stage-pct">${pctTab}%</span></button>`;
    };
    html += `<div class="pt-toolbar-row">
      <div class="pt-stage-tabs" role="tablist">${tab('all', 'Semua', { done: info.done, total: info.total })}${WORKFLOW_STAGES.map((st) => tab(st, st, info.stageCounts[st] || { done: 0, total: 0 })).join('')}</div>
      <label class="pt-filter-toggle"><input type="checkbox" data-pt-only-open ${state._projectOnlyOpen ? 'checked' : ''}><span>Hanya belum selesai</span></label>
    </div>`;
    const stagesToRender = activeStage === 'all' ? WORKFLOW_STAGES : WORKFLOW_STAGES.filter((st) => st === activeStage);
    for (const stage of stagesToRender) {
      const stageSteps = p.workflow.filter((s) => s.stage === stage);
      if (!stageSteps.length) continue;
      const counts = info.stageCounts[stage] || { done: 0, total: 0 };
      html += `<section class="pt-stage-section" data-pt-stage="${escapeAttr(stage)}"><div class="pt-stage-head"><h3 class="pt-stage-title">${escapeHTML(stage)}</h3><span class="pt-stage-summary">${counts.done}/${counts.total} selesai · ${getStagePct(counts)}%</span></div>`;
      let lastGroup = '';
      const applicableSteps = stageSteps.filter((s) => isStepApplicable(s, type));
      const naSteps = stageSteps.filter((s) => !isStepApplicable(s, type));
      let renderedCount = 0;
      for (const step of applicableSteps) {
        if (state._projectOnlyOpen && step.done) continue;
        if (step.group && step.group !== lastGroup) html += `<div class="pt-group-title">${escapeHTML(step.group)}</div>`;
        lastGroup = step.group || '';
        html += renderProjectStepHTML(p, step, true, getSimWarning(p));
        renderedCount += 1;
      }
      if (naSteps.length) {
        html += `<details class="pt-na-fold"><summary>Tidak perlu untuk ${escapeHTML(type)} (${naSteps.length} langkah)</summary><div class="pt-na-list">${naSteps.map((step) => renderProjectStepHTML(p, step, false, null)).join('')}</div></details>`;
      }
      if (!renderedCount && !naSteps.length && state._projectOnlyOpen) {
        html += '<div class="empty-state small"><p>Semua langkah di tahap ini sudah selesai.</p></div>';
      }
      html += '</section>';
    }
    if (!stagesToRender.some((st) => p.workflow.some((s) => s.stage === st))) {
      html += '<div class="empty-state small"><p>Tidak ada langkah di tahap ini.</p></div>';
    }
  }
  html += `<details class="pt-more" ${!info.hasWorkflow ? 'open' : ''}>
    <summary>${escapeHTML(t('Tasks & documents'))} (${tasks.length} tugas, ${docs.length} dokumen)</summary>
    <div class="pt-more-body">
      <div class="detail-section-title">${escapeHTML(t('Tasks'))} (${tasks.length})</div>
      <div class="detail-list">
        ${tasks.length ? tasks.map((t) => `
          <div class="detail-list-item">
            <span class="detail-list-item-title" data-open-task="${t.id}" data-close-detail="1">${escapeHTML(t.title)}</span>
            <div style="display:flex;align-items:center;gap:8px;">${statusPill(t.status)}${t.dueDate ? `<span class="task-due-cell ${taskDueTone(t)}" style="font-size:0.74rem;">${escapeHTML(fmtDate(t.dueDate))}</span>` : ''}</div>
          </div>`).join('') : `<div class="detail-list-empty">${escapeHTML(t('No tasks linked to this project.'))}</div>`}
      </div>
      <div class="detail-section-title" style="margin-top:14px;">${escapeHTML(t('Documents'))} (${docs.length})</div>
      <div class="detail-list">
        ${docs.length ? docs.map((d) => `
          <div class="detail-list-item">
            <span class="detail-list-item-title" data-open-document="${d.id}" data-close-detail="1">${escapeHTML(d.documentName)}</span>
            ${statusPill(d.status)}
          </div>`).join('') : `<div class="detail-list-empty">${escapeHTML(t('No documents linked to this project.'))}</div>`}
      </div>
    </div>
  </details>`;
  body.innerHTML = html;
  body.scrollTop = prevScroll;
}

function getProjectSummary(project) {
  const p = project || getProject(state._openProjectId);
  if (!p) return null;
  const info = getProjectWorkflowInfo(p);
  const next = info.nextStep;
  const tasks = state.tasks.filter((t) => t.projectId === p.id && !t.archivedAt);
  const docs = state.documents.filter((d) => d.projectId === p.id);
  const candidates = [];
  for (const step of p.workflow || []) {
    for (const c of step.candidates || []) {
      if (!candidates.some((x) => x.name === c.name)) candidates.push(c);
    }
  }
  const title = `${p.kumiai ? `[${p.kumiai}] ` : ''}${p.name}${p.toDate ? ` — ${fmtDate(p.toDate)}` : ''}`;
  const lines = [];
  lines.push(`RINGKASAN PROJECT WORKTRACK`);
  lines.push(title);
  lines.push(`Status: ${statusLabel(p.status || 'Active')}`);
  lines.push(`Jenis rekrutmen: ${getRecruitmentType(p) || '-'}`);
  lines.push(`Perusahaan: ${p.companyName || '-'}`);
  lines.push(`Kumiai: ${p.kumiai || '-'}`);
  lines.push(`Tanggal turun TO: ${p.toDate ? fmtDate(p.toDate) : '-'}`);
  lines.push(`Deadline: ${p.dueDate ? fmtDate(p.dueDate) : '-'}`);
  if (p.departureDate) lines.push(`Keberangkatan: ${fmtDate(p.departureDate)}`);
  lines.push(`Progress: ${info.pct}% (${info.done}/${info.total} langkah)`);
  for (const stage of WORKFLOW_STAGES) {
    const st = (info.stageCounts && info.stageCounts[stage]) || null;
    if (st && st.total) lines.push(`- ${stage}: ${Math.round((st.done / st.total) * 100)}% (${st.done}/${st.total})`);
  }
  lines.push(`Langkah berikutnya: ${next ? next.label : (info.hasWorkflow ? 'Semua langkah selesai' : 'Belum ada alur')}`);
  if (candidates.length) {
    lines.push(`Kandidat lulus (${candidates.length}):`);
    for (const c of candidates) lines.push(`- ${c.name}${c.stageName ? ` (${c.stageName})` : ''}`);
  }
  if (tasks.length) {
    lines.push(`Tasks terkait (${tasks.length}):`);
    for (const t of tasks) lines.push(`- [${statusLabel(t.status)}] ${t.title}${t.dueDate ? ` (${fmtDate(t.dueDate)})` : ''}`);
  }
  if (docs.length) {
    lines.push(`Dokumen terkait (${docs.length}):`);
    for (const d of docs) lines.push(`- [${statusLabel(d.status)}] ${d.documentName}`);
  }
  const printedAt = `${fmtDate(todayISO())} ${new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })}`;
  lines.push(`Dicetak: ${printedAt}`);
  return { title, text: lines.join('\n'), lines, project: p };
}

async function copyProjectSummary(id) {
  const summary = getProjectSummary(getProject(id));
  if (!summary) return;
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(summary.text);
    } else {
      const ta = document.createElement('textarea');
      ta.value = summary.text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand('copy'); } catch {}
      ta.remove();
    }
    showToast('Ringkasan project disalin.', 'success');
  } catch (err) {
    console.error(err);
    const ta = document.createElement('textarea');
    ta.value = summary.text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch {}
    ta.remove();
    showToast(ok ? 'Ringkasan project disalin.' : 'Gagal menyalin ringkasan project.', ok ? 'success' : 'error');
  }
}

function printProjectSummary(id) {
  const summary = getProjectSummary(getProject(id));
  if (!summary) return;
  let container = document.getElementById('printSummary');
  if (!container) {
    container = document.createElement('div');
    container.id = 'printSummary';
    document.body.appendChild(container);
  }
  container.innerHTML = `
    <div class="print-summary">
      <h1>${escapeHTML(summary.title)}</h1>
      <pre>${escapeHTML(summary.text)}</pre>
    </div>`;
  document.body.classList.add('printing-summary');
  const cleanup = () => {
    document.body.classList.remove('printing-summary');
    window.removeEventListener('afterprint', cleanup);
  };
  window.addEventListener('afterprint', cleanup);
  try { window.print(); } finally { setTimeout(cleanup, 1500); }
}

function renderProjectDetailFooter(id) {
  document.getElementById('detailModalFooter').innerHTML = `
    <button class="btn-ghost danger-text" id="detailDeleteProject">${escapeHTML(t('Delete'))}</button>
    <div style="flex:1"></div>
    <button class="btn-ghost" id="detailCopySummary" title="${escapeAttr(t('Copy project summary as text'))}">
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h10"/></svg>
      <span>${escapeHTML(t('Copy summary'))}</span>
    </button>
    <button class="btn-ghost" id="detailPrintProject" title="${escapeAttr(t('Print project summary'))}">
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M6 9V3h12v6"/><rect x="3" y="9" width="18" height="8" rx="2"/><path d="M6 14h12v7H6z"/></svg>
      <span>${escapeHTML(t('Print'))}</span>
    </button>
    <button class="btn-ghost" data-close-modal="detailModal">${escapeHTML(t('Close'))}</button>
    <button class="btn-secondary" id="detailEditProject">${escapeHTML(t('Edit project'))}</button>
    <button class="btn-primary" id="detailAddTaskForProject">${escapeHTML(t('Add task'))}</button>`;
  document.getElementById('detailEditProject').onclick = () => { closeModal('detailModal'); openProjectModal(id); };
  document.getElementById('detailDeleteProject').onclick = async () => { closeModal('detailModal'); await deleteProjectById(id); };
  document.getElementById('detailAddTaskForProject').onclick = () => { closeModal('detailModal'); openTaskModal(); setTimeout(() => { const el = document.getElementById('taskProject'); if (el) el.value = id; }, 50); };
  document.getElementById('detailCopySummary').onclick = () => copyProjectSummary(id);
  document.getElementById('detailPrintProject').onclick = () => printProjectSummary(id);
}

async function persistProjectChange(project, { toast = true, message = 'Tersimpan otomatis.' } = {}) {
  project.updatedAt = nowISO();
  await dbPut('projects', project);
  renderDashboard();
  renderProjects();
  renderBadges();
  if (state._openProjectId === project.id && document.getElementById('detailModal').classList.contains('show')) {
    renderProjectDetailBody(project.id, { preserveScroll: true });
  }
  if (toast) showToast(message, 'success');
  renderWorkflowApplyPicker();
}

async function maybeConfirmProjectComplete(projectId) {
  const p = getProject(projectId);
  if (!p) return;
  if (p.status === 'Completed' || p.status === 'Cancelled') return;
  const ok = await confirmDialog({
    title: 'Tandai project selesai?',
    message: `Langkah Penerbangan sudah selesai. Tandai project "${p.name}" sebagai Completed?`,
    okText: 'Tandai Completed',
    danger: false,
  });
  if (!ok) return;
  const fresh = getProject(projectId);
  if (!fresh) return;
  fresh.status = 'Completed';
  fresh.completedAt = nowISO();
  await logActivity('project', fresh.id, 'completed', `Project "${fresh.name}" selesai`, 'Penerbangan selesai');
  await persistProjectChange(fresh, { toast: true, message: 'Project ditandai Completed.' });
}

async function applyWorkflowTemplateToProject(id) {
  const p = getProject(id);
  if (!p) return;
  const template = getProjectWorkflowTemplate();
  if (!template.length) {
    showToast('Template alur masih kosong. Tambahkan langkah di Settings → Project workflow.', 'error');
    return;
  }
  p.workflow = buildWorkflowForProject(p);
  p.updatedAt = nowISO();
  await dbPut('projects', p);
  await logActivity('project', p.id, 'updated', `Template alur diterapkan ke "${p.name}"`);
  await loadAll();
  renderDashboard();
  renderProjects();
  renderBadges();
  const fresh = getProject(id);
  const info = getProjectWorkflowInfo(fresh);
  const detailOpen = document.getElementById('detailModal')?.classList.contains('show');
  if (detailOpen) {
    state._openProjectId = id;
    state._projectDetailStage = info.nextStep ? info.nextStep.stage : 'all';
    renderProjectDetailBody(id);
    renderProjectDetailFooter(id);
    const body = document.getElementById('detailModalBody');
    if (body) body.scrollTop = 0;
  }
  renderWorkflowApplyPicker();
  showToast('Template alur diterapkan.', 'success');
}

async function onDetailModalClick(e) {
  const jump = e.target.closest('[data-pt-jump-next]');
  if (jump) {
    e.preventDefault();
    const pid = state._openProjectId;
    const p = getProject(pid);
    if (!p) return;
    const step = getStepById(p, jump.getAttribute('data-pt-jump-next'));
    if (!step) return;
    state._projectDetailStage = step.stage;
    state._projectOnlyOpen = false;
    if (step.done) state._projectExpandedSteps.add(step.id);
    state._projectExpandedSteps.add(step.id);
    renderProjectDetailBody(pid, { preserveScroll: true });
    requestAnimationFrame(() => {
      const el = document.querySelector(`#detailModalBody [data-step-id="${CSS.escape(step.id)}"]`);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        el.classList.add('pt-step-highlight');
        setTimeout(() => el.classList.remove('pt-step-highlight'), 1800);
      }
    });
    return;
  }
  const tab = e.target.closest('[data-pt-stage-tab]');
  if (tab) {
    const pid = state._openProjectId;
    if (!pid) return;
    state._projectDetailStage = tab.getAttribute('data-pt-stage-tab') || 'all';
    renderProjectDetailBody(pid);
    const body = document.getElementById('detailModalBody');
    if (body) body.scrollTop = 0;
    return;
  }
  const expand = e.target.closest('[data-pt-expand]');
  if (expand) {
    e.preventDefault();
    const stepId = expand.getAttribute('data-pt-expand');
    if (state._projectExpandedSteps.has(stepId)) state._projectExpandedSteps.delete(stepId);
    else state._projectExpandedSteps.add(stepId);
    const pid = state._openProjectId;
    if (pid) renderProjectDetailBody(pid, { preserveScroll: true });
    return;
  }
  const candOpen = e.target.closest('.pt-candidate-name[data-open-student]');
  if (candOpen) {
    e.preventDefault();
    openStudentDetail(candOpen.getAttribute('data-open-student'));
    return;
  }
  const candidateBulk = e.target.closest('[data-pt-candidate-bulk]');
  if (candidateBulk) {
    e.preventDefault();
    openCandidateBulkModal(state._openProjectId, candidateBulk.getAttribute('data-pt-candidate-bulk'));
    return;
  }
  const candAdd = e.target.closest('[data-pt-candidate-add]');
  if (candAdd) {
    e.preventDefault();
    const p = getProject(state._openProjectId);
    if (!p) return;
    const step = getStepById(p, candAdd.getAttribute('data-pt-candidate-add'));
    if (!step) return;
    const wrap = candAdd.closest('.pt-candidate-add');
    const input = wrap ? wrap.querySelector('[data-pt-candidate-input]') : null;
    await addCandidateToStep(p, step, input ? input.value : '');
    return;
  }
  const candStatus = e.target.closest('[data-pt-candidate-status]');
  if (candStatus) {
    e.preventDefault();
    const p = getProject(state._openProjectId);
    if (!p) return;
    const step = getStepById(p, candStatus.getAttribute('data-step-id'));
    const candidate = step && (step.candidates || []).find((c) => c.id === candStatus.getAttribute('data-pt-candidate-status'));
    if (step && candidate) await toggleCandidateStatus(p, step, candidate);
    return;
  }
  const candRemove = e.target.closest('[data-pt-candidate-remove]');
  if (candRemove) {
    e.preventDefault();
    const p = getProject(state._openProjectId);
    if (!p) return;
    const step = getStepById(p, candRemove.getAttribute('data-step-id'));
    const candidate = step && (step.candidates || []).find((c) => c.id === candRemove.getAttribute('data-pt-candidate-remove'));
    if (step && candidate) await removeCandidateFromStep(p, step, candidate);
    return;
  }
  const toggle = e.target.closest('[data-pt-toggle]');
  if (toggle) {
    e.preventDefault();
    const pid = state._openProjectId;
    const p = getProject(pid);
    if (!p) return;
    const step = getStepById(p, toggle.getAttribute('data-pt-toggle'));
    if (!step) return;
    const wasDone = !!step.done;
    step.done = !step.done;
    if (step.done && !step.date && step.extraType !== 'wawancara') step.date = todayISO();
    await persistProjectChange(p);
    if (!wasDone && step.done && step.key === 'penerbangan') await maybeConfirmProjectComplete(p.id);
    return;
  }
  const apply = e.target.closest('[data-pt-apply-template]');
  if (apply) {
    await applyWorkflowTemplateToProject(apply.getAttribute('data-pt-apply-template'));
    return;
  }
  const openTask = e.target.closest('[data-open-task]');
  if (openTask) {
    e.preventDefault();
    closeModal('detailModal');
    openTaskModal(openTask.getAttribute('data-open-task'));
    return;
  }
  const openDoc = e.target.closest('[data-open-document]');
  if (openDoc) {
    e.preventDefault();
    closeModal('detailModal');
    openDocumentModal(openDoc.getAttribute('data-open-document'));
    return;
  }
}

async function onDetailModalChange(e) {
  const onlyOpen = e.target.closest('[data-pt-only-open]');
  if (onlyOpen) {
    state._projectOnlyOpen = onlyOpen.checked;
    const pid = state._openProjectId;
    if (pid) renderProjectDetailBody(pid);
    return;
  }
  const dateEl = e.target.closest('[data-pt-date]');
  if (dateEl) {
    const p = getProject(state._openProjectId);
    if (!p) return;
    const step = getStepById(p, dateEl.getAttribute('data-pt-date'));
    if (!step) return;
    const wasDone = !!step.done;
    step.date = dateEl.value || '';
    if (step.date && !step.done) step.done = true;
    await persistProjectChange(p);
    if (!wasDone && step.done && step.key === 'penerbangan') await maybeConfirmProjectComplete(p.id);
    return;
  }
  const valueEl = e.target.closest('[data-pt-value]');
  if (valueEl) {
    const p = getProject(state._openProjectId);
    if (!p) return;
    const step = getStepById(p, valueEl.getAttribute('data-pt-value'));
    if (!step) return;
    const oldVal = step.value || '';
    const newVal = valueEl.value;
    step.value = newVal;
    if (step.extraType === 'jpets') {
      if (newVal === 'Tidak perlu') {
        if (!step.done) { step.done = true; step.date = step.date || todayISO(); }
      } else if (newVal === 'Perlu' && oldVal === 'Tidak perlu') {
        step.done = false;
        step.date = '';
      }
    } else if (step.extraType === 'kirim_dokumen_asli' && getRecruitmentType(p) === 'TG') {
      if (newVal === 'Tidak Perlu') {
        if (!step.done) { step.done = true; step.date = step.date || todayISO(); }
      } else if (newVal === 'Perlu Kirim' && oldVal === 'Tidak Perlu') {
        step.done = false;
        step.date = '';
      }
    } else if (step.extraType === 'sim') {
      if (oldVal === 'Tidak perlu' && newVal !== 'Tidak perlu') {
        step.done = false;
        step.date = '';
      }
    }
    await persistProjectChange(p);
    return;
  }
  const depEl = e.target.closest('[data-pt-departure]');
  if (depEl) {
    const p = getProject(state._openProjectId);
    if (!p) return;
    p.departureDate = depEl.value || '';
    await persistProjectChange(p);
    return;
  }
  const deadlineEl = e.target.closest('[data-pt-deadline]');
  if (deadlineEl) {
    const p = getProject(state._openProjectId);
    if (!p) return;
    const step = getStepById(p, deadlineEl.getAttribute('data-pt-deadline'));
    if (!step) return;
    step.deadline = deadlineEl.value || '';
    await persistProjectChange(p);
    return;
  }
  const interviewEl = e.target.closest('[data-pt-interview]');
  if (interviewEl) {
    const p = getProject(state._openProjectId);
    if (!p) return;
    const step = getStepById(p, interviewEl.getAttribute('data-pt-interview'));
    if (!step) return;
    const nextDate = interviewEl.value || '';
    step.interviewDate = isValidISODateOnly(nextDate) ? nextDate : '';
    if (!step.interviewDate) {
      step.interviewAt = '';
    } else if (step.interviewAt) {
      const zone = normalizeInterviewTimezone(step.interviewTimezone);
      const current = getInterviewZoneParts(step.interviewAt, zone);
      step.interviewAt = current.time ? composeInterviewAt(step.interviewDate, current.time, zone) : '';
    }
    await persistProjectChange(p);
    return;
  }
  const interviewTimeEl = e.target.closest('[data-pt-interview-time]');
  if (interviewTimeEl) {
    const p = getProject(state._openProjectId);
    if (!p) return;
    const step = getStepById(p, interviewTimeEl.getAttribute('data-pt-interview-step'));
    if (!step) return;
    const zone = normalizeInterviewTimezone(interviewTimeEl.getAttribute('data-pt-interview-time'));
    const time = interviewTimeEl.value || '';
    const date = isValidISODateOnly(step.interviewDate) ? step.interviewDate : '';
    if (!time || !date) {
      step.interviewAt = '';
    } else {
      step.interviewTimezone = zone;
      step.interviewAt = composeInterviewAt(date, time, zone);
    }
    await persistProjectChange(p);
    return;
  }
  const notesEl = e.target.closest('[data-pt-notes]');
  if (notesEl) {
    const p = getProject(state._openProjectId);
    if (!p) return;
    const step = getStepById(p, notesEl.getAttribute('data-pt-notes'));
    if (!step) return;
    step.notes = notesEl.value;
    await persistProjectChange(p);
  }
}

async function onDetailModalKeydown(e) {
  if (e.key !== 'Enter') return;
  const input = e.target.closest('[data-pt-candidate-input]');
  if (!input) return;
  e.preventDefault();
  const p = getProject(state._openProjectId);
  if (!p) return;
  const step = getStepById(p, input.getAttribute('data-pt-candidate-input'));
  if (!step) return;
  await addCandidateToStep(p, step, input.value);
}

const PROJECT_FILTER_PREFS_KEY = 'worktrack_project_filters_v1';

function saveProjectFilterPrefs() {
  try {
    localStorage.setItem(PROJECT_FILTER_PREFS_KEY, JSON.stringify({
      version: 2,
      search: state.projectFilters.search || '',
      status: state.projectFilters.status || 'active',
      recruitmentType: state.projectFilters.recruitmentType || 'all',
      stage: state.projectFilters.stage || 'all',
      sort: state.projectFilters.sort || 'urgent',
      quick: state.projectFilters.quick || 'all',
      view: state.projectFilters.view || 'list',
    }));
  } catch {}
}

function loadProjectFilterPrefs() {
  try {
    const raw = localStorage.getItem(PROJECT_FILTER_PREFS_KEY);
    if (!raw) return;
    const saved = JSON.parse(raw);
    if (!saved || typeof saved !== 'object') return;
    const allowedStatus = ['active', 'all', 'Planning', 'Active', 'On Hold', 'Completed', 'Cancelled'];
    const allowedType = ['all', ...RECRUITMENT_TYPES];
    const allowedStage = ['all', 'Rekrutmen', 'Dokumen', 'Penerbangan', 'selesai', 'belum_alur'];
    const allowedSort = ['urgent', 'priority', 'toDate', 'dueDate', 'progress', 'updatedAt', 'name'];
    const allowedQuick = ['all', 'attention', 'overdue', 'soon', 'stale'];
    const allowedView = ['list', 'cards'];
    if (typeof saved.search === 'string') state.projectFilters.search = saved.search;
    if (allowedStatus.includes(saved.status)) state.projectFilters.status = saved.status;
    if (allowedType.includes(saved.recruitmentType)) state.projectFilters.recruitmentType = saved.recruitmentType;
    if (allowedStage.includes(saved.stage)) state.projectFilters.stage = saved.stage;
    const isLegacy = saved.version !== 2;
    if (allowedSort.includes(saved.sort)) {
      // Migrasi preferensi lama: urutan default lama "priority" diganti ke urutan "Mendesak".
      state.projectFilters.sort = isLegacy && saved.sort === 'priority' ? 'urgent' : saved.sort;
    }
    if (!isLegacy && allowedQuick.includes(saved.quick)) state.projectFilters.quick = saved.quick;
    if (!isLegacy && allowedView.includes(saved.view)) state.projectFilters.view = saved.view;
  } catch {}
}

function resetProjectFilters() {
  state.projectFilters.search = '';
  state.projectFilters.status = 'active';
  state.projectFilters.recruitmentType = 'all';
  state.projectFilters.stage = 'all';
  state.projectFilters.sort = 'urgent';
  state.projectFilters.quick = 'all';
  saveProjectFilterPrefs();
  renderProjects();
}

function syncProjectFilterUI() {
  const setV = (id, v) => { const el = document.getElementById(id); if (el && [...el.options].some((o) => o.value === v)) el.value = v; };
  const search = document.getElementById('projectSearch');
  if (search && document.activeElement !== search) search.value = state.projectFilters.search || '';
  setV('projectFilterStatus', state.projectFilters.status || 'active');
  setV('projectFilterRecruitment', state.projectFilters.recruitmentType || 'all');
  setV('projectFilterStage', state.projectFilters.stage || 'all');
  setV('projectSort', state.projectFilters.sort || 'urgent');
  const quick = state.projectFilters.quick || 'all';
  document.querySelectorAll('#projectQuickFilters [data-project-quick]').forEach((btn) => {
    const active = btn.getAttribute('data-project-quick') === quick;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-pressed', active ? 'true' : 'false');
  });
  const view = state.projectFilters.view || 'list';
  document.querySelectorAll('#projectViewToggle [data-project-view]').forEach((btn) => {
    const active = btn.getAttribute('data-project-view') === view;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-pressed', active ? 'true' : 'false');
  });
  const resetBtn = document.getElementById('btnResetProjectFilters');
  if (resetBtn) {
    const dirty = !!state.projectFilters.search ||
      state.projectFilters.status !== 'active' ||
      (state.projectFilters.recruitmentType && state.projectFilters.recruitmentType !== 'all') ||
      (state.projectFilters.stage && state.projectFilters.stage !== 'all') ||
      quick !== 'all' ||
      (state.projectFilters.sort || 'urgent') !== 'urgent';
    resetBtn.hidden = !dirty;
  }
}

function projectDueKindLabel(due) {
  if (!due) return '';
  if (due.kind === 'project_due') return 'Target selesai';
  if (due.kind === 'sim') return 'Deadline SIM';
  if (due.kind === 'departure') return 'Keberangkatan';
  return due.label || (due.kind === 'interview' ? 'Wawancara' : 'Deadline');
}

function renderProjectDueHTML(attention) {
  if (!attention.open) return '<span class="pt-due-none">Selesai</span>';
  const staleNote = attention.stale
    ? `<span class="pt-due-stale">Belum update ${attention.staleDays} hari</span>`
    : '';
  const due = attention.nextDue;
  if (!due) {
    return `<span class="pt-due-none">Tanpa tenggat</span>${staleNote}`;
  }
  const level = due.level || 'ok';
  const full = `${due.info.label} · ${projectDueKindLabel(due)} ${fmtDate(due.date)}`;
  return `<span class="pt-due-main pt-due-${escapeAttr(level)}" title="${escapeAttr(full)}">${escapeHTML(due.info.label)}</span>
    <span class="pt-due-sub" title="${escapeAttr(full)}">${escapeHTML(projectDueKindLabel(due))} · ${escapeHTML(fmtDate(due.date))}</span>${staleNote}`;
}

function renderProjectUpdateHTML(project, info) {
  if (!project.updatedAt) {
    return `<span class="pt-update-age pt-muted" title="Belum ada riwayat perubahan">—</span>`;
  }
  const stale = info.staleDays > 7 && isProjectOpen(project);
  const label = formatProjectUpdateAge(info.staleDays);
  const title = `Terakhir diubah ${fmtDateTime(project.updatedAt)}`;
  return `<span class="pt-update-age ${stale ? 'is-stale' : ''}" title="${escapeAttr(title)}">${escapeHTML(label)}</span>`;
}

function renderProjectNextStepHTML(project, info) {
  if (!isProjectOpen(project)) {
    return `<span class="pt-next-title pt-muted">${escapeHTML(project.status === 'Completed' ? 'Project selesai' : 'Project dibatalkan')}</span>`;
  }
  const title = info.nextStep ? info.nextStep.label : (info.hasWorkflow ? 'Semua langkah selesai' : 'Belum ada alur');
  return `<span class="pt-next-title" title="${escapeAttr(title)}">${escapeHTML(title)}</span>
    <span class="pt-next-hint" title="${escapeAttr(info.hint || '')}">${escapeHTML(info.hint || '')}</span>`;
}

function renderProjectProgressHTML(info) {
  const pct = Math.max(0, Math.min(100, info.pct));
  const stageText = info.hasWorkflow
    ? `${stageLabel(info.currentStage) || 'Alur'} · ${info.pct}%`
    : `Belum ada alur${info.total ? ` · ${info.done}/${info.total} task` : ''}`;
  return `<div class="pt-progress-line">
      <span class="pt-progress-text">${escapeHTML(stageText)}</span>
    </div>
    <div class="progress-bar pt-progress-bar"><div class="progress-bar-fill ${info.pct >= 100 && info.total > 0 ? 'green' : ''}" style="width:${pct}%"></div></div>`;
}

function renderProjectIdentityHTML(project, info, { compact = false } = {}) {
  const kumiai = getProjectKumiai(project);
  const type = getRecruitmentType(project);
  const detailParts = [kumiai, project.companyName].filter(Boolean);
  const subParts = [type, ...detailParts];
  const statusException = project.status && project.status !== 'Active';
  const prio = project.priority === 'Urgent' || project.priority === 'High' ? project.priority : '';
  const flags = [];
  if (statusException) flags.push(`<span class="pt-mini-flag pt-flag-status">${escapeHTML(statusLabel(project.status))}</span>`);
  if (prio) flags.push(`<span class="pt-mini-flag pt-flag-prio" title="Prioritas ${escapeAttr(priorityLabel(prio))}" aria-label="Prioritas ${escapeAttr(priorityLabel(prio))}"><svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" aria-hidden="true"><path d="M5 21V4"/><path d="M5 5h12l-2 4 2 4H5"/></svg>${escapeHTML(priorityLabel(prio))}</span>`);
  const stale = isProjectOpen(project) && info.staleDays > 7
    ? `<span class="pt-stale-inline" title="Belum update ${info.staleDays} hari">${info.staleDays} hr</span>`
    : '';
  return `<div class="pt-proj-name-line">
      <span class="pt-proj-name" title="${escapeAttr(project.name || '')}">${escapeHTML(project.name || '(Tanpa nama)')}</span>
      ${flags.join('')}
      ${compact ? '' : stale}
    </div>
    <span class="pt-proj-sub" title="${escapeAttr(subParts.join(' · '))}"><span class="pt-type-tag ${recruitmentTypeClass(type)}">${escapeHTML(type)}</span>${detailParts.length ? ` · ${escapeHTML(detailParts.join(' · '))}` : ''}</span>`;
}

function renderProjectActionsHTML(project) {
  return `<button type="button" class="row-action-btn" data-edit-project="${escapeAttr(project.id)}" title="${escapeAttr(t('Edit'))}" aria-label="${escapeAttr(`${t('Edit')} ${project.name || ''}`)}">
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 1 1 3 3L7 19l-4 1 1-4 12.5-12.5Z"/></svg>
    </button>
    <button type="button" class="row-action-btn danger" data-delete-project="${escapeAttr(project.id)}" title="${escapeAttr(t('Delete'))}" aria-label="${escapeAttr(`${t('Delete')} ${project.name || ''}`)}">
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M3 6h18M8 6V4h8v2M7 6l1 14h8l1-14"/></svg>
    </button>`;
}

function renderProjectListRow(project, info, attention) {
  const levelClass = attention.level && attention.level !== 'normal' ? `pt-row-${attention.level}` : '';
  return `
    <div class="pt-row ${levelClass}" data-open-project="${escapeAttr(project.id)}" role="button" tabindex="0" aria-label="${escapeAttr(`Buka detail ${project.name || 'project'}`)}">
      <div class="pt-col pt-col-project">${renderProjectIdentityHTML(project, info)}</div>
      <div class="pt-col pt-col-progress">${renderProjectProgressHTML(info)}</div>
      <div class="pt-col pt-col-next">${renderProjectNextStepHTML(project, info)}</div>
      <div class="pt-col pt-col-due">${renderProjectDueHTML(attention)}</div>
      <div class="pt-col pt-col-update">${renderProjectUpdateHTML(project, info)}</div>
      <div class="pt-col pt-col-actions">${renderProjectActionsHTML(project)}</div>
    </div>`;
}

function renderProjectCard(project, info, attention) {
  const levelClass = attention.level && attention.level !== 'normal' ? `pt-card-${attention.level}` : '';
  return `
    <div class="project-card pt-card ${levelClass}" data-open-project="${escapeAttr(project.id)}" role="button" tabindex="0">
      <div class="pt-card-head">
        <div class="pt-card-identity">${renderProjectIdentityHTML(project, info, { compact: true })}</div>
        ${recruitmentTypePill(project)}
      </div>
      <div class="pt-card-progress">${renderProjectProgressHTML(info)}</div>
      <div class="pt-card-next">${renderProjectNextStepHTML(project, info)}</div>
      <div class="pt-card-due-row">
        <div class="pt-card-due">${renderProjectDueHTML(attention)}</div>
        <div class="pt-card-updated">${renderProjectUpdateHTML(project, info)}</div>
      </div>
      <div class="project-card-footer">
        <span class="pt-card-open">Buka detail <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg></span>
        <div class="pt-card-actions">${renderProjectActionsHTML(project)}</div>
      </div>
    </div>`;
}

function renderProjects() {
  syncProjectFilterUI();
  const container = document.getElementById('projectList');
  if (!container) return;
  let base = [...state.projects];
  const q = (state.projectFilters.search || '').trim().toLowerCase();
  if (q) base = base.filter((p) => [p.name, p.companyName, getProjectKumiai(p), p.description, getRecruitmentType(p), p.toDate].filter(Boolean).join(' ').toLowerCase().includes(q));
  const st = state.projectFilters.status;
  if (st === 'active') base = base.filter((p) => p.status === 'Planning' || p.status === 'Active' || p.status === 'On Hold');
  else if (st && st !== 'all') base = base.filter((p) => p.status === st);
  const rt = state.projectFilters.recruitmentType;
  if (rt && rt !== 'all') base = base.filter((p) => getRecruitmentType(p) === rt);
  const stageFilter = state.projectFilters.stage;
  if (stageFilter && stageFilter !== 'all') {
    base = base.filter((p) => {
      const info = getProjectWorkflowInfo(p);
      if (stageFilter === 'belum_alur') return !info.hasWorkflow && p.status !== 'Completed' && p.status !== 'Cancelled';
      if (stageFilter === 'selesai') return p.status === 'Completed' || info.currentStage === 'Selesai';
      return info.currentStage === stageFilter;
    });
  }

  // Enrich once: workflow info + urgency signals. Quick-filter counts are computed
  // before the quick filter itself so chips stay stable while toggling.
  const entries = base.map((p) => {
    const info = getProjectWorkflowInfo(p);
    const attention = getProjectAttentionData(p, info);
    return { p, info, attention };
  });
  const quickCounts = {
    all: entries.length,
    attention: entries.filter((e) => e.attention.attention).length,
    overdue: entries.filter((e) => e.attention.overdue).length,
    soon: entries.filter((e) => e.attention.soon).length,
    stale: entries.filter((e) => e.attention.stale).length,
  };
  Object.entries(quickCounts).forEach(([key, value]) => {
    const el = document.querySelector(`#projectQuickFilters [data-quick-count="${key}"]`);
    if (el) el.textContent = String(value);
  });

  const quick = state.projectFilters.quick || 'all';
  let entriesFiltered = entries.filter((e) => projectMatchesQuickFilter(e.attention, quick));
  // Keep quick filter coherent when the active status filter hides closed projects, etc.
  const sortKey = state.projectFilters.sort || 'urgent';
  entriesFiltered.sort((a, b) => {
    const pa = a.p, pb = b.p;
    if (sortKey === 'name') return String(pa.name || '').localeCompare(String(pb.name || ''), 'id', { sensitivity: 'base' });
    if (sortKey === 'toDate') {
      const c = (pa.toDate || '9999-12-31').localeCompare(pb.toDate || '9999-12-31');
      if (c !== 0) return c;
    } else if (sortKey === 'dueDate') {
      const c = (pa.dueDate || '9999-12-31').localeCompare(pb.dueDate || '9999-12-31');
      if (c !== 0) return c;
    } else if (sortKey === 'progress') {
      const c = b.info.pct - a.info.pct;
      if (c !== 0) return c;
    } else if (sortKey === 'updatedAt') {
      const c = String(pb.updatedAt || '').localeCompare(String(pa.updatedAt || ''));
      if (c !== 0) return c;
    } else if (sortKey === 'urgent') {
      const r = a.attention.rank - b.attention.rank;
      if (r !== 0) return r;
      const ad = a.attention.nextDue ? a.attention.nextDue.date : '9999-12-31';
      const bd = b.attention.nextDue ? b.attention.nextDue.date : '9999-12-31';
      const dc = ad.localeCompare(bd);
      if (dc !== 0) return dc;
      const pr = priorityRank(pb.priority) - priorityRank(pa.priority);
      if (pr !== 0) return pr;
      const uc = String(pb.updatedAt || '').localeCompare(String(pa.updatedAt || ''));
      if (uc !== 0) return uc;
      return String(pa.name || '').localeCompare(String(pb.name || ''), 'id', { sensitivity: 'base' });
    } else {
      const pr = priorityRank(pb.priority) - priorityRank(pa.priority);
      if (pr !== 0) return pr;
      const toCmp = (pa.toDate || '9999-12-31').localeCompare(pb.toDate || '9999-12-31');
      if (toCmp !== 0) return toCmp;
    }
    return (pa.dueDate || '9999-12-31').localeCompare(pb.dueDate || '9999-12-31');
  });

  const hasFilter = !!q || st !== 'active' || (rt && rt !== 'all') || (stageFilter && stageFilter !== 'all') || quick !== 'all';
  if (!entriesFiltered.length) {
    container.innerHTML = `
      <div class="empty-state">
        <div class="empty-icon" aria-hidden="true"><svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M3 7.5 12 3l9 4.5-9 4.5-9-4.5Z"/><path d="m3 12 9 4.5 9-4.5"/><path d="m3 16.5 9 4.5 9-4.5"/></svg></div>
        <h3>${hasFilter ? 'Tidak ada project yang cocok' : 'Belum ada project'}</h3>
        <p>${hasFilter ? 'Coba ubah filter, chip perhatian, atau kata pencarian.' : 'Buat project pertama untuk mulai melacak alur rekrutmen sampai penerbangan.'}</p>
        ${hasFilter ? '<button class="btn-primary" data-reset-project-filters>Reset filter</button>' : '<button class="btn-primary" data-new-project>+ Proyek baru</button>'}
      </div>`;
    return;
  }

  const view = state.projectFilters.view === 'cards' ? 'cards' : 'list';
  if (view === 'cards') {
    container.innerHTML = `<div class="project-grid">${entriesFiltered.map(({ p, info, attention }) => renderProjectCard(p, info, attention)).join('')}</div>`;
  } else {
    container.innerHTML = `
      <div class="pt-table" role="table" aria-label="Daftar project">
        <div class="pt-thead" role="row">
          <span class="pt-col pt-col-project" role="columnheader">Project</span>
          <span class="pt-col pt-col-progress" role="columnheader">Tahap / progres</span>
          <span class="pt-col pt-col-next" role="columnheader">Langkah berikutnya</span>
          <span class="pt-col pt-col-due" role="columnheader">Tenggat</span>
          <span class="pt-col pt-col-update" role="columnheader">Update</span>
          <span class="pt-col pt-col-actions" role="columnheader"><span class="sr-only">Aksi</span></span>
        </div>
        ${entriesFiltered.map(({ p, info, attention }) => renderProjectListRow(p, info, attention)).join('')}
      </div>`;
  }
}

function openProjectModal(id = null) {
  document.getElementById('projectId').value = '';
  document.getElementById('projectName').value = '';
  document.getElementById('projectDescription').value = '';
  document.getElementById('projectStatus').value = 'Active';
  document.getElementById('projectPriority').value = 'Medium';
  document.getElementById('projectStartDate').value = '';
  document.getElementById('projectDueDate').value = '';
  document.getElementById('projectRecruitmentType').value = 'Magang';
  document.getElementById('projectKumiai').value = '';
  comboControllers.projectKumiai?.close();
  document.getElementById('projectCompanyName').value = '';
  document.getElementById('projectToDate').value = '';
  document.getElementById('projectDepartureDate').value = '';
  state._projectNameTouched = false;
  document.getElementById('btnDeleteProject').style.display = 'none';
  document.getElementById('projectModalTitle').textContent = t('New project');
  if (id) {
    const p = state.projects.find((x) => x.id === id);
    if (!p) { showToast('Proyek tidak ditemukan.', 'error'); return; }
    document.getElementById('projectModalTitle').textContent = t('Edit project');
    document.getElementById('projectId').value = p.id;
    document.getElementById('projectRecruitmentType').value = getRecruitmentType(p);
    const kumiaiName = getProjectKumiai(p);
    document.getElementById('projectKumiai').value = kumiaiName;
    document.getElementById('projectCompanyName').value = p.companyName || '';
    document.getElementById('projectToDate').value = p.toDate || '';
    document.getElementById('projectDepartureDate').value = p.departureDate || '';
    document.getElementById('projectName').value = p.name || '';
    // Keep a manually customized title unless it still matches the auto-generated pattern.
    const autoTitle = buildProjectTitle({ kumiai: kumiaiName, companyName: p.companyName || '', toDate: p.toDate || '' });
    state._projectNameTouched = !(autoTitle && p.name === autoTitle);
    document.getElementById('projectDescription').value = p.description || '';
    document.getElementById('projectStatus').value = p.status || 'Active';
    document.getElementById('projectPriority').value = p.priority || 'Medium';
    document.getElementById('projectStartDate').value = p.startDate || '';
    document.getElementById('projectDueDate').value = p.dueDate || '';
    document.getElementById('btnDeleteProject').style.display = '';
  }
  renderCustomFieldsForm('projects', (id ? (state.projects.find((x)=>x.id===id)?.customFields||{}) : {}));
  openModal('projectModal');
}

async function saveProject() {
  const id = document.getElementById('projectId').value.trim();
  const name = document.getElementById('projectName').value.trim();
  const recruitmentType = document.getElementById('projectRecruitmentType').value;
  if (!RECRUITMENT_TYPES.includes(recruitmentType)) { showToast('Jenis rekrutmen wajib dipilih.', 'error'); document.getElementById('projectRecruitmentType').focus(); return; }
  if (!name) { showToast('Nama project wajib diisi.', 'error'); document.getElementById('projectName').focus(); return; }
  if (!validateCustomFields('projects')) return;
  const existing = id ? state.projects.find((p) => p.id === id) : null;
  const now = nowISO();
  const p = {
    id: id || uid(),
    name,
    description: document.getElementById('projectDescription').value.trim(),
    status: document.getElementById('projectStatus').value,
    startDate: document.getElementById('projectStartDate').value || '',
    dueDate: document.getElementById('projectDueDate').value || '',
    priority: document.getElementById('projectPriority').value || 'Medium',
    recruitmentType,
    kumiai: document.getElementById('projectKumiai').value.trim(),
    companyName: document.getElementById('projectCompanyName').value.trim(),
    toDate: document.getElementById('projectToDate').value || '',
    departureDate: document.getElementById('projectDepartureDate').value || '',
    createdAt: existing ? existing.createdAt : now,
    updatedAt: now,
    completedAt: document.getElementById('projectStatus').value === 'Completed' ? (existing && existing.completedAt ? existing.completedAt : now) : '',
    customFields: normalizeCustomValues('projects', collectCustomFieldsForm('projects')),
  };
  if (existing && Array.isArray(existing.workflow) && existing.workflow.length) {
    // Keep the project's workflow snapshot and progress; only sync basics.
    p.workflow = JSON.parse(JSON.stringify(existing.workflow));
    syncWorkflowBasicsForProject(p, existing);
  } else if (!existing) {
    p.workflow = buildWorkflowForProject(p);
  }
  // Editing a legacy project without workflow keeps it without workflow so the user can apply the template explicitly.
  await dbPut('projects', p);
  await rememberKumiaiName(p.kumiai);
  await logActivity('project', p.id, existing ? 'updated' : 'created', existing ? `Project "${p.name}" diperbarui` : `Project "${p.name}" dibuat`);
  await loadAll();
  closeModal('projectModal');
  renderAll();
  showToast(existing ? 'Project diperbarui.' : 'Project dibuat.', 'success');
  if (!existing) openProjectDetail(p.id);
}

async function deleteProjectWithUndo(id, { closeModalId = null } = {}) {
  const p = state.projects.find((x) => x.id === id);
  if (!p) return;
  const taskCount = state.tasks.filter((t) => t.projectId === id && !t.archivedAt).length;
  const docCount = state.documents.filter((d) => d.projectId === id).length;
  const ok = await confirmDialog({ title: 'Hapus project?', message: `Hapus "${p.name}"? Task/dokumen terkait tetap ada tetapi tidak lagi tertaut ke project ini.${taskCount || docCount ? ` (${taskCount} task, ${docCount} dokumen tertaut)` : ''}`, okText: 'Hapus', danger: true });
  if (!ok) return;
  const snap = {
    project: JSON.parse(JSON.stringify(p)),
    tasks: state.tasks.filter((t) => t.projectId === id).map((t) => ({ ...t })),
    documents: state.documents.filter((d) => d.projectId === id).map((d) => ({ ...d })),
  };
  const tasksToUpdate = state.tasks.filter((t) => t.projectId === id);
  for (const t of tasksToUpdate) { t.projectId = ''; t.updatedAt = nowISO(); await dbPut('tasks', t); }
  const docsToUpdate = state.documents.filter((d) => d.projectId === id);
  for (const d of docsToUpdate) { d.projectId = ''; await dbPut('documents', d); }
  await dbDelete('projects', id);
  await logActivity('project', id, 'deleted', `Project "${p.name}" dihapus`);
  await loadAll();
  if (closeModalId) closeModal(closeModalId);
  renderAll();
  showToast('Project dihapus.', 'success', {
    action: {
      label: 'Urungkan',
      onClick: async () => {
        await dbPut('projects', snap.project);
        for (const t of snap.tasks) await dbPut('tasks', t);
        for (const d of snap.documents) await dbPut('documents', d);
        await loadAll();
        renderAll();
        showToast('Penghapusan dibatalkan.', 'success');
      },
    },
  });
}

async function deleteProjectById(id) {
  await deleteProjectWithUndo(id);
}

async function deleteProjectFromModal() {
  const id = document.getElementById('projectId').value;
  if (!id) return;
  await deleteProjectWithUndo(id, { closeModalId: 'projectModal' });
}

function openProjectDetail(id) {
  const p = state.projects.find((x) => x.id === id);
  if (!p) return;
  state._openProjectId = id;
  state._projectDetailStage = 'all';
  state._projectOnlyOpen = false;
  state._projectExpandedSteps = new Set();
  document.getElementById('detailModalTitle').textContent = p.name;
  document.getElementById('detailModalSubtitle').textContent = t('Project Track');
  renderProjectDetailBody(id);
  renderProjectDetailFooter(id);
  const body = document.getElementById('detailModalBody');
  if (body) body.scrollTop = 0;
  openModal('detailModal');
}
/* ------------------------------------------------------------------ */
/* Documents                                                          */
/* ------------------------------------------------------------------ */
function isDocumentDone(d) { return d.status === 'Completed' || d.status === 'Received'; }
function isDocumentOverdue(d) { return !!d.dueDate && isOverdue(d.dueDate) && !isDocumentDone(d); }

function resetDocumentFilters() {
  state.documentFilters = { search: '', status: 'all', type: 'all', quick: 'all' };
  const s = document.getElementById('documentSearch'); if (s) s.value = '';
  const st = document.getElementById('documentFilterStatus'); if (st) st.value = 'all';
  const ty = document.getElementById('documentFilterType'); if (ty) ty.value = 'all';
  renderDocuments();
}

function renderDocuments() {
  const tbody = document.getElementById('documentTableBody');
  const quick = state.documentFilters.quick || 'all';
  updateQuickChips('documentQuickBar', 'document-quick', (state.documentFilters.status === 'all' && state.documentFilters.type === 'all') ? quick : '', {
    all: state.documents.length,
    open: state.documents.filter((d) => !isDocumentDone(d)).length,
    overdue: state.documents.filter(isDocumentOverdue).length,
    done: state.documents.filter(isDocumentDone).length,
  });
  let list = [...state.documents];
  const q = (state.documentFilters.search || '').trim().toLowerCase();
  if (q) {
    list = list.filter((d) => {
      const student = getStudent(d.studentId);
      const hay = [d.documentName, d.documentType, d.companyName, d.notes, d.status, student?.name, student?.internalCode].filter(Boolean).join(' ').toLowerCase();
      return hay.includes(q);
    });
  }
  if (state.documentFilters.status !== 'all') list = list.filter((d) => d.status === state.documentFilters.status);
  if (state.documentFilters.type !== 'all') list = list.filter((d) => d.documentType === state.documentFilters.type);
  if (quick === 'overdue') list = list.filter(isDocumentOverdue);
  else if (quick === 'done') list = list.filter(isDocumentDone);
  else if (quick === 'open') list = list.filter((d) => !isDocumentDone(d));
  list.sort((a, b) => (a.dueDate || '9999-12-31').localeCompare(b.dueDate || '9999-12-31'));

  const hasFilter = !!(q || state.documentFilters.status !== 'all' || state.documentFilters.type !== 'all' || quick !== 'all');
  tbody.closest('.table-wrap')?.classList.toggle('is-empty', !list.length);
  if (!list.length) {
    tbody.innerHTML = `<tr class="empty-row"><td colspan="7"><div class="empty-state small"><div class="empty-icon" aria-hidden="true"><svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z"/><path d="M14 2v6h6M8 13h8M8 17h5"/></svg></div><h3>${hasFilter ? 'Tidak ada dokumen yang cocok' : 'Belum ada dokumen'}</h3><p>${hasFilter ? 'Coba sesuaikan filter atau pencarian.' : 'Lacak permintaan dan status dokumen di sini.'}</p>${hasFilter ? '<button class="btn-secondary" id="btnResetDocumentFilters">Reset filter</button>' : '<button class="btn-primary" id="btnEmptyNewDocument">Tambah dokumen</button>'}</div></td></tr>`;
    const resetBtn = document.getElementById('btnResetDocumentFilters');
    if (resetBtn) resetBtn.addEventListener('click', resetDocumentFilters);
    const newBtn = document.getElementById('btnEmptyNewDocument');
    if (newBtn) newBtn.addEventListener('click', () => openDocumentModal());
    return;
  }
  tbody.innerHTML = list.map((d) => {
    const student = getStudent(d.studentId);
    const overdue = d.dueDate && isOverdue(d.dueDate) && d.status !== 'Completed' && d.status !== 'Received';
    return `
      <tr>
        <td>
          <span class="table-link" data-open-document="${d.id}">${escapeHTML(d.documentName || '(Untitled)')}</span>
          ${d.fileUrl ? `<a class="td-sub" href="${escapeAttr(d.fileUrl)}" target="_blank" rel="noopener noreferrer" title="Buka tautan">Buka tautan <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M7 17 17 7M8 7h9v9"/></svg></a>` : ''}
        </td>
        <td class="td-muted">${escapeHTML(d.documentType || '—')}</td>
        <td>${student ? `<span class="table-link" data-open-student="${student.id}">${escapeHTML(student.name)}</span>` : '<span class="td-muted">—</span>'}</td>
        <td class="td-muted">${escapeHTML(d.companyName || '—')}</td>
        <td>${statusPill(d.status || 'Not Requested')}</td>
        <td class="${overdue ? 'danger-text' : 'td-muted'}">${d.dueDate ? escapeHTML(fmtDate(d.dueDate)) : '-'}${overdue ? ` <span style="font-size:0.72rem;">(${escapeHTML(t('overdue'))})</span>` : ''}</td>
        <td class="td-actions">
          <button class="row-action-btn" data-open-document="${d.id}" title="${escapeAttr(t('Edit'))}"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 1 1 3 3L7 19l-4 1 1-4 12.5-12.5Z"/></svg></button>
          <button class="row-action-btn danger" data-delete-document="${d.id}" title="${escapeAttr(t('Delete'))}"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M3 6h18M8 6V4h8v2M7 6l1 14h8l1-14"/></svg></button>
        </td>
      </tr>`;
  }).join('');
}

function resetDocumentModal() {
  document.getElementById('documentId').value = '';
  document.getElementById('documentName').value = '';
  document.getElementById('documentType').value = '雇用契約書';
  document.getElementById('documentStatus').value = 'Not Requested';
  document.getElementById('documentStudent').value = '';
  document.getElementById('documentProject').value = '';
  document.getElementById('documentCompany').value = '';
  document.getElementById('documentRequestDate').value = '';
  document.getElementById('documentReceivedDate').value = '';
  document.getElementById('documentDueDate').value = '';
  document.getElementById('documentFileUrl').value = '';
  document.getElementById('documentNotes').value = '';
  document.getElementById('docChecklistList').innerHTML = '';
  document.getElementById('newDocCheckInput').value = '';
  document.getElementById('btnDeleteDocument').style.display = 'none';
  document.getElementById('documentModalTitle').textContent = t('New document');
  state._editingDocChecks = [];
}

function openDocumentModal(id = null) {
  refreshSelectOptions();
  resetDocumentModal();
  if (id) {
    const d = state.documents.find((x) => x.id === id);
    if (!d) { showToast('Dokumen tidak ditemukan.', 'error'); return; }
    document.getElementById('documentModalTitle').textContent = t('Edit document');
    document.getElementById('documentId').value = d.id;
    document.getElementById('documentName').value = d.documentName || '';
    document.getElementById('documentType').value = d.documentType || 'その他';
    document.getElementById('documentStatus').value = d.status || 'Not Requested';
    document.getElementById('documentStudent').value = d.studentId || '';
    document.getElementById('documentProject').value = d.projectId || '';
    document.getElementById('documentCompany').value = d.companyName || '';
    document.getElementById('documentRequestDate').value = d.requestDate || '';
    document.getElementById('documentReceivedDate').value = d.receivedDate || '';
    document.getElementById('documentDueDate').value = d.dueDate || '';
    document.getElementById('documentFileUrl').value = d.fileUrl || '';
    document.getElementById('documentNotes').value = d.notes || '';
    document.getElementById('btnDeleteDocument').style.display = '';
    state._editingDocChecks = state.docChecklists.filter((c) => c.documentId === d.id).sort((a,b)=>(a.order??0)-(b.order??0)).map((c) => ({...c}));
  }
  renderDocChecklist();
  renderCustomFieldsForm('documents', (id ? (state.documents.find((x)=>x.id===id)?.customFields||{}) : {}));
  openModal('documentModal');
}

function renderDocChecklist() {
  const list = state._editingDocChecks || [];
  const el = document.getElementById('docChecklistList');
  if (!list.length) { el.innerHTML = `<p class="form-hint">${escapeHTML(t('No checklist items.'))}</p>`; return; }
  el.innerHTML = list.map((c) => `
    <div class="subtask-item ${c.isCompleted ? 'completed' : ''}">
      <button class="subtask-check ${c.isCompleted ? 'checked' : ''}" data-doccheck-toggle="${c.id}" aria-label="${escapeAttr(t('Toggle'))}">
        ${c.isCompleted ? '<svg width="10" height="8" viewBox="0 0 12 10" fill="none" stroke="currentColor" stroke-width="1.8"><path d="m1 5 3 3 7-7"/></svg>' : ''}
      </button>
      <span class="subtask-title">${escapeHTML(c.title)}</span>
      <div class="subtask-actions">
        <button class="row-action-btn danger" data-doccheck-delete="${c.id}" title="${escapeAttr(t('Delete'))}">×</button>
      </div>
    </div>`).join('');
}

function addDocCheckFromModal() {
  const input = document.getElementById('newDocCheckInput');
  const title = input.value.trim();
  if (!title) { input.focus(); return; }
  const list = state._editingDocChecks || [];
  list.push({ id: uid(), documentId: document.getElementById('documentId').value || '__draft__', title, isCompleted: false, order: list.length });
  state._editingDocChecks = list;
  input.value = '';
  renderDocChecklist();
  input.focus();
}

function onDocChecklistClick(e) {
  const toggle = e.target.closest('[data-doccheck-toggle]');
  if (toggle) {
    const id = toggle.getAttribute('data-doccheck-toggle');
    const item = (state._editingDocChecks || []).find((x) => x.id === id);
    if (item) { item.isCompleted = !item.isCompleted; renderDocChecklist(); }
    return;
  }
  const del = e.target.closest('[data-doccheck-delete]');
  if (del) {
    const id = del.getAttribute('data-doccheck-delete');
    state._editingDocChecks = (state._editingDocChecks || []).filter((x) => x.id !== id).map((c, i) => ({ ...c, order: i }));
    renderDocChecklist();
  }
}

async function saveDocument() {
  const id = document.getElementById('documentId').value.trim();
  const name = document.getElementById('documentName').value.trim();
  if (!name) { showToast('Nama dokumen wajib diisi.', 'error'); document.getElementById('documentName').focus(); return; }
  if (!validateCustomFields('documents')) return;
  const existing = id ? state.documents.find((d) => d.id === id) : null;
  const now = nowISO();
  const d = {
    id: id || uid(),
    documentName: name,
    documentType: document.getElementById('documentType').value,
    studentId: document.getElementById('documentStudent').value || '',
    projectId: document.getElementById('documentProject').value || '',
    companyName: document.getElementById('documentCompany').value.trim(),
    status: document.getElementById('documentStatus').value,
    requestDate: document.getElementById('documentRequestDate').value || '',
    receivedDate: document.getElementById('documentReceivedDate').value || '',
    dueDate: document.getElementById('documentDueDate').value || '',
    fileUrl: document.getElementById('documentFileUrl').value.trim(),
    notes: document.getElementById('documentNotes').value.trim(),
    createdAt: existing ? existing.createdAt : now,
    updatedAt: now,
    customFields: normalizeCustomValues('documents', collectCustomFieldsForm('documents')),
  };
  await dbPut('documents', d);
  // checklist
  const checks = (state._editingDocChecks || []).map((c, i) => ({ ...c, documentId: d.id, order: i }));
  const existingChecks = state.docChecklists.filter((c) => c.documentId === d.id);
  const keepIds = new Set(checks.map((c) => c.id));
  const toDelete = existingChecks.filter((c) => !keepIds.has(c.id)).map((c) => c.id);
  if (toDelete.length) await dbBulkDelete('doc_checklists', toDelete);
  if (checks.length) await dbBulkPut('doc_checklists', checks);
  await logActivity('document', d.id, existing ? 'updated' : 'created', existing ? `Dokumen "${d.documentName}" diperbarui` : `Dokumen "${d.documentName}" dibuat`, d.status);
  if (existing && existing.status !== d.status) {
    await logActivity('document', d.id, 'status_changed', `Status dokumen "${d.documentName}": ${statusLabel(d.status)}`, `${statusLabel(existing.status)} → ${statusLabel(d.status)}`);
  }
  await loadAll();
  closeModal('documentModal');
  renderAll();
  showToast(existing ? 'Dokumen diperbarui.' : 'Dokumen dibuat.', 'success');
}

async function performDocumentDelete(id, closeModalId) {
  const d = state.documents.find((x) => x.id === id);
  if (!d) return false;
  const ok = await confirmDialog({ title: 'Hapus dokumen', message: `Hapus "${d.documentName}"?`, okText: 'Hapus', danger: true });
  if (!ok) return false;
  const snap = {
    document: cloneData(d),
    checks: state.docChecklists.filter((c) => c.documentId === id).map(cloneData),
    tasks: state.tasks.filter((t) => t.documentId === id).map(cloneData),
  };
  if (snap.checks.length) await dbBulkDelete('doc_checklists', snap.checks.map((c) => c.id));
  for (const t of snap.tasks) { t.documentId = ''; t.updatedAt = nowISO(); await dbPut('tasks', t); }
  await dbDelete('documents', id);
  await logActivity('document', id, 'deleted', `Dokumen "${d.documentName}" dihapus`);
  await loadAll();
  if (closeModalId) closeModal(closeModalId);
  renderAll();
  toastUndo('Dokumen dihapus.', async () => {
    await dbPut('documents', snap.document);
    if (snap.checks.length) await dbBulkPut('doc_checklists', snap.checks);
    if (snap.tasks.length) await dbBulkPut('tasks', snap.tasks);
  });
  return true;
}

async function deleteDocumentById(id) {
  await performDocumentDelete(id, null);
}

async function deleteDocumentFromModal() {
  const id = document.getElementById('documentId').value;
  if (!id) return;
  await performDocumentDelete(id, 'documentModal');
}
/* ------------------------------------------------------------------ */
/* Students                                                           */
/* ------------------------------------------------------------------ */
function resetStudentFilters() {
  state.studentFilters = { search: '', company: 'all', stage: 'all', status: 'all' };
  const s = document.getElementById('studentSearch'); if (s) s.value = '';
  renderStudents();
}

function renderStudents() {
  const tbody = document.getElementById('studentTableBody');
  const studentStatus = state.studentFilters.status || 'all';
  updateQuickChips('studentQuickBar', 'student-quick', studentStatus, {
    all: state.students.length,
    Active: state.students.filter((s) => (s.status || 'Active') === 'Active').length,
    'On Hold': state.students.filter((s) => s.status === 'On Hold').length,
    Completed: state.students.filter((s) => s.status === 'Completed').length,
  });
  let list = [...state.students];
  const q = (state.studentFilters.search || '').trim().toLowerCase();
  if (q) list = list.filter((s) => [s.name, s.internalCode, s.companyName, s.jobCategory, s.programType, s.currentStage, s.status].filter(Boolean).join(' ').toLowerCase().includes(q));
  if (state.studentFilters.company !== 'all') list = list.filter((s) => (s.companyName || '') === state.studentFilters.company);
  if (state.studentFilters.stage !== 'all') list = list.filter((s) => s.currentStage === state.studentFilters.stage);
  if (state.studentFilters.status !== 'all') list = list.filter((s) => (s.status || 'Active') === state.studentFilters.status);
  list.sort((a,b) => (a.name||'').localeCompare(b.name||'', undefined, {sensitivity:'base'}));

  // refresh company filter options dynamically
  refreshSelectOptions();
  // re-apply selected value after refresh
  document.getElementById('studentFilterCompany').value = state.studentFilters.company || 'all';
  document.getElementById('studentFilterStage').value = state.studentFilters.stage || 'all';
  document.getElementById('studentFilterStatus').value = state.studentFilters.status || 'all';

  const hasFilter = !!(q || state.studentFilters.company !== 'all' || state.studentFilters.stage !== 'all' || state.studentFilters.status !== 'all');
  tbody.closest('.table-wrap')?.classList.toggle('is-empty', !list.length);
  if (!list.length) {
    tbody.innerHTML = `<tr class="empty-row"><td colspan="7"><div class="empty-state small"><div class="empty-icon" aria-hidden="true"><svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="m2 9 10-5 10 5-10 5L2 9Z"/><path d="M6 11.5V16c3 2 9 2 12 0v-4.5M22 9v6"/></svg></div><h3>${hasFilter ? 'Tidak ada siswa yang cocok' : 'Belum ada siswa'}</h3><p>${hasFilter ? 'Coba sesuaikan filter atau pencarian.' : 'Tambahkan siswa untuk melacak prosesnya.'}</p>${hasFilter ? '<button class="btn-secondary" id="btnResetStudentFilters">Reset filter</button>' : '<button class="btn-primary" id="btnEmptyNewStudent">Tambah siswa</button>'}</div></td></tr>`;
    const resetBtn = document.getElementById('btnResetStudentFilters');
    if (resetBtn) resetBtn.addEventListener('click', resetStudentFilters);
    const newBtn = document.getElementById('btnEmptyNewStudent');
    if (newBtn) newBtn.addEventListener('click', () => openStudentModal());
    return;
  }
  tbody.innerHTML = list.map((s) => {
    const origin = getStudentOrigin(s);
    return `
    <tr>
      <td><span class="table-link" data-open-student="${s.id}">${escapeHTML(s.name)}</span>${origin ? `<div class="td-sub">${escapeHTML(origin)}</div>` : ''}</td>
      <td class="td-muted">${escapeHTML(s.internalCode || '—')}</td>
      <td class="td-muted">${escapeHTML(s.companyName || '—')}</td>
      <td class="td-muted">${recruitmentTypeBadgeHTML(s.programType)}</td>
      <td>${s.currentStage ? `<span class="pill pill-slate">${escapeHTML(stageLabel(s.currentStage))}</span>` : '<span class="td-muted">—</span>'}</td>
      <td>${statusPill(s.status || 'Active')}</td>
      <td class="td-actions">
        <button class="row-action-btn" data-edit-student="${s.id}" title="${escapeAttr(t('Edit'))}"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 1 1 3 3L7 19l-4 1 1-4 12.5-12.5Z"/></svg></button>
        <button class="row-action-btn danger" data-delete-student="${s.id}" title="${escapeAttr(t('Delete'))}"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M3 6h18M8 6V4h8v2M7 6l1 14h8l1-14"/></svg></button>
      </td>
    </tr>`;
  }).join('');
}

function openStudentModal(id = null) {
  refreshSelectOptions();
  document.getElementById('studentId').value = '';
  document.getElementById('studentName').value = '';
  document.getElementById('studentCode').value = '';
  document.getElementById('studentCompany').value = '';
  document.getElementById('studentJob').value = '';
  document.getElementById('studentProgram').value = '';
  const programSel = document.getElementById('studentProgram');
  if (programSel) {
    const base = ['<option value="">—</option>'].concat(RECRUITMENT_TYPES.map((t) => `<option value="${escapeAttr(t)}">${escapeHTML(t)}</option>`));
    programSel.innerHTML = base.join('');
  }
  document.getElementById('studentStatus').value = 'Active';
  document.getElementById('studentNotes').value = '';
  document.getElementById('btnDeleteStudent').style.display = 'none';
  document.getElementById('studentModalTitle').textContent = t('New student');
  const stages = getStages();
  document.getElementById('studentStage').innerHTML = stages.map((s) => `<option value="${escapeAttr(s)}">${escapeHTML(stageLabel(s))}</option>`).join('');
  if (id) {
    const s = state.students.find((x) => x.id === id);
    if (!s) { showToast('Siswa tidak ditemukan.', 'error'); return; }
    document.getElementById('studentModalTitle').textContent = t('Edit student');
    document.getElementById('studentId').value = s.id;
    document.getElementById('studentName').value = s.name || '';
    document.getElementById('studentCode').value = s.internalCode || '';
    document.getElementById('studentCompany').value = s.companyName || '';
    document.getElementById('studentJob').value = s.jobCategory || '';
    document.getElementById('studentProgram').value = s.programType || '';
    if (s.programType && document.getElementById('studentProgram').value !== s.programType) {
      document.getElementById('studentProgram').insertAdjacentHTML('beforeend', `<option value="${escapeAttr(s.programType)}">${escapeHTML(s.programType)}</option>`);
      document.getElementById('studentProgram').value = s.programType;
    }
    document.getElementById('studentStatus').value = s.status || 'Active';
    if (document.getElementById('studentStatus').value !== (s.status || 'Active')) {
      document.getElementById('studentStatus').insertAdjacentHTML('beforeend', `<option value="${escapeAttr(s.status || '')}">${escapeHTML(s.status || '')}</option>`);
      document.getElementById('studentStatus').value = s.status || 'Active';
    }
    document.getElementById('studentStage').value = s.currentStage || stages[0] || '';
    document.getElementById('studentNotes').value = s.notes || '';
    document.getElementById('btnDeleteStudent').style.display = '';
  }
  renderCustomFieldsForm('students', (id ? (state.students.find((x)=>x.id===id)?.customFields||{}) : {}));
  openModal('studentModal');
}

async function saveStudent() {
  const id = document.getElementById('studentId').value.trim();
  const name = document.getElementById('studentName').value.trim();
  if (!name) { showToast('Nama siswa wajib diisi.', 'error'); document.getElementById('studentName').focus(); return; }
  if (!validateCustomFields('students')) return;
  const existing = id ? state.students.find((s) => s.id === id) : null;
  const now = nowISO();
  const s = {
    id: id || uid(),
    name,
    internalCode: document.getElementById('studentCode').value.trim(),
    companyName: document.getElementById('studentCompany').value.trim(),
    jobCategory: document.getElementById('studentJob').value.trim(),
    programType: document.getElementById('studentProgram').value.trim(),
    currentStage: document.getElementById('studentStage').value || '',
    status: document.getElementById('studentStatus').value || 'Active',
    notes: document.getElementById('studentNotes').value.trim(),
    createdAt: existing ? existing.createdAt : now,
    updatedAt: now,
    customFields: normalizeCustomValues('students', collectCustomFieldsForm('students')),
  };
  await dbPut('students', s);
  await logActivity('student', s.id, existing ? 'updated' : 'created', existing ? `Siswa "${s.name}" diperbarui` : `Siswa "${s.name}" ditambahkan`);
  await loadAll();
  closeModal('studentModal');
  renderAll();
  showToast(existing ? 'Siswa diperbarui.' : 'Siswa ditambahkan.', 'success');
}

async function removeStudentReferences(studentId) {
  for (const t of state.tasks.filter((t) => t.studentId === studentId)) { t.studentId = ''; t.updatedAt = nowISO(); await dbPut('tasks', t); }
  for (const d of state.documents.filter((d) => d.studentId === studentId)) { d.studentId = ''; await dbPut('documents', d); }
  for (const p of state.projects) {
    let changed = false;
    for (const st of (p.workflow || [])) {
      if (Array.isArray(st.candidates) && st.candidates.some((c) => c.studentId === studentId)) {
        st.candidates = st.candidates.filter((c) => c.studentId !== studentId);
        changed = true;
      }
    }
    if (changed) { p.updatedAt = nowISO(); await dbPut('projects', p); }
  }
}

function getStudentOrigin(s) {
  if (!s) return '';
  const project = s.projectId ? state.projects.find((p) => p.id === s.projectId) : null;
  const parts = [];
  if (project) parts.push(`Proyek: ${project.name}`);
  if (s.kumiai) parts.push(`Kumiai: ${s.kumiai}`);
  return parts.join(' · ');
}

async function deleteStudentById(id) {
  const s = state.students.find((x) => x.id === id);
  if (!s) return;
  const taskCount = state.tasks.filter((t) => t.studentId === id && !t.archivedAt).length;
  const docCount = state.documents.filter((d) => d.studentId === id).length;
  const ok = await confirmDialog({ title: 'Hapus siswa?', message: `Hapus "${s.name}"? Task/dokumen terkait tetap ada tetapi tautannya dilepas.${taskCount || docCount ? ` (${taskCount} task, ${docCount} dokumen tertaut)` : ''}`, okText: 'Hapus', danger: true });
  if (!ok) return;
  const snap = snapshotStudentDeletion(id);
  await removeStudentReferences(id);
  await dbDelete('students', id);
  await logActivity('student', id, 'deleted', `Siswa "${s.name}" dihapus`);
  await loadAll();
  renderAll();
  showToast('Siswa dihapus.', 'success', {
    action: { label: 'Urungkan', onClick: () => restoreStudentDeletion(snap) },
  });
}

async function deleteStudentFromModal() {
  const id = document.getElementById('studentId').value;
  if (!id) return;
  const st = state.students.find((x) => x.id === id);
  if (!st) return;
  const taskCount = state.tasks.filter((t) => t.studentId === id && !t.archivedAt).length;
  const docCount = state.documents.filter((d) => d.studentId === id).length;
  const ok = await confirmDialog({ title: 'Hapus siswa?', message: `Hapus "${st.name}"? Task/dokumen terkait tetap ada tetapi tautannya dilepas.${taskCount || docCount ? ` (${taskCount} task, ${docCount} dokumen tertaut)` : ''}`, okText: 'Hapus', danger: true });
  if (!ok) return;
  const snap = snapshotStudentDeletion(id);
  await removeStudentReferences(id);
  await dbDelete('students', id);
  await logActivity('student', id, 'deleted', `Siswa "${st.name}" dihapus`);
  await loadAll();
  closeModal('studentModal');
  renderAll();
  showToast('Siswa dihapus.', 'success', {
    action: { label: 'Urungkan', onClick: () => restoreStudentDeletion(snap) },
  });
}

function openStudentDetail(id) {
  const s = state.students.find((x) => x.id === id);
  if (!s) return;
  const tasks = state.tasks.filter((t) => t.studentId === id && !t.archivedAt).sort((a,b)=>(a.dueDate||'9999-12-31').localeCompare(b.dueDate||'9999-12-31'));
  const docs = state.documents.filter((d) => d.studentId === id);
  document.getElementById('detailModalTitle').textContent = s.name;
  document.getElementById('detailModalSubtitle').textContent = s.internalCode ? `${t('Student')} • ${s.internalCode}` : t('Student details');
  document.getElementById('detailModalBody').innerHTML = `
    <div class="detail-section">
      <div class="detail-grid">
        <div><span class="detail-field-label">${escapeHTML(t('Company'))}</span><div class="detail-field-value">${escapeHTML(s.companyName || '—')}</div></div>
        <div><span class="detail-field-label">${escapeHTML(t('Status'))}</span><div class="detail-field-value">${statusPill(s.status || 'Active')}</div></div>
        <div><span class="detail-field-label">${escapeHTML(t('Program'))}</span><div class="detail-field-value">${recruitmentTypeBadgeHTML(s.programType)}</div></div>
        <div><span class="detail-field-label">${escapeHTML(t('Job category'))}</span><div class="detail-field-value">${escapeHTML(s.jobCategory || '—')}</div></div>
        <div style="grid-column:1/-1;"><span class="detail-field-label">${escapeHTML(t('Current stage'))}</span><div class="detail-field-value">${s.currentStage ? `<span class="pill pill-blue">${escapeHTML(stageLabel(s.currentStage))}</span>` : '—'}</div></div>
      </div>
      ${s.notes ? `<div style="margin-top:14px;"><span class="detail-field-label">${escapeHTML(t('Notes'))}</span><div class="detail-field-value" style="font-weight:400;white-space:pre-wrap;">${escapeHTML(s.notes)}</div></div>` : ''}
      ${renderCustomFieldsDetail('students', s)}
    </div>
    <div class="detail-section">
      <div class="detail-section-title">${escapeHTML(t('Related tasks'))} (${tasks.length})</div>
      <div class="detail-list">
        ${tasks.length ? tasks.map((t) => `
          <div class="detail-list-item">
            <span class="detail-list-item-title" data-open-task="${t.id}" data-close-detail="1">${escapeHTML(t.title)}</span>
            <div style="display:flex;gap:8px;align-items:center;">${statusPill(t.status)}${t.dueDate?`<span style="font-size:0.72rem;color:var(--text-muted);">${escapeHTML(fmtDate(t.dueDate))}</span>`:''}</div>
          </div>`).join('') : `<div class="detail-list-empty">${escapeHTML(t('No tasks linked to this student.'))}</div>`}
      </div>
    </div>
    <div class="detail-section">
      <div class="detail-section-title">${escapeHTML(t('Documents'))} (${docs.length})</div>
      <div class="detail-list">
        ${docs.length ? docs.map((d) => `
          <div class="detail-list-item">
            <span class="detail-list-item-title" data-open-document="${d.id}" data-close-detail="1">${escapeHTML(d.documentName)}</span>
            ${statusPill(d.status)}
          </div>`).join('') : `<div class="detail-list-empty">${escapeHTML(t('No documents linked to this student.'))}</div>`}
      </div>
    </div>`;
  document.getElementById('detailModalFooter').innerHTML = `
    <button class="btn-ghost danger-text" id="detailDeleteStudent">${escapeHTML(t('Delete'))}</button>
    <div style="flex:1"></div>
    <button class="btn-ghost" data-close-modal="detailModal">${escapeHTML(t('Close'))}</button>
    <button class="btn-secondary" id="detailEditStudent">${escapeHTML(t('Edit student'))}</button>
    <button class="btn-primary" id="detailAddTaskForStudent">${escapeHTML(t('Add task'))}</button>`;
  document.getElementById('detailEditStudent').onclick = () => { closeModal('detailModal'); openStudentModal(id); };
  document.getElementById('detailDeleteStudent').onclick = async () => { closeModal('detailModal'); await deleteStudentById(id); };
  document.getElementById('detailAddTaskForStudent').onclick = () => { closeModal('detailModal'); openTaskModal(); setTimeout(() => { document.getElementById('taskStudent').value = id; const st = getStudent(id); if (st && st.companyName) document.getElementById('taskRelatedPerson').value = st.companyName; }, 50); };
  document.getElementById('detailModalBody').querySelectorAll('[data-close-detail]').forEach((el) => el.addEventListener('click', () => closeModal('detailModal')));
  openModal('detailModal');
}
/* ------------------------------------------------------------------ */
/* Calendar                                                           */
/* ------------------------------------------------------------------ */
function shiftCalendar(dir) {
  if (state.calendar.view === 'day') {
    const d = addDays(state.calendar.selected, dir);
    state.calendar.selected = toISODate(d);
    state.calendar.year = d.getFullYear();
    state.calendar.month = d.getMonth();
  } else if (state.calendar.view === 'week') {
    const d = addDays(state.calendar.selected, dir * 7);
    state.calendar.selected = toISODate(d);
    state.calendar.year = d.getFullYear();
    state.calendar.month = d.getMonth();
  } else {
    let m = state.calendar.month + dir;
    let y = state.calendar.year;
    if (m < 0) { m = 11; y -= 1; }
    if (m > 11) { m = 0; y += 1; }
    state.calendar.month = m;
    state.calendar.year = y;
  }
  renderCalendar();
}

function getCalendarItems(year = state.calendar.year) {
  const items = [];
  const isId = currentLang() === 'id';
  for (const task of activeTasks()) {
    if (task.dueDate) items.push({ type: 'task', date: task.dueDate, title: task.title, id: task.id, status: task.status, meta: task.status });
    if (task.startDate && task.startDate !== task.dueDate) items.push({ type: 'task', date: task.startDate, title: `${isId ? 'Mulai' : 'Start'}: ${task.title}`, id: task.id, status: task.status, meta: t('Start date') });
  }
  for (const f of state.followups) {
    if (f.nextFollowUpDate && f.status !== 'Completed' && f.status !== 'Cancelled') {
      items.push({ type: 'followup', date: f.nextFollowUpDate, title: f.title, id: f.id, status: f.status, meta: f.companyName || t('Follow-up') });
    }
  }
  for (const p of state.projects) {
    if (p.dueDate && p.status !== 'Completed' && p.status !== 'Cancelled') {
      items.push({ type: 'project', date: p.dueDate, title: `${p.name} ${isId ? 'jatuh tempo' : 'due'}`, id: p.id, status: p.status, meta: t('Project deadline') });
    }
  }
  for (const it of getWorkflowDateItems()) {
    if (it.extraType === 'project_due') continue; // already added above as project due date
    items.push({ type: 'workflow', subtype: it.extraType, date: it.date, title: it.title, id: it.projectId, meta: it.label });
  }
  for (const ev of state.events) {
    if (ev.date) items.push({ type: 'event', date: ev.date, endDate: ev.endDate || '', title: ev.title, id: ev.id, time: ev.time || '', meta: ev.description || t('Event') });
  }
  // recurring (next occurrence as a marker)
  for (const r of state.recurring) {
    if (r.isActive && r.nextOccurrence) items.push({ type: 'event', date: r.nextOccurrence, title: r.title, id: r.id, meta: 'Berulang berikutnya', recurring: true });
  }
  // public holidays (read-only, optional, cached locally)
  const y = Number(year);
  const years = new Set([y]);
  if (y === Number(state.calendar.year)) {
    if (state.calendar.month === 0) years.add(y - 1);
    if (state.calendar.month === 11) years.add(y + 1);
  }
  const selY = Number(String(state.calendar.selected || '').slice(0, 4));
  if (selY) years.add(selY);
  for (const yy of years) items.push(...getHolidayItemsForYear(yy));
  return items;
}

function renderCalendar() {
  const { year, month, view, selected } = state.calendar;
  // offline-first: fetch & cache holidays only when missing; render will refresh if fetched
  const selYear = Number(String(selected || '').slice(0, 4)) || year;
  ensureHolidaysForYear(year);
  ensureHolidaysForYear(selYear);
  if (month === 0) ensureHolidaysForYear(year - 1);
  if (month === 11) ensureHolidaysForYear(year + 1);
  const items = getCalendarItems(year);
  const label = document.getElementById('calMonthLabel');
  document.querySelectorAll('[data-calview]').forEach((b) => b.classList.toggle('active', b.dataset.calview === view));

  const monthGrid = document.getElementById('calendarGrid');
  const weekdays = document.querySelector('.calendar-weekdays');
  const weekView = document.getElementById('calendarWeekView');
  const dayView = document.getElementById('calendarDayView');
  monthGrid.style.display = view === 'month' ? '' : 'none';
  weekdays.style.display = view === 'month' ? '' : 'none';
  weekView.style.display = view === 'week' ? '' : 'none';
  dayView.style.display = view === 'day' ? '' : 'none';

  if (view === 'month') {
    label.textContent = monthLabel(year, month, currentLang());
    const cells = getMonthMatrix(year, month);
    monthGrid.innerHTML = cells.map((cell) => {
      const dateStr = toISODate(cell.date);
      const dayItems = items.filter((it) => isItemOnDate(it, dateStr));
      const max = 3;
      const shown = dayItems.slice(0, max);
      const more = dayItems.length - shown.length;
      const holidayName = getHolidayName(dateStr);
      return `
        <div class="cal-cell ${cell.inMonth ? '' : 'outside'} ${isToday(dateStr) ? 'today' : ''} ${selected === dateStr ? 'selected' : ''} ${holidayName ? 'is-holiday' : ''}" data-cal-date="${dateStr}">
          <div class="cal-day-num">${cell.date.getDate()}</div>
          ${holidayName ? `<div class="cal-holiday-name" title="${escapeAttr(holidayName)}">${escapeHTML(truncate(holidayName, 18))}</div>` : ''}
          <div class="cal-events">
            ${shown.map((it) => `<div class="cal-event-pill ${it.type}" title="${escapeAttr(it.title)}">${escapeHTML(truncate(it.title, 22))}</div>`).join('')}
            ${more > 0 ? `<div class="cal-more">+${more} lainnya</div>` : ''}
          </div>
        </div>`;
    }).join('');
  } else if (view === 'week') {
    const start = parseDateInput(selected) || new Date();
    const days = getWeekDates(start);
    label.textContent = `${formatDate(toISODate(days[0]), state.settings.dateFormat, currentLang())} - ${formatDate(toISODate(days[6]), state.settings.dateFormat, currentLang())}`;
    weekView.innerHTML = days.map((d) => {
      const dateStr = toISODate(d);
      const dayItems = items.filter((it) => isItemOnDate(it, dateStr));
      return `
        <div class="week-row ${selected === dateStr ? 'selected' : ''}" data-cal-date="${dateStr}" style="cursor:pointer;${selected===dateStr?'border-color:var(--primary);box-shadow:0 0 0 1px var(--primary);':''}">
          <div class="week-row-header">
            <div>
              <div class="week-row-day">${dowName(d.getDay())}${isToday(dateStr) ? ` <span class="pill pill-blue">${escapeHTML(t('Today'))}</span>` : ''}</div>
              <div class="week-row-date">${escapeHTML(formatDateLong(dateStr, currentLang()))}</div>
            </div>
            <span class="pill pill-gray">${dayItems.length}</span>
          </div>
          <div class="week-row-events">
            ${dayItems.length ? dayItems.map((it) => agendaItemHTML(it)).join('') : `<div class="form-hint">${escapeHTML(t('No items'))}</div>`}
          </div>
        </div>`;
    }).join('');
  } else {
    const d = parseDateInput(selected) || new Date();
    const dateStr = toISODate(d);
    label.textContent = formatDateLong(dateStr, currentLang());
    const dayItems = items.filter((it) => isItemOnDate(it, dateStr)).sort((a,b)=> (a.time||'').localeCompare(b.time||''));
    dayView.innerHTML = dayItems.length ? dayItems.map((it) => `
      <div class="week-row">
        ${agendaItemHTML(it)}
      </div>`).join('') : `<div class="empty-state small"><div class="empty-icon" aria-hidden="true"><svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M8 3v4M16 3v4M3 10h18"/></svg></div><h3>Belum ada agenda untuk hari ini</h3><p>Tambahkan event atau atur tenggat tugas.</p></div>`;
  }

  renderCalendarAgenda(selected, items);
}

function isItemOnDate(it, dateStr) {
  if (it.date === dateStr) return true;
  if (it.type === 'event' && it.endDate && it.date && it.endDate >= dateStr && it.date <= dateStr) return true;
  return false;
}

function agendaItemHTML(it) {
  const label = { task: t('Task'), followup: t('Follow-up'), project: t('Project'), workflow: t('Project'), event: t('Event'), holiday: t('Holiday') }[it.type] || t('Item');
  const action = it.type === 'task' ? `data-open-task="${it.id}"` : it.type === 'followup' ? `data-open-followup="${it.id}"` : (it.type === 'project' || it.type === 'workflow') ? `data-open-project="${it.id}"` : it.type === 'event' ? (it.recurring ? `data-edit-recurring="${it.id}"` : `data-open-event="${it.id}"`) : '';
  return `
    <div class="agenda-item">
      <span class="agenda-dot ${it.type}"></span>
      <div style="flex:1;min-width:0;">
        <div class="agenda-title" ${action} style="${action ? 'cursor:pointer;' : ''}">${escapeHTML(it.title)}</div>
        <div class="agenda-meta">${escapeHTML(label)}${it.meta && it.meta !== label ? ' · ' + escapeHTML(truncate(String(it.meta), 40)) : ''}</div>
      </div>
      ${it.time ? `<span class="agenda-time">${escapeHTML(it.time)}</span>` : ''}
    </div>`;
}

function renderCalendarAgenda(dateStr, items) {
  const label = document.getElementById('calSelectedLabel');
  const sub = document.getElementById('calSelectedSub');
  const el = document.getElementById('calDayAgenda');
  const d = parseDateInput(dateStr) || new Date();
  const iso = toISODate(d);
  const holidayName = getHolidayName(iso);
  label.textContent = formatDateLong(iso, currentLang());
  const todayLabel = currentLang() === 'id' ? 'Hari ini' : 'Today';
  sub.textContent = (isToday(dateStr) ? todayLabel : relativeDueLabel(dateStr, currentLang())) + (holidayName ? ` · ${holidayName}` : '');
  const dayItems = (items || getCalendarItems()).filter((it) => isItemOnDate(it, dateStr));
  if (!dayItems.length) {
    el.innerHTML = `<div class="empty-state small"><p>${escapeHTML(t('No agenda for this day.'))}</p><button class="btn-secondary btn-sm" id="calAddOnDay" style="margin-top:10px;">${escapeHTML(t('Add event'))}</button></div>`;
    const btn = document.getElementById('calAddOnDay');
    if (btn) btn.addEventListener('click', () => openEventModal(null, dateStr));
    return;
  }
  el.innerHTML = `<div class="dash-list">${dayItems.map((it) => agendaItemHTML(it)).join('')}</div>
    <div style="margin-top:14px;"><button class="btn-ghost btn-sm" id="calAddOnDay">+ ${escapeHTML(t('Add event'))}</button></div>`;
  const btn = document.getElementById('calAddOnDay');
  if (btn) btn.addEventListener('click', () => openEventModal(null, dateStr));
}

function openEventModal(id = null, presetDate = null) {
  document.getElementById('eventId').value = '';
  document.getElementById('eventTitle').value = '';
  document.getElementById('eventDate').value = presetDate || state.calendar.selected || todayISO();
  document.getElementById('eventTime').value = '';
  document.getElementById('eventEndDate').value = '';
  document.getElementById('eventDescription').value = '';
  document.getElementById('eventReminder').value = '';
  document.getElementById('btnDeleteEvent').style.display = 'none';
  document.getElementById('eventModalTitle').textContent = t('New event');
  if (id) {
    const ev = state.events.find((x) => x.id === id);
    if (!ev) { showToast('Event tidak ditemukan.', 'error'); return; }
    document.getElementById('eventModalTitle').textContent = t('Edit event');
    document.getElementById('eventId').value = ev.id;
    document.getElementById('eventTitle').value = ev.title || '';
    document.getElementById('eventDate').value = ev.date || '';
    document.getElementById('eventTime').value = ev.time || '';
    document.getElementById('eventEndDate').value = ev.endDate || '';
    document.getElementById('eventDescription').value = ev.description || '';
    document.getElementById('eventReminder').value = toLocalInputValue(ev.reminderDate);
    document.getElementById('btnDeleteEvent').style.display = '';
  }
  openModal('eventModal');
}

async function saveEvent() {
  const id = document.getElementById('eventId').value.trim();
  const title = document.getElementById('eventTitle').value.trim();
  if (!title) { showToast('Judul event wajib diisi.', 'error'); document.getElementById('eventTitle').focus(); return; }
  const existing = id ? state.events.find((e) => e.id === id) : null;
  const now = nowISO();
  const ev = {
    id: id || uid(),
    title,
    date: document.getElementById('eventDate').value || todayISO(),
    time: document.getElementById('eventTime').value || '',
    endDate: document.getElementById('eventEndDate').value || '',
    description: document.getElementById('eventDescription').value.trim(),
    reminderDate: fromLocalInputValue(document.getElementById('eventReminder').value),
    createdAt: existing ? existing.createdAt : now,
    updatedAt: now,
  };
  await dbPut('events', ev);
  await logActivity('system', ev.id, existing ? 'updated' : 'created', existing ? `Event "${ev.title}" diperbarui` : `Event "${ev.title}" dibuat`, ev.date);
  await loadAll();
  closeModal('eventModal');
  state.calendar.selected = ev.date;
  const d = parseDateInput(ev.date);
  if (d) { state.calendar.year = d.getFullYear(); state.calendar.month = d.getMonth(); }
  renderAll();
  showToast(existing ? 'Event diperbarui.' : 'Event dibuat.', 'success');
}

async function deleteEventFromModal() {
  const id = document.getElementById('eventId').value;
  if (!id) return;
  const ev = state.events.find((x) => x.id === id);
  if (!ev) return;
  const ok = await confirmDialog({ title: 'Hapus event', message: `Hapus "${ev.title}"?`, okText: 'Hapus', danger: true });
  if (!ok) return;
  const snap = cloneData(ev);
  await dbDelete('events', id);
  await logActivity('system', id, 'deleted', `Event "${ev.title}" dihapus`);
  await loadAll();
  closeModal('eventModal');
  renderAll();
  toastUndo('Event dihapus.', async () => { await dbPut('events', snap); });
}
/* ------------------------------------------------------------------ */
/* Recurring tasks                                                    */
/* ------------------------------------------------------------------ */
function renderRecurring() {
  const container = document.getElementById('recurringList');
  const list = [...state.recurring].sort((a,b) => (a.nextOccurrence || '9999-12-31').localeCompare(b.nextOccurrence || '9999-12-31'));
  if (!list.length) {
    container.innerHTML = `
      <div class="empty-state">
        <div class="empty-icon" aria-hidden="true"><svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M17 2v6l-5 4 5 4v6"/><path d="M7 22v-6l5-4-5-4V2"/></svg></div>
        <h3>Belum ada tugas berulang</h3>
        <p>Buat template berulang untuk pekerjaan rutin Anda.</p>
      </div>`;
    return;
  }
  container.innerHTML = list.map((r) => {
    const freqLabel = formatRecurrence(r);
    return `
      <div class="list-row">
        <div class="list-row-main">
          <div class="list-row-title">${escapeHTML(r.title)}</div>
          <div class="list-row-meta">
            <span class="pill ${r.isActive ? 'pill-green' : 'pill-gray'}">${r.isActive ? 'Aktif' : 'Dijeda'}</span>
            <span><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M17 2v6l-5 4 5 4v6"/><path d="M7 22v-6l5-4-5-4V2"/></svg> ${escapeHTML(freqLabel)}</span>
            <span>Berikutnya: ${r.nextOccurrence ? escapeHTML(fmtDate(r.nextOccurrence)) : '—'}</span>
            ${r.priority ? `<span>Prioritas ${escapeHTML(priorityLabel(r.priority))}</span>` : ''}
          </div>
          ${r.description ? `<div style="font-size:0.76rem;color:var(--text-muted);margin-top:6px;">${escapeHTML(truncate(r.description, 140))}</div>` : ''}
        </div>
        <div class="list-row-actions">
          <button class="btn-ghost btn-sm" data-run-recurring="${r.id}" title="Buat sekarang">Jalankan</button>
          <button class="btn-ghost btn-sm" data-toggle-recurring="${r.id}">${r.isActive ? 'Jeda' : 'Lanjutkan'}</button>
          <button class="row-action-btn" data-edit-recurring="${r.id}" title="${escapeAttr(t('Edit'))}" aria-label="${escapeAttr(t('Edit'))}"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 1 1 3 3L7 19l-4 1 1-4 12.5-12.5Z"/></svg></button>
          <button class="row-action-btn danger" data-delete-recurring="${r.id}" title="${escapeAttr(t('Delete'))}" aria-label="${escapeAttr(t('Delete'))}"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M3 6h18M8 6V4h8v2M7 6l1 14h8l1-14"/></svg></button>
        </div>
      </div>`;
  }).join('');
}

function formatRecurrence(r) {
  const interval = Number(r.interval) || 1;
  const isId = currentLang() === 'id';
  if (r.frequency === 'daily') return isId ? (interval === 1 ? 'Harian' : `Setiap ${interval} hari`) : (interval === 1 ? 'Daily' : `Every ${interval} days`);
  if (r.frequency === 'weekly') {
    const days = Array.isArray(r.daysOfWeek) && r.daysOfWeek.length ? `${isId ? ' pada ' : ' on '}${r.daysOfWeek.map(dowName).join(', ')}` : '';
    return (isId ? (interval === 1 ? 'Mingguan' : `Setiap ${interval} minggu`) : (interval === 1 ? 'Weekly' : `Every ${interval} weeks`)) + days;
  }
  if (r.frequency === 'monthly') {
    const day = r.dayOfMonth ? (isId ? ` tanggal ${r.dayOfMonth}` : ` on day ${r.dayOfMonth}`) : '';
    return (isId ? (interval === 1 ? 'Bulanan' : `Setiap ${interval} bulan`) : (interval === 1 ? 'Monthly' : `Every ${interval} months`)) + day;
  }
  if (r.frequency === 'custom') return isId ? `Setiap ${interval} hari` : `Every ${interval} day(s)`;
  return r.frequency || (isId ? 'Berulang' : 'Recurring');
}

function dowName(n) {
  const names = currentLang() === 'id'
    ? ['Min','Sen','Sel','Rab','Kam','Jum','Sab']
    : ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
  return names[Number(n)] || String(n);
}

function openRecurringModal(id = null) {
  refreshSelectOptions();
  document.getElementById('recurringId').value = '';
  document.getElementById('recurringTitle').value = '';
  document.getElementById('recurringDescription').value = '';
  document.getElementById('recurringFrequency').value = 'weekly';
  document.getElementById('recurringInterval').value = '1';
  document.getElementById('recurringNext').value = todayISO();
  document.getElementById('recurringPriority').value = state.settings.defaultPriority || 'Medium';
  document.getElementById('recurringCategory').value = '';
  document.getElementById('recurringActive').checked = true;
  document.getElementById('recurringDayOfMonth').value = String(new Date().getDate());
  document.querySelectorAll('#recurringDaysPicker input[type="checkbox"]').forEach((cb) => { cb.checked = false; });
  document.getElementById('btnDeleteRecurring').style.display = 'none';
  document.getElementById('recurringModalTitle').textContent = t('New recurring task');

  if (id) {
    const r = state.recurring.find((x) => x.id === id);
    if (!r) { showToast('Template berulang tidak ditemukan.', 'error'); return; }
    document.getElementById('recurringModalTitle').textContent = t('Edit recurring task');
    document.getElementById('recurringId').value = r.id;
    document.getElementById('recurringTitle').value = r.title || '';
    document.getElementById('recurringDescription').value = r.description || '';
    document.getElementById('recurringFrequency').value = r.frequency || 'weekly';
    document.getElementById('recurringInterval').value = String(r.interval || 1);
    document.getElementById('recurringNext').value = r.nextOccurrence || todayISO();
    document.getElementById('recurringPriority').value = r.priority || 'Medium';
    document.getElementById('recurringCategory').value = r.categoryId || '';
    document.getElementById('recurringActive').checked = !!r.isActive;
    document.getElementById('recurringDayOfMonth').value = String(r.dayOfMonth || 1);
    const days = Array.isArray(r.daysOfWeek) ? r.daysOfWeek.map(String) : [];
    document.querySelectorAll('#recurringDaysPicker input[type="checkbox"]').forEach((cb) => { cb.checked = days.includes(cb.value); });
    document.getElementById('btnDeleteRecurring').style.display = '';
  }
  syncRecurringForm();
  openModal('recurringModal');
}

function syncRecurringForm() {
  const freq = document.getElementById('recurringFrequency').value;
  document.getElementById('recurringDaysWrap').style.display = freq === 'weekly' ? '' : 'none';
  document.getElementById('recurringDayOfMonthWrap').style.display = freq === 'monthly' ? '' : 'none';
}

async function saveRecurring() {
  const id = document.getElementById('recurringId').value.trim();
  const title = document.getElementById('recurringTitle').value.trim();
  if (!title) { showToast('Judul wajib diisi.', 'error'); document.getElementById('recurringTitle').focus(); return; }
  const existing = id ? state.recurring.find((r) => r.id === id) : null;
  const frequency = document.getElementById('recurringFrequency').value;
  const interval = Math.max(1, parseInt(document.getElementById('recurringInterval').value, 10) || 1);
  const daysOfWeek = [...document.querySelectorAll('#recurringDaysPicker input[type="checkbox"]:checked')].map((cb) => Number(cb.value));
  const dayOfMonth = Math.min(31, Math.max(1, parseInt(document.getElementById('recurringDayOfMonth').value, 10) || 1));
  if (frequency === 'weekly' && daysOfWeek.length === 0) {
    // default to day of nextOccurrence or today
    const base = parseDateInput(document.getElementById('recurringNext').value) || new Date();
    daysOfWeek.push(base.getDay());
  }
  const now = nowISO();
  const r = {
    id: id || uid(),
    title,
    description: document.getElementById('recurringDescription').value.trim(),
    frequency,
    interval,
    daysOfWeek,
    dayOfMonth: frequency === 'monthly' ? dayOfMonth : null,
    nextOccurrence: document.getElementById('recurringNext').value || todayISO(),
    isActive: document.getElementById('recurringActive').checked,
    priority: document.getElementById('recurringPriority').value || 'Medium',
    categoryId: document.getElementById('recurringCategory').value || '',
    lastGeneratedDate: existing ? existing.lastGeneratedDate || '' : '',
    createdAt: existing ? existing.createdAt : now,
    updatedAt: now,
  };
  await dbPut('recurring', r);
  await logActivity('recurring', r.id, existing ? 'updated' : 'created', existing ? `Tugas berulang "${r.title}" diperbarui` : `Tugas berulang "${r.title}" dibuat`);
  await loadAll();
  closeModal('recurringModal');
  renderAll();
  showToast(existing ? 'Task berulang diperbarui.' : 'Task berulang dibuat.', 'success');
  // generate immediately if due
  generateRecurringIfDue();
}

async function toggleRecurringActive(id) {
  const r = state.recurring.find((x) => x.id === id);
  if (!r) return;
  r.isActive = !r.isActive;
  r.updatedAt = nowISO();
  await dbPut('recurring', r);
  await logActivity('recurring', r.id, 'updated', `Tugas berulang "${r.title}" ${r.isActive ? 'dilanjutkan' : 'dijeda'}`);
  await loadAll();
  renderAll();
}

async function deleteRecurringById(id) {
  const r = state.recurring.find((x) => x.id === id);
  if (!r) return;
  const ok = await confirmDialog({ title: 'Hapus task berulang', message: `Hapus template berulang "${r.title}"? Task yang sudah dibuat tidak ikut dihapus.`, okText: 'Hapus', danger: true });
  if (!ok) return;
  const snap = cloneData(r);
  await dbDelete('recurring', id);
  await logActivity('recurring', id, 'deleted', `Tugas berulang "${r.title}" dihapus`);
  await loadAll();
  renderAll();
  toastUndo('Task berulang dihapus.', async () => { await dbPut('recurring', snap); });
}

async function deleteRecurringFromModal() {
  const id = document.getElementById('recurringId').value;
  if (!id) return;
  closeModal('recurringModal');
  await deleteRecurringById(id);
}

function computeNextOccurrence(r, fromDateStr) {
  const base = parseDateInput(fromDateStr) || parseDateInput(todayISO());
  const interval = Math.max(1, Number(r.interval) || 1);
  if (r.frequency === 'daily') return toISODate(addDays(base, interval));
  if (r.frequency === 'custom') return toISODate(addDays(base, interval));
  if (r.frequency === 'weekly') {
    const days = Array.isArray(r.daysOfWeek) && r.daysOfWeek.length ? [...new Set(r.daysOfWeek.map(Number))].sort((a,b)=>a-b) : [base.getDay()];
    // find next day in the same week cycle starting from base+1
    for (let i = 1; i <= 7 * interval + 7; i++) {
      const cand = addDays(base, i);
      if (days.includes(cand.getDay())) {
        // respect interval in weeks by ensuring at least interval weeks if same weekday set; simple approach: first matching day after base
        // for interval > 1, jump by interval weeks from base when day matches base weekday, else next matching weekday
        if (interval === 1) return toISODate(cand);
        // For interval>1, find the next matching weekday that is >= base + interval*7 days, or the first match in that week window
        const minDate = addDays(base, interval * 7);
        // find first matching day on/after minDate
        for (let j = 0; j <= 7; j++) {
          const c2 = addDays(minDate, j - minDate.getDay() + 0); // not right
        }
        // simpler: add interval weeks then align to nearest allowed day
        const targetWeek = addDays(base, interval * 7);
        for (let j = 0; j < 7; j++) {
          const c2 = addDays(targetWeek, j - (targetWeek.getDay()));
          // no, easier approach below
        }
        return toISODate(cand); // fallback acceptable for simple cases
      }
    }
    return toISODate(addDays(base, 7 * interval));
  }
  if (r.frequency === 'monthly') {
    const day = Math.min(31, Math.max(1, Number(r.dayOfMonth) || base.getDate()));
    let y = base.getFullYear();
    let m = base.getMonth() + interval;
    while (m > 11) { m -= 12; y += 1; }
    const last = new Date(y, m + 1, 0).getDate();
    return toISODate(new Date(y, m, Math.min(day, last)));
  }
  return toISODate(addDays(base, 1));
}

function computeNextOccurrenceStrict(r, fromDateStr) {
  const base = parseDateInput(fromDateStr) || parseDateInput(todayISO());
  const interval = Math.max(1, Number(r.interval) || 1);
  if (r.frequency === 'daily' || r.frequency === 'custom') {
    return toISODate(addDays(base, interval));
  }
  if (r.frequency === 'weekly') {
    const days = Array.isArray(r.daysOfWeek) && r.daysOfWeek.length ? [...new Set(r.daysOfWeek.map(Number))].sort((a,b)=>a-b) : [base.getDay()];
    // find next allowed weekday after base
    for (let i = 1; i <= 14 * Math.max(1, interval); i++) {
      const cand = addDays(base, i);
      if (!days.includes(cand.getDay())) continue;
      if (interval === 1) return toISODate(cand);
      // ensure at least interval weeks have passed
      const weeksDiff = Math.floor((startOfDay(cand) - startOfDay(base)) / (7 * 86400000));
      if (weeksDiff >= interval && days.includes(cand.getDay())) return toISODate(cand);
      // simpler: first match in the week that is interval weeks away
    }
    // fallback: add interval weeks and pick first allowed day in that week
    const weekStart = addDays(base, 7 * interval);
    const ws = addDays(weekStart, -weekStart.getDay());
    for (let i = 0; i < 7; i++) {
      const cand = addDays(ws, i);
      if (days.includes(cand.getDay()) && cand > base) return toISODate(cand);
    }
    return toISODate(addDays(base, 7 * interval));
  }
  if (r.frequency === 'monthly') {
    const day = Math.min(31, Math.max(1, Number(r.dayOfMonth) || base.getDate()));
    const totalMonths = (base.getFullYear() * 12 + base.getMonth()) + interval;
    const y = Math.floor(totalMonths / 12);
    const m = totalMonths % 12;
    const last = new Date(y, m + 1, 0).getDate();
    return toISODate(new Date(y, m, Math.min(day, last)));
  }
  return toISODate(addDays(base, 1));
}

async function generateRecurringIfDue() {
  const today = todayISO();
  let changed = false;
  const templates = state.recurring.filter((r) => r.isActive && r.nextOccurrence && r.nextOccurrence <= today);
  for (const r of templates) {
    // prevent duplicate generation for same occurrence date
    if (r.lastGeneratedDate === r.nextOccurrence) {
      // just advance
      r.nextOccurrence = computeNextOccurrenceStrict(r, r.nextOccurrence);
      r.updatedAt = nowISO();
      await dbPut('recurring', r);
      changed = true;
      continue;
    }
    // create task
    const now = nowISO();
    const task = {
      id: uid(),
      title: r.title,
      description: r.description || '',
      categoryId: r.categoryId || '',
      priority: r.priority || 'Medium',
      status: 'To Do',
      createdAt: now,
      updatedAt: now,
      startDate: '',
      dueDate: r.nextOccurrence,
      completedAt: '',
      projectId: '',
      studentId: '',
      documentId: '',
      relatedPerson: '',
      notes: `${t('Generated from recurring template')}: ${r.title}`,
      reminderDate: '',
      tags: '',
      archivedAt: '',
      recurringId: r.id,
      recurringOccurrence: r.nextOccurrence,
    };
    await dbPut('tasks', task);
    await logActivity('recurring', r.id, 'generated', `Tugas "${r.title}" dibuat dari template berulang`, r.nextOccurrence);
    const prevOccurrence = r.nextOccurrence;
    r.lastGeneratedDate = prevOccurrence;
    r.nextOccurrence = computeNextOccurrenceStrict(r, prevOccurrence);
    r.updatedAt = nowISO();
    await dbPut('recurring', r);
    changed = true;
  }
  if (changed) {
    await loadAll();
    renderAll();
  }
}

async function runRecurringNow(id) {
  const r = state.recurring.find((x) => x.id === id);
  if (!r) return;
  const occ = r.nextOccurrence || todayISO();
  // avoid duplicate for same occ
  const exists = state.tasks.find((t) => t.recurringId === r.id && t.recurringOccurrence === occ && !t.archivedAt);
  if (exists) { showToast('Kemunculan ini sudah pernah dibuat.', 'warning'); return; }
  const now = nowISO();
  const task = {
    id: uid(),
    title: r.title,
    description: r.description || '',
    categoryId: r.categoryId || '',
    priority: r.priority || 'Medium',
    status: 'To Do',
    createdAt: now,
    updatedAt: now,
    startDate: '',
    dueDate: occ,
    completedAt: '',
    projectId: '', studentId: '', documentId: '',
    relatedPerson: '', notes: `${t('Generated from recurring template')}: ${r.title}`, reminderDate: '', tags: '', archivedAt: '',
    recurringId: r.id, recurringOccurrence: occ,
  };
  await dbPut('tasks', task);
  r.lastGeneratedDate = occ;
  r.nextOccurrence = computeNextOccurrenceStrict(r, occ);
  r.updatedAt = nowISO();
  await dbPut('recurring', r);
  await logActivity('recurring', r.id, 'generated', `Tugas "${r.title}" dibuat (jalankan manual)`, occ);
  await loadAll();
  renderAll();
  showToast('Task dibuat.', 'success');
}
/* ------------------------------------------------------------------ */
/* Activity / Archive                                                 */
/* ------------------------------------------------------------------ */
function renderActivity() {
  const container = document.getElementById('activityList');
  let list = [...state.activity];
  if (state.activityFilters.type && state.activityFilters.type !== 'all') {
    list = list.filter((a) => a.entityType === state.activityFilters.type);
  }
  if (state.activityFilters.date) {
    list = list.filter((a) => a.timestamp && toISODate(new Date(a.timestamp)) === state.activityFilters.date);
  }
  list.sort((a,b) => (b.timestamp || '').localeCompare(a.timestamp || ''));
  list = list.slice(0, 200);

  if (!list.length) {
    container.innerHTML = `
      <div class="empty-state">
        <div class="empty-icon" aria-hidden="true"><svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M12 8v4l3 2"/><circle cx="12" cy="12" r="9"/></svg></div>
        <h3>Belum ada aktivitas</h3>
        <p>${state.activityFilters.type !== 'all' || state.activityFilters.date ? 'Coba hapus filter Anda.' : 'Tindakan Anda akan dicatat di sini.'}</p>
      </div>`;
    return;
  }
  container.innerHTML = list.map((a) => `
    <div class="activity-item">
      <div class="activity-icon ${escapeHTML(a.entityType || 'system')}">${activityIcon(a.entityType)}</div>
      <div style="flex:1;min-width:0;">
        <div class="activity-text">${escapeHTML(a.message || a.action || 'Activity')}</div>
        <div class="activity-time">${escapeHTML(fmtDateTime(a.timestamp))}${a.detail ? ` · ${escapeHTML(truncate(a.detail, 80))}` : ''}</div>
      </div>
    </div>`).join('');
}

function renderArchive() {
  const container = document.getElementById('archiveList');
  const q = (state.archiveSearch || '').trim().toLowerCase();
  let list = state.tasks.filter((t) => !!t.archivedAt);
  if (q) list = list.filter((t) => [t.title, t.description, t.notes, t.tags].filter(Boolean).join(' ').toLowerCase().includes(q));
  list.sort((a,b) => (b.archivedAt || '').localeCompare(a.archivedAt || ''));
  if (!list.length) {
    container.innerHTML = `
      <div class="empty-state">
        <div class="empty-icon" aria-hidden="true"><svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><rect x="3" y="4" width="18" height="4" rx="1"/><path d="M5 8v11a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8M10 12h4"/></svg></div>
        <h3>Arsip kosong</h3>
        <p>${q ? 'Tidak ada tugas arsip yang cocok dengan pencarian.' : 'Tugas yang diarsipkan akan muncul di sini.'}</p>
      </div>`;
    return;
  }
  container.innerHTML = list.map((t) => `
    <div class="list-row">
      <div class="list-row-main">
        <div class="list-row-title">${escapeHTML(t.title)}</div>
        <div class="list-row-meta">
          ${statusPill(t.status)}
          <span>Diarsipkan ${escapeHTML(fmtDate(toISODate(new Date(t.archivedAt))))}</span>
          ${t.projectId && getProject(t.projectId) ? `<span><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M3 7.5 12 3l9 4.5-9 4.5-9-4.5Z"/><path d="m3 12 9 4.5 9-4.5"/></svg> ${escapeHTML(getProject(t.projectId).name)}</span>` : ''}
        </div>
      </div>
      <div class="list-row-actions">
        <button class="btn-ghost btn-sm" data-unarchive-task="${t.id}">Pulihkan</button>
        <button class="row-action-btn danger" data-delete-archived="${t.id}" title="${escapeAttr(t('Delete permanently'))}" aria-label="${escapeAttr(t('Delete permanently'))}">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M3 6h18M8 6V4h8v2M7 6l1 14h8l1-14"/></svg>
        </button>
      </div>
    </div>`).join('');
}

async function unarchiveTask(id) {
  const t = getTask(id);
  if (!t) return;
  t.archivedAt = '';
  t.updatedAt = nowISO();
  await dbPut('tasks', t);
  await logActivity('task', t.id, 'updated', `Tugas "${t.title}" dipulihkan dari arsip`);
  await loadAll();
  renderAll();
  showToast('Task dipulihkan.', 'success');
}

async function deleteArchivedTask(id) {
  const t = getTask(id);
  if (!t) return;
  const ok = await confirmDialog({ title: 'Hapus task', message: `Hapus "${t.title}" beserta subtasknya? Anda masih bisa mengurungkan lewat notifikasi.`, okText: 'Hapus', danger: true });
  if (!ok) return;
  const snap = { task: cloneData(t), subtasks: state.subtasks.filter((s) => s.taskId === id).map(cloneData) };
  if (snap.subtasks.length) await dbBulkDelete('subtasks', snap.subtasks.map((s) => s.id));
  await dbDelete('tasks', id);
  await logActivity('task', id, 'deleted', `Tugas arsip "${t.title}" dihapus permanen`);
  await loadAll();
  renderAll();
  toastUndo('Task dihapus.', async () => {
    await dbPut('tasks', snap.task);
    if (snap.subtasks.length) await dbBulkPut('subtasks', snap.subtasks);
  });
}

/* ------------------------------------------------------------------ */
/* Holidays (optional, cached locally; offline-first)                 */
/* ------------------------------------------------------------------ */
const HOLIDAY_COUNTRIES = {
  none: { label: 'None', name: 'None' },
  ID: { label: 'Indonesia', name: 'Indonesia' },
  JP: { label: 'Japan', name: 'Japan' },
};

function holidayCache() {
  const c = state.settings.holidayCache;
  return (c && typeof c === 'object') ? c : {};
}

function getHolidayMap(country, year) {
  const cache = holidayCache();
  const byCountry = cache[country];
  if (!byCountry || typeof byCountry !== 'object') return null;
  const byYear = byCountry[String(year)];
  return (byYear && typeof byYear === 'object') ? byYear : null; // { 'YYYY-MM-DD': 'Name' }
}

function getSelectedHolidayCountries() {
  const v = state.settings.holidayCountries;
  if (Array.isArray(v) && v.length) return v.filter((c) => c === 'ID' || c === 'JP');
  // backward compat with old single-select setting
  const one = state.settings.holidayCountry;
  if (one === 'ID' || one === 'JP') return [one];
  return [];
}

function getHolidayName(dateStr) {
  const countries = getSelectedHolidayCountries();
  if (!countries.length || !dateStr) return '';
  const year = Number(String(dateStr).slice(0, 4));
  const names = [];
  for (const country of countries) {
    const map = getHolidayMap(country, year);
    if (map && map[dateStr]) names.push(`${HOLIDAY_COUNTRIES[country]?.name || country}: ${map[dateStr]}`);
  }
  return names.join(' / ');
}

async function syncHolidays(country, year, { silent = false } = {}) {
  if (!country || country === 'none') return false;
  const url = `https://date.nager.at/api/v3/PublicHolidays/${year}/${encodeURIComponent(country)}`;
  const res = await fetch(url, { cache: 'no-store' });
  if (!res.ok) throw new Error(`Gagal mengambil hari libur (${res.status})`);
  const list = await res.json();
  if (!Array.isArray(list)) throw new Error('Respons hari libur tidak terduga');
  const map = {};
  for (const item of list) {
    if (item && item.date) map[item.date] = item.localName || item.name || 'Holiday';
  }
  const cache = { ...holidayCache() };
  const byCountry = { ...(cache[country] || {}) };
  byCountry[String(year)] = map;
  cache[country] = byCountry;
  await saveSetting('holidayCache', cache);
  if (!silent) showToast(`Hari libur ${HOLIDAY_COUNTRIES[country]?.name || country} tahun ${year} tersinkron.`, 'success');
  return true;
}

async function ensureHolidaysForYear(year) {
  const countries = getSelectedHolidayCountries();
  if (!countries.length) return;
  let changed = false;
  for (const country of countries) {
    if (getHolidayMap(country, year)) continue; // cached
    if (!navigator.onLine) continue; // offline: keep local-only
    try {
      await syncHolidays(country, year, { silent: true });
      changed = true;
    } catch (err) {
      console.warn('Holiday sync skipped:', country, err);
    }
  }
  if (changed && state.page === 'calendar') renderCalendar();
}

function getHolidayItemsForYear(year) {
  const countries = getSelectedHolidayCountries();
  if (!countries.length) return [];
  const items = [];
  for (const country of countries) {
    const map = getHolidayMap(country, year);
    if (!map) continue;
    const label = HOLIDAY_COUNTRIES[country]?.name || country;
    for (const [date, name] of Object.entries(map)) {
      items.push({ type: 'holiday', date, title: `[${country}] ${name}`, meta: `${label} ${t('public holiday')}`, id: `${country}-${date}` });
    }
  }
  return items;
}

/* ------------------------------------------------------------------ */
/* Custom fields (user-defined, per module)                           */
/* ------------------------------------------------------------------ */
const CUSTOM_FIELD_ENTITIES = {
  tasks:     { label: 'Tasks',     containerId: 'taskCustomFields',     defsListId: 'cfDefs_tasks' },
  projects:  { label: 'Projects',  containerId: 'projectCustomFields',  defsListId: 'cfDefs_projects' },
  followups: { label: 'Follow-ups',containerId: 'followupCustomFields', defsListId: 'cfDefs_followups' },
  documents: { label: 'Documents', containerId: 'documentCustomFields', defsListId: 'cfDefs_documents' },
  students:  { label: 'Students',  containerId: 'studentCustomFields',  defsListId: 'cfDefs_students' },
};
const CUSTOM_FIELD_TYPES = [
  { value: 'text', label: 'Text' },
  { value: 'textarea', label: 'Long text' },
  { value: 'number', label: 'Number' },
  { value: 'date', label: 'Date' },
  { value: 'select', label: 'Dropdown' },
  { value: 'checkbox', label: 'Checkbox' },
];

function getCustomFieldDefs(entity) {
  const defs = state.settings.customFieldDefs;
  const list = defs && typeof defs === 'object' ? defs[entity] : null;
  return Array.isArray(list) ? list : [];
}

function normalizeCustomValues(entity, customFields) {
  const defs = getCustomFieldDefs(entity);
  const src = (customFields && typeof customFields === 'object') ? customFields : {};
  const out = {};
  for (const def of defs) {
    const v = src[def.id];
    if (def.type === 'checkbox') out[def.id] = !!v;
    else out[def.id] = (v === undefined || v === null) ? '' : String(v);
  }
  return out;
}

function renderCustomFieldsForm(entity, values = {}) {
  const meta = CUSTOM_FIELD_ENTITIES[entity];
  const container = meta ? document.getElementById(meta.containerId) : null;
  if (!container) return;
  const defs = getCustomFieldDefs(entity);
  if (!defs.length) { container.innerHTML = ''; container.style.display = 'none'; return; }
  container.style.display = '';
  const val = (values && typeof values === 'object') ? values : {};
  container.innerHTML = `
    <div class="custom-fields-block">
      <div class="custom-fields-head">
        <span class="form-label" style="margin:0;">${escapeHTML(t('Custom fields'))}</span>
        <span class="form-hint" style="margin:0;">${escapeHTML(t('Manage in Settings'))}</span>
      </div>
      <div class="form-row custom-fields-grid">
        ${defs.map((def) => customFieldInputHTML(entity, def, val[def.id])).join('')}
      </div>
    </div>`;
}

function customFieldInputHTML(entity, def, value) {
  const id = `cf_${entity}_${def.id}`;
  const req = def.required ? ' <span class="req">*</span>' : '';
  const label = `<label class="form-label" for="${escapeAttr(id)}">${escapeHTML(def.label || t('Field'))}${req}</label>`;
  if (def.type === 'textarea') {
    return `<div class="form-group form-group-full">${label}<textarea id="${escapeAttr(id)}" data-cf-id="${escapeAttr(def.id)}" class="input input-textarea" rows="2" placeholder="${escapeAttr(def.placeholder||'')}">${escapeHTML(value || '')}</textarea></div>`;
  }
  if (def.type === 'select') {
    const opts = String(def.options || '').split(',').map(s=>s.trim()).filter(Boolean);
    const cur = value || '';
    const options = `<option value="">—</option>` + opts.map(o => `<option value="${escapeAttr(o)}" ${o===cur?'selected':''}>${escapeHTML(o)}</option>`).join('');
    return `<div class="form-group">${label}<select id="${escapeAttr(id)}" data-cf-id="${escapeAttr(def.id)}" class="input input-select">${options}</select></div>`;
  }
  if (def.type === 'checkbox') {
    const checked = value ? 'checked' : '';
    return `<div class="form-group"><span class="form-label">${escapeHTML(def.label || t('Field'))}${req}</span><label class="checkbox-row"><input type="checkbox" id="${escapeAttr(id)}" data-cf-id="${escapeAttr(def.id)}" ${checked}> <span>${escapeHTML(def.placeholder || t('Yes'))}</span></label></div>`;
  }
  const type = def.type === 'number' ? 'number' : (def.type === 'date' ? 'date' : 'text');
  const valAttr = (def.type === 'date' ? (value || '') : (value ?? ''));
  return `<div class="form-group">${label}<input type="${type}" id="${escapeAttr(id)}" data-cf-id="${escapeAttr(def.id)}" class="input" value="${escapeAttr(String(valAttr))}" placeholder="${escapeAttr(def.placeholder||'')}"></div>`;
}

function collectCustomFieldsForm(entity) {
  const meta = CUSTOM_FIELD_ENTITIES[entity];
  const container = meta ? document.getElementById(meta.containerId) : null;
  const defs = getCustomFieldDefs(entity);
  const out = {};
  if (!container || !defs.length) return out;
  for (const def of defs) {
    const el = container.querySelector(`[data-cf-id="${CSS.escape(def.id)}"]`);
    if (!el) { out[def.id] = def.type === 'checkbox' ? false : ''; continue; }
    if (def.type === 'checkbox') out[def.id] = !!el.checked;
    else out[def.id] = el.value;
  }
  return out;
}

function validateCustomFields(entity) {
  const meta = CUSTOM_FIELD_ENTITIES[entity];
  const container = meta ? document.getElementById(meta.containerId) : null;
  const defs = getCustomFieldDefs(entity);
  if (!container) return true;
  for (const def of defs) {
    if (!def.required) continue;
    const el = container.querySelector(`[data-cf-id="${CSS.escape(def.id)}"]`);
    if (!el) continue;
    const empty = def.type === 'checkbox' ? !el.checked : !String(el.value || '').trim();
    if (empty) { showToast(`"${def.label}" wajib diisi.`, 'error'); el.focus?.(); return false; }
  }
  return true;
}

function renderCustomFieldsDetail(entity, record) {
  const defs = getCustomFieldDefs(entity);
  const vals = (record && record.customFields && typeof record.customFields === 'object') ? record.customFields : {};
  const rows = defs.map((def) => {
    let v = vals[def.id];
    if (def.type === 'checkbox') v = v ? t('Yes') : t('No');
    else if (def.type === 'date') v = v ? fmtDate(v) : '';
    else v = (v === undefined || v === null) ? '' : String(v);
    if (!v || !String(v).trim()) return '';
    return `<div><span class="detail-field-label">${escapeHTML(def.label || t('Field'))}</span><div class="detail-field-value" style="font-weight:400;white-space:pre-wrap;">${escapeHTML(String(v))}</div></div>`;
  }).filter(Boolean);
  if (!rows.length) return '';
  return `<div class="detail-divider"></div><div class="custom-fields-detail-title">${escapeHTML(t('Custom fields'))}</div><div class="detail-grid">${rows.join('')}</div>`;
}

function renderCustomFieldDefsUI(entity) {
  const meta = CUSTOM_FIELD_ENTITIES[entity];
  const el = meta ? document.getElementById(meta.defsListId) : null;
  if (!el) return;
  const defs = getCustomFieldDefs(entity);
  if (!defs.length) { el.innerHTML = '<p class="form-hint">Belum ada field kustom.</p>'; return; }
  el.innerHTML = defs.map((def, i) => `
    <div class="category-item">
      <span class="category-name">${escapeHTML(def.label || t('Field'))} <span class="cf-type-badge">${escapeHTML(t((CUSTOM_FIELD_TYPES.find((x) => x.value === def.type) || {}).label || def.type))}</span>${def.required ? ' <span class="cf-req-badge">wajib</span>' : ''}</span>
      <div class="cat-actions">
        <button class="row-action-btn" data-cf-edit="${entity}" data-cf-index="${i}" title="${escapeAttr(t('Edit'))}" aria-label="${escapeAttr(t('Edit'))}"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 1 1 3 3L7 19l-4 1 1-4 12.5-12.5Z"/></svg></button>
        <button class="row-action-btn danger" data-cf-del="${entity}" data-cf-index="${i}" title="${escapeAttr(t('Delete'))}" aria-label="${escapeAttr(t('Delete'))}"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M3 6h18M8 6V4h8v2M7 6l1 14h8l1-14"/></svg></button>
      </div>
    </div>`).join('');
  el.querySelectorAll('[data-cf-edit]').forEach((b) => b.addEventListener('click', () => editCustomFieldDef(entity, Number(b.getAttribute('data-cf-index')))));
  el.querySelectorAll('[data-cf-del]').forEach((b) => b.addEventListener('click', () => deleteCustomFieldDef(entity, Number(b.getAttribute('data-cf-index')))));
}

function renderAllCustomFieldDefs() {
  for (const entity of Object.keys(CUSTOM_FIELD_ENTITIES)) renderCustomFieldDefsUI(entity);
}

async function addCustomFieldDef(entity) {
  const labelEl = document.getElementById(`cfLabel_${entity}`);
  const typeEl = document.getElementById(`cfType_${entity}`);
  const optEl = document.getElementById(`cfOptions_${entity}`);
  if (!labelEl) return;
  const label = labelEl.value.trim();
  const type = (typeEl?.value || 'text').trim();
  const options = (optEl?.value || '').trim();
  if (!label) { showToast('Label field wajib diisi.', 'error'); labelEl.focus(); return; }
  if (type === 'select' && !options) { showToast('Opsi dropdown wajib diisi (pisahkan dengan koma).', 'error'); optEl?.focus(); return; }
  const defs = [...getCustomFieldDefs(entity)];
  defs.push({ id: uid(), label, type, options: type === 'select' ? options : '', required: false, placeholder: '' });
  const all = { ...(state.settings.customFieldDefs || {}), [entity]: defs };
  await saveSetting('customFieldDefs', all);
  labelEl.value = ''; if (optEl) optEl.value = '';
  renderCustomFieldDefsUI(entity);
  showToast('Field kustom ditambahkan.', 'success');
}

async function editCustomFieldDef(entity, index) {
  const defs = [...getCustomFieldDefs(entity)];
  const def = defs[index];
  if (!def) return;
  const res = await inputDialog({
    title: 'Edit field kustom',
    label: 'Label field',
    value: def.label,
    okText: 'Lanjut',
    showSecond: def.type === 'select',
    label2: 'Opsi dropdown (pisahkan dengan koma)',
    value2: def.options || '',
  });
  if (!res) return;
  const trimmed = res.value.trim();
  if (!trimmed) return;
  let options = def.options || '';
  if (def.type === 'select') {
    options = (res.value2 || '').trim();
    if (!options) { showToast('Opsi dropdown wajib diisi.', 'error'); return; }
  }
  const required = await confirmDialog({
    title: 'Field wajib?',
    message: `Jadikan "${trimmed}" wajib diisi?`,
    okText: 'Wajib',
    danger: false,
  });
  defs[index] = { ...def, label: trimmed, options, required };
  const all = { ...(state.settings.customFieldDefs || {}), [entity]: defs };
  await saveSetting('customFieldDefs', all);
  renderCustomFieldDefsUI(entity);
  renderAll();
}

async function deleteCustomFieldDef(entity, index) {
  const defs = [...getCustomFieldDefs(entity)];
  const def = defs[index];
  if (!def) return;
  const ok = await confirmDialog({ title: 'Hapus field kustom', message: `Hapus field "${def.label}"? Nilai lama tetap tersimpan tetapi tidak ditampilkan lagi.`, okText: 'Hapus', danger: true });
  if (!ok) return;
  const snapshot = defs.map(cloneData);
  defs.splice(index, 1);
  const all = { ...(state.settings.customFieldDefs || {}), [entity]: defs };
  await saveSetting('customFieldDefs', all);
  renderCustomFieldDefsUI(entity);
  renderAll();
  toastUndo('Field kustom dihapus.', async () => {
    await saveSetting('customFieldDefs', { ...(state.settings.customFieldDefs || {}), [entity]: snapshot });
    renderCustomFieldDefsUI(entity);
  });
}

/* ------------------------------------------------------------------ */
/* Bulk import engine                                                 */
/* ------------------------------------------------------------------ */
const IMPORT_PRIORITY_ALIASES = {
  rendah: 'Low', low: 'Low',
  sedang: 'Medium', medium: 'Medium', normal: 'Medium',
  tinggi: 'High', high: 'High',
  mendesak: 'Urgent', urgent: 'Urgent', segera: 'Urgent',
};

const IMPORT_TASK_STATUS_ALIASES = {
  inbox: 'Inbox', 'kotak masuk': 'Inbox',
  'to do': 'To Do', todo: 'To Do', 'belum dikerjakan': 'To Do', belum: 'To Do',
  'in progress': 'In Progress', inprogress: 'In Progress', proses: 'In Progress', 'sedang dikerjakan': 'In Progress',
  waiting: 'Waiting', wait: 'Waiting', menunggu: 'Waiting',
  done: 'Done', selesai: 'Done', complete: 'Done', completed: 'Done',
  cancelled: 'Cancelled', canceled: 'Cancelled', batal: 'Cancelled', dibatalkan: 'Cancelled',
};

const IMPORT_STUDENT_STATUS_ALIASES = {
  active: 'Active', aktif: 'Active',
  'on hold': 'On Hold', onhold: 'On Hold', ditunda: 'On Hold', hold: 'On Hold',
  completed: 'Completed', selesai: 'Completed', complete: 'Completed', lulus: 'Completed',
  withdrawn: 'Withdrawn', mundur: 'Withdrawn',
  cancelled: 'Cancelled', canceled: 'Cancelled', dibatalkan: 'Cancelled', batal: 'Cancelled',
};

const IMPORT_PROJECT_STATUS_ALIASES = {
  planning: 'Planning', perencanaan: 'Planning', rencana: 'Planning',
  active: 'Active', aktif: 'Active', berjalan: 'Active',
  'on hold': 'On Hold', onhold: 'On Hold', ditunda: 'On Hold', hold: 'On Hold',
  completed: 'Completed', selesai: 'Completed', complete: 'Completed',
  cancelled: 'Cancelled', canceled: 'Cancelled', dibatalkan: 'Cancelled', batal: 'Cancelled',
};

const IMPORT_RECRUITMENT_ALIASES = {
  magang: 'Magang', internship: 'Magang', interns: 'Magang',
  'ikusei shuro': 'Ikusei Shuro', ikusei: 'Ikusei Shuro', ikuseishuro: 'Ikusei Shuro', 'ikusei shuuro': 'Ikusei Shuro',
  tg: 'TG', 'tokutei ginou': 'TG', 'tokutei ginou (tg)': 'TG',
};

const IMPORT_FREQUENCY_ALIASES = {
  daily: 'daily', harian: 'daily', 'setiap hari': 'daily', everyday: 'daily',
  weekly: 'weekly', mingguan: 'weekly', 'setiap minggu': 'weekly',
  monthly: 'monthly', bulanan: 'monthly', 'setiap bulan': 'monthly',
  custom: 'custom', kustom: 'custom', 'custom interval': 'custom', 'custom interval days': 'custom',
  'interval hari': 'custom', 'interval kustom': 'custom', 'tiap hari': 'daily',
};

const IMPORT_DOC_STATUS_ALIASES = {
  'not requested': 'Not Requested', 'belum diminta': 'Not Requested', belum: 'Not Requested',
  requested: 'Requested', diminta: 'Requested',
  waiting: 'Waiting', menunggu: 'Waiting',
  submitted: 'Submitted', 'sudah dikirim': 'Submitted', dikirim: 'Submitted',
  received: 'Received', diterima: 'Received',
  'under review': 'Under Review', 'sedang ditinjau': 'Under Review', review: 'Under Review', ditinjau: 'Under Review',
  'revision required': 'Revision Required', 'perlu revisi': 'Revision Required', revisi: 'Revision Required',
  completed: 'Completed', selesai: 'Completed', complete: 'Completed',
};

const IMPORT_FOLLOWUP_STATUS_ALIASES = {
  'waiting response': 'Waiting Response', menunggu: 'Waiting Response', 'menunggu respons': 'Waiting Response',
  'follow-up due': 'Follow-up Due', 'follow up due': 'Follow-up Due', 'jatuh tempo': 'Follow-up Due',
  'in progress': 'In Progress', proses: 'In Progress', 'sedang dikerjakan': 'In Progress',
  'response received': 'Response Received', 'respons diterima': 'Response Received', dijawab: 'Response Received',
  'no response': 'No Response', 'tidak ada respons': 'No Response',
  completed: 'Completed', selesai: 'Completed', complete: 'Completed',
  cancelled: 'Cancelled', canceled: 'Cancelled', dibatalkan: 'Cancelled', batal: 'Cancelled',
};

const IMPORT_DAY_ALIASES = {
  minggu: 0, min: 0, sunday: 0, sun: 0, '0': 0,
  senin: 1, sen: 1, monday: 1, mon: 1, '1': 1,
  selasa: 2, sel: 2, tuesday: 2, tue: 2, tues: 2, '2': 2,
  rabu: 3, rab: 3, wednesday: 3, wed: 3, '3': 3,
  kamis: 4, kam: 4, thursday: 4, thu: 4, thur: 4, '4': 4,
  jumat: 5, jum: 5, friday: 5, fri: 5, '5': 5,
  sabtu: 6, sab: 6, saturday: 6, sat: 6, '6': 6,
};

const IMPORT_MONTH_ALIASES = {
  jan: 1, january: 1, januari: 1, feb: 2, february: 2, februari: 2, mar: 3, march: 3, maret: 3,
  apr: 4, april: 4, mei: 5, may: 5, jun: 6, june: 6, juni: 6, jul: 7, july: 7, juli: 7,
  agu: 8, agt: 8, agustus: 8, aug: 8, august: 8, sep: 9, sept: 9, september: 9,
  okt: 10, oct: 10, october: 10, oktober: 10, nov: 11, nop: 11, nopember: 11, november: 11,
  des: 12, dec: 12, december: 12, desember: 12,
};

const BULK_IMPORT_MODULES = {};
let bulkImportPreview = null;
const PROJECT_GRID_MIN_ROWS = 3;
const PROJECT_GRID_FIELD_LISTS = {
  recruitmentType: 'projectGridRecruitmentList',
};
const PROJECT_GRID_PLACEHOLDERS = {
  kumiai: 'Nama Kumiai',
  companyName: 'Nama perusahaan',
  recruitmentType: 'Pilih atau ketik',
  toDate: 'DD/MM/YYYY',
  departureDate: 'DD/MM/YYYY',
  description: 'Deskripsi singkat',
};

function impNorm(value) {
  return String(value ?? '').trim();
}

function impNormLoose(value) {
  return impNorm(value).toLowerCase().replace(/\s+/g, ' ');
}

function impNormKey(value) {
  return impNormLoose(value).normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

function impNormHeader(value) {
  return impNormKey(value).replace(/\*/g, ' ').replace(/[^a-z0-9]+/g, ' ').replace(/\s+/g, ' ').trim();
}

function impMakeISO(y, m, d) {
  if (!Number.isInteger(y) || !Number.isInteger(m) || !Number.isInteger(d)) return '';
  if (y < 1000 || y > 9999 || m < 1 || m > 12 || d < 1 || d > 31) return '';
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return '';
  return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

function impExcelSerialToISO(serial) {
  const days = Math.floor(Number(serial));
  if (!Number.isFinite(days) || days < 1 || days > 2958465) return '';
  const dt = new Date(Date.UTC(1899, 11, 30) + days * 86400000);
  if (Number.isNaN(dt.getTime())) return '';
  return impMakeISO(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
}

function impParseDateStrict(raw) {
  const s = impNorm(raw);
  if (!s) return '';
  let t = s;
  // Ignore a trailing time token when a date column accidentally contains a datetime.
  t = t.replace(/[ T]+\d{1,2}[:.]\d{2}(?::\d{2})?\s*$/, '').trim();
  let m;
  if ((m = t.match(/^(\d{4})[\/\-.](\d{1,2})[\/\-.](\d{1,2})$/))) {
    return impMakeISO(Number(m[1]), Number(m[2]), Number(m[3]));
  }
  if ((m = t.match(/^(\d{8})$/))) {
    return impMakeISO(Number(m[1].slice(0, 4)), Number(m[1].slice(4, 6)), Number(m[1].slice(6, 8)));
  }
  if ((m = t.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})$/))) {
    const a = Number(m[1]);
    const b = Number(m[2]);
    let y = Number(m[3]);
    if (m[3].length === 2) y = y >= 70 ? 1900 + y : 2000 + y;
    let day = a;
    let month = b;
    if (a > 12 && b <= 12) { day = a; month = b; }
    else if (b > 12 && a <= 12) { day = b; month = a; }
    return impMakeISO(y, month, day);
  }
  if (/^\d+(?:[.,]\d+)?$/.test(t)) {
    return impExcelSerialToISO(t.replace(',', '.'));
  }
  // Month-name formats: "15 Jan 2026", "15 Januari 2026", "Jan 15, 2026"
  const tokens = t.replace(/[\/.,\-]+/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase().split(' ');
  if (tokens.length === 3) {
    const mon = IMPORT_MONTH_ALIASES[tokens[1]];
    if (mon && /^\d{1,2}$/.test(tokens[0]) && /^\d{2,4}$/.test(tokens[2])) {
      let y = Number(tokens[2]);
      if (tokens[2].length === 2) y = y >= 70 ? 1900 + y : 2000 + y;
      return impMakeISO(y, mon, Number(tokens[0]));
    }
    const monFirst = IMPORT_MONTH_ALIASES[tokens[0]];
    if (monFirst && /^\d{1,2}$/.test(tokens[1]) && /^\d{2,4}$/.test(tokens[2])) {
      let y = Number(tokens[2]);
      if (tokens[2].length === 2) y = y >= 70 ? 1900 + y : 2000 + y;
      return impMakeISO(y, monFirst, Number(tokens[1]));
    }
  }
  return '';
}

function impParseDate(raw) {
  const s = impNorm(raw);
  if (!s) return { ok: true, value: '' };
  const iso = impParseDateStrict(s);
  if (!iso) return { ok: false, value: '', error: `Tanggal tidak valid: "${s}".` };
  return { ok: true, value: iso };
}

function impParseTime(raw) {
  const s = impNorm(raw);
  if (!s) return { ok: true, value: '' };
  let m;
  if (/^0?[.,]\d+$/.test(s)) {
    const frac = Number(s.replace(',', '.'));
    if (Number.isFinite(frac) && frac >= 0 && frac < 1) {
      const total = Math.round(frac * 24 * 60);
      const hh = Math.floor(total / 60) % 24;
      const mm = total % 60;
      return { ok: true, value: `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}` };
    }
  }
  if ((m = s.match(/^(\d{1,2})(?:[:.](\d{2}))?(?::(\d{2}))?\s*(am|pm)$/i))) {
    let hh = Number(m[1]);
    const mm = m[2] !== undefined ? Number(m[2]) : 0;
    if (hh < 1 || hh > 12 || mm > 59) return { ok: false, value: '', error: `Jam tidak valid: "${s}".` };
    const ap = m[4].toLowerCase();
    if (ap === 'am') hh = hh === 12 ? 0 : hh;
    else hh = hh === 12 ? 12 : hh + 12;
    return { ok: true, value: `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}` };
  }
  if (/^\d{1,2}$/.test(s)) {
    const hh = Number(s);
    if (hh >= 0 && hh <= 23) return { ok: true, value: `${String(hh).padStart(2, '0')}:00` };
  }
  if ((m = s.match(/^(\d{1,2})[:.](\d{2})(?::(\d{2}))?$/))) {
    const hh = Number(m[1]);
    const mm = Number(m[2]);
    if (hh > 23 || mm > 59) return { ok: false, value: '', error: `Jam tidak valid: "${s}".` };
    return { ok: true, value: `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}` };
  }
  return { ok: false, value: '', error: `Jam tidak valid: "${s}".` };
}

function impParseDateTime(raw) {
  const s = impNorm(raw);
  if (!s) return { ok: true, value: '' };
  // Excel serial date with a fractional day (e.g. 46023.5 -> 12:00).
  const serialMatch = s.match(/^(\d+)[.,](\d+)$/);
  if (serialMatch) {
    const iso = impExcelSerialToISO(serialMatch[1]);
    if (!iso) return { ok: false, value: '', error: `Tanggal/pengingat tidak valid: "${s}".` };
    const frac = Number(`0.${serialMatch[2]}`);
    const total = Math.round(frac * 24 * 60);
    const [y, mo, da] = iso.split('-').map(Number);
    const dt = new Date(y, mo - 1, da, Math.floor(total / 60) % 24, total % 60, 0, 0);
    if (Number.isNaN(dt.getTime())) return { ok: false, value: '', error: `Tanggal/pengingat tidak valid: "${s}".` };
    return { ok: true, value: dt.toISOString() };
  }
  let datePart = s;
  let timePart = '';
  const m = s.match(/^(.*?)[ T]+(\d{1,2}[:.]\d{2}(?::\d{2})?(?:\s*(?:am|pm))?|\d{1,2}\s*(?:am|pm))$/i);
  if (m) {
    datePart = m[1].trim();
    timePart = m[2].trim();
  }
  const d = impParseDate(datePart);
  if (!d.ok) return { ok: false, value: '', error: `Tanggal/pengingat tidak valid: "${s}".` };
  const t = impParseTime(timePart);
  if (!t.ok) return { ok: false, value: '', error: `Tanggal/pengingat tidak valid: "${s}".` };
  const [y, mo, da] = d.value.split('-').map(Number);
  const [hh, mm] = (t.value || '00:00').split(':').map(Number);
  const dt = new Date(y, mo - 1, da, hh || 0, mm || 0, 0, 0);
  if (Number.isNaN(dt.getTime())) return { ok: false, value: '', error: `Tanggal/pengingat tidak valid: "${s}".` };
  return { ok: true, value: dt.toISOString() };
}

function impParseBool(raw) {
  const s = impNorm(raw);
  if (!s) return { ok: true, value: null };
  const k = impNormKey(s);
  if (['true', '1', 'yes', 'y', 'ya', 'aktif', 'active', 'enabled', 'on'].includes(k)) return { ok: true, value: true };
  if (['false', '0', 'no', 'n', 'tidak', 'nonaktif', 'non aktif', 'inactive', 'disabled', 'off'].includes(k)) return { ok: true, value: false };
  return { ok: false, value: null, error: `Nilai Aktif tidak valid: "${s}" (gunakan Ya/Tidak).` };
}

function impMatchOption(raw, allowed, aliases = {}) {
  const s = impNorm(raw);
  if (!s) return { ok: true, value: '' };
  const k = impNormKey(s);
  for (const a of allowed) {
    if (impNormKey(a) === k) return { ok: true, value: a };
  }
  if (aliases) {
    const mapped = aliases[k] || aliases[impNormLoose(s)];
    if (mapped) {
      const found = allowed.find((a) => impNormKey(a) === impNormKey(mapped));
      return { ok: true, value: found || mapped };
    }
  }
  return { ok: false, value: s };
}

function impStatusAliases(allowed, extra = {}) {
  const out = { ...extra };
  for (const [canonical, idLabel] of Object.entries(STATUS_LABELS_ID)) {
    if (!allowed.includes(canonical)) continue;
    const key = impNormKey(idLabel);
    if (key && !(key in out)) out[key] = canonical;
  }
  return out;
}

function impResolveCategory(raw) {
  const s = impNorm(raw);
  if (!s) return { ok: true, value: '' };
  const hit = state.categories.find((c) => c.id === s || impNormKey(c.name) === impNormKey(s));
  if (hit) return { ok: true, value: hit.id };
  return { ok: false, value: s, error: `Kategori tidak ditemukan: "${s}".` };
}

function impFindProject(raw) {
  const s = impNorm(raw);
  if (!s) return null;
  return state.projects.find((p) => p.id === s || impNormKey(p.name) === impNormKey(s)) || null;
}

function impFindStudent(raw) {
  const s = impNorm(raw);
  if (!s) return null;
  return state.students.find((st) => st.id === s || impNormKey(st.name) === impNormKey(s) || (st.internalCode && impNormKey(st.internalCode) === impNormKey(s))) || null;
}

function impFindTask(raw) {
  const s = impNorm(raw);
  if (!s) return null;
  return state.tasks.find((t) => t.id === s || impNormKey(t.title) === impNormKey(s)) || null;
}

function impRefKey(raw, kind) {
  const s = impNorm(raw);
  if (!s) return 'none';
  const rec = kind === 'project' ? impFindProject(s) : kind === 'student' ? impFindStudent(s) : impFindTask(s);
  if (rec) return `${kind === 'project' ? 'p' : kind === 'student' ? 's' : 't'}:${rec.id}`;
  return `x:${impNormKey(s)}`;
}

function impRecordRefKey(id, kind) {
  const clean = impNorm(id);
  if (!clean) return 'none';
  return `${kind === 'project' ? 'p' : kind === 'student' ? 's' : 't'}:${clean}`;
}

function createImportContext(storeItems) {
  return { index: new Map(), storeItems };
}

function impRegisterRecordKeys(ctx, keys, record) {
  for (const key of keys || []) {
    if (key) ctx.index.set(key, record);
  }
}

function impParseDelimited(text) {
  const src = String(text || '').replace(/^\uFEFF/, '');
  const firstLine = src.split(/\r?\n/).find((l) => l.trim() !== '') || '';
  const counts = { '\t': 0, ';': 0, ',': 0 };
  let inQ = false;
  for (let i = 0; i < firstLine.length; i++) {
    const ch = firstLine[i];
    if (ch === '"') { inQ = !inQ; continue; }
    if (!inQ && ch in counts) counts[ch]++;
  }
  let delimiter = ',';
  let best = 0;
  for (const d of ['\t', ';', ',']) {
    if (counts[d] > best) { best = counts[d]; delimiter = d; }
  }
  if (firstLine.includes('\t')) delimiter = '\t';
  else if (best > 0) {
    if (counts[';'] > counts[',']) delimiter = ';';
    else delimiter = ',';
  }
  const rows = [];
  let row = [];
  let cell = '';
  let inQuotes = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (inQuotes) {
      if (ch === '"') {
        if (src[i + 1] === '"') { cell += '"'; i++; }
        else inQuotes = false;
      } else cell += ch;
      continue;
    }
    if (ch === '"' && cell === '') { inQuotes = true; continue; }
    if (ch === delimiter) { row.push(cell); cell = ''; continue; }
    if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && src[i + 1] === '\n') i++;
      row.push(cell); cell = '';
      if (row.some((c) => String(c).trim() !== '')) rows.push(row);
      row = [];
      continue;
    }
    cell += ch;
  }
  if (cell !== '' || row.length) {
    row.push(cell);
    if (row.some((c) => String(c).trim() !== '')) rows.push(row);
  }
  return { rows, delimiter };
}

function impMapHeaders(headerCells, mod, relaxRequired = false) {
  const aliasToField = new Map();
  for (const col of mod.columns) {
    const aliases = [col.label, col.field, ...(col.aliases || [])];
    for (const a of aliases) {
      const k = impNormHeader(a);
      if (k && !aliasToField.has(k)) aliasToField.set(k, col.field);
    }
  }
  const fieldIndex = {};
  headerCells.forEach((cell, idx) => {
    const key = impNormHeader(cell);
    const field = aliasToField.get(key);
    if (field && !(field in fieldIndex)) fieldIndex[field] = idx;
  });
  const presentFields = mod.columns.filter((c) => c.field in fieldIndex).map((c) => c.field);
  const missingRequired = mod.columns.filter((c) => c.required && !(c.field in fieldIndex)).map((c) => c.label);
  const errors = [];
  if (!presentFields.length) errors.push('Baris pertama harus berisi nama kolom yang dikenali.');
  if (presentFields.length && missingRequired.length && !relaxRequired) errors.push(`Kolom wajib belum ada: ${missingRequired.join(', ')}.`);
  return { fieldIndex, presentFields, errors };
}

function impApplyTextField(values, field, data, isUpdate) {
  const v = impNorm(values[field]);
  if (v) data[field] = v;
  else if (!isUpdate) data[field] = '';
}

function impApplyOptionField(values, field, label, allowed, aliases, defaultValue, data, errors, isUpdate) {
  const raw = impNorm(values[field]);
  if (!raw) {
    if (!isUpdate && defaultValue !== undefined) data[field] = defaultValue;
    return;
  }
  const r = impMatchOption(raw, allowed, aliases);
  if (!r.ok) errors.push(`${label} tidak dikenal: "${raw}".`);
  else data[field] = r.value;
}

function impApplyDateField(values, field, label, data, errors, isUpdate) {
  const raw = impNorm(values[field]);
  if (!raw) {
    if (!isUpdate) data[field] = '';
    return;
  }
  const r = impParseDate(raw);
  if (!r.ok) errors.push(`${label}: ${r.error}`);
  else data[field] = r.value;
}

function impApplyTimeField(values, field, label, data, errors, isUpdate) {
  const raw = impNorm(values[field]);
  if (!raw) {
    if (!isUpdate) data[field] = '';
    return;
  }
  const r = impParseTime(raw);
  if (!r.ok) errors.push(`${label}: ${r.error}`);
  else data[field] = r.value;
}

function impApplyDateTimeField(values, field, label, data, errors, isUpdate) {
  const raw = impNorm(values[field]);
  if (!raw) {
    if (!isUpdate) data[field] = '';
    return;
  }
  const r = impParseDateTime(raw);
  if (!r.ok) errors.push(`${label}: ${r.error}`);
  else data[field] = r.value;
}

BULK_IMPORT_MODULES.students = {
  key: 'students',
  label: 'Siswa',
  entityType: 'student',
  store: 'students',
  fileSlug: 'siswa',
  duplicateHint: 'Kode jika diisi; jika tidak, Nama + Perusahaan',
  columns: [
    { field: 'name', label: 'Nama', required: true, aliases: ['name', 'nama siswa', 'student', 'student name', 'nama lengkap', 'full name', 'siswa'] },
    { field: 'internalCode', label: 'Kode', aliases: ['code', 'kode internal', 'internal code', 'id siswa', 'student code', 'kode siswa', 'nomor', 'no', 'nis'] },
    { field: 'companyName', label: 'Perusahaan', aliases: ['company', 'company name', 'nama perusahaan', 'perusahaan tujuan', 'instansi'] },
    { field: 'programType', label: 'Program', aliases: ['program type', 'jenis program', 'tipe program', 'jenis rekrutmen', 'recruitment type'] },
    { field: 'currentStage', label: 'Tahap', aliases: ['stage', 'current stage', 'tahap saat ini', 'status tahap'] },
    { field: 'status', label: 'Status', aliases: ['student status', 'status siswa'] },
    { field: 'kumiai', label: 'Kumiai', aliases: ['nama kumiai'] },
    { field: 'jobCategory', label: 'Kategori pekerjaan', aliases: ['job category', 'kategori', 'pekerjaan', 'job'] },
    { field: 'notes', label: 'Catatan', aliases: ['notes', 'note', 'keterangan', 'memo'] },
  ],
  keys(values) {
    const code = impNorm(values.internalCode);
    if (code) return [`code:${impNormKey(code)}`];
    const name = impNorm(values.name);
    const company = impNorm(values.companyName);
    if (!name && !company) return [];
    return [`nc:${impNormKey(name)}|${impNormKey(company)}`];
  },
  recordKeys(rec) {
    const keys = [];
    if (impNorm(rec.internalCode)) keys.push(`code:${impNormKey(rec.internalCode)}`);
    if (impNorm(rec.name) || impNorm(rec.companyName)) keys.push(`nc:${impNormKey(rec.name)}|${impNormKey(rec.companyName)}`);
    return keys;
  },
  build(values, ctx, isUpdate) {
    const errors = [];
    const data = {};
    const name = impNorm(values.name);
    if (name) data.name = name;
    else if (!isUpdate) errors.push('Nama wajib diisi.');
    impApplyTextField(values, 'internalCode', data, isUpdate);
    impApplyTextField(values, 'companyName', data, isUpdate);
    const allowedPrograms = [...new Set([...RECRUITMENT_TYPES, ...state.students.map((s) => impNorm(s.programType)).filter(Boolean)])];
    impApplyOptionField(values, 'programType', 'Program', allowedPrograms, IMPORT_RECRUITMENT_ALIASES, '', data, errors, isUpdate);
    const statusAllowed = ['Active', 'On Hold', 'Completed', 'Withdrawn', 'Cancelled'];
    impApplyOptionField(values, 'status', 'Status', statusAllowed, { ...impStatusAliases(statusAllowed), ...IMPORT_STUDENT_STATUS_ALIASES }, 'Active', data, errors, isUpdate);
    const stageRaw = impNorm(values.currentStage);
    if (stageRaw) {
      const stages = getStages();
      const stageMatch = stages.find((st) => impNormKey(st) === impNormKey(stageRaw) || impNormKey(stageLabel(st, 'id')) === impNormKey(stageRaw) || impNormKey(stageLabel(st, 'en')) === impNormKey(stageRaw))
        || state.students.map((s) => impNorm(s.currentStage)).find((st) => st && impNormKey(st) === impNormKey(stageRaw));
      if (stageMatch) data.currentStage = stages.includes(stageMatch) ? stageMatch : stageMatch;
      else errors.push(`Tahap tidak dikenal: "${stageRaw}".`);
    } else if (!isUpdate) {
      data.currentStage = getStages()[0] || '';
    }
    impApplyTextField(values, 'kumiai', data, isUpdate);
    impApplyTextField(values, 'jobCategory', data, isUpdate);
    impApplyTextField(values, 'notes', data, isUpdate);
    if (errors.length) return { errors };
    if (isUpdate) return { patch: data };
    return {
      record: {
        name: data.name || '',
        internalCode: data.internalCode || '',
        companyName: data.companyName || '',
        jobCategory: data.jobCategory || '',
        programType: data.programType || '',
        currentStage: data.currentStage || '',
        status: data.status || 'Active',
        notes: data.notes || '',
        kumiai: data.kumiai || '',
        customFields: {},
      },
    };
  },
};

BULK_IMPORT_MODULES.tasks = {
  key: 'tasks',
  label: 'Tugas / Kotak Masuk',
  entityType: 'task',
  store: 'tasks',
  fileSlug: 'tasks',
  duplicateHint: 'Judul + Proyek',
  columns: [
    { field: 'title', label: 'Judul', required: true, aliases: ['title', 'judul task', 'task', 'nama task', 'task title', 'tugas'] },
    { field: 'description', label: 'Deskripsi', aliases: ['description', 'desc', 'detail', 'keterangan'] },
    { field: 'status', label: 'Status', aliases: ['status task', 'task status'] },
    { field: 'priority', label: 'Prioritas', aliases: ['priority', 'urgensi'] },
    { field: 'categoryId', label: 'Kategori', aliases: ['category', 'kategori task', 'task category'] },
    { field: 'projectId', label: 'Proyek', aliases: ['project', 'nama project', 'nama proyek', 'project name', 'project terkait', 'proyek terkait'] },
    { field: 'studentId', label: 'Siswa', aliases: ['student', 'nama siswa', 'student name', 'siswa terkait', 'mahasiswa'] },
    { field: 'startDate', label: 'Mulai', aliases: ['tanggal mulai', 'start', 'start date', 'tgl mulai'] },
    { field: 'dueDate', label: 'Tenggat', aliases: ['deadline', 'due', 'due date', 'tenggat waktu', 'batas waktu', 'tgl tenggat', 'target selesai'] },
    { field: 'relatedPerson', label: 'Terkait', aliases: ['related', 'related person', 'orang terkait', 'kontak', 'contact', 'pihak terkait'] },
    { field: 'tags', label: 'Tag', aliases: ['tags', 'label'] },
    { field: 'notes', label: 'Catatan', aliases: ['notes', 'note', 'keterangan', 'memo'] },
  ],
  keys(values) {
    const title = impNorm(values.title);
    if (!title) return [];
    const raw = impNorm(values.projectId);
    const pk = raw ? ((() => { const p = impFindProject(raw); return p ? `p:${p.id}` : `x:${impNormKey(raw)}`; })()) : 'none';
    return [`tp:${impNormKey(title)}|${pk}`];
  },
  recordKeys(rec) {
    if (!impNorm(rec.title)) return [];
    return [`tp:${impNormKey(rec.title)}|${rec.projectId ? `p:${rec.projectId}` : 'none'}`];
  },
  build(values, ctx, isUpdate, opts) {
    const errors = [];
    const data = {};
    const title = impNorm(values.title);
    if (!title) errors.push('Judul wajib diisi.');
    else data.title = title;
    impApplyTextField(values, 'description', data, isUpdate);
    const statusAllowed = ['Inbox', 'To Do', 'In Progress', 'Waiting', 'Done', 'Cancelled'];
    impApplyOptionField(values, 'status', 'Status', statusAllowed, { ...impStatusAliases(statusAllowed), ...IMPORT_TASK_STATUS_ALIASES }, 'To Do', data, errors, isUpdate);
    const priorityAllowed = ['Low', 'Medium', 'High', 'Urgent'];
    impApplyOptionField(values, 'priority', 'Prioritas', priorityAllowed, IMPORT_PRIORITY_ALIASES, 'Medium', data, errors, isUpdate);
    const catRaw = impNorm(values.categoryId);
    if (catRaw) {
      const r = impResolveCategory(catRaw);
      if (!r.ok) errors.push(r.error);
      else data.categoryId = r.value;
    } else if (!isUpdate) data.categoryId = '';
    const projRaw = impNorm(values.projectId);
    if (projRaw) {
      const p = impFindProject(projRaw);
      if (!p) errors.push(`Proyek tidak ditemukan: "${projRaw}".`);
      else data.projectId = p.id;
    } else if (!isUpdate) data.projectId = '';
    const studRaw = impNorm(values.studentId);
    if (studRaw) {
      const st = impFindStudent(studRaw);
      if (!st) errors.push(`Siswa tidak ditemukan: "${studRaw}".`);
      else data.studentId = st.id;
    } else if (!isUpdate) data.studentId = '';
    impApplyDateField(values, 'startDate', 'Tanggal mulai', data, errors, isUpdate);
    impApplyDateField(values, 'dueDate', 'Tenggat', data, errors, isUpdate);
    impApplyTextField(values, 'relatedPerson', data, isUpdate);
    impApplyTextField(values, 'tags', data, isUpdate);
    impApplyTextField(values, 'notes', data, isUpdate);
    if (errors.length) return { errors };
    if (isUpdate) return { patch: data };
    const status = data.status || 'To Do';
    return {
      record: {
        title: data.title || '',
        description: data.description || '',
        categoryId: data.categoryId || '',
        priority: data.priority || 'Medium',
        status,
        startDate: data.startDate || '',
        dueDate: data.dueDate || '',
        completedAt: status === 'Done' ? (opts && opts.now) || nowISO() : '',
        projectId: data.projectId || '',
        studentId: data.studentId || '',
        documentId: '',
        relatedPerson: data.relatedPerson || '',
        notes: data.notes || '',
        reminderDate: '',
        tags: data.tags || '',
        archivedAt: '',
        customFields: {},
      },
    };
  },
  afterUpdate(rec, base, values, ctx, now) {
    if (rec.status === 'Done') rec.completedAt = base.completedAt || now;
    else rec.completedAt = '';
  },
};

BULK_IMPORT_MODULES.documents = {
  key: 'documents',
  label: 'Dokumen',
  entityType: 'document',
  store: 'documents',
  fileSlug: 'dokumen',
  duplicateHint: 'Nama dokumen + Proyek + Siswa',
  columns: [
    { field: 'documentName', label: 'Nama dokumen', required: true, aliases: ['nama dokumen', 'document name', 'dokumen', 'document', 'nama file', 'judul dokumen'] },
    { field: 'documentType', label: 'Jenis', aliases: ['jenis dokumen', 'tipe dokumen', 'document type', 'type', 'tipe', 'kategori dokumen'] },
    { field: 'status', label: 'Status', aliases: ['status dokumen', 'document status'] },
    { field: 'companyName', label: 'Perusahaan', aliases: ['company', 'company name', 'nama perusahaan'] },
    { field: 'studentId', label: 'Siswa', aliases: ['student', 'nama siswa', 'student name', 'siswa terkait'] },
    { field: 'projectId', label: 'Proyek', aliases: ['project', 'nama project', 'nama proyek', 'project name', 'project terkait'] },
    { field: 'requestDate', label: 'Tanggal permintaan', aliases: ['tanggal request', 'tgl request', 'request date', 'tanggal diminta', 'tanggal permintaan', 'diminta'] },
    { field: 'receivedDate', label: 'Tanggal diterima', aliases: ['tanggal diterima', 'tgl diterima', 'received date', 'diterima', 'tanggal terima'] },
    { field: 'dueDate', label: 'Tenggat', aliases: ['tenggat', 'deadline', 'due date', 'batas waktu', 'tenggat waktu', 'target selesai'] },
    { field: 'fileUrl', label: 'URL file', aliases: ['url file', 'url', 'link', 'link file', 'file url', 'file', 'url dokumen', 'tautan'] },
    { field: 'notes', label: 'Catatan', aliases: ['notes', 'note', 'keterangan', 'memo'] },
  ],
  keys(values) {
    const name = impNorm(values.documentName);
    if (!name) return [];
    return [`doc:${impNormKey(name)}|${impRefKey(values.projectId, 'project')}|${impRefKey(values.studentId, 'student')}`];
  },
  recordKeys(rec) {
    if (!impNorm(rec.documentName)) return [];
    return [`doc:${impNormKey(rec.documentName)}|${impRecordRefKey(rec.projectId, 'project')}|${impRecordRefKey(rec.studentId, 'student')}`];
  },
  build(values, ctx, isUpdate) {
    const errors = [];
    const data = {};
    const name = impNorm(values.documentName);
    if (!name) errors.push('Nama dokumen wajib diisi.');
    else data.documentName = name;
    const docTypes = [...new Set([...getDocumentTypes(), ...state.documents.map((d) => impNorm(d.documentType)).filter(Boolean)])];
    impApplyOptionField(values, 'documentType', 'Jenis dokumen', docTypes, {}, docTypes[0] || '', data, errors, isUpdate);
    const statuses = [...new Set([...getDocumentStatuses(), ...state.documents.map((d) => impNorm(d.status)).filter(Boolean)])];
    impApplyOptionField(values, 'status', 'Status', statuses, { ...impStatusAliases(statuses), ...IMPORT_DOC_STATUS_ALIASES }, 'Not Requested', data, errors, isUpdate);
    impApplyTextField(values, 'companyName', data, isUpdate);
    const studRaw = impNorm(values.studentId);
    if (studRaw) {
      const st = impFindStudent(studRaw);
      if (!st) errors.push(`Siswa tidak ditemukan: "${studRaw}".`);
      else data.studentId = st.id;
    } else if (!isUpdate) data.studentId = '';
    const projRaw = impNorm(values.projectId);
    if (projRaw) {
      const p = impFindProject(projRaw);
      if (!p) errors.push(`Proyek tidak ditemukan: "${projRaw}".`);
      else data.projectId = p.id;
    } else if (!isUpdate) data.projectId = '';
    impApplyDateField(values, 'requestDate', 'Tanggal request', data, errors, isUpdate);
    impApplyDateField(values, 'receivedDate', 'Tanggal diterima', data, errors, isUpdate);
    impApplyDateField(values, 'dueDate', 'Tenggat', data, errors, isUpdate);
    impApplyTextField(values, 'fileUrl', data, isUpdate);
    impApplyTextField(values, 'notes', data, isUpdate);
    if (errors.length) return { errors };
    if (isUpdate) return { patch: data };
    return {
      record: {
        documentName: data.documentName || '',
        documentType: data.documentType || docTypes[0] || '',
        studentId: data.studentId || '',
        projectId: data.projectId || '',
        companyName: data.companyName || '',
        status: data.status || 'Not Requested',
        requestDate: data.requestDate || '',
        receivedDate: data.receivedDate || '',
        dueDate: data.dueDate || '',
        fileUrl: data.fileUrl || '',
        notes: data.notes || '',
        customFields: {},
      },
    };
  },
};

BULK_IMPORT_MODULES.followups = {
  key: 'followups',
  label: 'Tindak Lanjut',
  entityType: 'followup',
  store: 'followups',
  fileSlug: 'followups',
  duplicateHint: 'Judul + Perusahaan',
  columns: [
    { field: 'title', label: 'Judul', required: true, aliases: ['title', 'judul follow up', 'judul follow-up', 'follow up', 'followup', 'topik', 'subject', 'perihal'] },
    { field: 'companyName', label: 'Perusahaan', aliases: ['company', 'company name', 'nama perusahaan'] },
    { field: 'contactPerson', label: 'Kontak', aliases: ['contact', 'contact person', 'pic', 'narahubung', 'nama kontak'] },
    { field: 'communicationType', label: 'Jenis komunikasi', aliases: ['jenis', 'tipe komunikasi', 'communication type', 'tipe', 'type', 'channel', 'media'] },
    { field: 'status', label: 'Status', aliases: ['status follow up', 'status follow-up', 'followup status'] },
    { field: 'lastContactDate', label: 'Kontak terakhir', aliases: ['tanggal kontak terakhir', 'last contact', 'last contact date', 'terakhir dihubungi'] },
    { field: 'nextFollowUpDate', label: 'Follow-up berikutnya', aliases: ['follow up berikutnya', 'follow-up berikutnya', 'followup berikutnya', 'next follow up', 'next follow-up', 'next follow up date', 'tanggal follow up berikutnya'] },
    { field: 'relatedTaskId', label: 'Tugas terkait', aliases: ['task terkait', 'tugas terkait', 'related task', 'task', 'tugas', 'related task id'] },
    { field: 'notes', label: 'Catatan', aliases: ['notes', 'note', 'keterangan', 'memo'] },
  ],
  keys(values) {
    const title = impNorm(values.title);
    if (!title) return [];
    return [`fu:${impNormKey(title)}|${impNormKey(values.companyName)}`];
  },
  recordKeys(rec) {
    if (!impNorm(rec.title)) return [];
    return [`fu:${impNormKey(rec.title)}|${impNormKey(rec.companyName)}`];
  },
  build(values, ctx, isUpdate) {
    const errors = [];
    const data = {};
    const title = impNorm(values.title);
    if (!title) errors.push('Judul wajib diisi.');
    else data.title = title;
    impApplyTextField(values, 'companyName', data, isUpdate);
    impApplyTextField(values, 'contactPerson', data, isUpdate);
    const types = [...new Set([...getFollowupTypes(), ...state.followups.map((f) => impNorm(f.communicationType)).filter(Boolean)])];
    const typeAliases = {
      wa: 'WhatsApp', 'whats app': 'WhatsApp', whatsapp: 'WhatsApp',
      email: 'Email', surel: 'Email', phone: 'Phone', telepon: 'Phone', telp: 'Phone',
      meeting: 'Meeting', 'tatap muka': 'Meeting', pertemuan: 'Meeting',
      'document request': 'Document Request', 'permintaan dokumen': 'Document Request',
      other: 'Other', lainnya: 'Other', line: 'LINE',
    };
    impApplyOptionField(values, 'communicationType', 'Jenis komunikasi', types, typeAliases, 'Email', data, errors, isUpdate);
    const statuses = [...new Set([...getFollowupStatuses(), ...state.followups.map((f) => impNorm(f.status)).filter(Boolean)])];
    impApplyOptionField(values, 'status', 'Status', statuses, { ...impStatusAliases(statuses), ...IMPORT_FOLLOWUP_STATUS_ALIASES }, 'Waiting Response', data, errors, isUpdate);
    impApplyDateField(values, 'lastContactDate', 'Kontak terakhir', data, errors, isUpdate);
    impApplyDateField(values, 'nextFollowUpDate', 'Follow-up berikutnya', data, errors, isUpdate);
    const taskRaw = impNorm(values.relatedTaskId);
    if (taskRaw) {
      const task = impFindTask(taskRaw);
      if (!task) errors.push(`Tugas terkait tidak ditemukan: "${taskRaw}".`);
      else data.relatedTaskId = task.id;
    } else if (!isUpdate) data.relatedTaskId = '';
    impApplyTextField(values, 'notes', data, isUpdate);
    if (errors.length) return { errors };
    if (isUpdate) return { patch: data };
    return {
      record: {
        title: data.title || '',
        companyName: data.companyName || '',
        contactPerson: data.contactPerson || '',
        communicationType: data.communicationType || 'Email',
        lastContactDate: data.lastContactDate || '',
        nextFollowUpDate: data.nextFollowUpDate || '',
        status: data.status || 'Waiting Response',
        relatedTaskId: data.relatedTaskId || '',
        notes: data.notes || '',
        customFields: {},
      },
    };
  },
};

BULK_IMPORT_MODULES.projects = {
  key: 'projects',
  label: 'Project Track',
  entityType: 'project',
  store: 'projects',
  fileSlug: 'projects',
  duplicateHint: 'Kumiai + Perusahaan + Tanggal TO',
  columns: [
    { field: 'kumiai', label: 'Kumiai', aliases: ['nama kumiai'] },
    { field: 'companyName', label: 'Perusahaan', aliases: ['company', 'company name', 'nama perusahaan'] },
    { field: 'recruitmentType', label: 'Jenis rekrutmen', aliases: ['recruitment type', 'jenis', 'tipe rekrutmen', 'program'] },
    { field: 'toDate', label: 'Tanggal TO', aliases: ['tanggal to', 'tanggal turun to', 'tgl to', 'tgl turun to', 'to date', 'tanggal turun', 'turun to'] },
    { field: 'departureDate', label: 'Rencana keberangkatan', aliases: ['keberangkatan', 'tanggal keberangkatan', 'departure', 'departure date', 'rencana berangkat', 'berangkat'] },
    { field: 'description', label: 'Deskripsi', aliases: ['description', 'desc', 'keterangan'] },
  ],
  keys(values) {
    const out = [];
    const rawName = impNorm(values.name);
    const k = impNorm(values.kumiai);
    const c = impNorm(values.companyName);
    const toRaw = impNorm(values.toDate);
    const tr = toRaw ? impParseDate(toRaw) : { ok: true, value: '' };
    const to = tr.ok ? tr.value : toRaw;
    if (rawName) out.push(`name:${impNormKey(rawName)}`);
    else if (k || c || to) {
      const auto = buildProjectTitle({ kumiai: k, companyName: c, toDate: tr.ok ? tr.value : '' });
      if (auto) out.push(`name:${impNormKey(auto)}`);
    }
    if (k || c || to) out.push(`fb:${impNormKey(k)}|${impNormKey(c)}|${to || ''}`);
    return out;
  },
  recordKeys(rec) {
    const out = [];
    if (impNorm(rec.name)) out.push(`name:${impNormKey(rec.name)}`);
    const k = impNorm(rec.kumiai);
    const c = impNorm(rec.companyName);
    const to = impNorm(rec.toDate);
    if (k || c || to) out.push(`fb:${impNormKey(k)}|${impNormKey(c)}|${to}`);
    return out;
  },
  build(values, ctx, isUpdate, opts) {
    const errors = [];
    const data = {};
    const target = opts && opts.target;
    const rawName = impNorm(values.name);
    const kumiaiRaw = impNorm(values.kumiai);
    const companyRaw = impNorm(values.companyName);
    const toRaw = impNorm(values.toDate);
    let toIso = '';
    if (toRaw) {
      const r = impParseDate(toRaw);
      if (!r.ok) errors.push(`Tanggal TO: ${r.error}`);
      else toIso = r.value;
    }
    if (isUpdate) {
      if (rawName) data.name = rawName;
      else if (target && (kumiaiRaw || companyRaw || toRaw)) {
        const mergedK = kumiaiRaw || getProjectKumiai(target);
        const mergedC = companyRaw || target.companyName || '';
        const mergedTo = toRaw ? (toIso || target.toDate || '') : (target.toDate || '');
        const oldAuto = buildProjectTitle({ kumiai: getProjectKumiai(target), companyName: target.companyName || '', toDate: target.toDate || '' });
        const newAuto = buildProjectTitle({ kumiai: mergedK, companyName: mergedC, toDate: mergedTo });
        if (newAuto && (!target.name || target.name === oldAuto)) data.name = newAuto;
      }
    } else {
      const autoName = rawName || buildProjectTitle({ kumiai: kumiaiRaw, companyName: companyRaw, toDate: toIso });
      if (autoName) data.name = autoName;
      else errors.push('Isi Kumiai, Perusahaan, atau Tanggal TO agar nama proyek dapat dibuat.');
    }
    impApplyTextField(values, 'kumiai', data, isUpdate);
    impApplyTextField(values, 'companyName', data, isUpdate);
    impApplyOptionField(values, 'recruitmentType', 'Jenis rekrutmen', RECRUITMENT_TYPES, IMPORT_RECRUITMENT_ALIASES, 'Magang', data, errors, isUpdate);
    if (toIso) data.toDate = toIso;
    else if (!isUpdate) data.toDate = '';
    impApplyDateField(values, 'departureDate', 'Rencana keberangkatan', data, errors, isUpdate);
    impApplyTextField(values, 'description', data, isUpdate);
    if (errors.length) return { errors };
    if (isUpdate) return { patch: data };
    return {
      record: {
        name: data.name || '',
        description: data.description || '',
        status: 'Active',
        startDate: '',
        dueDate: '',
        priority: 'Medium',
        recruitmentType: data.recruitmentType || 'Magang',
        kumiai: data.kumiai || '',
        companyName: data.companyName || '',
        toDate: data.toDate || '',
        departureDate: data.departureDate || '',
        completedAt: '',
        customFields: {},
        workflow: [],
      },
    };
  },
  afterInsert(rec) {
    rec.workflow = buildWorkflowForProject(rec);
  },
  afterUpdate(rec, base, values, ctx, now) {
    if (Array.isArray(base.workflow)) {
      rec.workflow = cloneData(base.workflow);
      if (rec.workflow.length) syncWorkflowBasicsForProject(rec, base);
    } else {
      delete rec.workflow;
    }
    if (rec.status === 'Completed') rec.completedAt = base.completedAt || now;
    else rec.completedAt = '';
  },
};

BULK_IMPORT_MODULES.events = {
  key: 'events',
  label: 'Event',
  entityType: 'system',
  store: 'events',
  fileSlug: 'events',
  duplicateHint: 'Judul + Tanggal',
  columns: [
    { field: 'title', label: 'Judul', required: true, aliases: ['title', 'nama event', 'event', 'acara', 'agenda', 'judul event'] },
    { field: 'date', label: 'Tanggal', aliases: ['date', 'tgl', 'tanggal event', 'event date', 'tanggal mulai', 'start date'] },
    { field: 'time', label: 'Jam', aliases: ['waktu', 'time', 'jam mulai', 'start time'] },
    { field: 'endDate', label: 'Tanggal selesai', aliases: ['tanggal selesai', 'end date', 'tgl selesai', 'tanggal berakhir', 'berakhir', 'sampai'] },
    { field: 'description', label: 'Deskripsi', aliases: ['description', 'desc', 'keterangan', 'catatan'] },
    { field: 'reminderDate', label: 'Pengingat', aliases: ['reminder', 'reminder date', 'tanggal pengingat', 'pengingat tanggal'] },
  ],
  keys(values) {
    const title = impNorm(values.title);
    if (!title) return [];
    const rawDate = impNorm(values.date);
    const r = rawDate ? impParseDate(rawDate) : { ok: true, value: '' };
    const dateKey = !rawDate ? todayISO() : (r.ok ? r.value : `x:${impNormKey(rawDate)}`);
    return [`ev:${impNormKey(title)}|${dateKey}`];
  },
  recordKeys(rec) {
    if (!impNorm(rec.title)) return [];
    return [`ev:${impNormKey(rec.title)}|${rec.date || ''}`];
  },
  build(values, ctx, isUpdate) {
    const errors = [];
    const data = {};
    const title = impNorm(values.title);
    if (!title) errors.push('Judul wajib diisi.');
    else data.title = title;
    const dateRaw = impNorm(values.date);
    let dateVal = '';
    if (dateRaw) {
      const r = impParseDate(dateRaw);
      if (!r.ok) errors.push(`Tanggal: ${r.error}`);
      else dateVal = r.value;
    }
    if (!isUpdate) data.date = dateVal || todayISO();
    else if (dateVal) data.date = dateVal;
    impApplyTimeField(values, 'time', 'Jam', data, errors, isUpdate);
    impApplyDateField(values, 'endDate', 'Tanggal selesai', data, errors, isUpdate);
    impApplyTextField(values, 'description', data, isUpdate);
    impApplyDateTimeField(values, 'reminderDate', 'Reminder', data, errors, isUpdate);
    if (errors.length) return { errors };
    if (isUpdate) return { patch: data };
    return {
      record: {
        title: data.title || '',
        date: data.date || todayISO(),
        time: data.time || '',
        endDate: data.endDate || '',
        description: data.description || '',
        reminderDate: data.reminderDate || '',
      },
    };
  },
};

function impParseDayList(raw) {
  const tokens = impNorm(raw).split(/[,;|/\s]+/).map((x) => x.trim()).filter(Boolean);
  const days = [];
  const bad = [];
  for (const token of tokens) {
    const k = impNormKey(token).replace(/[^a-z0-9]/g, '');
    if (Object.prototype.hasOwnProperty.call(IMPORT_DAY_ALIASES, k)) {
      const n = IMPORT_DAY_ALIASES[k];
      if (!days.includes(n)) days.push(n);
    } else {
      bad.push(token);
    }
  }
  days.sort((a, b) => a - b);
  return { days, bad };
}

BULK_IMPORT_MODULES.recurring = {
  key: 'recurring',
  label: 'Tugas Berulang',
  entityType: 'recurring',
  store: 'recurring',
  fileSlug: 'recurring',
  duplicateHint: 'Judul',
  columns: [
    { field: 'title', label: 'Judul', required: true, aliases: ['title', 'nama task', 'task', 'tugas', 'judul task', 'judul berulang'] },
    { field: 'frequency', label: 'Frekuensi', aliases: ['frequency', 'ulangi', 'repeat', 'periode'] },
    { field: 'interval', label: 'Interval', aliases: ['setiap', 'every', 'interval hari'] },
    { field: 'daysOfWeek', label: 'Hari', aliases: ['days', 'day', 'hari dalam seminggu', 'hari ke', 'tanggal hari'] },
    { field: 'nextOccurrence', label: 'Tanggal', aliases: ['date', 'tanggal mulai', 'mulai', 'next occurrence', 'next date', 'tanggal berikutnya', 'tanggal jatuh tempo'] },
    { field: 'priority', label: 'Prioritas', aliases: ['priority'] },
    { field: 'categoryId', label: 'Kategori', aliases: ['category'] },
    { field: 'isActive', label: 'Aktif', aliases: ['active', 'is active', 'status aktif', 'enabled', 'status'] },
  ],
  keys(values) {
    const title = impNorm(values.title);
    if (!title) return [];
    return [`rec:${impNormKey(title)}`];
  },
  recordKeys(rec) {
    if (!impNorm(rec.title)) return [];
    return [`rec:${impNormKey(rec.title)}`];
  },
  build(values, ctx, isUpdate, opts) {
    const errors = [];
    const data = {};
    const target = opts && opts.target;
    const title = impNorm(values.title);
    if (!title) errors.push('Judul wajib diisi.');
    else data.title = title;

    const nextRaw = impNorm(values.nextOccurrence);
    let nextIso = '';
    if (nextRaw) {
      const r = impParseDate(nextRaw);
      if (!r.ok) errors.push(`Tanggal: ${r.error}`);
      else nextIso = r.value;
    }
    const baseNext = nextIso || (isUpdate && target ? target.nextOccurrence : '') || todayISO();

    const freqRaw = impNorm(values.frequency);
    let frequency = '';
    if (freqRaw) {
      const r = impMatchOption(freqRaw, ['daily', 'weekly', 'monthly', 'custom'], IMPORT_FREQUENCY_ALIASES);
      if (!r.ok) errors.push(`Frekuensi tidak dikenal: "${freqRaw}".`);
      else frequency = r.value;
    } else if (!isUpdate) {
      frequency = 'weekly';
    }
    const effectiveFrequency = frequency || (isUpdate && target ? (target.frequency || 'weekly') : 'weekly');
    if (frequency) data.frequency = frequency;

    const intervalRaw = impNorm(values.interval);
    if (intervalRaw) {
      if (!/^\d+$/.test(intervalRaw) || Number(intervalRaw) < 1) errors.push(`Interval tidak valid: "${intervalRaw}" (angka bulat minimal 1).`);
      else data.interval = Number(intervalRaw);
    } else if (!isUpdate) data.interval = 1;

    if (nextIso) data.nextOccurrence = nextIso;
    else if (!isUpdate) data.nextOccurrence = todayISO();

    const priorityAllowed = ['Low', 'Medium', 'High', 'Urgent'];
    impApplyOptionField(values, 'priority', 'Prioritas', priorityAllowed, IMPORT_PRIORITY_ALIASES, 'Medium', data, errors, isUpdate);
    const catRaw = impNorm(values.categoryId);
    if (catRaw) {
      const r = impResolveCategory(catRaw);
      if (!r.ok) errors.push(r.error);
      else data.categoryId = r.value;
    } else if (!isUpdate) data.categoryId = '';

    const activeRaw = impNorm(values.isActive);
    if (activeRaw) {
      const r = impParseBool(activeRaw);
      if (!r.ok) errors.push(r.error);
      else if (r.value !== null) data.isActive = r.value;
    } else if (!isUpdate) data.isActive = true;

    const daysRaw = impNorm(values.daysOfWeek);
    const frequencyChanged = !!(isUpdate && freqRaw && target && effectiveFrequency !== (target.frequency || 'weekly'));
    if (effectiveFrequency === 'weekly') {
      if (daysRaw) {
        const parsed = impParseDayList(daysRaw);
        if (parsed.bad.length) errors.push(`Hari tidak dikenal: ${parsed.bad.join(', ')}.`);
        else if (parsed.days.length) data.daysOfWeek = parsed.days;
      } else if (!isUpdate || frequencyChanged || !(target && Array.isArray(target.daysOfWeek) && target.daysOfWeek.length)) {
        const baseDate = parseDateInput(baseNext) || new Date();
        data.daysOfWeek = [baseDate.getDay()];
      }
      if (!isUpdate || freqRaw) data.dayOfMonth = null;
    } else if (effectiveFrequency === 'monthly') {
      if (daysRaw) {
        if (!/^\d{1,2}$/.test(daysRaw)) errors.push(`Hari (tanggal) tidak valid: "${daysRaw}" (gunakan angka 1-31).`);
        else {
          const n = Number(daysRaw);
          if (n < 1 || n > 31) errors.push(`Hari (tanggal) tidak valid: "${daysRaw}" (gunakan angka 1-31).`);
          else data.dayOfMonth = n;
        }
      } else if (!isUpdate || frequencyChanged || !(target && Number.isInteger(target.dayOfMonth))) {
        const baseDate = parseDateInput(baseNext) || new Date();
        data.dayOfMonth = baseDate.getDate();
      }
      if (!isUpdate || freqRaw) data.daysOfWeek = [];
    } else {
      if (!isUpdate || freqRaw) {
        data.daysOfWeek = [];
        data.dayOfMonth = null;
      }
    }

    if (errors.length) return { errors };
    if (isUpdate) return { patch: data };
    return {
      record: {
        title: data.title || '',
        description: '',
        frequency: data.frequency || 'weekly',
        interval: data.interval || 1,
        daysOfWeek: Array.isArray(data.daysOfWeek) ? data.daysOfWeek : [],
        dayOfMonth: data.dayOfMonth === undefined ? null : data.dayOfMonth,
        nextOccurrence: data.nextOccurrence || todayISO(),
        isActive: data.isActive !== false,
        priority: data.priority || 'Medium',
        categoryId: data.categoryId || '',
        lastGeneratedDate: '',
      },
    };
  },
};

const IMPORT_STATUS_LABEL = { new: 'Baru', update: 'Diperbarui', skip: 'Dilewati', duplicate: 'Duplikat', error: 'Kesalahan' };
const IMPORT_STATUS_PILL = { new: 'pill-green', update: 'pill-blue', skip: 'pill-gray', duplicate: 'pill-amber', error: 'pill-red' };

function computeBulkImportPreview(moduleKey, rawText, duplicateMode) {
  const mod = BULK_IMPORT_MODULES[moduleKey];
  const preview = {
    moduleKey,
    mod,
    empty: false,
    headerErrors: [],
    presentFields: [],
    rows: [],
    stats: { total: 0, new: 0, update: 0, duplicate: 0, skip: 0, error: 0 },
    items: [],
    originals: [],
    createdIds: [],
    duplicateMode: duplicateMode === 'update' ? 'update' : 'skip',
  };
  if (!mod) return preview;
  const text = String(rawText || '');
  if (!text.trim()) { preview.empty = true; return preview; }
  const parsed = impParseDelimited(text);
  if (!parsed.rows.length) { preview.empty = true; return preview; }
  const mapped = impMapHeaders(parsed.rows[0], mod, preview.duplicateMode === 'update');
  preview.presentFields = mapped.presentFields;
  preview.headerErrors = mapped.errors;
  if (mapped.errors.length) return preview;
  const dataRows = parsed.rows.slice(1);
  if (!dataRows.length) { preview.empty = true; return preview; }

  const storeItems = state[mod.store] || [];
  const ctx = createImportContext(storeItems);
  for (const rec of storeItems) impRegisterRecordKeys(ctx, mod.recordKeys(rec, ctx), rec);
  const working = new Map();
  const output = new Map();
  const createdIds = new Set();
  const originals = new Map();
  const rows = [];
  const stats = preview.stats;
  const now = nowISO();
  const isUpdateMode = preview.duplicateMode === 'update';

  for (let rIdx = 0; rIdx < dataRows.length; rIdx++) {
    const cells = dataRows[rIdx];
    const values = {};
    for (const col of mod.columns) {
      const idx = mapped.fieldIndex[col.field];
      values[col.field] = idx === undefined ? '' : String(cells[idx] ?? '').trim();
    }
    if (!Object.values(values).some((v) => String(v).trim() !== '')) continue;
    stats.total += 1;
    const entry = { index: rIdx + 2, values, status: 'new', messages: [], errors: [] };
    try {
      const keys = mod.keys(values, ctx) || [];
      let match = null;
      for (const key of keys) {
        if (ctx.index.has(key)) {
          const cand = ctx.index.get(key);
          match = working.get(cand.id) || cand;
          break;
        }
      }
      const built = mod.build(values, ctx, !!match, { now, target: match });
      if (built.errors && built.errors.length) {
        entry.status = 'error';
        entry.errors = built.errors.slice();
        entry.messages = entry.errors.slice();
        stats.error += 1;
        rows.push(entry);
        continue;
      }
      if (match) {
        if (!isUpdateMode) {
          entry.status = 'duplicate';
          entry.messages = ['Data sudah ada - dilewati.'];
          stats.duplicate += 1;
          rows.push(entry);
          continue;
        }
        const baseId = match.id;
        let baseRec;
        if (createdIds.has(baseId)) {
          baseRec = working.get(baseId) ? cloneData(working.get(baseId)) : cloneData(match);
        } else {
          if (!originals.has(baseId)) {
            const orig = storeItems.find((x) => x.id === baseId);
            if (orig) originals.set(baseId, cloneData(orig));
          }
          const current = working.get(baseId) || storeItems.find((x) => x.id === baseId) || match;
          baseRec = cloneData(current);
        }
        const updated = { ...baseRec, ...(built.patch || {}), id: baseRec.id, createdAt: baseRec.createdAt, updatedAt: now };
        if (mod.afterUpdate) mod.afterUpdate(updated, baseRec, values, ctx, now);
        working.set(baseId, updated);
        output.set(baseId, updated);
        impRegisterRecordKeys(ctx, mod.recordKeys(updated, ctx), updated);
        entry.status = 'update';
        entry.record = updated;
        entry.messages = ['Akan diperbarui.'];
        stats.update += 1;
        rows.push(entry);
        continue;
      }
      const rec = { ...(built.record || {}), id: uid(), createdAt: now, updatedAt: now };
      if (mod.afterInsert) mod.afterInsert(rec, values, ctx, now);
      working.set(rec.id, rec);
      output.set(rec.id, rec);
      createdIds.add(rec.id);
      impRegisterRecordKeys(ctx, mod.recordKeys(rec, ctx), rec);
      entry.status = 'new';
      entry.record = rec;
      entry.messages = ['Baru.'];
      stats.new += 1;
      rows.push(entry);
    } catch (err) {
      console.error(err);
      entry.status = 'error';
      entry.errors = [`Kesalahan tak terduga: ${err && err.message ? err.message : err}`];
      entry.messages = entry.errors.slice();
      stats.error += 1;
      rows.push(entry);
    }
  }
  preview.rows = rows;
  preview.items = [...output.values()];
  preview.originals = [...originals.entries()].map(([id, record]) => ({ id, record }));
  preview.createdIds = [...createdIds];
  return preview;
}

function renderBulkImportColumnHint(mod) {
  const el = document.getElementById('bulkImportColumns');
  if (!el || !mod) return;
  el.innerHTML = `<div class="import-hints-title">Kolom template</div>
    <div class="import-col-list">${mod.columns.map((c) => `<span class="pill ${c.required ? 'pill-blue' : 'pill-gray'}">${escapeHTML(c.label)}${c.required ? ' *' : ''}</span>`).join('')}</div>
    <p class="form-hint">Kolom bertanda * wajib diisi untuk data baru. Kunci duplikat: ${escapeHTML(mod.duplicateHint)}. Format tanggal: YYYY-MM-DD, DD/MM/YYYY, DD-MM-YYYY, DD MMM YYYY, atau nomor seri Excel.</p>`;
}

function renderBulkImportPreview(preview) {
  const statsEl = document.getElementById('bulkImportStats');
  const wrap = document.getElementById('bulkImportPreviewWrap');
  const table = document.getElementById('bulkImportPreviewTable');
  const footerHint = document.getElementById('bulkImportFooterHint');
  const confirmBtn = document.getElementById('btnConfirmBulkImport');
  if (!statsEl || !wrap || !table || !footerHint || !confirmBtn) return;
  const textEl = document.getElementById('bulkImportText');
  const rawText = textEl ? textEl.value : '';
  const resetEmpty = () => {
    wrap.hidden = true;
    table.innerHTML = '';
    statsEl.innerHTML = '';
    confirmBtn.disabled = true;
    confirmBtn.textContent = 'Impor data';
  };
  if (!preview || preview.empty) {
    resetEmpty();
    const isProjectImport = !!(preview && preview.moduleKey === 'projects');
    footerHint.textContent = rawText.trim()
      ? 'Belum ada baris data untuk diimpor.'
      : (isProjectImport ? 'Isi tabel di atas atau pilih file CSV/TSV.' : 'Tempel data atau pilih file.');
    return;
  }
  if (preview.headerErrors && preview.headerErrors.length) {
    resetEmpty();
    statsEl.innerHTML = `<span class="pill pill-red">${escapeHTML(preview.headerErrors.join(' '))}</span>`;
    footerHint.textContent = 'Perbaiki header lalu coba lagi.';
    return;
  }
  const { stats, mod } = preview;
  const importable = stats.new + stats.update;
  statsEl.innerHTML = [
    `<span class="pill pill-gray">${stats.total} baris</span>`,
    `<span class="pill pill-green">Baru: ${stats.new}</span>`,
    `<span class="pill pill-blue">Diperbarui: ${stats.update}</span>`,
    `<span class="pill pill-amber">Duplikat dilewati: ${stats.duplicate}</span>`,
    `<span class="pill pill-red">Kesalahan: ${stats.error}</span>`,
  ].join('');
  const labels = preview.presentFields.map((field) => {
    const col = mod.columns.find((c) => c.field === field);
    return col ? col.label : field;
  });
  const limit = 150;
  const headHtml = `<thead><tr><th>No</th><th>Status</th><th>Keterangan</th>${labels.map((l) => `<th>${escapeHTML(l)}</th>`).join('')}</tr></thead>`;
  const bodyHtml = preview.rows.slice(0, limit).map((row) => {
    const statusLabel = IMPORT_STATUS_LABEL[row.status] || row.status;
    const pillCls = IMPORT_STATUS_PILL[row.status] || 'pill-gray';
    const rowCls = row.status === 'error' ? 'row-error' : row.status === 'duplicate' ? 'row-duplicate' : row.status === 'update' ? 'row-update' : '';
    const message = row.errors && row.errors.length ? row.errors.join('; ') : (row.messages || []).join('; ');
    const cells = preview.presentFields.map((field) => {
      const val = String(row.values[field] ?? '');
      return `<td title="${escapeAttr(val)}"><span class="import-preview-cell">${val ? escapeHTML(truncate(val, 60)) : '<span class="td-muted">-</span>'}</span></td>`;
    }).join('');
    return `<tr class="${rowCls}"><td class="import-row-num">${row.index}</td><td><span class="pill ${pillCls}">${escapeHTML(statusLabel)}</span></td><td class="import-row-msg">${escapeHTML(message)}</td>${cells}</tr>`;
  }).join('');
  table.innerHTML = headHtml + `<tbody>${bodyHtml}</tbody>`;
  wrap.hidden = false;
  confirmBtn.disabled = importable === 0 || !!state._bulkImportBusy;
  confirmBtn.textContent = state._bulkImportBusy ? 'Mengimpor...' : 'Impor data';
  const parts = [`${stats.total} baris`, `siap diimpor ${importable} (baru ${stats.new}, diperbarui ${stats.update})`, `dilewati ${stats.duplicate}`, `kesalahan ${stats.error}`];
  if (preview.rows.length > limit) parts.push(`pratinjau menampilkan ${limit} baris pertama`);
  footerHint.textContent = `${parts.join(' | ')}.`;
}

function getProjectImportColumns() {
  const mod = BULK_IMPORT_MODULES.projects;
  return mod ? mod.columns : [];
}

function renderProjectImportGridHead() {
  const head = document.getElementById('projectImportGridHead');
  if (!head) return;
  const cols = getProjectImportColumns();
  head.innerHTML = `<tr><th class="project-grid-num-head" scope="col">#</th>${cols.map((c) => `<th scope="col">${escapeHTML(c.label)}</th>`).join('')}</tr>`;
}

function projectGridRowHTML(values = {}) {
  const cols = getProjectImportColumns();
  const cells = cols.map((c) => {
    const listId = PROJECT_GRID_FIELD_LISTS[c.field];
    const listAttr = listId ? ` list="${listId}"` : '';
    const placeholder = PROJECT_GRID_PLACEHOLDERS[c.field] || '';
    const val = values && values[c.field] !== undefined ? String(values[c.field] ?? '') : '';
    return `<td><input type="text" class="input project-grid-input" data-grid-field="${escapeAttr(c.field)}" value="${escapeAttr(val)}" placeholder="${escapeAttr(placeholder)}" aria-label="${escapeAttr(c.label)}"${listAttr} autocomplete="off" spellcheck="false"></td>`;
  }).join('');
  return `<tr data-project-grid-row><td class="project-grid-num"><div class="project-grid-num-inner"><span class="project-grid-row-num"></span><button type="button" class="project-grid-remove" data-remove-project-row title="Hapus baris" aria-label="Hapus baris"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button></div></td>${cells}</tr>`;
}

function renumberProjectImportRows() {
  const body = document.getElementById('projectImportGridBody');
  if (!body) return;
  [...body.querySelectorAll('tr')].forEach((tr, idx) => {
    const n = tr.querySelector('.project-grid-row-num');
    if (n) n.textContent = String(idx + 1);
  });
}

function appendProjectImportRow(values = {}, opts = {}) {
  const body = document.getElementById('projectImportGridBody');
  if (!body) return null;
  body.insertAdjacentHTML('beforeend', projectGridRowHTML(values));
  const tr = body.lastElementChild;
  renumberProjectImportRows();
  if (opts.focus && tr) {
    const input = tr.querySelector('[data-grid-field]');
    if (input) input.focus();
  }
  return tr;
}

function projectGridRowHasValue(row) {
  return getProjectImportColumns().some((c) => String(row && row[c.field] !== undefined ? row[c.field] : '').trim() !== '');
}

function readProjectImportGridRow(tr) {
  const row = {};
  if (!tr) return row;
  for (const input of tr.querySelectorAll('[data-grid-field]')) {
    row[input.getAttribute('data-grid-field')] = input.value;
  }
  return row;
}

function readProjectImportGridRows() {
  const body = document.getElementById('projectImportGridBody');
  if (!body) return [];
  return [...body.querySelectorAll('tr')].map(readProjectImportGridRow);
}

function renderProjectImportGrid(records = []) {
  renderProjectImportGridHead();
  const body = document.getElementById('projectImportGridBody');
  if (!body) return;
  const rows = Array.isArray(records) ? records.map((r) => ({ ...r })) : [];
  while (rows.length < PROJECT_GRID_MIN_ROWS) rows.push({});
  if (rows.length && projectGridRowHasValue(rows[rows.length - 1])) rows.push({});
  body.innerHTML = rows.map((row) => projectGridRowHTML(row)).join('');
  renumberProjectImportRows();
}

function syncProjectImportGridToTextarea() {
  const textEl = document.getElementById('bulkImportText');
  if (!textEl) return;
  const cols = getProjectImportColumns();
  const rows = readProjectImportGridRows().filter(projectGridRowHasValue);
  if (!rows.length) {
    textEl.value = '';
    return;
  }
  const clean = (v) => String(v ?? '').replace(/[\t\r\n]+/g, ' ').trim();
  const lines = [cols.map((c) => c.label).join('\t')];
  for (const row of rows) lines.push(cols.map((c) => clean(row[c.field])).join('\t'));
  textEl.value = lines.join('\r\n');
}

function ingestProjectImportText(text) {
  const mod = BULK_IMPORT_MODULES.projects;
  const cols = getProjectImportColumns();
  const parsed = impParseDelimited(text);
  if (!parsed.rows.length) {
    renderProjectImportGrid([]);
    return false;
  }
  const mapped = impMapHeaders(parsed.rows[0], mod, true);
  if (!mapped.presentFields.length) {
    renderProjectImportGrid([]);
    return false;
  }
  const records = [];
  for (const cells of parsed.rows.slice(1)) {
    const rec = {};
    cols.forEach((c) => {
      const idx = mapped.fieldIndex[c.field];
      rec[c.field] = idx === undefined ? '' : String(cells[idx] ?? '').trim();
    });
    if (projectGridRowHasValue(rec)) records.push(rec);
  }
  renderProjectImportGrid(records);
  return true;
}

function ensureProjectImportGridRows(count) {
  const body = document.getElementById('projectImportGridBody');
  if (!body) return;
  while (body.querySelectorAll('tr').length < count) appendProjectImportRow({});
  renumberProjectImportRows();
}

function applyProjectImportPaste(clipText, targetInput) {
  const body = document.getElementById('projectImportGridBody');
  if (!body) return;
  const cols = getProjectImportColumns();
  const mod = BULK_IMPORT_MODULES.projects;
  const parsed = impParseDelimited(clipText);
  if (!parsed.rows.length) return;
  const existingRows = [...body.querySelectorAll('tr')];
  const targetRowEl = targetInput ? targetInput.closest('tr') : null;
  const startRow = targetRowEl ? Math.max(0, existingRows.indexOf(targetRowEl)) : 0;
  const startCol = targetInput
    ? Math.max(0, cols.findIndex((c) => c.field === targetInput.getAttribute('data-grid-field')))
    : 0;
  const mapped = impMapHeaders(parsed.rows[0], mod, true);
  const hasHeader = mapped.presentFields.length > 0;
  const dataRows = hasHeader ? parsed.rows.slice(1) : parsed.rows;
  if (!dataRows.length) return;
  ensureProjectImportGridRows(startRow + dataRows.length + 1);
  const rows = [...body.querySelectorAll('tr')];
  if (hasHeader) {
    dataRows.forEach((cells, i) => {
      const tr = rows[startRow + i];
      if (!tr) return;
      cols.forEach((c) => {
        const idx = mapped.fieldIndex[c.field];
        if (idx === undefined) return;
        const input = tr.querySelector(`[data-grid-field="${c.field}"]`);
        if (input) input.value = String(cells[idx] ?? '').trim();
      });
    });
  } else {
    dataRows.forEach((cells, i) => {
      const tr = rows[startRow + i];
      if (!tr) return;
      cells.forEach((cell, j) => {
        const col = cols[startCol + j];
        if (!col) return;
        const input = tr.querySelector(`[data-grid-field="${col.field}"]`);
        if (input) input.value = String(cell ?? '').trim();
      });
    });
  }
  renumberProjectImportRows();
  const firstCol = hasHeader ? cols.find((c) => mapped.fieldIndex[c.field] !== undefined) : cols[startCol];
  const focusField = firstCol ? firstCol.field : (cols[0] ? cols[0].field : '');
  const focusInput = rows[startRow] && focusField ? rows[startRow].querySelector(`[data-grid-field="${focusField}"]`) : null;
  if (focusInput) focusInput.focus();
  syncProjectImportGridToTextarea();
  refreshBulkImportPreview();
}

function onProjectImportGridPaste(e) {
  const clip = e.clipboardData ? e.clipboardData.getData('text/plain') : '';
  if (!clip) return;
  if (!/[\t\r\n]/.test(clip)) return;
  const target = e.target.closest ? e.target.closest('[data-grid-field]') : null;
  e.preventDefault();
  applyProjectImportPaste(clip, target);
}

function onProjectImportGridInput(e) {
  const input = e.target && e.target.closest ? e.target.closest('[data-grid-field]') : null;
  if (!input) return;
  const body = document.getElementById('projectImportGridBody');
  if (!body) return;
  const tr = input.closest('tr');
  const rows = [...body.querySelectorAll('tr')];
  if (rows.length && tr === rows[rows.length - 1] && projectGridRowHasValue(readProjectImportGridRow(tr))) {
    appendProjectImportRow({});
  }
  syncProjectImportGridToTextarea();
  refreshBulkImportPreview();
}

function onProjectImportGridClick(e) {
  const removeBtn = e.target.closest ? e.target.closest('[data-remove-project-row]') : null;
  if (!removeBtn) return;
  const body = document.getElementById('projectImportGridBody');
  if (!body) return;
  const tr = removeBtn.closest('tr');
  const rows = [...body.querySelectorAll('tr')];
  if (!tr) return;
  if (rows.length > 1) tr.remove();
  else tr.querySelectorAll('[data-grid-field]').forEach((input) => { input.value = ''; });
  if (!body.querySelectorAll('tr').length) appendProjectImportRow({});
  renumberProjectImportRows();
  syncProjectImportGridToTextarea();
  refreshBulkImportPreview();
}

function configureBulkImportInputMode(moduleKey) {
  const isProjects = moduleKey === 'projects';
  const textGroup = document.getElementById('bulkImportTextGroup');
  if (textGroup) textGroup.hidden = isProjects;
  const gridSection = document.getElementById('projectImportGridSection');
  if (gridSection) gridSection.hidden = !isProjects;
  const hints = document.getElementById('bulkImportColumns');
  if (hints) hints.hidden = isProjects;
  if (isProjects) renderProjectImportGridHead();
}

function handleBulkImportTextInput() {
  const moduleKey = document.getElementById('bulkImportModule').value;
  const textEl = document.getElementById('bulkImportText');
  if (moduleKey === 'projects' && textEl) ingestProjectImportText(textEl.value);
  refreshBulkImportPreview();
}

function openBulkImportModal(moduleKey) {
  const mod = BULK_IMPORT_MODULES[moduleKey];
  if (!mod) return;
  const isProjects = moduleKey === 'projects';
  document.getElementById('bulkImportModule').value = moduleKey;
  document.getElementById('bulkImportTitle').textContent = `Impor massal - ${mod.label}`;
  document.getElementById('bulkImportSubtitle').textContent = isProjects
    ? 'Isi tabel, tempel dari Excel/CSV, atau unggah file, cek pratinjau, lalu impor.'
    : 'Tempel dari Excel/CSV atau unggah file, cek pratinjau, lalu impor.';
  document.getElementById('bulkImportText').value = '';
  document.getElementById('bulkImportFile').value = '';
  document.getElementById('bulkImportFileName').textContent = '';
  document.getElementById('bulkImportDuplicateMode').value = 'skip';
  document.getElementById('bulkImportHint').textContent = 'Tempel data termasuk baris judul kolom. Pemisah tab, koma, atau titik koma didukung.';
  renderBulkImportColumnHint(mod);
  configureBulkImportInputMode(moduleKey);
  if (isProjects) renderProjectImportGrid([]);
  bulkImportPreview = null;
  renderBulkImportPreview(computeBulkImportPreview(moduleKey, '', 'skip'));
  openModal('bulkImportModal');
}

function refreshBulkImportPreview() {
  const moduleKey = document.getElementById('bulkImportModule').value;
  if (!moduleKey || !BULK_IMPORT_MODULES[moduleKey]) return;
  const text = document.getElementById('bulkImportText').value;
  const mode = document.getElementById('bulkImportDuplicateMode').value;
  bulkImportPreview = computeBulkImportPreview(moduleKey, text, mode);
  renderBulkImportPreview(bulkImportPreview);
}

async function handleBulkImportFileChange(e) {
  const input = e.target;
  const file = input && input.files && input.files[0];
  if (!file) return;
  try {
    const text = await file.text();
    document.getElementById('bulkImportText').value = text;
    const moduleKey = document.getElementById('bulkImportModule').value;
    if (moduleKey === 'projects') ingestProjectImportText(text);
    const kb = Math.max(1, Math.round(file.size / 1024));
    document.getElementById('bulkImportFileName').textContent = `${file.name} (${kb} KB)`;
    refreshBulkImportPreview();
    showToast(`File "${file.name}" dimuat.`, 'success');
  } catch (err) {
    console.error(err);
    showToast('Gagal membaca file. Pastikan file CSV/TSV berformat teks.', 'error');
  } finally {
    input.value = '';
  }
}

function downloadBulkImportTemplate() {
  const moduleKey = document.getElementById('bulkImportModule').value;
  const mod = BULK_IMPORT_MODULES[moduleKey];
  if (!mod) return;
  const header = mod.columns.map((c) => c.label);
  const csv = '\uFEFF' + header.map(csvEscape).join(',') + '\r\n';
  downloadBlob(new Blob([csv], { type: 'text/csv;charset=utf-8' }), `template-import-${mod.fileSlug}.csv`);
  showToast(`Template ${mod.label} diunduh.`, 'success');
}

async function confirmBulkImport() {
  if (state._bulkImportBusy) return;
  const moduleKey = document.getElementById('bulkImportModule').value;
  const mod = BULK_IMPORT_MODULES[moduleKey];
  if (!mod) return;
  const mode = document.getElementById('bulkImportDuplicateMode').value;
  const rawText = document.getElementById('bulkImportText').value;
  const preview = computeBulkImportPreview(moduleKey, rawText, mode);
  bulkImportPreview = preview;
  if (!preview.items.length) {
    renderBulkImportPreview(preview);
    showToast(preview.headerErrors.length ? 'Perbaiki header terlebih dahulu.' : 'Tidak ada data yang bisa diimpor.', 'warning');
    return;
  }
  state._bulkImportBusy = true;
  const confirmBtn = document.getElementById('btnConfirmBulkImport');
  if (confirmBtn) {
    confirmBtn.disabled = true;
    confirmBtn.textContent = 'Mengimpor...';
  }
  try {
    const beforeKumiaiList = cloneData(state.settings.kumiaiList || []);
    const originals = preview.originals.map((o) => ({ id: o.id, record: cloneData(o.record) }));
    const createdIds = [...preview.createdIds];
    const items = preview.items.map(cloneData);
    await dbBulkPut(mod.store, items);
    if (moduleKey === 'projects') {
      const names = items.map((p) => getProjectKumiai(p)).filter(Boolean);
      if (names.length) {
        const merged = normalizeKumiaiList([...(state.settings.kumiaiList || []), ...names]);
        if (JSON.stringify(merged) !== JSON.stringify(state.settings.kumiaiList || [])) {
          state.settings.kumiaiList = merged;
          await dbPut('settings', { key: 'kumiaiList', value: merged });
        }
      }
    }
    const newCount = preview.stats.new;
    const updCount = preview.stats.update;
    await logActivity(mod.entityType, items[0] ? items[0].id : '', 'imported', `Impor massal ${mod.label}: ${newCount} baru, ${updCount} diperbarui`, `${items.length} data diproses`);
    await loadAll();
    closeModal('bulkImportModal');
    renderAll();
    const summaryParts = [];
    if (newCount) summaryParts.push(`${newCount} baru`);
    if (updCount) summaryParts.push(`${updCount} diperbarui`);
    const summary = summaryParts.join(', ') || `${items.length} data`;
    showToast(`Impor ${mod.label} selesai: ${summary}.`, 'success', {
      duration: 12000,
      action: {
        label: 'Urungkan',
        onClick: async () => {
          try {
            if (createdIds.length) await dbBulkDelete(mod.store, createdIds);
            if (originals.length) await dbBulkPut(mod.store, originals.map((o) => o.record));
            if (moduleKey === 'projects') {
              state.settings.kumiaiList = beforeKumiaiList;
              await dbPut('settings', { key: 'kumiaiList', value: beforeKumiaiList });
            }
            await loadAll();
            renderAll();
            showToast('Impor diurungkan.', 'success');
          } catch (err) {
            console.error(err);
            showToast('Gagal mengurungkan impor.', 'error');
          }
        },
      },
    });
  } catch (err) {
    console.error(err);
    showToast('Gagal menyimpan data impor.', 'error');
  } finally {
    state._bulkImportBusy = false;
    const modalEl = document.getElementById('bulkImportModal');
    if (modalEl && modalEl.classList.contains('show')) {
      if (confirmBtn) {
        confirmBtn.textContent = 'Impor data';
        confirmBtn.disabled = false;
      }
      refreshBulkImportPreview();
    } else if (confirmBtn) {
      confirmBtn.textContent = 'Impor data';
    }
  }
}

function bindBulkImportEvents() {
  document.querySelectorAll('[data-import-module]').forEach((btn) => {
    if (btn.dataset.importBound) return;
    btn.dataset.importBound = '1';
    btn.addEventListener('click', () => openBulkImportModal(btn.getAttribute('data-import-module')));
  });
  const textEl = document.getElementById('bulkImportText');
  if (textEl) textEl.addEventListener('input', handleBulkImportTextInput);
  const modeEl = document.getElementById('bulkImportDuplicateMode');
  if (modeEl) modeEl.addEventListener('change', refreshBulkImportPreview);
  const fileEl = document.getElementById('bulkImportFile');
  if (fileEl) fileEl.addEventListener('change', handleBulkImportFileChange);
  const tplBtn = document.getElementById('btnDownloadImportTemplate');
  if (tplBtn) tplBtn.addEventListener('click', downloadBulkImportTemplate);
  const confirmBtn = document.getElementById('btnConfirmBulkImport');
  if (confirmBtn) confirmBtn.addEventListener('click', confirmBulkImport);
  const gridBody = document.getElementById('projectImportGridBody');
  if (gridBody) {
    gridBody.addEventListener('input', onProjectImportGridInput);
    gridBody.addEventListener('paste', onProjectImportGridPaste);
    gridBody.addEventListener('click', onProjectImportGridClick);
  }
  const addRowBtn = document.getElementById('btnAddProjectImportRow');
  if (addRowBtn) {
    addRowBtn.addEventListener('click', () => appendProjectImportRow({}, { focus: true }));
  }
  const clearRowsBtn = document.getElementById('btnClearProjectImportRows');
  if (clearRowsBtn) {
    clearRowsBtn.addEventListener('click', () => {
      renderProjectImportGrid([]);
      const hiddenText = document.getElementById('bulkImportText');
      if (hiddenText) hiddenText.value = '';
      const fileName = document.getElementById('bulkImportFileName');
      if (fileName) fileName.textContent = '';
      refreshBulkImportPreview();
    });
  }
  const candText = document.getElementById('candidateBulkText');
  if (candText) candText.addEventListener('input', refreshCandidateBulkPreview);
  const candConfirm = document.getElementById('btnConfirmCandidateBulk');
  if (candConfirm) candConfirm.addEventListener('click', confirmCandidateBulk);
}

function getCandidateBulkTarget() {
  const ctx = state._candidateBulk;
  if (!ctx) return null;
  const project = getProject(ctx.projectId);
  if (!project) return null;
  const step = getStepById(project, ctx.stepId);
  if (!step) return null;
  return { project, step };
}

function computeCandidateBulkPreview(rawText) {
  const result = {
    targetFound: false,
    rows: [],
    entries: [],
    newCount: 0,
    existingStudentCount: 0,
    dupInStep: 0,
    dupInBatch: 0,
  };
  const target = getCandidateBulkTarget();
  if (!target) return result;
  result.targetFound = true;
  const { project, step } = target;
  const existingNames = new Set((step.candidates || []).map((c) => String(c.name || '').trim().toLowerCase()).filter(Boolean));
  const seen = new Set();
  const company = project.companyName || '';
  const lines = String(rawText || '').split(/\r?\n/);
  for (const rawLine of lines) {
    let line = String(rawLine || '').trim();
    if (line.startsWith('"') && line.endsWith('"') && line.length >= 2) line = line.slice(1, -1).trim();
    if (!line) continue;
    const key = line.toLowerCase();
    if (existingNames.has(key)) {
      result.dupInStep += 1;
      result.rows.push({ name: line, status: 'duplicate', msg: 'Sudah ada di daftar kandidat' });
      continue;
    }
    if (seen.has(key)) {
      result.dupInBatch += 1;
      result.rows.push({ name: line, status: 'duplicate', msg: 'Duplikat dalam input' });
      continue;
    }
    seen.add(key);
    const student = findStudentByNameCompany(line, company);
    result.entries.push({ name: line, student });
    result.newCount += 1;
    if (student) result.existingStudentCount += 1;
    result.rows.push({ name: line, status: 'new', student });
  }
  return result;
}

function openCandidateBulkModal(projectId, stepId) {
  const project = getProject(projectId);
  if (!project) { showToast('Proyek tidak ditemukan.', 'error'); return; }
  const step = getStepById(project, stepId);
  if (!step) { showToast('Langkah tidak ditemukan.', 'error'); return; }
  state._candidateBulk = { projectId, stepId };
  state._candidateBulkPreview = null;
  state._candidateBulkBusy = false;
  const contextEl = document.getElementById('candidateBulkContext');
  if (contextEl) contextEl.textContent = `${step.label} - ${project.name}`;
  const bulkText = document.getElementById('candidateBulkText');
  if (bulkText) bulkText.value = '';
  const bulkPrev = document.getElementById('candidateBulkPreview');
  if (bulkPrev) bulkPrev.innerHTML = '';
  const bulkConfirm = document.getElementById('btnConfirmCandidateBulk');
  if (bulkConfirm) {
    bulkConfirm.disabled = true;
    bulkConfirm.textContent = 'Tambah kandidat';
  }
  openModal('candidateBulkModal');
}

function refreshCandidateBulkPreview() {
  const previewEl = document.getElementById('candidateBulkPreview');
  const confirmBtn = document.getElementById('btnConfirmCandidateBulk');
  if (!previewEl || !confirmBtn) return;
  if (!state._candidateBulk) {
    previewEl.innerHTML = '';
    confirmBtn.disabled = true;
    return;
  }
  const textEl = document.getElementById('candidateBulkText');
  const preview = computeCandidateBulkPreview(textEl ? textEl.value : '');
  state._candidateBulkPreview = preview;
  const busy = !!state._candidateBulkBusy;
  confirmBtn.disabled = busy || preview.newCount === 0;
  confirmBtn.textContent = busy ? 'Menambahkan...' : (preview.newCount ? `Tambah ${preview.newCount} kandidat` : 'Tambah kandidat');
  if (!preview.rows.length) {
    previewEl.innerHTML = '<p class="form-hint">Belum ada nama kandidat.</p>';
    return;
  }
  const stats = [];
  stats.push(`<span class="pill pill-green">Siap ditambah: ${preview.newCount}</span>`);
  if (preview.existingStudentCount) stats.push(`<span class="pill pill-blue">Sudah ada di Siswa: ${preview.existingStudentCount}</span>`);
  if (preview.dupInStep) stats.push(`<span class="pill pill-amber">Sudah di daftar: ${preview.dupInStep}</span>`);
  if (preview.dupInBatch) stats.push(`<span class="pill pill-gray">Duplikat input: ${preview.dupInBatch}</span>`);
  const limit = 150;
  const shown = preview.rows.slice(0, limit);
  const listHtml = shown.map((row) => {
    if (row.status === 'duplicate') {
      return `<li class="candidate-bulk-row is-duplicate"><span class="pill pill-gray">Dilewati</span><span class="candidate-bulk-name">${escapeHTML(row.name)}</span><span class="form-hint">${escapeHTML(row.msg)}</span></li>`;
    }
    const pill = row.student ? '<span class="pill pill-blue">Tautkan siswa</span>' : '<span class="pill pill-green">Siswa baru</span>';
    return `<li class="candidate-bulk-row"><span class="pill pill-green">Baru</span><span class="candidate-bulk-name">${escapeHTML(row.name)}</span>${pill}</li>`;
  }).join('');
  const more = preview.rows.length > limit ? `<li class="form-hint">dan ${preview.rows.length - limit} baris lainnya...</li>` : '';
  previewEl.innerHTML = `<div class="import-stats">${stats.join('')}</div><ul class="candidate-bulk-list">${listHtml}${more}</ul>`;
}

async function confirmCandidateBulk() {
  if (state._candidateBulkBusy) return;
  const ctx = state._candidateBulk;
  const target = getCandidateBulkTarget();
  if (!ctx || !target) {
    showToast('Proyek atau langkah tidak ditemukan.', 'error');
    return;
  }
  const textEl = document.getElementById('candidateBulkText');
  const preview = computeCandidateBulkPreview(textEl ? textEl.value : '');
  if (!preview.entries.length) {
    refreshCandidateBulkPreview();
    showToast('Tidak ada nama kandidat baru untuk ditambahkan.', 'warning');
    return;
  }
  const project = target.project;
  state._candidateBulkBusy = true;
  refreshCandidateBulkPreview();
  try {
    const now = nowISO();
    const projectSnapshot = cloneData(project);
    const company = project.companyName || '';
    const stages = getStages();
    const newStudents = [];
    const newCandidates = [];
    for (const entry of preview.entries) {
      let student = findStudentByNameCompany(entry.name, company);
      if (!student) {
        student = {
          id: uid(),
          name: entry.name,
          internalCode: '',
          companyName: company,
          jobCategory: '',
          programType: getRecruitmentType(project),
          currentStage: stages[0] || '',
          status: 'Active',
          notes: `Kandidat lulus dari project: ${project.name}`,
          projectId: project.id,
          kumiai: project.kumiai || '',
          createdAt: now,
          updatedAt: now,
          customFields: {},
        };
        newStudents.push(student);
      }
      newCandidates.push({ id: `cand_${uid()}`, name: entry.name, studentId: student.id, addedAt: now });
    }
    const workingProject = cloneData(project);
    const workingStep = getStepById(workingProject, ctx.stepId);
    if (!workingStep) throw new Error('Langkah tidak ditemukan.');
    workingStep.candidates = [...(workingStep.candidates || []), ...newCandidates];
    workingProject.updatedAt = now;
    if (newStudents.length) await dbBulkPut('students', newStudents);
    await dbPut('projects', workingProject);
    await logActivity('project', workingProject.id, 'updated', `${newCandidates.length} kandidat lulus ditambahkan ke "${workingStep.label}"`, `${workingProject.name} - ${newStudents.length} siswa baru`);
    const newStudentIds = newStudents.map((s) => s.id);
    const projectId = workingProject.id;
    await loadAll();
    closeModal('candidateBulkModal');
    renderAll();
    if (state._openProjectId === projectId && document.getElementById('detailModal').classList.contains('show')) {
      renderProjectDetailBody(projectId, { preserveScroll: true });
      renderProjectDetailFooter(projectId);
    }
    const summary = `${newCandidates.length} kandidat ditambahkan${newStudents.length ? ` (${newStudents.length} siswa baru)` : ''}.`;
    showToast(summary, 'success', {
      duration: 12000,
      action: {
        label: 'Urungkan',
        onClick: async () => {
          try {
            if (newStudentIds.length) await dbBulkDelete('students', newStudentIds);
            await dbPut('projects', projectSnapshot);
            await loadAll();
            renderAll();
            if (state._openProjectId === projectId && document.getElementById('detailModal').classList.contains('show')) {
              renderProjectDetailBody(projectId, { preserveScroll: true });
              renderProjectDetailFooter(projectId);
            }
            showToast('Penambahan kandidat diurungkan.', 'success');
          } catch (err) {
            console.error(err);
            showToast('Gagal mengurungkan penambahan kandidat.', 'error');
          }
        },
      },
    });
  } catch (err) {
    console.error(err);
    showToast('Gagal menambahkan kandidat.', 'error');
  } finally {
    state._candidateBulkBusy = false;
    const modalEl = document.getElementById('candidateBulkModal');
    if (modalEl && modalEl.classList.contains('show')) refreshCandidateBulkPreview();
  }
}

/* ------------------------------------------------------------------ */
/* Localization                                                       */
/* ------------------------------------------------------------------ */
// Keys are the English source strings used in index.html / PAGE_TITLES.
const I18N = {
  id: {
    'Dashboard': 'Dasbor',
    'Inbox': 'Kotak Masuk',
    'My Tasks': 'Tugas Saya',
    'Follow-ups': 'Tindak Lanjut',
    'Follow-ups due': 'Tindak lanjut jatuh tempo',
    'Projects': 'Proyek',
    'Project Track': 'Project Track',
    'Documents': 'Dokumen',
    'Students': 'Siswa',
    'Calendar': 'Kalender',
    'Recurring Tasks': 'Tugas Berulang',
    'Activity Log': 'Log Aktivitas',
    'Recent activity': 'Aktivitas terbaru',
    'Archive': 'Arsip',
    'Settings': 'Pengaturan',
    'Workspace': 'Ruang Kerja',
    'Personal work hub': 'Pusat kerja pribadi',
    'Morning review': 'Tinjauan pagi',
    'Plan your day': 'Rencanakan hari Anda',
    'End of day': 'Akhir hari',
    'Wrap up & reflect': 'Evaluasi & renungkan',
    'End of day sub': 'Evaluasi & renungkan',
    'Quick add': 'Tambah cepat',
    'Home': 'Beranda',
    'Tasks': 'Tugas',
    'Active tasks': 'Tugas aktif',
    'All': 'Semua',
    'All tasks': 'Semua tugas',
    'Quick filter tasks': 'Filter cepat tugas',
    'Quick filter follow-ups': 'Filter cepat tindak lanjut',
    'Quick filter documents': 'Filter cepat dokumen',
    'Quick filter students': 'Filter cepat siswa',
    'Not completed': 'Belum selesai',
    'Due today': 'Jatuh tempo hari ini',
    'Overdue': 'Terlambat',
    'Pending follow-ups': 'Tindak lanjut tertunda',
    'Waiting for response': 'Menunggu respons',
    'Waiting response': 'Menunggu respons',
    'Completed': 'Selesai',
    "Today's focus": 'Fokus hari ini',
    'Upcoming': 'Akan datang',
    'Waiting for': 'Menunggu',
    'Selected date': 'Tanggal terpilih',
    'Recurring templates': 'Template berulang',
    'Profile': 'Profil',
    'Your name': 'Nama Anda',
    'Appearance & preferences': 'Tampilan & preferensi',
    'Theme': 'Tema',
    'Default task priority': 'Prioritas tugas bawaan',
    'Date format': 'Format tanggal',
    'Language': 'Bahasa',
    'Notifications': 'Notifikasi',
    'Categories': 'Kategori',
    'Document types': 'Jenis dokumen',
    'Document statuses': 'Status dokumen',
    'Follow-up types': 'Jenis tindak lanjut',
    'Follow-up statuses': 'Status tindak lanjut',
    'Student stages': 'Tahapan siswa',
    'Backup & restore': 'Cadangkan & pulihkan',
    'About': 'Tentang',
    'Save preferences': 'Simpan preferensi',
    'Save profile': 'Simpan profil',
    'Search tasks, projects, people...': 'Cari tugas, proyek, orang...',
    'New project': 'Proyek baru',
    'Personal work hub': 'Pusat kerja pribadi',
    "Here's what's on your plate.": 'Berikut yang perlu dikerjakan hari ini.',
    'Quick captures waiting to be organized. Turn them into proper tasks when you\'re ready.': 'Tangkapan cepat yang menunggu dirapikan. Ubah menjadi tugas saat siap.',
    'Add to inbox': 'Tambah ke kotak masuk',
    'Inbox is empty': 'Kotak masuk kosong',
    'Klik "Add to inbox" untuk menambah tugas.': 'Klik "Tambah ke kotak masuk" untuk menambah tugas.',
    'Manage and track all your work in one place.': 'Kelola dan lacak semua pekerjaan Anda di satu tempat.',
    'New task': 'Tugas baru',
    'All statuses': 'Semua status',
    'All priorities': 'Semua prioritas',
    'All categories': 'Semua kategori',
    'All projects': 'Semua project',
    'Sort: Due date': 'Urutkan: Tenggat',
    'Sort: Priority': 'Urutkan: Prioritas',
    'Sort: Recently created': 'Urutkan: Terbaru dibuat',
    'Sort: Title': 'Urutkan: Judul',
    'Change status...': 'Ubah status...',
    'Due date': 'Tenggat',
    'No tasks yet': 'Belum ada tugas',
    'Create a task to start tracking your work.': 'Buat tugas untuk mulai melacak pekerjaan Anda.',
    'Create a task': 'Buat tugas',
    'Keep track of conversations and make sure nothing slips through the cracks.': 'Pantau percakapan agar tidak ada yang terlewat.',
    'New follow-up': 'Tindak lanjut baru',
    'All types': 'Semua jenis',
    'No follow-ups yet': 'Belum ada tindak lanjut',
    'Track conversations with companies and partners so nothing is forgotten.': 'Catat percakapan dengan perusahaan dan mitra agar tidak terlupakan.',
    'Monitor document requests, status, and due dates in one place.': 'Pantau permintaan dokumen, status, dan tenggat di satu tempat.',
    'New document': 'Dokumen baru',
    'No documents tracked yet.': 'Belum ada dokumen yang dilacak.',
    'Track participant progress, stages, and related work.': 'Pantau progres peserta, tahapan, dan pekerjaan terkait.',
    'New student': 'Siswa baru',
    'All companies': 'Semua perusahaan',
    'All stages': 'Semua tahap',
    'Current stage': 'Tahap saat ini',
    'No students added yet.': 'Belum ada siswa yang ditambahkan.',
    'See deadlines, follow-ups, and schedules in one view.': 'Lihat tenggat, tindak lanjut, dan jadwal dalam satu tampilan.',
    'New event': 'Event baru',
    'Month Year': 'Bulan Tahun',
    'Agenda for this day': 'Agenda hari ini',
    'Select a date to see its agenda.': 'Pilih tanggal untuk melihat agendanya.',
    'Automate repeating work. A new task is generated for each occurrence.': 'Otomatiskan pekerjaan berulang. Tugas baru dibuat untuk setiap kejadian.',
    'New recurring task': 'Tugas berulang baru',
    'Manage schedules that generate tasks automatically.': 'Kelola jadwal yang membuat tugas secara otomatis.',
    'No recurring tasks': 'Belum ada tugas berulang',
    'Create a recurring template for work you do regularly.': 'Buat template berulang untuk pekerjaan rutin Anda.',
    'A timeline of important actions across your workspace.': 'Linimasa tindakan penting di ruang kerja Anda.',
    'All activity': 'Semua aktivitas',
    'Clear filters': 'Hapus filter',
    'No activity yet': 'Belum ada aktivitas',
    'Your actions will be recorded here.': 'Tindakan Anda akan dicatat di sini.',
    'Archived tasks are kept for reference but hidden from your active views.': 'Tugas arsip disimpan sebagai referensi tetapi disembunyikan dari tampilan aktif.',
    'Archive is empty': 'Arsip kosong',
    'Archived tasks will appear here.': 'Tugas yang diarsipkan akan muncul di sini.',
    'Next follow-up': 'Tindak lanjut berikutnya',
    'Last contact': 'Kontak terakhir',
    'overdue': 'terlambat',
    'Customize WorkTrack and manage your data.': 'Sesuaikan WorkTrack dan kelola data Anda.',
    'Personalize your workspace.': 'Personalisasi ruang kerja Anda.',
    'All data is stored locally on this device.': 'Semua data disimpan secara lokal di perangkat ini.',
    'Adjust how WorkTrack looks and behaves.': 'Atur tampilan dan perilaku WorkTrack.',
    'Changes apply when you save preferences.': 'Perubahan berlaku setelah preferensi disimpan.',
    'Shows public holidays on the calendar. When online, holidays are fetched and cached locally for offline use. You can enable both.': 'Menampilkan hari libur nasional di kalender. Saat online, data diambil dan disimpan lokal untuk penggunaan offline.',
    'Get reminders for tasks, follow-ups, and events.': 'Dapatkan pengingat untuk tugas, tindak lanjut, dan event.',
    'Browser notifications': 'Notifikasi browser',
    'Check permission status.': 'Periksa status izin.',
    'Task reminders': 'Pengingat tugas',
    'Notify when a task reminder is due.': 'Beri tahu saat pengingat tugas jatuh tempo.',
    'Follow-up reminders': 'Pengingat tindak lanjut',
    'Notify when a follow-up is due.': 'Beri tahu saat tindak lanjut jatuh tempo.',
    'Event reminders': 'Pengingat event',
    'Notify for scheduled events.': 'Beri tahu untuk event terjadwal.',
    'Reminders are checked while WorkTrack is open. Notifications may not fire when the browser is fully closed.': 'Pengingat diperiksa selama WorkTrack terbuka. Notifikasi mungkin tidak muncul saat browser ditutup penuh.',
    'Organize tasks by category.': 'Kelompokkan tugas berdasarkan kategori.',
    'Options shown when creating/editing documents.': 'Opsi yang ditampilkan saat membuat/mengedit dokumen.',
    'Track document progress using your own status list.': 'Lacak progres dokumen dengan daftar status Anda sendiri.',
    'Communication channels for follow-ups.': 'Kanal komunikasi untuk tindak lanjut.',
    'Status options for follow-up tracking.': 'Opsi status untuk pelacakan tindak lanjut.',
    'Customize the stages used to track participants.': 'Sesuaikan tahap untuk melacak peserta.',
    'Stages are shown in order. Use the arrows to reorder.': 'Tahap ditampilkan berurutan. Gunakan panah untuk mengubah urutan.',
    'Long text': 'Teks panjang',
    'Keep your data safe. Backups include all WorkTrack data.': 'Jaga data Anda. Backup mencakup semua data WorkTrack.',
    'Export full backup (JSON)': 'Ekspor backup lengkap (JSON)',
    'Download all your data as a JSON file.': 'Unduh semua data Anda sebagai file JSON.',
    'Export JSON': 'Ekspor JSON',
    'Export tasks (CSV)': 'Ekspor tugas (CSV)',
    'Download your tasks as a spreadsheet-friendly CSV.': 'Unduh tugas Anda sebagai CSV yang ramah spreadsheet.',
    'Export CSV': 'Ekspor CSV',
    'Restore from backup': 'Pulihkan dari backup',
    'Import a JSON backup. You will choose how to apply it.': 'Impor backup JSON. Anda dapat memilih cara menerapkannya.',
    'Restore...': 'Pulihkan...',
    'Add details, subtasks, and reminders.': 'Tambahkan detail, subtask, dan pengingat.',
    'No category': 'Tanpa kategori',
    'No project': 'Tanpa project',
    'Start date': 'Tanggal mulai',
    'Related person / company': 'Orang / perusahaan terkait',
    'Related student (optional)': 'Siswa terkait (opsional)',
    'Related document (optional)': 'Dokumen terkait (opsional)',
    '0 of 0 completed': '0 dari 0 selesai',
    'Completing all subtasks does not auto-complete the main task.': 'Menyelesaikan semua subtask tidak otomatis menyelesaikan tugas utama.',
    'Save task': 'Simpan tugas',
    'Track who you need to follow up with and when.': 'Lacak siapa yang perlu ditindaklanjuti dan kapan.',
    'Company / Organization': 'Perusahaan / Organisasi',
    'Contact person': 'Kontak',
    'Communication type': 'Jenis komunikasi',
    'Last contact date': 'Tanggal kontak terakhir',
    'Next follow-up date': 'Tanggal tindak lanjut berikutnya',
    'Related task (optional)': 'Tugas terkait (opsional)',
    'Communication history': 'Riwayat komunikasi',
    'Record each contact. Previous entries are kept.': 'Catat setiap kontak. Entri sebelumnya tetap disimpan.',
    'No communication recorded yet.': 'Belum ada komunikasi yang dicatat.',
    'Log a communication': 'Catat komunikasi',
    'Add to history': 'Tambah ke riwayat',
    'Save follow-up': 'Simpan tindak lanjut',
    "Track a document's status and related process.": 'Lacak status dokumen dan proses terkait.',
    'Document name': 'Nama dokumen',
    'Document type': 'Jenis dokumen',
    'Related student': 'Siswa terkait',
    'Related project': 'Project terkait',
    'Request date': 'Tanggal permintaan',
    'Received date': 'Tanggal diterima',
    'File / folder link': 'Tautan file / folder',
    'Document checklist': 'Checklist dokumen',
    'Track multiple items within this document process.': 'Lacak beberapa item dalam proses dokumen ini.',
    'Save document': 'Simpan dokumen',
    "Track a participant's process. Do not store sensitive personal data.": 'Lacak proses peserta. Jangan simpan data pribadi sensitif.',
    'Internal code': 'Kode internal',
    'Job category': 'Kategori pekerjaan',
    'Program type': 'Jenis program',
    'Save student': 'Simpan siswa',
    'Add a schedule item to your calendar.': 'Tambahkan jadwal ke kalender Anda.',
    'Time (optional)': 'Waktu (opsional)',
    'End date (optional)': 'Tanggal selesai (opsional)',
    'Save event': 'Simpan event',
    'Create a template that generates tasks on a schedule.': 'Buat template yang menghasilkan tugas sesuai jadwal.',
    'Custom interval (days)': 'Interval kustom (hari)',
    'Every N days/weeks/months.': 'Setiap N hari/minggu/bulan.',
    'Days of week': 'Hari dalam seminggu',
    'Day of month': 'Tanggal dalam bulan',
    'Next occurrence': 'Kemunculan berikutnya',
    'Active (generate tasks automatically)': 'Aktif (buat tugas otomatis)',
    'Save recurring task': 'Simpan tugas berulang',
    'Daily review': 'Tinjauan harian',
    'Review your day.': 'Evaluasi hari Anda.',
    'Save review notes': 'Simpan catatan tinjauan',
    'Are you sure?': 'Anda yakin?',
    'To Do': 'Belum Dikerjakan',
    'In Progress': 'Sedang Dikerjakan',
    'Waiting': 'Menunggu',
    'Done': 'Selesai',
    'Planning': 'Perencanaan',
    'Active': 'Aktif',
    'On Hold': 'Ditunda',
    'Not Requested': 'Belum Diminta',
    'Requested': 'Diminta',
    'Submitted': 'Sudah Dikirim',
    'Received': 'Diterima',
    'Under Review': 'Sedang Ditinjau',
    'Revision Required': 'Perlu Revisi',
    'Withdrawn': 'Mundur',
    'Follow-up Due': 'Jatuh Tempo',
    'Response Received': 'Respons Diterima',
    'No Response': 'Tidak Ada Respons',
    'Urgent': 'Mendesak',
    'High': 'Tinggi',
    'Medium': 'Sedang',
    'Low': 'Rendah',
    'No tasks': 'Tidak ada tugas',
    'Tidak ada tugas untuk ditampilkan.': 'Tidak ada tugas untuk ditampilkan.',
    'Search tasks...': 'Cari tugas...',
    'Search company, person, notes...': 'Cari perusahaan, orang, catatan...',
    'Search documents, company, student...': 'Cari dokumen, perusahaan, siswa...',
    'Search name, code, company...': 'Cari nama, kode, perusahaan...',
    'Search archived tasks...': 'Cari tugas arsip...',
    'Archive completed': 'Arsipkan selesai',
    'Task title': 'Judul tugas',
    'Add details...': 'Tambahkan detail...',
    'Name or company': 'Nama atau perusahaan',
    'Comma separated, e.g. visa, urgent, japan': 'Pisahkan koma, mis. visa, mendesak, jepang',
    'Additional notes...': 'Catatan tambahan...',
    'Add a subtask...': 'Tambah subtask...',
    'Subtask due date': 'Tenggat subtask',
    'Company name': 'Nama perusahaan',
    'Name': 'Nama',
    'Context, what was discussed, next steps...': 'Konteks, yang dibahas, langkah berikutnya...',
    'What was said or sent?': 'Apa yang disampaikan atau dikirim?',
    'Notes...': 'Catatan...',
    'Field label': 'Label field',
    'Options (for dropdown, comma separated)': 'Opsi (dropdown, pisahkan koma)',
    'New category name': 'Nama kategori baru',
    'New document type': 'Jenis dokumen baru',
    'New document status': 'Status dokumen baru',
    'New follow-up type': 'Jenis tindak lanjut baru',
    'New follow-up status': 'Status tindak lanjut baru',
    'New stage name': 'Nama tahap baru',
    'Close': 'Tutup',
    'Close menu': 'Tutup menu',
    'Open menu': 'Buka menu',
    'Go to Dashboard': 'Ke Dasbor',
    'Notifications': 'Notifikasi',
    'Previous': 'Sebelumnya',
    'Next': 'Berikutnya',
    'Search results': 'Hasil pencarian',
    'Main navigation': 'Navigasi utama',
    'Mobile navigation': 'Navigasi mobile',
    // Static shell labels and form options
    'Cancelled': 'Dibatalkan',
    'Waiting Response': 'Menunggu Respons',
    'Phone': 'Telepon',
    'Meeting': 'Pertemuan',
    'Document Request': 'Permintaan Dokumen',
    'Other': 'Lainnya',
    'Task': 'Tugas',
    'Project': 'Project',
    'Priority': 'Prioritas',
    'Document': 'Dokumen',
    'Type': 'Jenis',
    'Student': 'Siswa',
    'Company': 'Perusahaan',
    'Actions': 'Aksi',
    'Code': 'Kode',
    'Program': 'Program',
    'Today': 'Hari ini',
    'Month': 'Bulan',
    'Week': 'Minggu',
    'Day': 'Hari',
    'Sun': 'Min',
    'Mon': 'Sen',
    'Tue': 'Sel',
    'Wed': 'Rab',
    'Thu': 'Kam',
    'Fri': 'Jum',
    'Sat': 'Sab',
    'Recurring': 'Berulang',
    'System': 'Sistem',
    'Public holidays': 'Hari libur nasional',
    'Japan': 'Jepang',
    'Enable': 'Aktifkan',
    'Add': 'Tambah',
    'Custom fields': 'Field kustom',
    'Text': 'Teks',
    'Number': 'Angka',
    'Date': 'Tanggal',
    'Checkbox': 'Kotak centang',
    'Project workflow': 'Alur project',
    'Frequency': 'Frekuensi',
    'Daily': 'Harian',
    'Weekly': 'Mingguan',
    'Monthly': 'Bulanan',
    'Interval': 'Interval',
    'Light': 'Terang',
    'Dark': 'Gelap',
    'Title': 'Judul',
    'Description': 'Deskripsi',
    'Category': 'Kategori',
    'Reminder': 'Pengingat',
    'None': 'Tidak ada',
    'Tags': 'Tag',
    'Notes': 'Catatan',
    'Subtasks': 'Subtask',
    'Cancel': 'Batal',
    'Details': 'Detail',
    'Confirm': 'Konfirmasi',
    'Delete': 'Hapus',
    'Clear': 'Hapus',
    'Save': 'Simpan',
    'Search': 'Cari',
    'selected': 'dipilih',
    // Attribute labels and placeholders
    'Global search': 'Pencarian global',
    'Archive all completed tasks': 'Arsipkan semua tugas selesai',
    'List view': 'Tampilan daftar',
    'Kanban view': 'Tampilan Kanban',
    'Color': 'Warna',
    'e.g. Fathur': 'mis. Fathur',
    'e.g. Follow up contract draft with Kumiai': 'mis. Tindak lanjut draf kontrak dengan Kumiai',
    'e.g. Koyou Keiyaku-sho - Tanaka': 'mis. Koyou Keiyaku-sho - Tanaka',
    'https://... or file path reference': 'https://... atau referensi jalur file',
    'Add checklist item...': 'Tambah item checklist...',
    'Student name': 'Nama siswa',
    'e.g. ST-001': 'mis. ST-001',
    'Company / Kumiai': 'Perusahaan / Kumiai',
    'e.g. Kaigo, Construction': 'mis. Kaigo, Construction',
    'General notes (no sensitive personal data)': 'Catatan umum (tanpa data pribadi sensitif)',
    'Event title': 'Judul event',
    'Details...': 'Detail...',
    'e.g. Send weekly report': 'mis. Kirim laporan mingguan',
    'Open link': 'Buka tautan',
    'Delete permanently': 'Hapus permanen',
    'Move up': 'Naik',
    'Move down': 'Turun',
    'Toggle subtask': 'Ubah status subtask',
    'Active (not completed)': 'Aktif (belum selesai)',
    'Nothing due today': 'Tidak ada yang jatuh tempo hari ini.',
    'No overdue tasks': 'Tidak ada tugas terlambat.',
    'Nothing is waiting on others': 'Tidak ada yang menunggu pihak lain.',
    '(Untitled)': '(Tanpa judul)',
    '(Untitled follow-up)': '(Tindak lanjut tanpa judul)',
    'Mark as done': 'Tandai selesai',
    'Mark as not done': 'Tandai belum selesai',
    'Select': 'Pilih',
    'Edit': 'Ubah',
    'Delete': 'Hapus',
    'Log contact now': 'Catat kontak sekarang',
    'No subtasks yet. Break this task into smaller steps.': 'Belum ada subtask. Pecah tugas ini menjadi langkah kecil.',
    'No communication recorded yet.': 'Belum ada komunikasi yang dicatat.',
    'No tasks linked to this project.': 'Belum ada tugas terkait project ini.',
    'No documents linked to this project.': 'Belum ada dokumen terkait project ini.',
    'No tasks linked to this student.': 'Belum ada tugas terkait siswa ini.',
    'No documents linked to this student.': 'Belum ada dokumen terkait siswa ini.',
    'No checklist items.': 'Belum ada item checklist.',
    'Edit project': 'Edit proyek',
    'Edit task': 'Edit tugas',
    'Edit document': 'Edit dokumen',
    'Edit student': 'Edit siswa',
    'Edit event': 'Edit event',
    'Add task': 'Tambah tugas',
    'Related tasks': 'Tugas terkait',
    'Status': 'Status',
    'Toggle': 'Ubah',
    'Tasks & documents': 'Tugas & dokumen',
    'Edit recurring task': 'Edit tugas berulang',
    'Generated from recurring template': 'Dibuat dari template berulang',
    'Follow-up': 'Tindak lanjut',
    'Event': 'Event',
    'Holiday': 'Hari libur',
    'Item': 'Item',
    'No agenda for this day.': 'Tidak ada agenda untuk hari ini.',
    'Add event': 'Tambah event',
    'No items': 'Tidak ada item',
    'Nothing here.': 'Tidak ada data.',
    'Student details': 'Detail siswa',
    'New follow-up': 'Tindak lanjut baru',
    'Edit follow-up': 'Edit tindak lanjut',
    'Morning review': 'Tinjauan pagi',
    'End of day review': 'Tinjauan akhir hari',
    'Plan your day and focus on what matters most.': 'Rencanakan hari Anda dan fokus pada hal terpenting.',
    'Wrap up your day and prepare for tomorrow.': 'Rangkum hari Anda dan persiapkan besok.',
    'Completed today': 'Selesai hari ini',
    'Still unfinished (today/overdue)': 'Belum selesai (hari ini/terlambat)',
    'Follow-ups to schedule/check': 'Tindak lanjut untuk dijadwalkan/dicek',
    'Due today': 'Jatuh tempo hari ini',
    'Which tasks should move to tomorrow or another day?': 'Tugas mana yang perlu dipindah ke besok atau hari lain?',
    'Three most important tasks': 'Tiga tugas terpenting',
    'Tasks to reschedule / continue': 'Tugas untuk dijadwalkan ulang / dilanjutkan',
    'Dropdown': 'Dropdown',
    'Project deadline': 'Tenggat project',
    'Communication': 'Komunikasi',
    'Activity': 'Aktivitas',
    'Events': 'Event',
    'Follow-up type': 'Jenis tindak lanjut',
    'Follow-up status': 'Status tindak lanjut',
    'Document status': 'Status dokumen',
    'Task categories': 'Kategori tugas',
    'Manage in Settings': 'Kelola di Pengaturan',
    'Yes': 'Ya',
    'No': 'Tidak',
    'Field': 'Field',
    'public holiday': 'hari libur nasional',
    'Registration': 'Pendaftaran',
    'Document Preparation': 'Persiapan Dokumen',
    'Language Examination': 'Ujian Bahasa',
    'Skill Examination': 'Ujian Keterampilan',
    'Interview': 'Wawancara',
    'Employment Contract': 'Kontrak Kerja',
    'Departure Preparation': 'Persiapan Keberangkatan',
    'Departed': 'Berangkat',
    'Version': 'Versi',
    'Storage': 'Penyimpanan',
    'IndexedDB (local)': 'IndexedDB (lokal)',
    'Offline-first PWA': 'PWA offline-first',
    'Your data stays on this device. Use Backup to move or protect it.': 'Data Anda tetap di perangkat ini. Gunakan Backup untuk memindahkan atau melindunginya.',
    'WorkTrack - Personal Work Management System': 'WorkTrack - Sistem Manajemen Pekerjaan Pribadi',
    '0 items': '0 item',
    'Copy summary': 'Salin ringkasan',
    'Print': 'Cetak',
    'Copy project summary as text': 'Salin ringkasan project sebagai teks',
    'Print project summary': 'Cetak ringkasan project',
    'Move up': 'Naik',
    'Move down': 'Turun',
    'Communication note': 'Catatan komunikasi',
    'General': 'Umum',
    'Data & lists': 'Data & daftar',
    'Backup & about': 'Backup & tentang',
  },
};

let i18nOriginalText = new WeakMap();
let i18nOriginalAttrs = new WeakMap();

function translateStaticDom() {
  const lang = currentLang();
  const dict = (lang === 'en' || !I18N[lang]) ? null : I18N[lang];
  const reverse = {};
  for (const [en, id] of Object.entries(I18N.id || {})) reverse[id] = en;
  if (!document.body) return;
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      const p = node.parentElement;
      if (!p) return NodeFilter.FILTER_REJECT;
      if (p.closest('script, style, textarea, [data-no-i18n], [data-i18n]')) return NodeFilter.FILTER_REJECT;
      return NodeFilter.FILTER_ACCEPT;
    },
  });
  const nodes = [];
  let n;
  while ((n = walker.nextNode())) nodes.push(n);
  for (const node of nodes) {
    let orig = i18nOriginalText.get(node);
    if (orig === undefined) { orig = node.nodeValue; i18nOriginalText.set(node, orig); }
    const m = orig.match(/^(\s*)([\s\S]*?)(\s*)$/);
    if (!m) continue;
    const lead = m[1], key = m[2].replace(/\s+/g, ' ').trim(), tail = m[3];
    if (!key) continue;
    if (lang === 'id' && dict && dict[key]) node.nodeValue = lead + dict[key] + tail;
    else if (lang === 'en') node.nodeValue = lead + (reverse[key] || key) + tail;
    else if (lang === 'id' && reverse[key]) node.nodeValue = lead + key + tail;
  }
  document.querySelectorAll('[placeholder],[title],[aria-label]').forEach((el) => {
    if (el.closest('[data-no-i18n]')) return;
    if (!i18nOriginalAttrs.has(el)) i18nOriginalAttrs.set(el, {});
    const cache = i18nOriginalAttrs.get(el);
    for (const attr of ['placeholder', 'title', 'aria-label']) {
      if (!el.hasAttribute(attr)) continue;
      if (attr === 'placeholder' && el.hasAttribute('data-i18n-placeholder')) continue;
      let orig = cache[attr];
      if (orig === undefined) { orig = el.getAttribute(attr); cache[attr] = orig; }
      if (!orig) continue;
      if (lang === 'id' && dict && dict[orig]) el.setAttribute(attr, dict[orig]);
      else if (lang === 'en') el.setAttribute(attr, reverse[orig] || orig);
    }
  });
}

function t(text) {
  const lang = currentLang();
  if (lang === 'en' || !I18N[lang]) return text;
  return I18N[lang][text] || text;
}

const NAV_LABELS = {
  dashboard: 'Dashboard',
  inbox: 'Inbox',
  tasks: 'My Tasks',
  followups: 'Follow-ups',
  projects: 'Project Track',
  documents: 'Documents',
  students: 'Students',
  calendar: 'Calendar',
  recurring: 'Recurring Tasks',
  activity: 'Activity Log',
  archive: 'Archive',
  settings: 'Settings',
};

function applyLanguage() {
  const lang = currentLang();
  document.documentElement.lang = lang;
  document.querySelectorAll('[data-i18n]').forEach((el) => {
    const key = el.getAttribute('data-i18n');
    const value = t(key);
    if (el.hasAttribute('data-i18n-placeholder')) el.setAttribute('placeholder', value);
    else el.textContent = value;
  });
  const page = state.page;
  const title = t(PAGE_TITLES[page] || 'Dashboard');
  const pageTitle = document.getElementById('pageTitle');
  const pageBreadcrumb = document.getElementById('pageBreadcrumb');
  if (pageTitle) pageTitle.textContent = title;
  if (pageBreadcrumb) pageBreadcrumb.textContent = page === 'dashboard' ? t('Workspace') : `${t('Workspace')} / ${title}`;
  translateStaticDom();
  setDatePickerConfig({ lang: currentLang(), dateFormat: state.settings.dateFormat || 'DD MMM YYYY' });
}

/* ------------------------------------------------------------------ */
/* Settings                                                           */
/* ------------------------------------------------------------------ */
function applyTheme() {
  const pref = state.settings.theme || 'light';
  let dark = false;
  if (pref === 'dark') dark = true;
  else if (pref === 'system') dark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
  document.body.classList.toggle('dark', dark);
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', dark ? '#171c25' : '#2563eb');
}

function applySettingsToUI() {
  document.getElementById('settingName').value = state.settings.profileName || '';
  document.getElementById('settingTheme').value = state.settings.theme || 'light';
  document.getElementById('settingDefaultPriority').value = state.settings.defaultPriority || 'Medium';
  document.getElementById('settingDateFormat').value = state.settings.dateFormat || 'DD MMM YYYY';
  document.getElementById('settingLanguage').value = currentLang();
  const selectedH = getSelectedHolidayCountries();
  const hid = document.getElementById('settingHolidayID');
  const hjp = document.getElementById('settingHolidayJP');
  if (hid) hid.checked = selectedH.includes('ID');
  if (hjp) hjp.checked = selectedH.includes('JP');
  document.getElementById('settingNotifTasks').checked = state.settings.notifTasks !== false;
  document.getElementById('settingNotifFollowups').checked = state.settings.notifFollowups !== false;
  document.getElementById('settingNotifEvents').checked = state.settings.notifEvents !== false;
  const backupRemEl = document.getElementById('settingBackupReminder');
  if (backupRemEl) backupRemEl.checked = state.settings.backupReminderEnabled !== false;
  updateNotifStatusUI();
  renderCategoryList();
  renderStageList();
  renderOptionList('documentTypes');
  renderOptionList('documentStatuses');
  renderOptionList('followupTypes');
  renderOptionList('followupStatuses');
  updateLastBackupInfo();
  renderWorkflowTemplateList();
  renderWorkflowApplyPicker();
  applyLanguage();
}

function renderWorkflowTemplateList() {
  const el = document.getElementById('workflowTemplateList');
  if (!el) return;
  const template = getProjectWorkflowTemplate();
  if (!template.length) {
    el.innerHTML = '<p class="form-hint">Belum ada langkah alur. Tambahkan langkah pertama.</p>';
    return;
  }
  let html = '';
  let lastStage = '';
  template.forEach((step, idx) => {
    if (step.stage !== lastStage) {
      html += `<div class="wf-admin-stage">${escapeHTML(step.stage)}</div>`;
      lastStage = step.stage;
    }
    const onlyLabel = getOnlyForLabel(step.onlyFor) || 'Semua';
    const extraLabel = WORKFLOW_EXTRA_LABELS[step.extraType] || 'Tidak ada';
    html += `
      <div class="wf-admin-item">
        <div class="wf-admin-order">${idx + 1}</div>
        <div class="wf-admin-main">
          <div class="wf-admin-title-row">
            <span class="wf-admin-label">${escapeHTML(step.label)}</span>
            ${step.group ? `<span class="pill pill-gray">${escapeHTML(step.group)}</span>` : ''}
            <span class="pill ${onlyLabel === 'Khusus TG' ? 'pill-amber' : 'pill-slate'}">${escapeHTML(onlyLabel)}</span>
            ${step.extraType !== 'none' ? `<span class="pill pill-blue">${escapeHTML(extraLabel)}</span>` : ''}
          </div>
          ${step.hint ? `<div class="wf-admin-hint">${escapeHTML(step.hint)}</div>` : ''}
        </div>
        <div class="wf-admin-actions">
          <select class="input input-select wf-admin-stage-select" data-wf-move-stage="${idx}" title="Pindah tahap" aria-label="Pindah tahap ${escapeAttr(step.label)}">
            ${WORKFLOW_STAGES.map((st) => `<option value="${escapeAttr(st)}" ${step.stage === st ? 'selected' : ''}>${escapeHTML(st)}</option>`).join('')}
          </select>
          <button class="row-action-btn" data-wf-up="${idx}" title="Naik" aria-label="Naik" ${idx === 0 ? 'disabled' : ''}><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="m6 15 6-6 6 6"/></svg></button>
          <button class="row-action-btn" data-wf-down="${idx}" title="Turun" aria-label="Turun" ${idx === template.length - 1 ? 'disabled' : ''}><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="m6 9 6 6 6-6"/></svg></button>
          <button class="row-action-btn" data-wf-edit="${idx}" title="${escapeAttr(t('Edit'))}" aria-label="${escapeAttr(t('Edit'))}"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 1 1 3 3L7 19l-4 1 1-4 12.5-12.5Z"/></svg></button>
          <button class="row-action-btn danger" data-wf-delete="${idx}" title="${escapeAttr(t('Delete'))}" aria-label="${escapeAttr(t('Delete'))}"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M3 6h18M8 6V4h8v2M7 6l1 14h8l1-14"/></svg></button>
        </div>
      </div>`;
  });
  el.innerHTML = html;
  renderWorkflowApplyPicker();
}

function renderWorkflowApplyPicker() {
  const sel = document.getElementById('wfApplyProject');
  if (!sel) return;
  const current = sel.value;
  const projects = state.projects.filter((p) => p.status !== 'Completed' && p.status !== 'Cancelled');
  if (!projects.length) {
    sel.innerHTML = '<option value="">Belum ada project aktif</option>';
    sel.disabled = true;
    const btn = document.getElementById('btnApplyWorkflowTemplate');
    if (btn) btn.disabled = true;
    return;
  }
  sel.disabled = false;
  const btn = document.getElementById('btnApplyWorkflowTemplate');
  if (btn) btn.disabled = false;
  sel.innerHTML = `<option value="">Pilih project aktif…</option>${projects.map((p) => `<option value="${escapeAttr(p.id)}">${escapeHTML(p.name)}${p.workflow && p.workflow.length ? '' : ' (belum ada alur)'}</option>`).join('')}`;
  if (current && projects.some((p) => p.id === current)) sel.value = current;
}

async function moveWorkflowStepToStage(index, targetStage) {
  const template = getProjectWorkflowTemplate();
  if (!Number.isInteger(index) || index < 0 || index >= template.length) return;
  if (!WORKFLOW_STAGES.includes(targetStage)) return;
  if (template[index].stage === targetStage) return;
  const [item] = template.splice(index, 1);
  item.stage = targetStage;
  let insertAt = template.length;
  for (let i = template.length - 1; i >= 0; i -= 1) {
    if (template[i].stage === targetStage) { insertAt = i + 1; break; }
  }
  if (!template.some((s) => s.stage === targetStage)) {
    // place after the last step of the previous stage if possible
    insertAt = template.findIndex((s) => WORKFLOW_STAGES.indexOf(s.stage) > WORKFLOW_STAGES.indexOf(targetStage));
    if (insertAt < 0) insertAt = template.length;
  }
  template.splice(insertAt, 0, item);
  await saveSetting('projectWorkflowTemplate', template);
  renderWorkflowTemplateList();
  showToast(`Langkah dipindah ke tahap ${targetStage}.`, 'success');
}

function openWorkflowStepModal(index = null) {
  const extraSel = document.getElementById('workflowStepExtra');
  if (!extraSel) return;
  extraSel.innerHTML = WORKFLOW_EXTRA_TYPES.map((t) => `<option value="${t}">${escapeHTML(WORKFLOW_EXTRA_LABELS[t] || t)}</option>`).join('');
  const template = getProjectWorkflowTemplate();
  const isEdit = Number.isInteger(index) && index >= 0 && index < template.length;
  state._editingWorkflowStepIndex = isEdit ? index : null;
  document.getElementById('workflowStepModalTitle').textContent = isEdit ? 'Edit langkah alur' : 'Tambah langkah alur';
  document.getElementById('workflowStepIndex').value = isEdit ? String(index) : '-1';
  if (isEdit) {
    const step = template[index];
    document.getElementById('workflowStepStage').value = step.stage;
    document.getElementById('workflowStepGroup').value = step.group || '';
    document.getElementById('workflowStepLabel').value = step.label || '';
    document.getElementById('workflowStepExtra').value = step.extraType || 'none';
    document.getElementById('workflowStepOnlyFor').value = onlyForToSelect(step.onlyFor);
    document.getElementById('workflowStepHint').value = step.hint || '';
    document.getElementById('workflowStepHintAlt').value = step.hintAlt || '';
    document.getElementById('workflowStepWarning').value = step.warning || '';
  } else {
    document.getElementById('workflowStepStage').value = 'Rekrutmen';
    document.getElementById('workflowStepGroup').value = '';
    document.getElementById('workflowStepLabel').value = '';
    document.getElementById('workflowStepExtra').value = 'none';
    document.getElementById('workflowStepOnlyFor').value = 'all';
    document.getElementById('workflowStepHint').value = '';
    document.getElementById('workflowStepHintAlt').value = '';
    document.getElementById('workflowStepWarning').value = '';
  }
  openModal('workflowStepModal');
}

async function saveWorkflowStepFromModal() {
  const label = document.getElementById('workflowStepLabel').value.trim();
  if (!label) { showToast('Nama langkah wajib diisi.', 'error'); document.getElementById('workflowStepLabel').focus(); return; }
  const stage = document.getElementById('workflowStepStage').value;
  const extraType = document.getElementById('workflowStepExtra').value;
  const onlyFor = selectToOnlyFor(document.getElementById('workflowStepOnlyFor').value);
  const template = getProjectWorkflowTemplate();
  const idx = Number(document.getElementById('workflowStepIndex').value);
  const existing = Number.isInteger(idx) && idx >= 0 && idx < template.length ? template[idx] : null;
  let key = existing ? existing.key : slugifyKey(label);
  if (!key) key = `step_${uid()}`;
  // keep keys unique for new steps
  if (!existing) {
    let base = key;
    let n = 2;
    while (template.some((s) => s.key === key)) { key = `${base}_${n}`; n += 1; }
  }
  const step = normalizeWorkflowTemplateStep({
    id: existing ? existing.id : `wf_${uid()}`,
    stage,
    group: document.getElementById('workflowStepGroup').value.trim(),
    key,
    label,
    extraType,
    onlyFor,
    hint: document.getElementById('workflowStepHint').value.trim(),
    hintAlt: document.getElementById('workflowStepHintAlt').value.trim(),
    warning: document.getElementById('workflowStepWarning').value.trim(),
  });
  if (!step) { showToast('Langkah tidak valid.', 'error'); return; }
  if (existing) template[idx] = step;
  else template.push(step);
  await saveSetting('projectWorkflowTemplate', template);
  await logActivity('system', 'settings', 'updated', existing ? `Langkah alur "${label}" diperbarui` : `Langkah alur "${label}" ditambahkan`);
  closeModal('workflowStepModal');
  renderWorkflowTemplateList();
  showToast(existing ? 'Langkah alur diperbarui.' : 'Langkah alur ditambahkan.', 'success');
}

async function moveWorkflowStep(index, delta) {
  const template = getProjectWorkflowTemplate();
  if (!Number.isInteger(index) || index < 0 || index >= template.length) return;
  const stage = template[index].stage;
  let target = -1;
  for (let i = index + delta; i >= 0 && i < template.length; i += delta) {
    if (template[i].stage === stage) { target = i; break; }
  }
  if (target < 0) return;
  const [item] = template.splice(index, 1);
  template.splice(target, 0, item);
  await saveSetting('projectWorkflowTemplate', template);
  renderWorkflowTemplateList();
}

async function deleteWorkflowStep(index) {
  const template = getProjectWorkflowTemplate();
  if (!Number.isInteger(index) || index < 0 || index >= template.length) return;
  const step = template[index];
  const ok = await confirmDialog({
    title: 'Hapus langkah alur?',
    message: `Hapus langkah "${step.label}" dari template? Project yang sudah ada tidak terpengaruh.`,
    okText: 'Hapus',
    danger: true,
  });
  if (!ok) return;
  const snapshot = template.map((x) => ({ ...x, onlyFor: [...(x.onlyFor || [])] }));
  template.splice(index, 1);
  await saveSetting('projectWorkflowTemplate', template);
  await logActivity('system', 'settings', 'updated', `Langkah alur "${step.label}" dihapus`);
  renderWorkflowTemplateList();
  toastUndo('Langkah alur dihapus.', async () => {
    await saveSetting('projectWorkflowTemplate', snapshot);
    renderWorkflowTemplateList();
  });
}

function setSettingsTab(tab) {
  const allowed = [...document.querySelectorAll('#settingsTabs [data-settings-tab]')].map((b) => b.getAttribute('data-settings-tab'));
  const target = allowed.includes(tab) ? tab : 'general';
  state.settingsTab = target;
  document.querySelectorAll('#settingsTabs [data-settings-tab]').forEach((btn) => {
    const active = btn.getAttribute('data-settings-tab') === target;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-selected', active ? 'true' : 'false');
  });
  document.querySelectorAll('.settings-layout [data-settings-section]').forEach((panel) => {
    panel.style.display = panel.getAttribute('data-settings-section') === target ? '' : 'none';
  });
}

function renderSettings() {
  refreshSelectOptions();
  applySettingsToUI();
  setSettingsTab(state.settingsTab || 'general');
}

async function saveProfile() {
  const name = document.getElementById('settingName').value.trim();
  await saveSetting('profileName', name);
  await logActivity('system', 'settings', 'updated', 'Profil diperbarui');
  renderDashboard();
  showToast('Profil disimpan.', 'success');
}

async function savePreferences() {
  const theme = document.getElementById('settingTheme').value;
  const defaultPriority = document.getElementById('settingDefaultPriority').value;
  const dateFormat = document.getElementById('settingDateFormat').value;
  const language = document.getElementById('settingLanguage').value;
  const holidayCountries = [];
  if (document.getElementById('settingHolidayID')?.checked) holidayCountries.push('ID');
  if (document.getElementById('settingHolidayJP')?.checked) holidayCountries.push('JP');
  await saveSetting('theme', theme);
  await saveSetting('defaultPriority', defaultPriority);
  await saveSetting('dateFormat', dateFormat);
  await saveSetting('language', language);
  await saveSetting('holidayCountries', holidayCountries);
  await saveSetting('holidayCountry', holidayCountries[0] || 'none'); // compat
  applyTheme();
  await logActivity('system', 'settings', 'updated', 'Preferensi diperbarui');
  renderAll();
  // fetch selected countries' holidays for the current calendar year (cached locally for offline use)
  if (holidayCountries.length) {
    try { await ensureHolidaysForYear(state.calendar.year); if (state.calendar.month===0) await ensureHolidaysForYear(state.calendar.year-1); if (state.calendar.month===11) await ensureHolidaysForYear(state.calendar.year+1); renderCalendar(); }
    catch (e) { console.warn('Holiday sync failed', e); showToast('Gagal sinkron hari libur (periksa koneksi). Hari libur tersimpan akan dipakai jika ada.', 'warning'); }
  } else {
    renderCalendar();
  }
  showToast('Preferensi disimpan.', 'success');
}

function updateNotifStatusUI() {
  const el = document.getElementById('notifPermissionStatus');
  if (!('Notification' in window)) {
    el.textContent = 'Browser ini tidak mendukung notifikasi.';
    return;
  }
  const perm = Notification.permission;
  if (perm === 'granted') el.textContent = 'Notifikasi aktif.';
  else if (perm === 'denied') el.textContent = 'Notifikasi diblokir di pengaturan browser.';
  else el.textContent = 'Izin belum diberikan.';
}

async function requestNotificationPermission() {
  if (!('Notification' in window)) { showToast('Browser ini tidak mendukung notifikasi.', 'error'); return; }
  const perm = await Notification.requestPermission();
  updateNotifStatusUI();
  if (perm === 'granted') {
    showToast('Notifikasi diaktifkan.', 'success');
    new Notification('Notifikasi WorkTrack aktif', { body: 'Anda akan menerima pengingat selama WorkTrack terbuka.' });
  } else if (perm === 'denied') {
    showToast('Izin notifikasi diblokir.', 'warning');
  } else {
    showToast('Izin notifikasi tidak diberikan.', 'warning');
  }
}

function getNotificationItems() {
  const groups = [];
  const active = activeTasks();
  const overdueTasks = active.filter((t) => t.dueDate && isOverdue(t.dueDate));
  const todayTasks = active.filter((t) => t.dueDate && isToday(t.dueDate));
  if (overdueTasks.length) groups.push({
    tone: 'danger', label: 'Tugas terlambat',
    items: overdueTasks.map((t) => ({ kind: 'task', id: t.id, title: t.title, meta: `${fmtDate(t.dueDate)} · Terlambat ${Math.abs(diffDays(parseDateInput(t.dueDate), new Date()))} hari` })),
  });
  if (todayTasks.length) groups.push({
    tone: 'warn', label: 'Tugas jatuh tempo hari ini',
    items: todayTasks.map((t) => ({ kind: 'task', id: t.id, title: t.title, meta: getProject(t.projectId)?.name || '' })),
  });
  const dueFollowups = state.followups.filter((f) => f.status !== 'Completed' && f.status !== 'Cancelled' && f.nextFollowUpDate && (isToday(f.nextFollowUpDate) || isOverdue(f.nextFollowUpDate)));
  if (dueFollowups.length) groups.push({
    tone: 'warn', label: 'Follow-up jatuh tempo',
    items: dueFollowups.map((f) => ({ kind: 'followup', id: f.id, title: f.title, meta: [f.companyName, f.nextFollowUpDate ? fmtDate(f.nextFollowUpDate) : ''].filter(Boolean).join(' · ') })),
  });
  const upcomingEvents = state.events.filter((ev) => ev.date && isWithinNextDays(ev.date, 7));
  if (upcomingEvents.length) groups.push({
    tone: 'info', label: 'Event 7 hari ke depan',
    items: upcomingEvents.map((ev) => ({ kind: 'event', id: ev.id, title: ev.title, meta: ev.date ? fmtDate(ev.date) : '' })),
  });
  const wfItems = getWorkflowDateItems().filter((it) => isToday(it.date) || (!isWorkflowMilestone(it) && isOverdue(it.date)));
  if (wfItems.length) groups.push({
    tone: 'info', label: 'Jadwal project',
    items: wfItems.map((it) => ({
      kind: 'project', id: it.projectId, title: it.title,
      meta: isToday(it.date) ? 'Hari ini' : `Terlambat ${Math.abs(diffDays(parseDateInput(it.date), new Date()))} hari`,
    })),
  });
  if (state.settings.backupReminderEnabled !== false && backupIsStale()) {
    groups.push({
      tone: 'info', label: 'Backup data',
      items: [{ kind: 'settings', id: 'backup', title: state.settings.lastBackupAt ? 'Backup terakhir sudah lebih dari 14 hari' : 'Belum pernah backup', meta: 'Buat backup JSON dari Pengaturan → Backup & tentang' }],
    });
  }
  return groups;
}

function renderNotificationModal() {
  const body = document.getElementById('notificationModalBody');
  if (!body) return;
  const groups = getNotificationItems();
  const total = groups.reduce((n, g) => n + g.items.length, 0);
  const subtitle = document.getElementById('notificationModalSubtitle');
  if (subtitle) subtitle.textContent = total ? `${total} hal perlu diperhatikan` : 'Tidak ada pengingat mendesak';
  if (!groups.length) {
    body.innerHTML = `<div class="empty-state small"><div class="empty-icon" aria-hidden="true"><svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M12 22a2 2 0 0 0 2-2h-4a2 2 0 0 0 2 2Z"/><path d="M18 16V11a6 6 0 0 0-12 0v5l-2 2h16l-2-2Z"/></svg></div><h3>Semua beres</h3><p>Tidak ada tugas, follow-up, event, atau jadwal project yang perlu segera ditindaklanjuti.</p></div>`;
    return;
  }
  body.innerHTML = `<div class="notif-groups">${groups.map((g) => `
    <section class="notif-group">
      <div class="notif-group-header">
        <span class="notif-group-title">${escapeHTML(g.label)}</span>
        <span class="pill ${g.tone === 'danger' ? 'pill-red' : g.tone === 'warn' ? 'pill-amber' : 'pill-blue'}">${g.items.length}</span>
      </div>
      <div class="notif-list">
        ${g.items.map((it) => `
          <button type="button" class="notif-item" data-notif-open="${it.kind}" data-notif-id="${escapeAttr(it.id || '')}">
            <span class="notif-dot ${g.tone}"></span>
            <span class="notif-main">
              <span class="notif-title">${escapeHTML(it.title || '—')}</span>
              ${it.meta ? `<span class="notif-meta">${escapeHTML(it.meta)}</span>` : ''}
            </span>
          </button>`).join('')}
      </div>
    </section>`).join('')}</div>`;
}

function handleNotificationBell() {
  renderNotificationModal();
  openModal('notificationModal');
  updateNotifStatusUI();
  // also prompt permission if default
  if ('Notification' in window && Notification.permission === 'default') {
    requestNotificationPermission();
  }
}

/* Categories */
function renderCategoryList() {
  const el = document.getElementById('categoryList');
  if (!state.categories.length) {
    el.innerHTML = '<p class="form-hint">Belum ada kategori.</p>';
    return;
  }
  el.innerHTML = state.categories.map((c) => {
    const count = state.tasks.filter((t) => t.categoryId === c.id && !t.archivedAt).length;
    return `
      <div class="category-item">
        <span class="category-color" style="background:${escapeAttr(c.color || '#94a3b8')}"></span>
        <span class="category-name">${escapeHTML(c.name)}</span>
        <span class="category-count">${count}</span>
        <div class="cat-actions">
          <button class="row-action-btn" data-edit-cat="${c.id}" title="${escapeAttr(t('Edit'))}" aria-label="${escapeAttr(t('Edit'))}"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 1 1 3 3L7 19l-4 1 1-4 12.5-12.5Z"/></svg></button>
          <button class="row-action-btn danger" data-delete-cat="${c.id}" title="${escapeAttr(t('Delete'))}" aria-label="${escapeAttr(t('Delete'))}"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M3 6h18M8 6V4h8v2M7 6l1 14h8l1-14"/></svg></button>
        </div>
      </div>`;
  }).join('');
  el.querySelectorAll('[data-edit-cat]').forEach((btn) => btn.addEventListener('click', () => editCategory(btn.getAttribute('data-edit-cat'))));
  el.querySelectorAll('[data-delete-cat]').forEach((btn) => btn.addEventListener('click', () => deleteCategory(btn.getAttribute('data-delete-cat'))));
}

async function addCategory() {
  const nameEl = document.getElementById('newCategoryName');
  const colorEl = document.getElementById('newCategoryColor');
  const name = nameEl.value.trim();
  if (!name) { showToast('Nama kategori wajib diisi.', 'error'); nameEl.focus(); return; }
  if (state.categories.some((c) => c.name.toLowerCase() === name.toLowerCase())) { showToast('Kategori sudah ada.', 'warning'); return; }
  const cat = { id: uid(), name, color: colorEl.value || '#3b82f6' };
  await dbPut('categories', cat);
  state.categories.push(cat);
  nameEl.value = '';
  renderCategoryList();
  refreshSelectOptions();
  showToast('Kategori ditambahkan.', 'success');
}

async function editCategory(id) {
  const cat = state.categories.find((c) => c.id === id);
  if (!cat) return;
  const res = await inputDialog({
    title: 'Edit kategori',
    label: 'Nama kategori',
    value: cat.name,
    okText: 'Simpan',
    showSecond: true,
    label2: 'Warna (hex)',
    value2: cat.color || '#3b82f6',
  });
  if (!res) return;
  const trimmed = res.value.trim();
  if (!trimmed) return;
  const color = (res.value2 || '').trim();
  cat.name = trimmed;
  if (color) cat.color = color;
  await dbPut('categories', cat);
  await loadAll();
  renderCategoryList();
  refreshSelectOptions();
  renderAll();
}

async function deleteCategory(id) {
  const cat = state.categories.find((c) => c.id === id);
  if (!cat) return;
  const used = state.tasks.filter((t) => t.categoryId === id).length;
  const ok = await confirmDialog({ title: 'Hapus kategori', message: `Hapus kategori "${cat.name}"?${used ? ` ${used} task tetap tersimpan tetapi kehilangan kategori ini.` : ''}`, okText: 'Hapus', danger: true });
  if (!ok) return;
  const snap = { category: cloneData(cat), tasks: state.tasks.filter((t) => t.categoryId === id).map(cloneData) };
  for (const t of state.tasks.filter((t) => t.categoryId === id)) { t.categoryId = ''; await dbPut('tasks', t); }
  await dbDelete('categories', id);
  await loadAll();
  renderCategoryList();
  refreshSelectOptions();
  renderAll();
  toastUndo('Kategori dihapus.', async () => {
    await dbPut('categories', snap.category);
    if (snap.tasks.length) await dbBulkPut('tasks', snap.tasks);
  });
}

/* Stages */
function renderStageList() {
  const el = document.getElementById('stageList');
  const stages = getStages();
  el.innerHTML = stages.map((name, index) => `
    <div class="category-item">
      <span class="category-count" style="width:22px;text-align:center;">${index + 1}</span>
      <span class="category-name">${escapeHTML(stageLabel(name))}</span>
      <div class="cat-actions">
        <button class="row-action-btn" data-stage-up="${index}" title="${escapeAttr(t('Move up'))}" aria-label="${escapeAttr(t('Move up'))}"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="m6 15 6-6 6 6"/></svg></button>
        <button class="row-action-btn" data-stage-down="${index}" title="${escapeAttr(t('Move down'))}" aria-label="${escapeAttr(t('Move down'))}"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="m6 9 6 6 6-6"/></svg></button>
        <button class="row-action-btn" data-stage-edit="${index}" title="${escapeAttr(t('Edit'))}" aria-label="${escapeAttr(t('Edit'))}"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 1 1 3 3L7 19l-4 1 1-4 12.5-12.5Z"/></svg></button>
        <button class="row-action-btn danger" data-stage-delete="${index}" title="${escapeAttr(t('Delete'))}" aria-label="${escapeAttr(t('Delete'))}"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M3 6h18M8 6V4h8v2M7 6l1 14h8l1-14"/></svg></button>
      </div>
    </div>`).join('');
  el.querySelectorAll('[data-stage-up]').forEach((b) => b.addEventListener('click', () => moveStage(Number(b.getAttribute('data-stage-up')), -1)));
  el.querySelectorAll('[data-stage-down]').forEach((b) => b.addEventListener('click', () => moveStage(Number(b.getAttribute('data-stage-down')), 1)));
  el.querySelectorAll('[data-stage-edit]').forEach((b) => b.addEventListener('click', () => editStage(Number(b.getAttribute('data-stage-edit')))));
  el.querySelectorAll('[data-stage-delete]').forEach((b) => b.addEventListener('click', () => deleteStage(Number(b.getAttribute('data-stage-delete')))));
}

async function persistStages(stages) {
  await saveSetting('studentStages', stages);
  state.settings.studentStages = stages;
  renderStageList();
  refreshSelectOptions();
}

async function addStage() {
  const input = document.getElementById('newStageName');
  const name = input.value.trim();
  if (!name) { showToast('Nama tahap wajib diisi.', 'error'); return; }
  const stages = getStages();
  if (stages.some((s) => s.toLowerCase() === name.toLowerCase())) { showToast('Tahap sudah ada.', 'warning'); return; }
  stages.push(name);
  input.value = '';
  await persistStages(stages);
  showToast('Tahap ditambahkan.', 'success');
}

async function editStage(index) {
  const stages = getStages();
  if (!stages[index]) return;
  const res = await inputDialog({ title: 'Edit nama tahap', label: 'Nama tahap', value: stages[index], okText: 'Simpan' });
  if (!res) return;
  const trimmed = res.value.trim();
  if (!trimmed) return;
  const old = stages[index];
  stages[index] = trimmed;
  await persistStages(stages);
  // update students using old stage
  for (const s of state.students.filter((st) => st.currentStage === old)) {
    s.currentStage = trimmed;
    await dbPut('students', s);
  }
  await loadAll();
  renderAll();
}

async function deleteStage(index) {
  const stages = getStages();
  if (!stages[index]) return;
  const name = stages[index];
  const used = state.students.filter((s) => s.currentStage === name).length;
  const ok = await confirmDialog({ title: 'Hapus tahap', message: `Hapus tahap "${name}"?${used ? ` ${used} siswa masih memakai tahap ini.` : ''}`, okText: 'Hapus', danger: true });
  if (!ok) return;
  const snapshot = [...stages];
  stages.splice(index, 1);
  await persistStages(stages);
  toastUndo('Tahap dihapus.', async () => {
    await persistStages(snapshot);
  });
}

async function moveStage(index, dir) {
  const stages = getStages();
  const next = index + dir;
  if (next < 0 || next >= stages.length) return;
  const [item] = stages.splice(index, 1);
  stages.splice(next, 0, item);
  await persistStages(stages);
}
/* ------------------------------------------------------------------ */
/* Backup / Restore / Export                                          */
/* ------------------------------------------------------------------ */
function updateLastBackupInfo() {
  const el = document.getElementById('lastBackupInfo');
  const v = state.settings.lastBackupAt;
  el.textContent = v ? `Backup terakhir: ${fmtDateTime(v)}` : 'Belum ada backup.';
  updateBackupReminder();
}

function backupIsStale() {
  const v = state.settings.lastBackupAt;
  if (!v) return true;
  const t = new Date(v).getTime();
  if (Number.isNaN(t)) return true;
  return (Date.now() - t) > 14 * 24 * 60 * 60 * 1000;
}

function updateBackupReminder() {
  const banner = document.getElementById('backupReminder');
  if (!banner) return;
  const stale = backupIsStale();
  banner.hidden = !stale;
  if (!stale) return;
  const text = document.getElementById('backupReminderText');
  if (text) {
    const v = state.settings.lastBackupAt;
    text.textContent = v
      ? `Backup terakhir ${fmtDate(String(v).slice(0, 10))}. Buat backup JSON lagi agar data tetap aman.`
      : 'Buat backup JSON agar data WorkTrack tetap aman jika data browser terhapus.';
  }
}

async function requestPersistentStorage() {
  try {
    if (navigator.storage && typeof navigator.storage.persist === 'function') {
      const already = typeof navigator.storage.persisted === 'function' ? await navigator.storage.persisted() : false;
      if (!already) await navigator.storage.persist();
    }
  } catch (err) {
    console.warn('Persistent storage request failed', err);
  }
}

async function exportJSON() {
  const data = await dbExportAll();
  const counts = {};
  for (const [store, rows] of Object.entries(data)) counts[store] = Array.isArray(rows) ? rows.length : 0;
  const backup = {
    app: 'WorkTrack',
    version: APP_VERSION,
    dbVersion: DB_SCHEMA_VERSION,
    exportedAt: nowISO(),
    counts,
    data,
  };
  const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
  const stamp = todayISO();
  downloadBlob(blob, `worktrack-backup-${stamp}.json`);
  await saveSetting('lastBackupAt', nowISO());
  updateLastBackupInfo();
  await logActivity('system', 'backup', 'exported', 'Backup JSON diekspor');
  showToast('Backup JSON berhasil diunduh.', 'success');
}

async function exportCSV() {
  const tasks = activeTasks();
  const headers = ['ID','Title','Description','Status','Priority','Category','Project','Student','Due Date','Start Date','Completed At','Related Person','Tags','Notes','Created At'];
  const rows = tasks.map((t) => {
    const cat = getCategory(t.categoryId);
    const proj = getProject(t.projectId);
    const student = getStudent(t.studentId);
    return [t.id, t.title, t.description, t.status, t.priority, cat?.name || '', proj?.name || '', student?.name || '', t.dueDate, t.startDate, t.completedAt, t.relatedPerson, t.tags, t.notes, t.createdAt].map(csvEscape);
  });
  const csv = [headers.map(csvEscape).join(','), ...rows.map((r) => r.join(','))].join('\n');
  const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
  downloadBlob(blob, `worktrack-tasks-${todayISO()}.csv`);
  await logActivity('system', 'backup', 'exported', 'Tugas CSV diekspor');
  showToast('CSV tugas berhasil diunduh.', 'success');
}

async function handleImportFile(e) {
  const file = e.target.files && e.target.files[0];
  if (!file) return;
  try {
    const text = await file.text();
    const parsed = JSON.parse(text);
    const backup = normalizeBackup(parsed);
    const rows = Object.entries(backup.data).map(([k, v]) => [k, Array.isArray(v) ? v.length : 0]);
    const totalRecords = rows.reduce((n, [, c]) => n + c, 0);
    const counts = rows.map(([k, c]) => `${k}: ${c}`).filter((x) => !x.endsWith(': 0'));
    const warnings = [];
    if (backup.app !== 'WorkTrack') warnings.push('File ini bukan buatan WorkTrack; periksa kembali isinya.');
    if ((backup.dbVersion || 1) > DB_SCHEMA_VERSION) warnings.push('Backup dibuat dengan versi database lebih baru.');
    if (!totalRecords) warnings.push('Backup tidak berisi data.');
    document.getElementById('restoreInfo').innerHTML = `
      <div><strong>File:</strong> ${escapeHTML(file.name)}</div>
      <div><strong>Diekspor:</strong> ${escapeHTML(backup.exportedAt ? fmtDateTime(backup.exportedAt) : 'Tidak diketahui')}</div>
      <div><strong>Versi aplikasi:</strong> ${escapeHTML(backup.version || 'Tidak diketahui')}</div>
      <div><strong>Total data:</strong> ${totalRecords} item</div>
      <div><strong>Berisi:</strong> ${escapeHTML(counts.join(', ') || 'Tidak ada data')}</div>
      ${warnings.length ? `<div class="restore-warning"><strong>Perhatian:</strong> ${escapeHTML(warnings.join(' '))}</div>` : ''}`;
    state.pendingRestore = backup;
    openModal('restoreModal');
  } catch (err) {
    console.error(err);
    showToast('File backup tidak valid. Pilih file backup JSON WorkTrack yang benar.', 'error');
    document.getElementById('importFileInput').value = '';
  }
}

function normalizeBackup(parsed) {
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('Format backup tidak valid');
  if (parsed.dbVersion && Number(parsed.dbVersion) > DB_SCHEMA_VERSION) throw new Error('Versi database backup lebih baru dari yang didukung');
  // Accept either { data: { ...stores } } or raw store map
  let data = parsed.data && typeof parsed.data === 'object' && !Array.isArray(parsed.data) ? parsed.data : null;
  if (!data) {
    // maybe raw object with store keys
    const looksLikeStores = STORES.some((s) => Array.isArray(parsed[s]));
    if (looksLikeStores) data = parsed;
  }
  if (!data) throw new Error('Data backup tidak ditemukan');
  // validate arrays and drop malformed rows
  const clean = {};
  const dropped = [];
  for (const store of STORES) {
    if (!Array.isArray(data[store])) continue;
    const valid = data[store].filter((row) => row && typeof row === 'object' && !Array.isArray(row) && (store === 'settings' ? typeof row.key === 'string' : typeof row.id === 'string' && row.id));
    if (valid.length !== data[store].length) dropped.push(store);
    clean[store] = valid;
  }
  if (Object.keys(clean).length === 0) throw new Error('Tidak ada data store yang valid');
  return {
    app: parsed.app || 'WorkTrack',
    version: parsed.version || '',
    dbVersion: parsed.dbVersion || 1,
    exportedAt: parsed.exportedAt || '',
    droppedStores: dropped,
    data: clean,
  };
}

async function confirmRestore() {
  if (!state.pendingRestore) return;
  const mode = document.querySelector('input[name="restoreMode"]:checked')?.value || 'merge';
  const backup = state.pendingRestore;
  const ok = await confirmDialog({
    title: mode === 'replace' ? 'Ganti semua data?' : 'Gabungkan backup?',
    message: mode === 'replace'
      ? 'Semua data lokal akan dihapus dan diganti dengan isi backup. Snapshot data lama disimpan sementara sehingga bisa diurungkan lewat notifikasi.'
      : 'Data backup akan digabungkan ke data saat ini. Data dengan ID yang sama akan diperbarui. Perubahan masih bisa diurungkan lewat notifikasi.',
    okText: mode === 'replace' ? 'Ganti data' : 'Gabungkan',
    danger: mode === 'replace',
  });
  if (!ok) return;
  try {
    const preRestore = await dbExportAll();
    await dbImportAll(backup.data, mode);
    await loadAll();
    // ensure defaults after merge
    if (!Array.isArray(state.settings.studentStages) || !state.settings.studentStages.length) {
      await saveSetting('studentStages', DEFAULT_STAGES);
    }
    if (!state.categories.length) {
      for (const cat of DEFAULT_CATEGORIES) await dbPut('categories', cat);
    }
    await loadAll();
    await logActivity('system', 'backup', 'restored', `Backup dipulihkan (${mode === 'replace' ? 'ganti semua' : 'gabungkan'})`, backup.exportedAt || '');
    closeModal('restoreModal');
    renderAll();
    applyTheme();
    applySettingsToUI();
    showToast('Backup berhasil dipulihkan.', 'success', {
      action: {
        label: 'Urungkan',
        duration: 10000,
        onClick: async () => {
          try {
            await dbImportAll(preRestore, 'replace');
            await loadAll();
            renderAll();
            applyTheme();
            applySettingsToUI();
            showToast('Pemulihan backup dibatalkan.', 'success');
          } catch (err) {
            console.error(err);
            showToast('Gagal mengurungkan pemulihan backup.', 'error');
          }
        },
      },
    });
  } catch (err) {
    console.error(err);
    showToast('Pemulihan gagal. Data lama mungkin belum sepenuhnya diganti.', 'error');
  }
}
/* ------------------------------------------------------------------ */
/* Reminders / notifications                                          */
/* ------------------------------------------------------------------ */
function updateNotificationDot() {
  const dot = document.getElementById('notificationDot');
  const hasOverdue = activeTasks().some((t) => t.dueDate && isOverdue(t.dueDate));
  const hasDueToday = activeTasks().some((t) => isToday(t.dueDate));
  const hasFollowup = state.followups.some((f) => f.status !== 'Completed' && f.status !== 'Cancelled' && f.nextFollowUpDate && (isToday(f.nextFollowUpDate) || isOverdue(f.nextFollowUpDate)));
  const hasWorkflow = getWorkflowDateItems().some((it) => isToday(it.date) || (!isWorkflowMilestone(it) && isOverdue(it.date)));
  dot.classList.toggle('show', hasOverdue || hasDueToday || hasFollowup || hasWorkflow);
}

async function runReminderCheck(source) {
  updateNotificationDot();
  updateNotifStatusUI();
  if (!('Notification' in window) || Notification.permission !== 'granted') return;
  const now = new Date();
  const nowMs = now.getTime();
  const notified = { ...(state.settings.notifiedReminderKeys || {}) };
  let changed = false;
  const candidates = [];

  if (state.settings.notifTasks !== false) {
    for (const t of activeTasks()) {
      if (!t.reminderDate) continue;
      const when = new Date(t.reminderDate);
      if (Number.isNaN(when.getTime())) continue;
      if (when.getTime() <= nowMs) {
        candidates.push({
          key: `task:${t.id}:${t.reminderDate}`,
          title: 'Pengingat task',
          body: t.title,
          tag: `task-${t.id}`,
          at: when.getTime(),
        });
      }
    }
  }
  if (state.settings.notifFollowups !== false) {
    for (const f of state.followups) {
      if (!f.nextFollowUpDate || f.status === 'Completed' || f.status === 'Cancelled') continue;
      // remind at 9:00 local time of the due day or if overdue (once per day)
      const due = parseDateInput(f.nextFollowUpDate);
      if (!due) continue;
      due.setHours(9, 0, 0, 0);
      if (due.getTime() <= nowMs) {
        const keyDate = isOverdue(f.nextFollowUpDate) ? todayISO() : f.nextFollowUpDate;
        candidates.push({
          key: `followup:${f.id}:${keyDate}`,
          title: 'Pengingat follow-up',
          body: `${f.title}${f.companyName ? ' — ' + f.companyName : ''}`,
          tag: `followup-${f.id}-${keyDate}`,
          at: due.getTime(),
        });
      }
    }
  }
  if (state.settings.notifEvents !== false) {
    for (const ev of state.events) {
      if (!ev.reminderDate) continue;
      const when = new Date(ev.reminderDate);
      if (Number.isNaN(when.getTime())) continue;
      if (when.getTime() <= nowMs) {
        candidates.push({
          key: `event:${ev.id}:${ev.reminderDate}`,
          title: 'Pengingat event',
          body: ev.title,
          tag: `event-${ev.id}`,
          at: when.getTime(),
        });
      }
    }
  }
  if (state.settings.notifTasks !== false) {
    for (const it of getWorkflowDateItems()) {
      const due = parseDateInput(it.date);
      if (!due) continue;
      if (isWorkflowMilestone(it) && isOverdue(it.date)) continue;
      due.setHours(9, 0, 0, 0);
      if (due.getTime() <= nowMs) {
        const keyDate = isOverdue(it.date) ? todayISO() : it.date;
        candidates.push({
          key: `workflow:${it.projectId}:${it.stepId || it.extraType}:${keyDate}`,
          title: 'Pengingat jadwal project',
          body: `${it.label} — ${it.projectName}`,
          tag: `wf-${it.projectId}-${it.extraType}`,
          at: due.getTime(),
        });
      }
    }
  }

  // only fire items not notified and within last 24h window to avoid spamming old stuff on first enable
  const cutoff = nowMs - 24 * 60 * 60 * 1000;
  candidates.sort((a,b) => a.at - b.at);
  let fired = 0;
  for (const c of candidates) {
    if (notified[c.key]) continue;
    if (c.at < cutoff) { notified[c.key] = nowISO(); changed = true; continue; } // mark old ones as seen
    if (fired >= 3) break; // avoid burst
    try {
      new Notification(c.title, { body: c.body, tag: c.tag });
      notified[c.key] = nowISO();
      changed = true;
      fired++;
    } catch (err) {
      console.warn('Notification failed', err);
    }
  }

  // prune notified keys older than 14 days
  const pruneCutoff = nowMs - 14 * 24 * 60 * 60 * 1000;
  for (const [k, v] of Object.entries(notified)) {
    const t = new Date(v).getTime();
    if (Number.isNaN(t) || t < pruneCutoff) { delete notified[k]; changed = true; }
  }

  if (changed) {
    state.settings.notifiedReminderKeys = notified;
    await saveSetting('notifiedReminderKeys', notified);
  }
}

/* ------------------------------------------------------------------ */
/* Daily Review                                                       */
/* ------------------------------------------------------------------ */
function openReview(type) {
  const today = todayISO();
  state.reviewDraft = { type, date: today, notes: '', priorities: ['', '', ''], reschedule: '' };
  // load existing review for today/type
  const existing = state.reviews.find((r) => r.date === today && r.type === type);
  if (existing) {
    state.reviewDraft.notes = existing.notes || '';
    state.reviewDraft.priorities = Array.isArray(existing.priorities) ? [...existing.priorities, '', '', ''].slice(0,3) : ['', '', ''];
    state.reviewDraft.reschedule = existing.reschedule || '';
  }
  document.getElementById('reviewModalTitle').textContent = type === 'morning' ? t('Morning review') : t('End of day review');
  document.getElementById('reviewModalSubtitle').textContent = type === 'morning'
    ? t('Plan your day and focus on what matters most.')
    : t('Wrap up your day and prepare for tomorrow.');

  const tasks = activeTasks();
  const dueToday = tasks.filter(isTaskActive).filter((t) => isToday(t.dueDate));
  const overdue = tasks.filter(isTaskActive).filter((t) => t.dueDate && isOverdue(t.dueDate));
  const followupsDue = state.followups.filter((f) => f.status !== 'Completed' && f.status !== 'Cancelled' && f.nextFollowUpDate && (isToday(f.nextFollowUpDate) || isOverdue(f.nextFollowUpDate)));
  const completedToday = state.tasks.filter((t) => t.status === 'Done' && t.completedAt && toISODate(new Date(t.completedAt)) === today);
  const unfinishedToday = tasks.filter(isTaskActive).filter((t) => isToday(t.dueDate) || isOverdue(t.dueDate));

  const isIdReview = currentLang() === 'id';
  let html = '';
  if (type === 'morning') {
    html += reviewSection(t('Due today'), dueToday, (t) => `${t.title}`, (t) => t.priority);
    html += reviewSection(t('Overdue'), overdue, (t) => t.title, (t) => t.dueDate ? fmtDate(t.dueDate) : '');
    html += reviewSection(t('Follow-ups due'), followupsDue, (f) => f.title, (f) => f.companyName || '');
    html += `
      <div class="review-section">
        <div class="review-section-title">${escapeHTML(t('Three most important tasks'))}</div>
        <div class="form-group"><input type="text" class="input" id="reviewPriority1" placeholder="${escapeAttr(isIdReview ? '1. Tugas terpenting' : '1. Most important task')}" value="${escapeAttr(state.reviewDraft.priorities[0] || '')}"></div>
        <div class="form-group"><input type="text" class="input" id="reviewPriority2" placeholder="${escapeAttr(isIdReview ? '2. Prioritas kedua' : '2. Second priority')}" value="${escapeAttr(state.reviewDraft.priorities[1] || '')}"></div>
        <div class="form-group" style="margin-bottom:0;"><input type="text" class="input" id="reviewPriority3" placeholder="${escapeAttr(isIdReview ? '3. Prioritas ketiga' : '3. Third priority')}" value="${escapeAttr(state.reviewDraft.priorities[2] || '')}"></div>
      </div>`;
  } else {
    html += reviewSection(t('Completed today'), completedToday, (t) => t.title, (t) => t.priority);
    html += reviewSection(t('Still unfinished (today/overdue)'), unfinishedToday, (t) => t.title, (t) => t.dueDate ? fmtDate(t.dueDate) : (isIdReview ? 'Tanpa tenggat' : 'No due date'));
    html += reviewSection(t('Follow-ups to schedule/check'), followupsDue, (f) => f.title, (f) => f.nextFollowUpDate ? fmtDate(f.nextFollowUpDate) : '');
    html += `
      <div class="review-section">
        <div class="review-section-title">${escapeHTML(t('Tasks to reschedule / continue'))}</div>
        <textarea class="input input-textarea" id="reviewReschedule" rows="3" placeholder="${escapeAttr(t('Which tasks should move to tomorrow or another day?'))}">${escapeHTML(state.reviewDraft.reschedule || '')}</textarea>
      </div>`;
  }

  html += `
    <div class="review-section review-note-area">
      <div class="review-section-title">${escapeHTML(t('Notes'))}</div>
      <textarea class="input input-textarea" id="reviewNotes" rows="4" placeholder="${escapeAttr(type === 'morning' ? (isIdReview ? 'Ada hal yang perlu diingat hari ini?' : 'Anything to keep in mind today?') : (isIdReview ? 'Bagaimana hari ini? Ada yang perlu diingat?' : 'How did today go? Anything to remember?'))}">${escapeHTML(state.reviewDraft.notes || '')}</textarea>
    </div>`;

  document.getElementById('reviewModalBody').innerHTML = html;
  openModal('reviewModal');
}

function reviewSection(title, items, getTitle, getMeta) {
  return `
    <div class="review-section">
      <div class="review-section-title">${escapeHTML(title)} <span class="pill pill-gray" style="margin-left:auto;">${items.length}</span></div>
      ${items.length ? `<div class="review-list">${items.slice(0, 8).map((item) => `
        <div class="review-item">
          <span class="review-item-title">${escapeHTML(String(getTitle(item) || ''))}</span>
          <span class="review-item-meta">${escapeHTML(String(getMeta(item) || ''))}</span>
        </div>`).join('')}${items.length > 8 ? `<div class="form-hint">+${items.length - 8} lainnya</div>` : ''}</div>` : `<div class="review-empty">${escapeHTML(t('Nothing here.'))}</div>`}
    </div>`;
}

async function saveReview() {
  const type = state.reviewDraft.type;
  const date = state.reviewDraft.date || todayISO();
  const notes = document.getElementById('reviewNotes')?.value.trim() || '';
  const priorities = [
    document.getElementById('reviewPriority1')?.value.trim() || '',
    document.getElementById('reviewPriority2')?.value.trim() || '',
    document.getElementById('reviewPriority3')?.value.trim() || '',
  ];
  const reschedule = document.getElementById('reviewReschedule')?.value.trim() || '';
  const existing = state.reviews.find((r) => r.date === date && r.type === type);
  const record = {
    id: existing ? existing.id : uid(),
    date,
    type,
    notes,
    priorities,
    reschedule,
    createdAt: existing ? existing.createdAt : nowISO(),
    updatedAt: nowISO(),
  };
  await dbPut('reviews', record);
  await logActivity('system', record.id, 'review', `Tinjauan ${type === 'morning' ? 'pagi' : 'akhir hari'} disimpan`, date);
  await loadAll();
  closeModal('reviewModal');
  showToast('Tinjauan disimpan.', 'success');
}
/* ------------------------------------------------------------------ */
/* Service worker / PWA                                               */
/* ------------------------------------------------------------------ */
let deferredInstallPrompt = null;

function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  // Service workers require http/https. file:// won't work.
  if (location.protocol !== 'http:' && location.protocol !== 'https:') return;
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./service-worker.js').catch((err) => {
      console.warn('Service worker registration failed:', err);
    });
  });
}

function handleInstallPrompt() {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredInstallPrompt = e;
    showInstallButton();
  });
  window.addEventListener('appinstalled', () => {
    deferredInstallPrompt = null;
    hideInstallButton();
  });
}

function showInstallButton() {
  // Add a small install button in settings/about area dynamically
  const aboutPanel = Array.from(document.querySelectorAll('.settings-panel')).find((p) => p.textContent.includes('About'));
  if (!aboutPanel || document.getElementById('btnInstallApp')) return;
  const body = aboutPanel.querySelector('.panel-body');
  if (!body) return;
  const wrap = document.createElement('div');
  wrap.style.marginTop = '14px';
  wrap.innerHTML = `<button class="btn-secondary" id="btnInstallApp">Install app</button>`;
  body.appendChild(wrap);
  document.getElementById('btnInstallApp').addEventListener('click', async () => {
    if (!deferredInstallPrompt) return;
    deferredInstallPrompt.prompt();
    try { await deferredInstallPrompt.userChoice; } catch {}
    deferredInstallPrompt = null;
    hideInstallButton();
  });
}

function hideInstallButton() {
  const btn = document.getElementById('btnInstallApp');
  if (btn) btn.remove();
}
