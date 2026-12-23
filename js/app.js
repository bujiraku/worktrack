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
const PROJECT_TRACK_VERSION = 2;
const WORKFLOW_EXTRA_TYPES = ['none', 'kontrak', 'sim', 'surat_rekomendasi', 'jpets', 'perbaikan', 'resi', 'deadline', 'wawancara', 'kandidat'];
const WORKFLOW_EXTRA_LABELS = {
  none: 'Tidak ada',
  kontrak: 'Rencana keberangkatan (Kontrak Turun)',
  sim: 'Jenis SIM',
  surat_rekomendasi: 'Surat Rekomendasi (Jadi/Proses)',
  jpets: 'JPETS (Perlu/Tidak perlu)',
  perbaikan: 'Perbaikan (Ada/Tidak)',
  resi: 'Nomor resi',
  deadline: 'Deadline (tanggal)',
  wawancara: 'Tanggal wawancara',
  kandidat: 'Daftar kandidat lulus',
};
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
  { id: 'wf_kirim_dokumen_asli', stage: 'Dokumen', group: 'Kirim Dokumen', key: 'kirim_dokumen_asli', label: 'Kirim Dokumen Asli', extraType: 'none', onlyFor: [], hint: 'Dokumen asli belum dikirim, segera kirim.', hintAlt: '', warning: '' },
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
  followupFilters: { search: '', status: 'active', type: 'all' },
  projectFilters: { search: '', status: 'active', recruitmentType: 'all', stage: 'all' },
  documentFilters: { search: '', status: 'all', type: 'all' },
  studentFilters: { search: '', company: 'all', stage: 'all', status: 'all' },
  archiveSearch: '',
  activityFilters: { type: 'all', date: '' },
  calendar: { year: new Date().getFullYear(), month: new Date().getMonth(), view: 'month', selected: todayISO() },
  pendingRestore: null,
  confirmResolver: null,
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
    await logActivity('system', 'system', 'initialized', 'WorkTrack was initialized', 'Workspace ready');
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
  globalSearchInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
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
      if (!btn) return;
      const kind = btn.getAttribute('data-search-kind');
      const id = btn.getAttribute('data-search-id');
      closeGlobalSearch();
      if (kind === 'task') openTaskModal(id);
      else if (kind === 'project') openProjectDetail(id);
      else if (kind === 'student') openStudentDetail(id);
      else if (kind === 'document') openDocumentModal(id);
      else if (kind === 'followup') openFollowupModal(id);
      else if (kind === 'event') openEventModal(id);
    });
  }
  document.addEventListener('click', (e) => {
    if (!e.target.closest('.global-search')) closeGlobalSearch();
  });
  document.addEventListener('keydown', (e) => {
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
  document.getElementById('followupFilterStatus').addEventListener('change', (e) => { state.followupFilters.status = e.target.value; renderFollowups(); });
  document.getElementById('followupFilterType').addEventListener('change', (e) => { state.followupFilters.type = e.target.value; renderFollowups(); });

  // Projects / Project Track
  document.getElementById('btnNewProject').addEventListener('click', () => openProjectModal());
  document.getElementById('btnSaveProject').addEventListener('click', saveProject);
  document.getElementById('btnDeleteProject').addEventListener('click', deleteProjectFromModal);
  document.getElementById('projectSearch').addEventListener('input', debounce((e) => { state.projectFilters.search = e.target.value; renderProjects(); }, 250));
  document.getElementById('projectFilterStatus').addEventListener('change', (e) => { state.projectFilters.status = e.target.value; renderProjects(); });
  document.getElementById('projectFilterRecruitment')?.addEventListener('change', (e) => { state.projectFilters.recruitmentType = e.target.value; renderProjects(); });
  document.getElementById('projectFilterStage')?.addEventListener('change', (e) => { state.projectFilters.stage = e.target.value; renderProjects(); });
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
  document.getElementById('documentFilterStatus').addEventListener('change', (e) => { state.documentFilters.status = e.target.value; renderDocuments(); });
  document.getElementById('documentFilterType').addEventListener('change', (e) => { state.documentFilters.type = e.target.value; renderDocuments(); });

  // Students
  document.getElementById('btnNewStudent').addEventListener('click', () => openStudentModal());
  document.getElementById('btnSaveStudent').addEventListener('click', saveStudent);
  document.getElementById('btnDeleteStudent').addEventListener('click', deleteStudentFromModal);
  document.getElementById('studentSearch').addEventListener('input', debounce((e) => { state.studentFilters.search = e.target.value; renderStudents(); }, 250));
  document.getElementById('studentFilterCompany').addEventListener('change', (e) => { state.studentFilters.company = e.target.value; renderStudents(); });
  document.getElementById('studentFilterStage').addEventListener('change', (e) => { state.studentFilters.stage = e.target.value; renderStudents(); });
  document.getElementById('studentFilterStatus').addEventListener('change', (e) => { state.studentFilters.status = e.target.value; renderStudents(); });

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
      else closeModal(e.target.id);
    }
  });

  // Confirm modal
  document.getElementById('confirmCancel').addEventListener('click', () => resolveConfirm(false));
  document.getElementById('confirmOk').addEventListener('click', () => resolveConfirm(true));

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

function getFocusableIn(container) {
  if (!container) return [];
  const selector = 'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
  return [...container.querySelectorAll(selector)].filter((el) => el.getClientRects().length > 0);
}

function openModal(id) {
  const el = document.getElementById(id);
  if (!el) return;
  // Close other modals, except when stacking the confirm dialog above the current modal.
  document.querySelectorAll('.modal-overlay.show').forEach((m) => {
    if (m.id !== id && id !== 'confirmModal' && m.id !== 'confirmModal') {
      m.classList.remove('show');
      for (let i = modalFocusStack.length - 1; i >= 0; i -= 1) {
        if (modalFocusStack[i].id === m.id) modalFocusStack.splice(i, 1);
      }
    }
  });
  if (!el.classList.contains('show')) {
    const prev = document.activeElement;
    if (id === 'confirmModal') {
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
  const wasOpen = el.classList.contains('show');
  el.classList.remove('show');
  if (!document.querySelectorAll('.modal-overlay.show').length) document.body.style.overflow = '';
  if (id === 'taskModal') resetTaskModal();
  if (id === 'followupModal') resetFollowupModal();
  if (id === 'documentModal') resetDocumentModal();
  if (id === 'detailModal') state._openProjectId = null;
  if (id === 'restoreModal') { state.pendingRestore = null; document.getElementById('importFileInput').value = ''; }
  if (wasOpen) {
    const idx = modalFocusStack.map((m) => m.id).lastIndexOf(id);
    let restoreTo = null;
    if (idx >= 0) {
      const [entry] = modalFocusStack.splice(idx, 1);
      if (id === 'confirmModal' && entry && entry.returnTo) restoreTo = entry.returnTo;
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
  // close last shown (confirm takes priority)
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
  return `<span class="pill ${map[status] || 'pill-gray'}">${escapeHTML(status)}</span>`;
}

function priorityPill(priority) {
  const map = { Low: 'pill-gray', Medium: 'pill-blue', High: 'pill-amber', Urgent: 'pill-red' };
  return `<span class="pill ${map[priority] || 'pill-gray'}"><span class="priority-dot ${String(priority||'').toLowerCase()}" style="margin-right:5px;"></span>${escapeHTML(priority)}</span>`;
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
  if (info.level === 'overdue') return `Terlambat ${Math.abs(info.daysLeft)}h`;
  if (info.daysLeft === 0) return 'Hari ini';
  if (info.daysLeft === 1) return 'Besok';
  return fmtDate(dateStr);
}

function renderDashAgenda() {
  const el = document.getElementById('dashAgendaList');
  if (!el) return;
  const items = getAgendaItems(7);
  const countEl = document.getElementById('dashAgendaCount');
  if (countEl) countEl.textContent = String(items.length);
  if (!items.length) {
    el.innerHTML = '<div class="empty-state small"><p>Tidak ada agenda dalam 7 hari ke depan.</p></div>';
    return;
  }
  const today = todayISO();
  el.innerHTML = `<div class="dash-list">${items.slice(0, 12).map((it) => {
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
  }).join('')}</div>${items.length > 12 ? `<div class="pt-action-more">+${items.length - 12} agenda lain — lihat di Kalender.</div>` : ''}`;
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
  document.getElementById('dashOverdueCount').textContent = String(overdue.length);

  const greeting = getGreeting();
  const name = state.settings.profileName ? `, ${escapeHTML(state.settings.profileName)}` : '';
  const lead = currentLang() === 'id' ? 'Berikut yang perlu dikerjakan hari ini.' : "Here's what's on your plate.";
  document.getElementById('dashboardGreeting').innerHTML = `${greeting}${name}. ${lead}`;
  updateDashboardClock();
  updateBackupReminder();

  renderDashAgenda();
  renderDashTaskList('dashTodayList', sortTasksForDashboard(dueToday), 'Nothing due today. You\'re all caught up.');
  renderDashTaskList('dashOverdueList', sortTasksForDashboard(overdue), 'No overdue tasks. Nice work.');
  renderDashTaskList('dashWaitingList', sortTasksForDashboard(waiting).slice(0, 8), 'Nothing is waiting on others.');
  renderDashFollowups(dueFollowups);
  renderDashActivity();
  renderProjectActionList('dashProjectActionsList', { limit: 8 });
  renderBadges();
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
  el.innerHTML = `<div class="dash-list">${tasks.map((t) => {
    const proj = getProject(t.projectId);
    const due = t.dueDate ? fmtDate(t.dueDate) : 'No due date';
    const overdue = t.dueDate && isOverdue(t.dueDate) && isTaskActive(t);
    const metaParts = [];
    if (proj) metaParts.push(`<span>Proyek: ${escapeHTML(truncate(proj.name, 24))}</span>`);
    metaParts.push(`<span class="${overdue ? 'meta-overdue' : ''}">${escapeHTML(due)}</span>`);
    return `
      <div class="dash-item" data-open-task="${t.id}">
        <button class="dash-item-check ${t.status === 'Done' ? 'checked' : ''}" data-toggle-task="${t.id}" aria-label="Toggle complete">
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
  const items = [...list].sort((a, b) => (a.nextFollowUpDate || '9999-12-31').localeCompare(b.nextFollowUpDate || '9999-12-31')).slice(0, 6);
  if (!items.length) {
    el.innerHTML = '<div class="empty-state small"><p>No follow-ups due. All clear.</p></div>';
    return;
  }
  el.innerHTML = `<div class="dash-list">${items.map((f) => {
    const overdue = f.nextFollowUpDate && isOverdue(f.nextFollowUpDate) && f.status !== 'Completed' && f.status !== 'Cancelled';
    return `
      <div class="dash-item" data-open-followup="${f.id}">
        <div class="dash-item-main">
          <div class="dash-item-title">${escapeHTML(f.title || '(Untitled follow-up)')}</div>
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
  const items = [...state.activity].sort((a, b) => (b.timestamp || '').localeCompare(a.timestamp || '')).slice(0, 8);
  if (!items.length) {
    el.innerHTML = '<div class="empty-state small"><p>Activity will appear here as you work.</p></div>';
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
  document.getElementById('inboxSubtitle').textContent = `${list.length} item${list.length === 1 ? '' : 's'}`;
  const container = document.getElementById('inboxList');
  if (!list.length) {
    container.innerHTML = `
      <div class="empty-state">
        <div class="empty-icon">📥</div>
        <h3>Inbox is empty</h3>
        <p>Capture ideas and tasks quickly. Use Quick Add from anywhere.</p>
      </div>`;
    return;
  }
  container.innerHTML = `<div class="dash-list" style="padding:8px 0;">${list.map((t) => `
    <div class="list-row" style="align-items:center;">
      <div style="display:flex;align-items:flex-start;gap:12px;flex:1;min-width:0;">
        <button class="dash-item-check ${t.status === 'Done' ? 'checked' : ''}" data-toggle-task="${t.id}" aria-label="Toggle complete">
          ${t.status === 'Done' ? '<svg width="10" height="8" viewBox="0 0 12 10" fill="none" stroke="currentColor" stroke-width="1.8"><path d="m1 5 3 3 7-7"/></svg>' : ''}
        </button>
        <div class="list-row-main">
          <div class="list-row-title" style="cursor:pointer;" data-open-task="${t.id}">${escapeHTML(t.title)}</div>
          <div class="list-row-meta">
            <span>Ditangkap ${escapeHTML(timeAgo(t.createdAt, currentLang()))}</span>
            ${t.dueDate ? `<span>Due ${escapeHTML(fmtDate(t.dueDate))}</span>` : ''}
            ${t.priority ? `<span>${escapeHTML(t.priority)} priority</span>` : ''}
          </div>
        </div>
      </div>
      <div class="list-row-actions">
        <button class="btn-ghost btn-sm" data-promote-task="${t.id}">Organize</button>
        <button class="btn-ghost btn-sm" data-open-task="${t.id}">Edit</button>
        <button class="row-action-btn danger" data-delete-task="${t.id}" title="Delete">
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
  await logActivity('task', '', 'bulk_archive', `Archived ${doneTasks.length} completed task(s)`);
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
  const tasks = state.tasks.filter((t) => !t.archivedAt && hit(t.title, t.description, t.tags, t.relatedPerson, t.notes)).slice(0, 5);
  if (tasks.length) groups.push({ label: 'Tugas', items: tasks.map((t) => ({ kind: 'task', id: t.id, title: t.title, meta: t.status })) });
  const projects = state.projects.filter((p) => hit(p.name, p.companyName, p.kumiai, p.recruitmentType, p.description)).slice(0, 5);
  if (projects.length) groups.push({ label: 'Proyek', items: projects.map((p) => ({ kind: 'project', id: p.id, title: p.name, meta: [p.recruitmentType, p.status].filter(Boolean).join(' · ') })) });
  const students = state.students.filter((s) => hit(s.name, s.internalCode, s.companyName, s.kumiai, s.jobCategory, s.programType)).slice(0, 5);
  if (students.length) groups.push({ label: 'Siswa', items: students.map((s) => ({ kind: 'student', id: s.id, title: s.name, meta: [s.companyName, s.status].filter(Boolean).join(' · ') })) });
  const documents = state.documents.filter((d) => hit(d.documentName, d.documentType, d.companyName, d.notes, d.status)).slice(0, 5);
  if (documents.length) groups.push({ label: 'Dokumen', items: documents.map((d) => ({ kind: 'document', id: d.id, title: d.documentName, meta: [d.documentType, d.status].filter(Boolean).join(' · ') })) });
  const followups = state.followups.filter((f) => hit(f.title, f.companyName, f.contactPerson, f.notes, f.communicationType)).slice(0, 5);
  if (followups.length) groups.push({ label: 'Follow-up', items: followups.map((f) => ({ kind: 'followup', id: f.id, title: f.title, meta: [f.companyName, f.status].filter(Boolean).join(' · ') })) });
  const events = state.events.filter((ev) => hit(ev.title, ev.description, ev.date)).slice(0, 5);
  if (events.length) groups.push({ label: 'Event', items: events.map((ev) => ({ kind: 'event', id: ev.id, title: ev.title, meta: ev.date || '' })) });

  if (!groups.length) {
    el.innerHTML = `<div class="gs-empty">Tidak ada hasil untuk "${escapeHTML(rawQuery.trim())}".</div>`;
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
    el.innerHTML = '<p class="form-hint">No options yet. Add one below.</p>';
    return;
  }
  el.innerHTML = items.map((name, index) => `
    <div class="category-item">
      <span class="category-count" style="width:22px;text-align:center;">${index + 1}</span>
      <span class="category-name">${escapeHTML(name)}</span>
      <div class="cat-actions">
        <button class="row-action-btn" data-opt-edit="${key}" data-opt-index="${index}" title="Edit">✎</button>
        <button class="row-action-btn danger" data-opt-del="${key}" data-opt-index="${index}" title="Delete">×</button>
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
  showToast(`${meta.label} ditambahkan.`, 'success');
}

async function editOptionItem(key, index) {
  const meta = OPTION_LIST_META[key];
  if (!meta) return;
  const items = getListSetting(key, meta.defaults);
  if (!items[index]) return;
  const answer = prompt(`Ubah ${meta.label}:`, items[index]);
  if (answer === null) return;
  const name = answer.trim();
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
    title: `Hapus ${meta.label}`,
    message: `Hapus "${removed}"?${used ? ` ${used} data masih memakai nilai ini dan akan tetap menyimpannya.` : ''}`,
    okText: 'Hapus',
    danger: true,
  });
  if (!ok) return;
  items.splice(index, 1);
  await persistOptionList(key, items);
  showToast(`${meta.label} dihapus.`, 'success');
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
  const stageOptions = '<option value="all">All stages</option>' + stages.map((s) => `<option value="${escapeAttr(s)}">${escapeHTML(s)}</option>`).join('');
  setHTML('studentFilterStage', stageOptions);
  const stageSelect = document.getElementById('studentStage');
  if (stageSelect) { const v = stageSelect.value; stageSelect.innerHTML = stages.map((s) => `<option value="${escapeAttr(s)}">${escapeHTML(s)}</option>`).join(''); if (v && stages.includes(v)) stageSelect.value = v; }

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
/* ------------------------------------------------------------------ */
/* Tasks rendering                                                    */
/* ------------------------------------------------------------------ */
function renderTasks() {
  syncTaskFilterUI();
  renderBadges();
  const container = document.getElementById('taskList');
  let tasks = activeTasks();

  // quick filter from dashboard
  const quick = state.taskFilters._quick;
  if (quick === 'today') tasks = tasks.filter((t) => isTaskActive(t) && isToday(t.dueDate));
  else if (quick === 'overdue') tasks = tasks.filter((t) => isTaskActive(t) && t.dueDate && isOverdue(t.dueDate));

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

  if (!tasks.length) {
    container.innerHTML = `
      <div class="empty-state">
        <div class="empty-icon">✅</div>
        <h3>${q || statusFilter !== 'active' ? 'No matching tasks' : 'No tasks yet'}</h3>
        <p>${q || statusFilter !== 'active' ? 'Try adjusting your filters or search.' : 'Create a task to start tracking your work.'}</p>
        ${(q || statusFilter !== 'active') ? '' : '<button class="btn-primary" id="btnEmptyNewTask2">Create a task</button>'}
      </div>`;
    const btn = document.getElementById('btnEmptyNewTask2');
    if (btn) btn.addEventListener('click', () => openTaskModal());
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
  const dueLabel = t.dueDate ? (overdue ? `${fmtDate(t.dueDate)} (overdue)` : (today ? 'Today' : fmtDate(t.dueDate))) : '—';
  const checked = state.taskSelection.has(t.id);
  return `
    <div class="task-row ${t.status === 'Done' ? 'completed' : ''}" data-task-row="${t.id}">
      <div class="tl-col tl-check">
        <label class="checkbox-wrap" title="Select">
          <input type="checkbox" data-select-task="${t.id}" ${checked ? 'checked' : ''}>
          <span class="checkbox-custom"></span>
        </label>
      </div>
      <div class="tl-col task-title-cell">
        <div class="task-title-text" data-open-task="${t.id}">${escapeHTML(t.title || '(Untitled)')}</div>
        <div class="task-subline">
          ${cat ? `<span><span style="width:7px;height:7px;border-radius:50%;background:${escapeAttr(cat.color)};display:inline-block;"></span>${escapeHTML(cat.name)}</span>` : ''}
          ${subs.length ? `<span>☑ ${subDone}/${subs.length}</span>` : ''}
          ${t.relatedPerson ? `<span>👤 ${escapeHTML(truncate(t.relatedPerson, 20))}</span>` : ''}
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
        <button class="row-action-btn" data-toggle-task="${t.id}" title="${t.status === 'Done' ? 'Mark as not done' : 'Mark as done'}">
          ${t.status === 'Done'
            ? '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M3 12a9 9 0 1 0 3-6.7"/><path d="M3 4v5h5"/><path d="m9 12 2 2 4-5"/></svg>'
            : '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M20 6 9 17l-5-5"/></svg>'}
        </button>
        <button class="row-action-btn" data-edit-task="${t.id}" title="Edit">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 1 1 3 3L7 19l-4 1 1-4 12.5-12.5Z"/></svg>
        </button>
        <button class="row-action-btn danger" data-delete-task="${t.id}" title="Delete">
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
  if (state.taskView !== 'kanban' && document.getElementById('taskKanbanView').style.display === 'none') {
    // still update counts cheaply? skip
  }
  const tasks = activeTasks().filter((t) => t.status !== 'Cancelled'); // show active columns
  // apply same search/filters except status filter
  const q = (state.taskFilters.search || '').trim().toLowerCase();
  let filtered = tasks;
  if (q) filtered = filtered.filter((t) => [t.title, t.description, t.notes, t.relatedPerson, t.tags].filter(Boolean).join(' ').toLowerCase().includes(q));
  if (state.taskFilters.priority && state.taskFilters.priority !== 'all') filtered = filtered.filter((t) => t.priority === state.taskFilters.priority);
  if (state.taskFilters.category && state.taskFilters.category !== 'all') filtered = filtered.filter((t) => t.categoryId === state.taskFilters.category);
  if (state.taskFilters.project && state.taskFilters.project !== 'all') filtered = filtered.filter((t) => t.projectId === state.taskFilters.project);
  if (state.taskFilters._quick === 'today') filtered = filtered.filter((t) => isTaskActive(t) && isToday(t.dueDate));
  if (state.taskFilters._quick === 'overdue') filtered = filtered.filter((t) => isTaskActive(t) && t.dueDate && isOverdue(t.dueDate));

  const cols = {
    'Inbox': document.getElementById('kanbanInbox'),
    'To Do': document.getElementById('kanbanToDo'),
    'In Progress': document.getElementById('kanbanInProgress'),
    'Waiting': document.getElementById('kanbanWaiting'),
    'Done': document.getElementById('kanbanDone'),
  };
  const counts = { 'Inbox':0,'To Do':0,'In Progress':0,'Waiting':0,'Done':0 };
  for (const k of Object.keys(cols)) cols[k].innerHTML = '';

  for (const t of sortTasks(filtered, state.taskFilters.sort || 'dueDate')) {
    if (!cols[t.status]) continue;
    counts[t.status]++;
    const proj = getProject(t.projectId);
    const subs = state.subtasks.filter((s) => s.taskId === t.id);
    const subDone = subs.filter((s) => s.isCompleted).length;
    const overdue = t.dueDate && isOverdue(t.dueDate) && isTaskActive(t);
    cols[t.status].insertAdjacentHTML('beforeend', `
      <div class="kanban-card" data-open-task="${t.id}">
        <div class="kanban-card-title">${escapeHTML(t.title || '(Untitled)')}</div>
        <div class="kanban-card-meta">
          ${priorityPill(t.priority)}
          ${t.dueDate ? `<span class="pill ${overdue ? 'pill-red' : (isToday(t.dueDate) ? 'pill-amber' : 'pill-gray')}">${escapeHTML(isToday(t.dueDate) ? 'Today' : fmtDate(t.dueDate))}</span>` : ''}
        </div>
        <div class="kanban-card-footer">
          ${proj ? `<span>📁 ${escapeHTML(truncate(proj.name, 20))}</span>` : ''}
          ${subs.length ? `<span>☑ ${subDone}/${subs.length}</span>` : ''}
        </div>
        <div class="kanban-move" onclick="event.stopPropagation()">
          <select data-kanban-move="${t.id}">
            <option value="Inbox" ${t.status==='Inbox'?'selected':''}>Inbox</option>
            <option value="To Do" ${t.status==='To Do'?'selected':''}>To Do</option>
            <option value="In Progress" ${t.status==='In Progress'?'selected':''}>In Progress</option>
            <option value="Waiting" ${t.status==='Waiting'?'selected':''}>Waiting</option>
            <option value="Done" ${t.status==='Done'?'selected':''}>Done</option>
          </select>
        </div>
      </div>`);
  }
  for (const [status, el] of Object.entries(cols)) {
    if (!el.children.length) el.innerHTML = `<div class="kanban-empty">No tasks</div>`;
  }
  document.getElementById('kanbanCountInbox').textContent = counts['Inbox'];
  document.getElementById('kanbanCountToDo').textContent = counts['To Do'];
  document.getElementById('kanbanCountInProgress').textContent = counts['In Progress'];
  document.getElementById('kanbanCountWaiting').textContent = counts['Waiting'];
  document.getElementById('kanbanCountDone').textContent = counts['Done'];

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
  await logActivity('task', '', 'bulk_status', `Updated ${ids.length} task(s) to ${status}`, status);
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
  await logActivity('task', '', 'bulk_archive', `Archived ${ids.length} task(s)`);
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
  await logActivity('task', '', 'bulk_delete', `Deleted ${ids.length} task(s)`);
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
  document.getElementById('taskModalTitle').textContent = 'New task';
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
    document.getElementById('taskModalTitle').textContent = 'Edit task';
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
    container.innerHTML = '<p class="form-hint" id="noSubtasksHint">No subtasks yet. Break this task into smaller steps.</p>';
  } else {
    container.innerHTML = list.map((s) => `
      <div class="subtask-item ${s.isCompleted ? 'completed' : ''}" data-subtask-id="${s.id}">
        <button class="subtask-check ${s.isCompleted ? 'checked' : ''}" data-subtask-toggle="${s.id}" aria-label="Toggle subtask">
          ${s.isCompleted ? '<svg width="10" height="8" viewBox="0 0 12 10" fill="none" stroke="currentColor" stroke-width="1.8"><path d="m1 5 3 3 7-7"/></svg>' : ''}
        </button>
        <span class="subtask-title">${escapeHTML(s.title)}</span>
        <input type="date" class="input subtask-date-input" data-subtask-date="${escapeAttr(s.id)}" value="${escapeAttr(s.dueDate || '')}" aria-label="Subtask due date" title="Due date">
        <div class="subtask-actions">
          <button class="row-action-btn" data-subtask-up="${s.id}" title="Move up">↑</button>
          <button class="row-action-btn" data-subtask-down="${s.id}" title="Move down">↓</button>
          <button class="row-action-btn" data-subtask-edit="${s.id}" title="Edit">✎</button>
          <button class="row-action-btn danger" data-subtask-delete="${s.id}" title="Delete">×</button>
        </div>
      </div>`).join('');
  }
  updateSubtaskProgressUI(list);
}

function updateSubtaskProgressUI(list) {
  const total = list.length;
  const done = list.filter((s) => s.isCompleted).length;
  const pct = total ? Math.round((done / total) * 100) : 0;
  document.getElementById('subtaskProgressText').textContent = `${done} of ${total} completed`;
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
  state._editingTaskSubtasks = list.filter((x) => x.id !== id).map((s, i) => ({ ...s, order: i }));
  renderSubtaskModalList();
}

function editSubtask(id) {
  const list = state._editingTaskSubtasks || [];
  const s = list.find((x) => x.id === id);
  if (!s) return;
  const next = prompt('Ubah subtask:', s.title);
  if (next === null) return;
  const trimmed = next.trim();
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
  await logActivity('task', task.id, existing ? 'updated' : 'created', existing ? `Updated task "${task.title}"` : `Created task "${task.title}"`, status);
  if (existing && prevStatus !== status) {
    await logActivity('task', task.id, 'status_changed', `Changed "${task.title}" status to ${status}`, `${prevStatus} → ${status}`);
  }
  if (!existing && status === 'Done') {
    await logActivity('task', task.id, 'completed', `Completed task "${task.title}"`);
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
  const subs = state.subtasks.filter((s) => s.taskId === id).map((s) => s.id);
  if (subs.length) await dbBulkDelete('subtasks', subs);
  await dbDelete('tasks', id);
  state.taskSelection.delete(id);
  if (!opts.silent) {
    await logActivity('task', id, 'deleted', `Deleted task "${t.title}"`);
    await loadAll();
    renderAll();
    showToast('Task dihapus.', 'success');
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
    await logActivity('task', t.id, 'status_changed', `Changed "${t.title}" status to ${status}`, `${prev} → ${status}`);
    if (status === 'Done') await logActivity('task', t.id, 'completed', `Completed task "${t.title}"`);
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

  // summary
  const pending = state.followups.filter((f) => f.status !== 'Completed' && f.status !== 'Cancelled');
  const dueToday = pending.filter((f) => f.nextFollowUpDate === today);
  const overdue = pending.filter((f) => f.nextFollowUpDate && isOverdue(f.nextFollowUpDate));
  const upcoming = pending.filter((f) => f.nextFollowUpDate && isWithinNextDays(f.nextFollowUpDate, 7) && !isOverdue(f.nextFollowUpDate));
  const waiting = pending.filter((f) => f.status === 'Waiting Response');
  document.getElementById('fuDueToday').textContent = dueToday.length;
  document.getElementById('fuOverdue').textContent = overdue.length;
  document.getElementById('fuUpcoming').textContent = upcoming.length;
  document.getElementById('fuWaiting').textContent = waiting.length;

  list.sort((a, b) => {
    const ad = a.nextFollowUpDate || '9999-12-31';
    const bd = b.nextFollowUpDate || '9999-12-31';
    if (ad !== bd) return ad < bd ? -1 : 1;
    return (b.createdAt || '').localeCompare(a.createdAt || '');
  });

  if (!list.length) {
    container.innerHTML = `
      <div class="empty-state">
        <div class="empty-icon">🔁</div>
        <h3>No follow-ups found</h3>
        <p>${q || st !== 'active' ? 'Try adjusting your filters.' : 'Track conversations with companies and partners so nothing is forgotten.'}</p>
      </div>`;
    return;
  }

  container.innerHTML = list.map((f) => {
    const overdueFlag = f.nextFollowUpDate && isOverdue(f.nextFollowUpDate) && f.status !== 'Completed' && f.status !== 'Cancelled';
    const commCount = state.communications.filter((c) => c.followupId === f.id).length;
    return `
      <div class="followup-item">
        <div>
          <div class="followup-title" data-open-followup="${f.id}">${escapeHTML(f.title || '(Untitled follow-up)')}</div>
          <div class="followup-meta">
            <span class="pill pill-slate">${escapeHTML(f.communicationType || 'Other')}</span>
            ${statusPill(f.status)}
            ${commCount ? `<span>${commCount} log${commCount===1?'':'s'}</span>` : ''}
          </div>
        </div>
        <div>
          <div class="followup-company">${escapeHTML(f.companyName || '—')}</div>
          <div class="followup-person">${escapeHTML(f.contactPerson || '')}</div>
        </div>
        <div>
          <span class="followup-date-label">Next follow-up</span>
          <div class="followup-date ${overdueFlag ? 'overdue' : ''}">${f.nextFollowUpDate ? escapeHTML(fmtDate(f.nextFollowUpDate)) + (overdueFlag ? ' (overdue)' : '') : '—'}</div>
        </div>
        <div>
          <span class="followup-date-label">Last contact</span>
          <div class="followup-date">${f.lastContactDate ? escapeHTML(fmtDate(f.lastContactDate)) : '—'}</div>
        </div>
        <div class="followup-actions">
          <button class="row-action-btn" data-contact-followup="${f.id}" title="Log contact now">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07A19.5 19.5 0 0 1 4.15 12.81 19.79 19.79 0 0 1 1.11 4.14 2 2 0 0 1 3.09 2h3a2 2 0 0 1 2 1.72c.13 1 .37 1.98.72 2.92a2 2 0 0 1-.45 2.11L7.09 10a16 16 0 0 0 6.91 6.91l1.27-1.27a2 2 0 0 1 2.11-.45c.94.35 1.92.59 2.92.72A2 2 0 0 1 22 17.92Z"/></svg>
          </button>
          <button class="row-action-btn" data-edit-followup="${f.id}" title="Edit">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 1 1 3 3L7 19l-4 1 1-4 12.5-12.5Z"/></svg>
          </button>
          <button class="row-action-btn danger" data-delete-followup="${f.id}" title="Delete">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M3 6h18M8 6V4h8v2M7 6l1 14h8l1-14"/></svg>
          </button>
        </div>
      </div>`;
  }).join('');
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
  document.getElementById('commHistoryList').innerHTML = '<p class="form-hint">No communication recorded yet.</p>';
  document.getElementById('btnDeleteFollowup').style.display = 'none';
  document.getElementById('followupModalTitle').textContent = 'New follow-up';
}

function openFollowupModal(id = null) {
  refreshSelectOptions();
  resetFollowupModal();
  if (id) {
    const f = state.followups.find((x) => x.id === id);
    if (!f) { showToast('Follow-up tidak ditemukan.', 'error'); return; }
    document.getElementById('followupModalTitle').textContent = 'Edit follow-up';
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
  if (!list.length) { el.innerHTML = '<p class="form-hint">No communication recorded yet.</p>'; return; }
  el.innerHTML = list.map((c) => `
    <div class="comm-item">
      <div class="comm-item-header">
        <span class="pill pill-slate">${escapeHTML(c.communicationType || c.type || 'Other')}</span>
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
  await logActivity('followup', f.id, existing ? 'updated' : 'created', existing ? `Updated follow-up "${f.title}"` : `Created follow-up "${f.title}"`);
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
  await logActivity('followup', followupId, 'communication', `Logged ${type.toLowerCase()} communication: "${f ? f.title : 'Follow-up'}"`, note);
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
  const note = prompt(`Catat komunikasi untuk "${f.title}"\n\nApa yang dibahas/dikirim? (kosongkan untuk batal)`, '');
  if (note === null) return;
  const trimmed = note.trim();
  if (!trimmed) return;
  const comm = { id: uid(), followupId: id, date: todayISO(), communicationType: f.communicationType || 'Other', note: trimmed, createdAt: nowISO() };
  await dbPut('communications', comm);
  f.lastContactDate = todayISO();
  f.updatedAt = nowISO();
  await dbPut('followups', f);
  await logActivity('followup', id, 'communication', `Logged communication for "${f.title}"`, trimmed);
  await loadAll();
  renderAll();
  showToast('Komunikasi dicatat.', 'success');
}

async function deleteFollowupById(id) {
  const f = state.followups.find((x) => x.id === id);
  if (!f) return;
  const ok = await confirmDialog({ title: 'Hapus follow-up', message: `Hapus "${f.title}" beserta riwayat komunikasinya?`, okText: 'Hapus', danger: true });
  if (!ok) return;
  const comms = state.communications.filter((c) => c.followupId === id).map((c) => c.id);
  if (comms.length) await dbBulkDelete('communications', comms);
  await dbDelete('followups', id);
  await logActivity('followup', id, 'deleted', `Deleted follow-up "${f.title}"`);
  await loadAll();
  renderAll();
  showToast('Follow-up dihapus.', 'success');
}

async function deleteFollowupFromModal() {
  const id = document.getElementById('followupId').value;
  if (!id) return;
  const f = state.followups.find((x) => x.id === id);
  if (!f) return;
  const ok = await confirmDialog({ title: 'Hapus follow-up', message: `Hapus "${f.title}" beserta riwayat komunikasinya?`, okText: 'Hapus', danger: true });
  if (!ok) return;
  const comms = state.communications.filter((c) => c.followupId === id).map((c) => c.id);
  if (comms.length) await dbBulkDelete('communications', comms);
  await dbDelete('followups', id);
  await logActivity('followup', id, 'deleted', `Deleted follow-up "${f.title}"`);
  await loadAll();
  closeModal('followupModal');
  renderAll();
  showToast('Follow-up dihapus.', 'success');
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
    if (['kirim_data_kandidat', 'wawancara', 'pengumuman'].includes(s.key)) s.extraType = t.extraType;
    if (s.key === 'jpets' || s.key === 'paspor') s.group = t.group;
    if (!s.hint && t.hint) s.hint = t.hint;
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

function recruitmentTypePill(p) {
  const type = getRecruitmentType(p);
  const cls = type === 'TG' ? 'pill-amber' : (type === 'Ikusei Shuro' ? 'pill-violet' : 'pill-blue');
  return `<span class="pill pt-type-pill ${cls}">${escapeHTML(type)}</span>`;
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
    case 'perbaikan': return val ? `Perbaikan: ${val}` : '';
    case 'resi': return val ? `Resi: ${val}` : '';
    case 'kontrak': return project.departureDate ? `Berangkat: ${fmtDate(project.departureDate)}` : '';
    case 'deadline': return step.deadline ? `Deadline: ${fmtDate(step.deadline)}` : '';
    case 'wawancara': return step.interviewDate ? `Wawancara: ${fmtDate(step.interviewDate)}` : '';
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
    await logActivity('student', student.id, 'created', `Added student "${name}" from project "${project.name}"`);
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
  await logActivity('student', student.id, 'status_changed', `Student "${student.name}" status: ${next}`, `${prev} → ${next}`);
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
    await logActivity('student', student.id, 'deleted', `Deleted student "${student.name}" (removed from project candidate list)`);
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
    const d = getDeadlineInfo(step.interviewDate);
    if (d.level === 'overdue') return `Jadwal wawancara sudah lewat (${fmtDate(step.interviewDate)}). Cek hasil wawancara.`;
    if (d.daysLeft === 0) return `Wawancara dijadwalkan hari ini (${fmtDate(step.interviewDate)}).`;
    return `${base} Jadwal wawancara: ${fmtDate(step.interviewDate)} (${d.label}).`;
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

function renderProjectActionList(containerId, { limit = 8 } = {}) {
  const el = document.getElementById(containerId);
  if (!el) return;
  const items = getProjectActionItems();
  const countEl = document.getElementById(containerId === 'dashProjectActionsList' ? 'dashProjectActionsCount' : 'projectActionCount');
  if (countEl) countEl.textContent = String(items.length);
  if (!items.length) {
    el.innerHTML = '<div class="empty-state small"><p>Belum ada project aktif yang perlu dicek. Tambahkan project baru untuk mulai melacak alur.</p></div>';
    return;
  }
  const visible = items.slice(0, limit);
  el.innerHTML = `<div class="pt-action-list">${visible.map(({ project: p, info }) => {
    const stale = info.staleDays > 7 ? `Belum update ${info.staleDays} hari` : '';
    const pct = Math.max(0, Math.min(100, info.pct));
    const deadlineChip = deadlineCardChip(p);
    const stagePcts = getStagePctSummary(info);
    return `
      <div class="pt-action-item" data-open-project="${p.id}" role="button" tabindex="0">
        <div class="pt-action-main">
          <div class="pt-action-title-row">
            <span class="pt-action-title">${escapeHTML(p.name)}</span>
            ${recruitmentTypePill(p)}
            ${p.toDate ? `<span class="pt-action-date">TO ${escapeHTML(fmtDate(p.toDate))}</span>` : ''}
            ${deadlineChip}
            ${stale ? `<span class="pt-stale">${escapeHTML(stale)}</span>` : ''}
          </div>
          <div class="pt-action-meta">${info.pct}% · ${escapeHTML(info.statusText)}${p.companyName ? ` · ${escapeHTML(p.companyName)}` : ''}${stagePcts ? ` · ${escapeHTML(stagePcts)}` : ''}</div>
          <div class="progress-bar pt-action-bar"><div class="progress-bar-fill ${info.pct >= 100 && info.total > 0 ? 'green' : ''}" style="width:${pct}%"></div></div>
          <div class="pt-action-hint">Langkah berikutnya: ${escapeHTML(info.hint)}</div>
        </div>
        <span class="pt-action-arrow" aria-hidden="true">›</span>
      </div>`;
  }).join('')}</div>${items.length > limit ? `<div class="pt-action-more">+${items.length - limit} project lain — lihat semua di daftar project.</div>` : ''}`;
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
    return `<div class="pt-step done collapsed" data-step-id="${escapeAttr(step.id)}">
      <button class="pt-check checked" data-pt-toggle="${escapeAttr(step.id)}" aria-label="Tandai belum selesai" aria-pressed="true"><svg width="12" height="10" viewBox="0 0 12 10" fill="none" stroke="currentColor" stroke-width="2"><path d="m1 5 3 3 7-7"/></svg></button>
      <button type="button" class="pt-step-summary" data-pt-expand="${escapeAttr(step.id)}" aria-expanded="false" title="Klik untuk buka detail langkah">
        <span class="pt-step-label">${escapeHTML(step.label)}</span>
        ${badges.join('')}
        ${step.date ? `<span class="pt-step-summary-date">${escapeHTML(fmtDate(step.date))}</span>` : ''}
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
    extra = `<div class="pt-field"><label>Tanggal wawancara</label><input type="date" class="input pt-input" data-pt-interview="${escapeAttr(step.id)}" value="${escapeAttr(step.interviewDate || '')}"></div>`;
    if (step.interviewDate) {
      const d = getDeadlineInfo(step.interviewDate);
      extraBadge = `<span class="pt-interview-badge ${d.level}" title="Jadwal wawancara">Wawancara: ${escapeHTML(fmtDate(step.interviewDate))}</span>`;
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
      <div class="pt-field"><label>Tanggal aktual</label><input type="date" class="input pt-input" data-pt-date="${escapeAttr(step.id)}" value="${escapeAttr(step.date || '')}"></div>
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
    <summary>Tasks &amp; Documents terkait (${tasks.length} task, ${docs.length} dokumen)</summary>
    <div class="pt-more-body">
      <div class="detail-section-title">Tasks (${tasks.length})</div>
      <div class="detail-list">
        ${tasks.length ? tasks.map((t) => `
          <div class="detail-list-item">
            <span class="detail-list-item-title" data-open-task="${t.id}" data-close-detail="1">${escapeHTML(t.title)}</span>
            <div style="display:flex;align-items:center;gap:8px;">${statusPill(t.status)}${t.dueDate ? `<span class="task-due-cell ${taskDueTone(t)}" style="font-size:0.74rem;">${escapeHTML(fmtDate(t.dueDate))}</span>` : ''}</div>
          </div>`).join('') : '<div class="detail-list-empty">No tasks linked to this project.</div>'}
      </div>
      <div class="detail-section-title" style="margin-top:14px;">Documents (${docs.length})</div>
      <div class="detail-list">
        ${docs.length ? docs.map((d) => `
          <div class="detail-list-item">
            <span class="detail-list-item-title" data-open-document="${d.id}" data-close-detail="1">${escapeHTML(d.documentName)}</span>
            ${statusPill(d.status)}
          </div>`).join('') : '<div class="detail-list-empty">No documents linked to this project.</div>'}
      </div>
    </div>
  </details>`;
  body.innerHTML = html;
  body.scrollTop = prevScroll;
}

function renderProjectDetailFooter(id) {
  document.getElementById('detailModalFooter').innerHTML = `
    <button class="btn-ghost danger-text" id="detailDeleteProject">Hapus</button>
    <div style="flex:1"></div>
    <button class="btn-ghost" data-close-modal="detailModal">Tutup</button>
    <button class="btn-secondary" id="detailEditProject">Edit project</button>
    <button class="btn-primary" id="detailAddTaskForProject">Tambah task</button>`;
  document.getElementById('detailEditProject').onclick = () => { closeModal('detailModal'); openProjectModal(id); };
  document.getElementById('detailDeleteProject').onclick = async () => { closeModal('detailModal'); await deleteProjectById(id); };
  document.getElementById('detailAddTaskForProject').onclick = () => { closeModal('detailModal'); openTaskModal(); setTimeout(() => { const el = document.getElementById('taskProject'); if (el) el.value = id; }, 50); };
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
  await logActivity('project', fresh.id, 'completed', `Completed project "${fresh.name}"`, 'Penerbangan selesai');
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
  await logActivity('project', p.id, 'updated', `Applied workflow template to "${p.name}"`);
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
    if (step.done && !step.date) step.date = todayISO();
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
    step.interviewDate = interviewEl.value || '';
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

function renderProjects() {
  renderProjectActionList('projectActionList', { limit: 6 });
  const container = document.getElementById('projectList');
  let list = [...state.projects];
  const q = (state.projectFilters.search || '').trim().toLowerCase();
  if (q) list = list.filter((p) => [p.name, p.companyName, getProjectKumiai(p), p.description, getRecruitmentType(p), p.toDate].filter(Boolean).join(' ').toLowerCase().includes(q));
  const st = state.projectFilters.status;
  if (st === 'active') list = list.filter((p) => p.status === 'Planning' || p.status === 'Active' || p.status === 'On Hold');
  else if (st && st !== 'all') list = list.filter((p) => p.status === st);
  const rt = state.projectFilters.recruitmentType;
  if (rt && rt !== 'all') list = list.filter((p) => getRecruitmentType(p) === rt);
  const stageFilter = state.projectFilters.stage;
  if (stageFilter && stageFilter !== 'all') {
    list = list.filter((p) => {
      const info = getProjectWorkflowInfo(p);
      if (stageFilter === 'belum_alur') return !info.hasWorkflow && p.status !== 'Completed' && p.status !== 'Cancelled';
      if (stageFilter === 'selesai') return p.status === 'Completed' || info.currentStage === 'Selesai';
      return info.currentStage === stageFilter;
    });
  }

  list.sort((a, b) => {
    const pr = priorityRank(b.priority) - priorityRank(a.priority);
    if (pr !== 0) return pr;
    const toCmp = (a.toDate || '9999-12-31').localeCompare(b.toDate || '9999-12-31');
    if (toCmp !== 0) return toCmp;
    return (a.dueDate || '9999-12-31').localeCompare(b.dueDate || '9999-12-31');
  });

  const hasFilter = !!q || st !== 'active' || (rt && rt !== 'all') || (stageFilter && stageFilter !== 'all');
  if (!list.length) {
    container.innerHTML = `
      <div class="empty-state" style="grid-column:1/-1;">
        <div class="empty-icon" aria-hidden="true"><svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M3 7.5 12 3l9 4.5-9 4.5-9-4.5Z"/><path d="m3 12 9 4.5 9-4.5"/><path d="m3 16.5 9 4.5 9-4.5"/></svg></div>
        <h3>${hasFilter ? 'Tidak ada project yang cocok' : 'Belum ada project'}</h3>
        <p>${hasFilter ? 'Coba ubah filter atau kata pencarian.' : 'Buat project pertama untuk mulai melacak alur rekrutmen sampai penerbangan.'}</p>
        ${hasFilter ? '' : '<button class="btn-primary" data-new-project>+ Proyek baru</button>'}
      </div>`;
    return;
  }

  container.innerHTML = list.map((p) => {
    const info = getProjectWorkflowInfo(p);
    const dep = getProjectDepartureDate(p);
    const stale = info.staleDays > 7 ? `Belum update ${info.staleDays} hari` : '';
    const simWarn = getSimWarning(p);
    const showSimFlag = simWarn.show && (simWarn.level === 'overdue' || simWarn.level === 'soon');
    const pct = Math.max(0, Math.min(100, info.pct));
    const overdue = p.dueDate && isOverdue(p.dueDate) && p.status !== 'Completed' && p.status !== 'Cancelled';
    const deadlineChip = deadlineCardChip(p);
    const stagePcts = getStagePctSummary(info);
    return `
      <div class="project-card pt-card" data-open-project="${p.id}" role="button" tabindex="0">
        <div class="project-card-top">
          <div style="min-width:0;">
            <div class="pt-card-badges">
              ${recruitmentTypePill(p)}
              ${statusPill(p.status)}
              ${info.currentStage ? `<span class="pill pill-slate">Tahap ${escapeHTML(info.currentStage)}</span>` : ''}
            </div>
            <div class="project-name">${escapeHTML(p.name)}</div>
          </div>
          ${showSimFlag ? `<span class="pt-sim-flag ${simWarn.level}" title="${escapeAttr(simWarn.level === 'overdue' ? 'Deadline SIM sudah lewat' : 'Deadline SIM dekat')}">SIM</span>` : ''}
        </div>
        <div class="project-meta">
          ${dep ? `<span>Berangkat: ${escapeHTML(fmtDate(dep))}</span>` : ''}
          ${p.dueDate ? `<span class="${overdue ? 'meta-overdue' : ''}">Deadline project: ${escapeHTML(fmtDate(p.dueDate))}${overdue ? ' (terlambat)' : ''}</span>` : ''}
          ${stale ? `<span class="pt-stale">${escapeHTML(stale)}</span>` : ''}
        </div>
        ${deadlineChip ? `<div class="pt-card-deadline-row">${deadlineChip}</div>` : ''}
        <div class="project-progress">
          <div class="project-progress-header">
            <span>${info.hasWorkflow ? `${info.done}/${info.total} langkah berlaku` : `${info.done}/${info.total} task`}</span>
            <strong>${info.pct}%</strong>
          </div>
          <div class="progress-bar"><div class="progress-bar-fill ${info.pct >= 100 && info.total > 0 ? 'green' : ''}" style="width:${pct}%"></div></div>
          <div class="pt-card-status">${escapeHTML(info.statusText)}</div>
          ${stagePcts ? `<div class="pt-card-stage-pcts">${escapeHTML(stagePcts)}</div>` : ''}
        </div>
        <div class="pt-card-hint">
          <span class="pt-card-hint-label">Perlu dilakukan / dicek</span>
          <div>${escapeHTML(info.hint)}</div>
        </div>
        <div class="project-card-footer">
          <span class="pt-card-open">Buka detail <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg></span>
          <div style="display:flex;gap:4px;">
            <button class="row-action-btn" data-edit-project="${p.id}" title="Edit">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 1 1 3 3L7 19l-4 1 1-4 12.5-12.5Z"/></svg>
            </button>
            <button class="row-action-btn danger" data-delete-project="${p.id}" title="Delete">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M3 6h18M8 6V4h8v2M7 6l1 14h8l1-14"/></svg>
            </button>
          </div>
        </div>
      </div>`;
  }).join('');
}

function openProjectModal(id = null) {
  document.getElementById('projectId').value = '';
  document.getElementById('projectName').value = '';
  document.getElementById('projectDescription').value = '';
  document.getElementById('projectStatus').value = 'Planning';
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
  document.getElementById('projectModalTitle').textContent = 'Proyek baru';
  if (id) {
    const p = state.projects.find((x) => x.id === id);
    if (!p) { showToast('Project tidak ditemukan.', 'error'); return; }
    document.getElementById('projectModalTitle').textContent = 'Edit proyek';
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
    document.getElementById('projectStatus').value = p.status || 'Planning';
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
  await logActivity('project', p.id, existing ? 'updated' : 'created', existing ? `Updated project "${p.name}"` : `Created project "${p.name}"`);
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
  await logActivity('project', id, 'deleted', `Deleted project "${p.name}"`);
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
  document.getElementById('detailModalSubtitle').textContent = 'Project Track';
  renderProjectDetailBody(id);
  renderProjectDetailFooter(id);
  const body = document.getElementById('detailModalBody');
  if (body) body.scrollTop = 0;
  openModal('detailModal');
}
/* ------------------------------------------------------------------ */
/* Documents                                                          */
/* ------------------------------------------------------------------ */
function renderDocuments() {
  const tbody = document.getElementById('documentTableBody');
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
  list.sort((a, b) => (a.dueDate || '9999-12-31').localeCompare(b.dueDate || '9999-12-31'));

  if (!list.length) {
    tbody.innerHTML = `<tr class="empty-row"><td colspan="7"><div class="empty-state small"><div class="empty-icon">📄</div><h3>No documents found</h3><p>Track document requests and statuses here.</p></div></td></tr>`;
    return;
  }
  tbody.innerHTML = list.map((d) => {
    const student = getStudent(d.studentId);
    const overdue = d.dueDate && isOverdue(d.dueDate) && d.status !== 'Completed' && d.status !== 'Received';
    return `
      <tr>
        <td>
          <span class="table-link" data-open-document="${d.id}">${escapeHTML(d.documentName || '(Untitled)')}</span>
          ${d.fileUrl ? `<a class="td-sub" href="${escapeAttr(d.fileUrl)}" target="_blank" rel="noopener noreferrer" title="Open link">Open link ↗</a>` : ''}
        </td>
        <td class="td-muted">${escapeHTML(d.documentType || '—')}</td>
        <td>${student ? `<span class="table-link" data-open-student="${student.id}">${escapeHTML(student.name)}</span>` : '<span class="td-muted">—</span>'}</td>
        <td class="td-muted">${escapeHTML(d.companyName || '—')}</td>
        <td>${statusPill(d.status || 'Not Requested')}</td>
        <td class="${overdue ? 'danger-text' : 'td-muted'}">${d.dueDate ? escapeHTML(fmtDate(d.dueDate)) : '—'}${overdue ? ' <span style="font-size:0.72rem;">(overdue)</span>' : ''}</td>
        <td class="td-actions">
          <button class="row-action-btn" data-open-document="${d.id}" title="Edit"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 1 1 3 3L7 19l-4 1 1-4 12.5-12.5Z"/></svg></button>
          <button class="row-action-btn danger" data-delete-document="${d.id}" title="Delete"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M3 6h18M8 6V4h8v2M7 6l1 14h8l1-14"/></svg></button>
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
  document.getElementById('documentModalTitle').textContent = 'New document';
  state._editingDocChecks = [];
}

function openDocumentModal(id = null) {
  refreshSelectOptions();
  resetDocumentModal();
  if (id) {
    const d = state.documents.find((x) => x.id === id);
    if (!d) { showToast('Dokumen tidak ditemukan.', 'error'); return; }
    document.getElementById('documentModalTitle').textContent = 'Edit document';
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
  if (!list.length) { el.innerHTML = '<p class="form-hint">No checklist items.</p>'; return; }
  el.innerHTML = list.map((c) => `
    <div class="subtask-item ${c.isCompleted ? 'completed' : ''}">
      <button class="subtask-check ${c.isCompleted ? 'checked' : ''}" data-doccheck-toggle="${c.id}" aria-label="Toggle">
        ${c.isCompleted ? '<svg width="10" height="8" viewBox="0 0 12 10" fill="none" stroke="currentColor" stroke-width="1.8"><path d="m1 5 3 3 7-7"/></svg>' : ''}
      </button>
      <span class="subtask-title">${escapeHTML(c.title)}</span>
      <div class="subtask-actions">
        <button class="row-action-btn danger" data-doccheck-delete="${c.id}" title="Delete">×</button>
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
  await logActivity('document', d.id, existing ? 'updated' : 'created', existing ? `Updated document "${d.documentName}"` : `Created document "${d.documentName}"`, d.status);
  if (existing && existing.status !== d.status) {
    await logActivity('document', d.id, 'status_changed', `Document "${d.documentName}" status: ${d.status}`, `${existing.status} → ${d.status}`);
  }
  await loadAll();
  closeModal('documentModal');
  renderAll();
  showToast(existing ? 'Dokumen diperbarui.' : 'Dokumen dibuat.', 'success');
}

async function deleteDocumentById(id) {
  const d = state.documents.find((x) => x.id === id);
  if (!d) return;
  const ok = await confirmDialog({ title: 'Hapus dokumen', message: `Hapus "${d.documentName}"?`, okText: 'Hapus', danger: true });
  if (!ok) return;
  const checks = state.docChecklists.filter((c) => c.documentId === id).map((c) => c.id);
  if (checks.length) await dbBulkDelete('doc_checklists', checks);
  const linkedTasks = state.tasks.filter((t) => t.documentId === id);
  for (const t of linkedTasks) { t.documentId = ''; t.updatedAt = nowISO(); await dbPut('tasks', t); }
  await dbDelete('documents', id);
  await logActivity('document', id, 'deleted', `Deleted document "${d.documentName}"`);
  await loadAll();
  renderAll();
  showToast('Dokumen dihapus.', 'success');
}

async function deleteDocumentFromModal() {
  const id = document.getElementById('documentId').value;
  if (!id) return;
  const d = state.documents.find((x) => x.id === id);
  if (!d) return;
  const ok = await confirmDialog({ title: 'Hapus dokumen', message: `Hapus "${d.documentName}"?`, okText: 'Hapus', danger: true });
  if (!ok) return;
  const checks = state.docChecklists.filter((c) => c.documentId === id).map((c) => c.id);
  if (checks.length) await dbBulkDelete('doc_checklists', checks);
  const linkedTasks = state.tasks.filter((t) => t.documentId === id);
  for (const t of linkedTasks) { t.documentId = ''; t.updatedAt = nowISO(); await dbPut('tasks', t); }
  await dbDelete('documents', id);
  await logActivity('document', id, 'deleted', `Deleted document "${d.documentName}"`);
  await loadAll();
  closeModal('documentModal');
  renderAll();
  showToast('Dokumen dihapus.', 'success');
}
/* ------------------------------------------------------------------ */
/* Students                                                           */
/* ------------------------------------------------------------------ */
function renderStudents() {
  const tbody = document.getElementById('studentTableBody');
  let list = [...state.students];
  const q = (state.studentFilters.search || '').trim().toLowerCase();
  if (q) list = list.filter((s) => [s.name, s.internalCode, s.companyName, s.jobCategory, s.programType, s.currentStage, s.status].filter(Boolean).join(' ').toLowerCase().includes(q));
  if (state.studentFilters.company !== 'all') list = list.filter((s) => (s.companyName || '') === state.studentFilters.company);
  if (state.studentFilters.stage !== 'all') list = list.filter((s) => s.currentStage === state.studentFilters.stage);
  if (state.studentFilters.status !== 'all') list = list.filter((s) => s.status === state.studentFilters.status);
  list.sort((a,b) => (a.name||'').localeCompare(b.name||'', undefined, {sensitivity:'base'}));

  // refresh company filter options dynamically
  refreshSelectOptions();
  // re-apply selected value after refresh
  document.getElementById('studentFilterCompany').value = state.studentFilters.company || 'all';
  document.getElementById('studentFilterStage').value = state.studentFilters.stage || 'all';
  document.getElementById('studentFilterStatus').value = state.studentFilters.status || 'all';

  if (!list.length) {
    tbody.innerHTML = `<tr class="empty-row"><td colspan="7"><div class="empty-state small"><div class="empty-icon">🎓</div><h3>No students found</h3><p>Add a student to track their process.</p></div></td></tr>`;
    return;
  }
  tbody.innerHTML = list.map((s) => {
    const origin = getStudentOrigin(s);
    return `
    <tr>
      <td><span class="table-link" data-open-student="${s.id}">${escapeHTML(s.name)}</span>${origin ? `<div class="td-sub">${escapeHTML(origin)}</div>` : ''}</td>
      <td class="td-muted">${escapeHTML(s.internalCode || '—')}</td>
      <td class="td-muted">${escapeHTML(s.companyName || '—')}</td>
      <td class="td-muted">${escapeHTML(s.programType || '—')}</td>
      <td>${s.currentStage ? `<span class="pill pill-slate">${escapeHTML(s.currentStage)}</span>` : '<span class="td-muted">—</span>'}</td>
      <td>${statusPill(s.status || 'Active')}</td>
      <td class="td-actions">
        <button class="row-action-btn" data-edit-student="${s.id}" title="Edit"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 1 1 3 3L7 19l-4 1 1-4 12.5-12.5Z"/></svg></button>
        <button class="row-action-btn danger" data-delete-student="${s.id}" title="Delete"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M3 6h18M8 6V4h8v2M7 6l1 14h8l1-14"/></svg></button>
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
  document.getElementById('studentModalTitle').textContent = 'New student';
  const stages = getStages();
  document.getElementById('studentStage').innerHTML = stages.map((s) => `<option value="${escapeAttr(s)}">${escapeHTML(s)}</option>`).join('');
  if (id) {
    const s = state.students.find((x) => x.id === id);
    if (!s) { showToast('Siswa tidak ditemukan.', 'error'); return; }
    document.getElementById('studentModalTitle').textContent = 'Edit student';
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
  await logActivity('student', s.id, existing ? 'updated' : 'created', existing ? `Updated student "${s.name}"` : `Added student "${s.name}"`);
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
  await logActivity('student', id, 'deleted', `Deleted student "${s.name}"`);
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
  await logActivity('student', id, 'deleted', `Deleted student "${st.name}"`);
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
  document.getElementById('detailModalSubtitle').textContent = s.internalCode ? `Student • ${s.internalCode}` : 'Student details';
  document.getElementById('detailModalBody').innerHTML = `
    <div class="detail-section">
      <div class="detail-grid">
        <div><span class="detail-field-label">Company</span><div class="detail-field-value">${escapeHTML(s.companyName || '—')}</div></div>
        <div><span class="detail-field-label">Status</span><div class="detail-field-value">${statusPill(s.status || 'Active')}</div></div>
        <div><span class="detail-field-label">Program</span><div class="detail-field-value">${escapeHTML(s.programType || '—')}</div></div>
        <div><span class="detail-field-label">Job category</span><div class="detail-field-value">${escapeHTML(s.jobCategory || '—')}</div></div>
        <div style="grid-column:1/-1;"><span class="detail-field-label">Current stage</span><div class="detail-field-value">${s.currentStage ? `<span class="pill pill-blue">${escapeHTML(s.currentStage)}</span>` : '—'}</div></div>
      </div>
      ${s.notes ? `<div style="margin-top:14px;"><span class="detail-field-label">Notes</span><div class="detail-field-value" style="font-weight:400;white-space:pre-wrap;">${escapeHTML(s.notes)}</div></div>` : ''}
      ${renderCustomFieldsDetail('students', s)}
    </div>
    <div class="detail-section">
      <div class="detail-section-title">Related tasks (${tasks.length})</div>
      <div class="detail-list">
        ${tasks.length ? tasks.map((t) => `
          <div class="detail-list-item">
            <span class="detail-list-item-title" data-open-task="${t.id}" data-close-detail="1">${escapeHTML(t.title)}</span>
            <div style="display:flex;gap:8px;align-items:center;">${statusPill(t.status)}${t.dueDate?`<span style="font-size:0.72rem;color:var(--text-muted);">${escapeHTML(fmtDate(t.dueDate))}</span>`:''}</div>
          </div>`).join('') : '<div class="detail-list-empty">No tasks linked to this student.</div>'}
      </div>
    </div>
    <div class="detail-section">
      <div class="detail-section-title">Documents (${docs.length})</div>
      <div class="detail-list">
        ${docs.length ? docs.map((d) => `
          <div class="detail-list-item">
            <span class="detail-list-item-title" data-open-document="${d.id}" data-close-detail="1">${escapeHTML(d.documentName)}</span>
            ${statusPill(d.status)}
          </div>`).join('') : '<div class="detail-list-empty">No documents linked to this student.</div>'}
      </div>
    </div>`;
  document.getElementById('detailModalFooter').innerHTML = `
    <button class="btn-ghost danger-text" id="detailDeleteStudent">Delete</button>
    <div style="flex:1"></div>
    <button class="btn-ghost" data-close-modal="detailModal">Close</button>
    <button class="btn-secondary" id="detailEditStudent">Edit student</button>
    <button class="btn-primary" id="detailAddTaskForStudent">Add task</button>`;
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
  for (const t of activeTasks()) {
    if (t.dueDate) items.push({ type: 'task', date: t.dueDate, title: t.title, id: t.id, status: t.status, meta: t.status });
    if (t.startDate && t.startDate !== t.dueDate) items.push({ type: 'task', date: t.startDate, title: `Start: ${t.title}`, id: t.id, status: t.status, meta: 'Start date' });
  }
  for (const f of state.followups) {
    if (f.nextFollowUpDate && f.status !== 'Completed' && f.status !== 'Cancelled') {
      items.push({ type: 'followup', date: f.nextFollowUpDate, title: f.title, id: f.id, status: f.status, meta: f.companyName || 'Follow-up' });
    }
  }
  for (const p of state.projects) {
    if (p.dueDate && p.status !== 'Completed' && p.status !== 'Cancelled') {
      items.push({ type: 'project', date: p.dueDate, title: `${p.name} due`, id: p.id, status: p.status, meta: 'Project deadline' });
    }
  }
  for (const it of getWorkflowDateItems()) {
    if (it.extraType === 'project_due') continue; // already added above as project due date
    items.push({ type: 'workflow', subtype: it.extraType, date: it.date, title: it.title, id: it.projectId, meta: it.label });
  }
  for (const ev of state.events) {
    if (ev.date) items.push({ type: 'event', date: ev.date, endDate: ev.endDate || '', title: ev.title, id: ev.id, time: ev.time || '', meta: ev.description || 'Event' });
  }
  // recurring (next occurrence as a marker)
  for (const r of state.recurring) {
    if (r.isActive && r.nextOccurrence) items.push({ type: 'event', date: r.nextOccurrence, title: `↻ ${r.title}`, id: r.id, meta: 'Recurring next', recurring: true });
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
            ${more > 0 ? `<div class="cal-more">+${more} more</div>` : ''}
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
              <div class="week-row-day">${['Sun','Mon','Tue','Wed','Thu','Fri','Sat'][d.getDay()]}${isToday(dateStr) ? ' <span class="pill pill-blue">Today</span>' : ''}</div>
              <div class="week-row-date">${escapeHTML(formatDateLong(dateStr, currentLang()))}</div>
            </div>
            <span class="pill pill-gray">${dayItems.length}</span>
          </div>
          <div class="week-row-events">
            ${dayItems.length ? dayItems.map((it) => agendaItemHTML(it)).join('') : '<div class="form-hint">No items</div>'}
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
      </div>`).join('') : `<div class="empty-state small"><div class="empty-icon">📅</div><h3>No items for this day</h3><p>Add an event or set a task due date.</p></div>`;
  }

  renderCalendarAgenda(selected, items);
}

function isItemOnDate(it, dateStr) {
  if (it.date === dateStr) return true;
  if (it.type === 'event' && it.endDate && it.date && it.endDate >= dateStr && it.date <= dateStr) return true;
  return false;
}

function agendaItemHTML(it) {
  const label = { task: 'Task', followup: 'Follow-up', project: 'Project', workflow: 'Project', event: 'Event', holiday: 'Holiday' }[it.type] || 'Item';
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
    el.innerHTML = `<div class="empty-state small"><p>No agenda for this day.</p><button class="btn-secondary btn-sm" id="calAddOnDay" style="margin-top:10px;">Add event</button></div>`;
    const btn = document.getElementById('calAddOnDay');
    if (btn) btn.addEventListener('click', () => openEventModal(null, dateStr));
    return;
  }
  el.innerHTML = `<div class="dash-list">${dayItems.map((it) => agendaItemHTML(it)).join('')}</div>
    <div style="margin-top:14px;"><button class="btn-ghost btn-sm" id="calAddOnDay">+ Add event</button></div>`;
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
  document.getElementById('eventModalTitle').textContent = 'New event';
  if (id) {
    const ev = state.events.find((x) => x.id === id);
    if (!ev) { showToast('Event tidak ditemukan.', 'error'); return; }
    document.getElementById('eventModalTitle').textContent = 'Edit event';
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
  await logActivity('system', ev.id, existing ? 'updated' : 'created', existing ? `Updated event "${ev.title}"` : `Created event "${ev.title}"`, ev.date);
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
  await dbDelete('events', id);
  await logActivity('system', id, 'deleted', `Deleted event "${ev.title}"`);
  await loadAll();
  closeModal('eventModal');
  renderAll();
  showToast('Event dihapus.', 'success');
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
        <div class="empty-icon">🔄</div>
        <h3>No recurring tasks</h3>
        <p>Create a recurring template for work you do regularly.</p>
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
            <span class="pill ${r.isActive ? 'pill-green' : 'pill-gray'}">${r.isActive ? 'Active' : 'Paused'}</span>
            <span>🔁 ${escapeHTML(freqLabel)}</span>
            <span>Next: ${r.nextOccurrence ? escapeHTML(fmtDate(r.nextOccurrence)) : '—'}</span>
            ${r.priority ? `<span>${escapeHTML(r.priority)} priority</span>` : ''}
          </div>
          ${r.description ? `<div style="font-size:0.76rem;color:var(--text-muted);margin-top:6px;">${escapeHTML(truncate(r.description, 140))}</div>` : ''}
        </div>
        <div class="list-row-actions">
          <button class="btn-ghost btn-sm" data-run-recurring="${r.id}" title="Generate now">Run now</button>
          <button class="btn-ghost btn-sm" data-toggle-recurring="${r.id}">${r.isActive ? 'Pause' : 'Resume'}</button>
          <button class="row-action-btn" data-edit-recurring="${r.id}" title="Edit"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 1 1 3 3L7 19l-4 1 1-4 12.5-12.5Z"/></svg></button>
          <button class="row-action-btn danger" data-delete-recurring="${r.id}" title="Delete"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M3 6h18M8 6V4h8v2M7 6l1 14h8l1-14"/></svg></button>
        </div>
      </div>`;
  }).join('');
}

function formatRecurrence(r) {
  const interval = Number(r.interval) || 1;
  if (r.frequency === 'daily') return interval === 1 ? 'Daily' : `Every ${interval} days`;
  if (r.frequency === 'weekly') {
    const days = Array.isArray(r.daysOfWeek) && r.daysOfWeek.length ? ` on ${r.daysOfWeek.map(dowName).join(', ')}` : '';
    return (interval === 1 ? 'Weekly' : `Every ${interval} weeks`) + days;
  }
  if (r.frequency === 'monthly') {
    const day = r.dayOfMonth ? ` on day ${r.dayOfMonth}` : '';
    return (interval === 1 ? 'Monthly' : `Every ${interval} months`) + day;
  }
  if (r.frequency === 'custom') return `Every ${interval} day(s)`;
  return r.frequency || 'Recurring';
}

function dowName(n) {
  return ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'][Number(n)] || String(n);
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
  document.getElementById('recurringModalTitle').textContent = 'New recurring task';

  if (id) {
    const r = state.recurring.find((x) => x.id === id);
    if (!r) { showToast('Template berulang tidak ditemukan.', 'error'); return; }
    document.getElementById('recurringModalTitle').textContent = 'Edit recurring task';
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
  await logActivity('recurring', r.id, existing ? 'updated' : 'created', existing ? `Updated recurring task "${r.title}"` : `Created recurring task "${r.title}"`);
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
  await logActivity('recurring', r.id, 'updated', `${r.isActive ? 'Resumed' : 'Paused'} recurring task "${r.title}"`);
  await loadAll();
  renderAll();
}

async function deleteRecurringById(id) {
  const r = state.recurring.find((x) => x.id === id);
  if (!r) return;
  const ok = await confirmDialog({ title: 'Hapus task berulang', message: `Hapus template berulang "${r.title}"? Task yang sudah dibuat tidak ikut dihapus.`, okText: 'Hapus', danger: true });
  if (!ok) return;
  await dbDelete('recurring', id);
  await logActivity('recurring', id, 'deleted', `Deleted recurring task "${r.title}"`);
  await loadAll();
  renderAll();
  showToast('Task berulang dihapus.', 'success');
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
      notes: `Generated from recurring template: ${r.title}`,
      reminderDate: '',
      tags: '',
      archivedAt: '',
      recurringId: r.id,
      recurringOccurrence: r.nextOccurrence,
    };
    await dbPut('tasks', task);
    await logActivity('recurring', r.id, 'generated', `Generated task "${r.title}" from recurring template`, r.nextOccurrence);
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
    relatedPerson: '', notes: `Generated from recurring template: ${r.title}`, reminderDate: '', tags: '', archivedAt: '',
    recurringId: r.id, recurringOccurrence: occ,
  };
  await dbPut('tasks', task);
  r.lastGeneratedDate = occ;
  r.nextOccurrence = computeNextOccurrenceStrict(r, occ);
  r.updatedAt = nowISO();
  await dbPut('recurring', r);
  await logActivity('recurring', r.id, 'generated', `Generated task "${r.title}" (manual run)`, occ);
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
        <div class="empty-icon">📜</div>
        <h3>No activity found</h3>
        <p>${state.activityFilters.type !== 'all' || state.activityFilters.date ? 'Try clearing your filters.' : 'Your actions will be recorded here.'}</p>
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
        <div class="empty-icon">🗄️</div>
        <h3>Archive is empty</h3>
        <p>${q ? 'No archived tasks match your search.' : 'Archived tasks will appear here.'}</p>
      </div>`;
    return;
  }
  container.innerHTML = list.map((t) => `
    <div class="list-row">
      <div class="list-row-main">
        <div class="list-row-title">${escapeHTML(t.title)}</div>
        <div class="list-row-meta">
          ${statusPill(t.status)}
          <span>Archived ${escapeHTML(fmtDate(toISODate(new Date(t.archivedAt))))}</span>
          ${t.projectId && getProject(t.projectId) ? `<span>📁 ${escapeHTML(getProject(t.projectId).name)}</span>` : ''}
        </div>
      </div>
      <div class="list-row-actions">
        <button class="btn-ghost btn-sm" data-unarchive-task="${t.id}">Restore</button>
        <button class="row-action-btn danger" data-delete-archived="${t.id}" title="Delete permanently">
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
  await logActivity('task', t.id, 'updated', `Restored task "${t.title}" from archive`);
  await loadAll();
  renderAll();
  showToast('Task dipulihkan.', 'success');
}

async function deleteArchivedTask(id) {
  const t = getTask(id);
  if (!t) return;
  const ok = await confirmDialog({ title: 'Hapus task permanen', message: `Hapus "${t.title}" secara permanen? Tidak dapat dibatalkan.`, okText: 'Hapus permanen', danger: true });
  if (!ok) return;
  const subs = state.subtasks.filter((s) => s.taskId === id).map((s) => s.id);
  if (subs.length) await dbBulkDelete('subtasks', subs);
  await dbDelete('tasks', id);
  await logActivity('task', id, 'deleted', `Permanently deleted archived task "${t.title}"`);
  await loadAll();
  renderAll();
  showToast('Task dihapus permanen.', 'success');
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
  if (!res.ok) throw new Error(`Holiday fetch failed (${res.status})`);
  const list = await res.json();
  if (!Array.isArray(list)) throw new Error('Unexpected holiday response');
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
      items.push({ type: 'holiday', date, title: `[${country}] ${name}`, meta: `${label} public holiday`, id: `${country}-${date}` });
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
        <span class="form-label" style="margin:0;">Custom fields</span>
        <span class="form-hint" style="margin:0;">Manage in Settings</span>
      </div>
      <div class="form-row custom-fields-grid">
        ${defs.map((def) => customFieldInputHTML(entity, def, val[def.id])).join('')}
      </div>
    </div>`;
}

function customFieldInputHTML(entity, def, value) {
  const id = `cf_${entity}_${def.id}`;
  const req = def.required ? ' <span class="req">*</span>' : '';
  const label = `<label class="form-label" for="${escapeAttr(id)}">${escapeHTML(def.label || 'Field')}${req}</label>`;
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
    return `<div class="form-group"><span class="form-label">${escapeHTML(def.label || 'Field')}${req}</span><label class="checkbox-row"><input type="checkbox" id="${escapeAttr(id)}" data-cf-id="${escapeAttr(def.id)}" ${checked}> <span>${escapeHTML(def.placeholder || 'Yes')}</span></label></div>`;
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
    if (def.type === 'checkbox') v = v ? 'Yes' : 'No';
    else if (def.type === 'date') v = v ? fmtDate(v) : '';
    else v = (v === undefined || v === null) ? '' : String(v);
    if (!v || !String(v).trim()) return '';
    return `<div><span class="detail-field-label">${escapeHTML(def.label || 'Field')}</span><div class="detail-field-value" style="font-weight:400;white-space:pre-wrap;">${escapeHTML(String(v))}</div></div>`;
  }).filter(Boolean);
  if (!rows.length) return '';
  return `<div class="detail-divider"></div><div class="custom-fields-detail-title">Custom fields</div><div class="detail-grid">${rows.join('')}</div>`;
}

function renderCustomFieldDefsUI(entity) {
  const meta = CUSTOM_FIELD_ENTITIES[entity];
  const el = meta ? document.getElementById(meta.defsListId) : null;
  if (!el) return;
  const defs = getCustomFieldDefs(entity);
  if (!defs.length) { el.innerHTML = '<p class="form-hint">No custom fields yet.</p>'; return; }
  el.innerHTML = defs.map((def, i) => `
    <div class="category-item">
      <span class="category-name">${escapeHTML(def.label || 'Field')} <span class="cf-type-badge">${escapeHTML(def.type)}</span>${def.required ? ' <span class="cf-req-badge">required</span>' : ''}</span>
      <div class="cat-actions">
        <button class="row-action-btn" data-cf-edit="${entity}" data-cf-index="${i}" title="Edit">✎</button>
        <button class="row-action-btn danger" data-cf-del="${entity}" data-cf-index="${i}" title="Delete">×</button>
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
  const label = prompt('Label field kustom:', def.label);
  if (label === null) return;
  const trimmed = label.trim();
  if (!trimmed) return;
  let options = def.options || '';
  if (def.type === 'select') {
    const o = prompt('Opsi dropdown (pisahkan dengan koma):', options);
    if (o === null) return;
    options = o.trim();
    if (!options) { showToast('Opsi dropdown wajib diisi.', 'error'); return; }
  }
  const required = confirm(`Jadikan "${trimmed}" wajib diisi? (OK = wajib, Batal = opsional)`);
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
  defs.splice(index, 1);
  const all = { ...(state.settings.customFieldDefs || {}), [entity]: defs };
  await saveSetting('customFieldDefs', all);
  renderCustomFieldDefsUI(entity);
  renderAll();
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
  },
};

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
          <button class="row-action-btn" data-wf-edit="${idx}" title="Edit" aria-label="Edit"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 1 1 3 3L7 19l-4 1 1-4 12.5-12.5Z"/></svg></button>
          <button class="row-action-btn danger" data-wf-delete="${idx}" title="Hapus" aria-label="Hapus"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M3 6h18M8 6V4h8v2M7 6l1 14h8l1-14"/></svg></button>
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
  await logActivity('system', 'settings', 'updated', existing ? `Updated workflow step "${label}"` : `Added workflow step "${label}"`);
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
  template.splice(index, 1);
  await saveSetting('projectWorkflowTemplate', template);
  await logActivity('system', 'settings', 'updated', `Deleted workflow step "${step.label}"`);
  renderWorkflowTemplateList();
  showToast('Langkah alur dihapus.', 'success');
}

function renderSettings() {
  refreshSelectOptions();
  applySettingsToUI();
}

async function saveProfile() {
  const name = document.getElementById('settingName').value.trim();
  await saveSetting('profileName', name);
  await logActivity('system', 'settings', 'updated', 'Updated profile settings');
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
  await logActivity('system', 'settings', 'updated', 'Updated preferences');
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

function handleNotificationBell() {
  const overdue = activeTasks().filter((t) => t.dueDate && isOverdue(t.dueDate)).length;
  const dueToday = activeTasks().filter((t) => isToday(t.dueDate)).length;
  const fu = state.followups.filter((f) => f.status !== 'Completed' && f.status !== 'Cancelled' && f.nextFollowUpDate && (isToday(f.nextFollowUpDate) || isOverdue(f.nextFollowUpDate))).length;
  const wf = getWorkflowDateItems().filter((it) => isToday(it.date) || (!isWorkflowMilestone(it) && isOverdue(it.date))).length;
  const parts = [];
  if (overdue) parts.push(`${overdue} overdue task(s)`);
  if (dueToday) parts.push(`${dueToday} due today`);
  if (fu) parts.push(`${fu} follow-up(s) due`);
  if (wf) parts.push(`${wf} jadwal project`);
  if (!parts.length) showToast('Tidak ada pengingat mendesak saat ini.', 'success');
  else showToast(parts.join(' · '), 'warning');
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
    el.innerHTML = '<p class="form-hint">No categories yet.</p>';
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
          <button class="row-action-btn" data-edit-cat="${c.id}" title="Edit">✎</button>
          <button class="row-action-btn danger" data-delete-cat="${c.id}" title="Delete">×</button>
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
  const name = prompt('Nama kategori:', cat.name);
  if (name === null) return;
  const trimmed = name.trim();
  if (!trimmed) return;
  const color = prompt('Warna (hex):', cat.color || '#3b82f6');
  cat.name = trimmed;
  if (color) cat.color = color.trim();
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
  for (const t of state.tasks.filter((t) => t.categoryId === id)) { t.categoryId = ''; await dbPut('tasks', t); }
  await dbDelete('categories', id);
  await loadAll();
  renderCategoryList();
  refreshSelectOptions();
  renderAll();
  showToast('Kategori dihapus.', 'success');
}

/* Stages */
function renderStageList() {
  const el = document.getElementById('stageList');
  const stages = getStages();
  el.innerHTML = stages.map((name, index) => `
    <div class="category-item">
      <span class="category-count" style="width:22px;text-align:center;">${index + 1}</span>
      <span class="category-name">${escapeHTML(name)}</span>
      <div class="cat-actions">
        <button class="row-action-btn" data-stage-up="${index}" title="Move up">↑</button>
        <button class="row-action-btn" data-stage-down="${index}" title="Move down">↓</button>
        <button class="row-action-btn" data-stage-edit="${index}" title="Edit">✎</button>
        <button class="row-action-btn danger" data-stage-delete="${index}" title="Delete">×</button>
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
  const name = prompt('Edit nama tahap:', stages[index]);
  if (name === null) return;
  const trimmed = name.trim();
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
  stages.splice(index, 1);
  await persistStages(stages);
  showToast('Tahap dihapus.', 'success');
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
  const backup = {
    app: 'WorkTrack',
    version: APP_VERSION,
    dbVersion: DB_SCHEMA_VERSION,
    exportedAt: nowISO(),
    data,
  };
  const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
  const stamp = todayISO();
  downloadBlob(blob, `worktrack-backup-${stamp}.json`);
  await saveSetting('lastBackupAt', nowISO());
  updateLastBackupInfo();
  await logActivity('system', 'backup', 'exported', 'Exported JSON backup');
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
  await logActivity('system', 'backup', 'exported', 'Exported tasks CSV');
  showToast('CSV tugas berhasil diunduh.', 'success');
}

async function handleImportFile(e) {
  const file = e.target.files && e.target.files[0];
  if (!file) return;
  try {
    const text = await file.text();
    const parsed = JSON.parse(text);
    const backup = normalizeBackup(parsed);
    const counts = Object.entries(backup.data).map(([k, v]) => `${k}: ${Array.isArray(v) ? v.length : 0}`).filter((x) => !x.endsWith(': 0'));
    document.getElementById('restoreInfo').innerHTML = `
      <div><strong>File:</strong> ${escapeHTML(file.name)}</div>
      <div><strong>Diekspor:</strong> ${escapeHTML(backup.exportedAt ? fmtDateTime(backup.exportedAt) : 'Tidak diketahui')}</div>
      <div><strong>Versi aplikasi:</strong> ${escapeHTML(backup.version || 'Tidak diketahui')}</div>
      <div><strong>Berisi:</strong> ${escapeHTML(counts.join(', ') || 'Tidak ada data')}</div>`;
    state.pendingRestore = backup;
    openModal('restoreModal');
  } catch (err) {
    console.error(err);
    showToast('File backup tidak valid. Pilih file backup JSON WorkTrack yang benar.', 'error');
    document.getElementById('importFileInput').value = '';
  }
}

function normalizeBackup(parsed) {
  if (!parsed || typeof parsed !== 'object') throw new Error('Invalid backup format');
  // Accept either { data: { ...stores } } or raw store map
  let data = parsed.data && typeof parsed.data === 'object' ? parsed.data : null;
  if (!data) {
    // maybe raw object with store keys
    const looksLikeStores = STORES.some((s) => Array.isArray(parsed[s]));
    if (looksLikeStores) data = parsed;
  }
  if (!data) throw new Error('Backup data not found');
  // validate arrays
  const clean = {};
  for (const store of STORES) {
    if (Array.isArray(data[store])) clean[store] = data[store];
  }
  if (Object.keys(clean).length === 0) throw new Error('No valid store arrays found');
  return {
    app: parsed.app || 'WorkTrack',
    version: parsed.version || '',
    dbVersion: parsed.dbVersion || 1,
    exportedAt: parsed.exportedAt || '',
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
      ? 'Semua data lokal akan dihapus dan diganti dengan isi backup. Tidak dapat dibatalkan.'
      : 'Data backup akan digabungkan ke data saat ini. Data dengan ID yang sama akan diperbarui.',
    okText: mode === 'replace' ? 'Ganti data' : 'Gabungkan',
    danger: mode === 'replace',
  });
  if (!ok) return;
  try {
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
    await logActivity('system', 'backup', 'restored', `Restored backup (${mode})`, backup.exportedAt || '');
    closeModal('restoreModal');
    renderAll();
    applyTheme();
    applySettingsToUI();
    showToast('Backup berhasil dipulihkan.', 'success');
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
  document.getElementById('reviewModalTitle').textContent = type === 'morning' ? 'Morning review' : 'End of day review';
  document.getElementById('reviewModalSubtitle').textContent = type === 'morning'
    ? 'Plan your day and focus on what matters most.'
    : 'Wrap up your day and prepare for tomorrow.';

  const tasks = activeTasks();
  const dueToday = tasks.filter(isTaskActive).filter((t) => isToday(t.dueDate));
  const overdue = tasks.filter(isTaskActive).filter((t) => t.dueDate && isOverdue(t.dueDate));
  const followupsDue = state.followups.filter((f) => f.status !== 'Completed' && f.status !== 'Cancelled' && f.nextFollowUpDate && (isToday(f.nextFollowUpDate) || isOverdue(f.nextFollowUpDate)));
  const completedToday = state.tasks.filter((t) => t.status === 'Done' && t.completedAt && toISODate(new Date(t.completedAt)) === today);
  const unfinishedToday = tasks.filter(isTaskActive).filter((t) => isToday(t.dueDate) || isOverdue(t.dueDate));

  let html = '';
  if (type === 'morning') {
    html += reviewSection('Due today', dueToday, (t) => `${t.title}`, (t) => t.priority);
    html += reviewSection('Overdue', overdue, (t) => t.title, (t) => t.dueDate ? fmtDate(t.dueDate) : '');
    html += reviewSection('Follow-ups due', followupsDue, (f) => f.title, (f) => f.companyName || '');
    html += `
      <div class="review-section">
        <div class="review-section-title">🎯 Three most important tasks</div>
        <div class="form-group"><input type="text" class="input" id="reviewPriority1" placeholder="1. Most important task" value="${escapeAttr(state.reviewDraft.priorities[0] || '')}"></div>
        <div class="form-group"><input type="text" class="input" id="reviewPriority2" placeholder="2. Second priority" value="${escapeAttr(state.reviewDraft.priorities[1] || '')}"></div>
        <div class="form-group" style="margin-bottom:0;"><input type="text" class="input" id="reviewPriority3" placeholder="3. Third priority" value="${escapeAttr(state.reviewDraft.priorities[2] || '')}"></div>
      </div>`;
  } else {
    html += reviewSection('Completed today', completedToday, (t) => t.title, (t) => t.priority);
    html += reviewSection('Still unfinished (today/overdue)', unfinishedToday, (t) => t.title, (t) => t.dueDate ? fmtDate(t.dueDate) : 'No due date');
    html += reviewSection('Follow-ups to schedule/check', followupsDue, (f) => f.title, (f) => f.nextFollowUpDate ? fmtDate(f.nextFollowUpDate) : '');
    html += `
      <div class="review-section">
        <div class="review-section-title">📅 Tasks to reschedule / carry forward</div>
        <textarea class="input input-textarea" id="reviewReschedule" rows="3" placeholder="Which tasks should move to tomorrow or another day?">${escapeHTML(state.reviewDraft.reschedule || '')}</textarea>
      </div>`;
  }

  html += `
    <div class="review-section review-note-area">
      <div class="review-section-title">📝 Notes</div>
      <textarea class="input input-textarea" id="reviewNotes" rows="4" placeholder="${type === 'morning' ? 'Anything to keep in mind today?' : 'How did today go? Anything to remember?'}">${escapeHTML(state.reviewDraft.notes || '')}</textarea>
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
        </div>`).join('')}${items.length > 8 ? `<div class="form-hint">+${items.length - 8} more</div>` : ''}</div>` : `<div class="review-empty">Nothing here.</div>`}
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
  await logActivity('system', record.id, 'review', `Saved ${type === 'morning' ? 'morning' : 'end of day'} review`, date);
  await loadAll();
  closeModal('reviewModal');
  showToast('Review disimpan.', 'success');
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
