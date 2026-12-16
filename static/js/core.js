// Core utilities and timer management

// Timer management (UI only - intervals are managed by backend via WebSocket)
const timers = {
  cpu: {interval: 5000, lastUpdate: 0, timer: null},
  ram: {interval: 5000, lastUpdate: 0, timer: null},
  disk: {interval: 15000, lastUpdate: 0, timer: null},
  github: {interval: 900000, lastUpdate: 0, timer: null},
  weather: {interval: 1800000, lastUpdate: 0, timer: null},
  ip: {interval: 7200000, lastUpdate: 0, timer: null},
  monitoring: {interval: 60000, lastUpdate: 0, timer: null},
  snmp: {interval: 60000, lastUpdate: 0, timer: null},
  speedplane: {interval: 300000, lastUpdate: 0, timer: null},
  dnsplane: {interval: 60000, lastUpdate: 0, timer: null},
  rss: {interval: 300000, lastUpdate: 0, timer: null},
  general: {interval: 30000, lastUpdate: 0, timer: null}
};

function updateTimer(moduleName) {
  const timer = timers[moduleName];
  if (!timer) return;
  const elapsed = Date.now() - timer.lastUpdate;
  const remaining = Math.max(0, timer.interval - elapsed);
  const timerEl = document.getElementById(moduleName + "Timer");
  if (timerEl) {
    const seconds = Math.ceil(remaining / 1000);
    const percent = (elapsed / timer.interval) * 100;
    const percentClamped = Math.min(100, Math.max(0, percent));

    if (remaining > 0) {
      timerEl.title = "Next refresh in " + seconds + "s (double-click to refresh now)";
      timerEl.classList.remove("paused");
      timerEl.style.setProperty("--progress-percent", percentClamped + "%");
    } else {
      timerEl.title = "Ready to refresh (double-click to refresh now)";
      timerEl.classList.add("paused");
      timerEl.style.setProperty("--progress-percent", "100%");
    }
  }
}

// Start timer UI update (called when module is manually refreshed)
// Note: Timer intervals and refresh scheduling are managed by backend
function startTimer(moduleName) {
  const timer = timers[moduleName];
  if (!timer) return;
  timer.lastUpdate = Date.now();
  updateTimer(moduleName);
  if (timer.timer) clearInterval(timer.timer);
  timer.timer = setInterval(() => updateTimer(moduleName), 1000);
}

// Generic module edit popup system
function showModuleEditDialog(config) {
  const {
    title,
    icon,
    fields,
    values = {},
    onSave,
    onDialogCreated,
    moduleType
  } = config;

  const dialog = document.createElement('div');
  dialog.className = DIALOG_CLASS.overlay;
  dialog.innerHTML = editDialogHTML({
    icon,
    titleHtml: title,
    bodyHtml: fields.map(field => generateFieldHTML(field, values[field.id])).join(''),
    saveId: 'module-save',
    saveHtml: '<i class="fas fa-check"></i> Save'
  });
  document.body.appendChild(dialog);

  function closeDialog() {
    dialog.remove();
  }

  dialog.querySelectorAll('.module-dialog-close').forEach(btn => {
    btn.addEventListener('click', closeDialog);
  });

  dialog.addEventListener('click', (e) => {
    if (e.target === dialog) closeDialog();
  });

  // Set up field-specific handlers
  fields.forEach(field => {
    if (field.onChange) {
      const element = dialog.querySelector(`#module-edit-${field.id}`);
      if (element) {
        const eventType = field.type === 'checkbox' ? 'change' : 'input';
        element.addEventListener(eventType, () => field.onChange(dialog, field, element));
      }
    }
  });

  dialog.querySelector('#module-save').addEventListener('click', () => {
    const formData = {};

    // Validate required fields
    let hasErrors = false;
    fields.forEach(field => {
      const element = dialog.querySelector(`#module-edit-${field.id}`);
      if (!element) return;

      let value;
      if (field.type === 'checkbox') {
        value = element.checked;
      } else {
        value = element.value.trim();
      }

      // Check required fields
      const errorClass = FIELD_ERROR_CLASS[field.type || 'text'];
      if (field.required && !value) {
        if (errorClass) element.classList.add(errorClass);
        hasErrors = true;
      } else if (errorClass) {
        element.classList.remove(errorClass);
      }

      formData[field.id] = value;
    });

    if (hasErrors) {
      return;
    }

    if (onSave) {
      onSave(formData);
    }
    closeDialog();
  });

  // Call onDialogCreated callback if provided
  if (onDialogCreated) {
    onDialogCreated(dialog);
  }
}

function generateFieldHTML(field, currentValue) {
  const {
    id,
    label,
    type = 'text',
    placeholder = '',
    required = false,
    options = [],
    narrow = false,
    min,
    max,
    step
  } = field;

  // Each input is a direct child of its row: monitoring.js hides a row through input.parentElement.
  const inputClass = narrow ? FIELD_INPUT_CLASS.narrow : (FIELD_INPUT_CLASS[type] || FIELD_INPUT_CLASS.text);
  let inputHTML = '';

  switch (type) {
    case 'select':
      inputHTML = `
        <select class="${inputClass}" id="module-edit-${id}">
          ${options.map(opt => `<option value="${opt.value}" ${opt.value == currentValue ? 'selected' : ''}>${opt.label}</option>`).join('')}
        </select>
      `;
      break;

    case 'checkbox':
      inputHTML = `
        <label class="${PREF_CLASS.toggleLabel}">
          <input type="checkbox" class="${inputClass}" id="module-edit-${id}" ${currentValue ? 'checked' : ''}>
          <span>${label}</span>
        </label>
      `;
      return `<div class="${PREF_CLASS.row}">${inputHTML}</div>`;

    case 'number':
      inputHTML = `<input type="number" class="${inputClass}" id="module-edit-${id}" placeholder="${placeholder}" value="${currentValue || ''}" ${min !== undefined ? `min="${min}"` : ''} ${max !== undefined ? `max="${max}"` : ''} ${step !== undefined ? `step="${step}"` : ''}>`;
      break;


    case 'datetime-local':
      inputHTML = `<input type="datetime-local" class="${inputClass}" id="module-edit-${id}" value="${currentValue || ''}">`;
      break;

    case 'color':
      inputHTML = `<input type="color" class="${inputClass}" id="module-edit-${id}" value="${currentValue || '#3b88c3'}">`;
      break;

    default: // text
      inputHTML = `<input type="text" class="${inputClass}" id="module-edit-${id}" placeholder="${placeholder}" value="${currentValue || ''}">`;
  }

  return `
    <div class="${PREF_CLASS.row}">
      ${type !== 'checkbox' ? `<label class="${PREF_CLASS.label}">${label}${required ? ' *' : ''}</label>` : ''}
      ${inputHTML}
    </div>
  `;
}

// Update timer status from WebSocket
function updateTimerStatus(timerStatus, timestamp) {
  if (!timerStatus) return;
  
  const now = timestamp ? timestamp * 1000 : Date.now();
  
  Object.keys(timerStatus).forEach(timerKey => {
    const status = timerStatus[timerKey];
    
    // Ensure timer exists
    if (!timers[timerKey]) {
      timers[timerKey] = {interval: 5000, lastUpdate: 0, timer: null};
    }
    
    const timer = timers[timerKey];
    
    // Update interval if it changed
    if (status.interval) {
      timer.interval = status.interval * 1000; // Convert to milliseconds
    }
    
    // Update lastUpdate based on elapsed time
    if (status.elapsed !== undefined && status.lastRefresh) {
      const lastRefreshMs = status.lastRefresh * 1000;
      timer.lastUpdate = now - (status.elapsed * 1000);
    }
    
    // Start the timer UI update interval if not already running
    if (!timer.timer) {
      timer.timer = setInterval(() => updateTimer(timerKey), 1000);
    }
    
    // Update the timer UI
    updateTimer(timerKey);
  });
}

// formatBytes and fmtUptime removed - backend always provides formatted values

function escapeHtml(text) {
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}

// Card markup shared by the modules. Class names are written out in full so that Tailwind finds
// them in the source (scripts/build-css.sh only generates CSS for class names it can see); never
// build one from parts.
const CARD_CLASS = {
  // Card shells built in JavaScript; layout.js reads span-4 and span-6.
  span4: 'card d-card app-card span-4 p-3.5',
  span6: 'card d-card app-card span-6 p-3.5',
  // A key/value row. Every row after the first has a line above it.
  row: 'flex justify-between gap-2.5 border-t border-line py-2 first-of-type:border-t-0 first-of-type:pt-0',
  // A row that starts a new group, with more space above its line.
  rowGroup: 'flex justify-between gap-2.5 border-t border-line pt-3 pb-2',
  key: 'text-muted',
  value: 'font-semibold',
  valueMono: 'font-mono font-semibold',
  // Buttons and links in a card heading
  headerIcons: 'header-icons ml-auto flex items-center gap-2 text-primary',
  iconButton: 'd-btn d-btn-ghost d-btn-xs d-btn-square text-primary',
  headerLink: 'flex items-center opacity-70 transition-opacity hover:opacity-100',
  // The service line at the top of Speedplane and DNSPlane: status, name, link and a value
  serviceHeader: 'flex justify-between gap-2.5 pb-2',
  serviceLink: 'ml-1.5 text-[0.9em] text-muted',
  // Two-column stat grid (Speedplane, DNSPlane): rows of key/value cells with lines between rows
  statGrid: 'mt-0.5 flex flex-col',
  statRow: 'grid grid-cols-2 gap-x-5 border-b border-line py-2.5 first:border-t',
  statRowWide: 'grid grid-cols-1 border-b border-line py-2.5 first:border-t',
  statCell: 'flex min-w-0 items-baseline justify-between gap-2.5',
  statKey: 'shrink-0 text-muted',
  statValue: 'min-w-0 text-right font-semibold'
};

// Small monospace values inside a stat grid, by status colour.
const STAT_MONO_CLASS = {
  normal: 'font-mono text-[0.92em]',
  success: 'font-mono text-[0.92em] text-status-success',
  error: 'font-mono text-[0.92em] text-status-error'
};
// A missing value
const STAT_EMPTY_HTML = '<span class="text-muted">—</span>';

// A line of small text in a card: an empty state, a hint or an error.
const CARD_NOTE_CLASS = {
  muted: 'text-xs text-muted',
  error: 'text-xs text-status-error'
};

// Text colours for a status. 'normal' keeps the inherited colour.
const STATUS_TEXT_CLASS = {
  normal: '',
  muted: 'text-muted',
  success: 'text-status-success',
  warning: 'text-status-warning',
  error: 'text-status-error'
};

// Status icons for the rows in Monitoring and SNMP and the headers of Speedplane and DNSPlane.
const STATUS_ICON_HTML = {
  idle: '<i class="fas fa-circle text-muted"></i>',
  checking: '<i class="fas fa-spinner fa-spin text-primary"></i>',
  up: '<i class="fas fa-check-circle text-status-success"></i>',
  slow: '<i class="fas fa-hourglass-half text-status-warning"></i>',
  down: '<i class="fas fa-times-circle text-status-error"></i>'
};

// Give an element one of the STATUS_TEXT_CLASS colours, removing the others.
function setStatusTextClass(el, tone) {
  if (!el) return;
  el.classList.remove('text-muted', 'text-status-success', 'text-status-warning', 'text-status-error');
  const cls = STATUS_TEXT_CLASS[tone] || '';
  if (cls) el.classList.add(cls);
}

// A key/value row. valueHtml is inserted as HTML; escape user data before passing it.
function cardRowHTML(label, valueHtml, { mono = false, group = false, id = '' } = {}) {
  const idAttr = id ? ` id="${id}"` : '';
  return `<div class="${group ? CARD_CLASS.rowGroup : CARD_CLASS.row}"><div class="${CARD_CLASS.key}">${label}</div><div class="${mono ? CARD_CLASS.valueMono : CARD_CLASS.value}"${idAttr}>${valueHtml}</div></div>`;
}

// A line of small text. html is inserted as HTML; escape user data before passing it.
function cardNoteHTML(html, tone = 'muted') {
  return `<div class="${CARD_NOTE_CLASS[tone] || CARD_NOTE_CLASS.muted}">${html}</div>`;
}

// A stat grid row with one or two cells from cardStatCellHTML.
function cardStatRowHTML(...cells) {
  return `<div class="${cells.length > 1 ? CARD_CLASS.statRow : CARD_CLASS.statRowWide}">${cells.join('')}</div>`;
}

// One key/value cell of a stat grid. valueHtml is inserted as HTML.
function cardStatCellHTML(label, valueHtml) {
  return `<div class="${CARD_CLASS.statCell}"><span class="${CARD_CLASS.statKey}">${label}</span><span class="${CARD_CLASS.statValue}">${valueHtml}</span></div>`;
}

// A monospace value for a stat grid. text is inserted as HTML.
function statMonoHTML(text, tone = 'normal') {
  return `<span class="${STAT_MONO_CLASS[tone] || STAT_MONO_CLASS.normal}">${text}</span>`;
}

// A small icon button for a card heading.
function cardIconButtonHTML(id, icon, title) {
  return `<button type="button" class="${CARD_CLASS.iconButton}" id="${id}" title="${title}"><i class="fas ${icon}"></i></button>`;
}

// A card heading: the <h3> that layout.js keeps as the card's first child. titleHtml is inserted as
// HTML. extraHtml goes before the timer and the drag handle; link, when given, adds an external link.
function cardHeaderHTML({ icon = '', titleHtml, link = null, timerId = '', extraHtml = '' }) {
  const iconHtml = icon ? `<i class="fas ${icon}"></i> ` : '';
  // The GitHub and RSS cards always showed the link, even with no URL saved (they pass String(mod.url)).
  const linkHtml = link !== null ? `<a class="${CARD_CLASS.headerLink}" href="${link}" target="_blank" rel="noreferrer"><i class="fas fa-external-link-alt"></i></a>` : '';
  const timerHtml = timerId ? `<div class="timer-circle" id="${timerId}" title="Double-click to refresh"></div>` : '';
  return `<h3 class="app-card-title">${iconHtml}${titleHtml}<div class="${CARD_CLASS.headerIcons}">${extraHtml}${linkHtml}${timerHtml}<i class="fas fa-grip-vertical drag-handle" title="Drag to reorder"></i></div></h3>`;
}

// Preferences and edit dialogs: the classes for preference rows, lists and controls, and the shared
// dialog shell (editDialogHTML). templates/index.html writes the same strings out by hand. Hook classes that JavaScript looks for (module-list,
// module-item, module-info, drag-handle…) are part of the strings; the item states (disabled,
// completed, dragging, drag-over) are classes set by the modules and styled here with variants.
const PREF_CLASS = {
  section: 'mb-6 last:mb-0',
  sectionTitle: 'mb-3 flex items-center justify-between gap-2 text-xs font-semibold tracking-[0.5px] text-muted uppercase',
  // A label and its control, with a line under every row but the last
  row: 'flex items-center justify-between gap-3 border-b border-line py-2.5 last:border-b-0',
  label: 'text-[13px] font-medium',
  hint: 'text-xs text-muted',
  empty: 'p-2.5 text-xs text-muted',
  input: 'd-input d-input-sm w-48 min-w-0',
  inputNarrow: 'd-input d-input-sm w-24 min-w-0',
  select: 'd-select d-select-sm w-auto min-w-0',
  selectXs: 'd-select d-select-xs w-auto min-w-0',
  toggle: 'd-toggle d-toggle-sm d-toggle-primary',
  toggleLabel: 'flex cursor-pointer items-center gap-2 text-[13px] font-medium',
  btn: 'd-btn d-btn-sm border-line bg-base-100 font-normal hover:border-primary hover:text-primary',
  iconBtn: 'd-btn d-btn-sm d-btn-square border-line bg-base-100 font-normal hover:border-primary hover:text-primary',
  primaryBtn: 'd-btn d-btn-sm d-btn-primary font-normal',
  // Lists of modules, links, events…
  list: 'module-list flex min-w-0 flex-col gap-2',
  item: 'module-item flex min-w-0 flex-wrap items-center gap-3 rounded-field border border-line bg-base-100 p-3 transition-colors hover:border-primary [&.completed]:opacity-60 [&.disabled]:opacity-50 [&.drag-over]:-mt-0.5 [&.drag-over]:border-t-2 [&.drag-over]:border-t-primary [&.dragging]:cursor-grabbing [&.dragging]:opacity-50',
  itemIcon: 'flex size-8 shrink-0 items-center justify-center rounded-field bg-primary/10 text-sm text-primary',
  itemHandle: 'drag-handle flex size-8 shrink-0 cursor-grab items-center justify-center rounded-field bg-primary/10 text-sm text-muted active:cursor-grabbing',
  itemInfo: 'module-info min-w-32 flex-1 basis-0 overflow-hidden',
  itemName: 'truncate text-[13px] font-semibold [.completed_&]:line-through',
  itemDesc: 'mt-0.5 truncate text-[11px] text-muted',
  itemControls: 'ml-auto flex shrink-0 flex-wrap items-center justify-end gap-2',
  // Buttons that pick one of a few layouts; the chosen one has the class active
  choiceGroup: 'flex gap-2',
  choice: 'd-btn d-btn-sm d-btn-square border-line bg-base-100 font-normal text-muted hover:border-primary hover:text-primary [&.active]:border-primary [&.active]:bg-primary [&.active]:text-primary-content'
};

// Inputs of the edit dialogs by field type
const FIELD_INPUT_CLASS = {
  text: 'd-input d-input-sm w-64 min-w-0',
  number: 'd-input d-input-sm w-32 min-w-0',
  narrow: 'd-input d-input-sm w-20 min-w-0',
  'datetime-local': 'd-input d-input-sm w-auto min-w-0',
  select: 'd-select d-select-sm w-auto min-w-0 max-w-64',
  color: 'h-8 w-14 cursor-pointer rounded-field border border-line bg-base-100 p-0.5',
  checkbox: 'd-toggle d-toggle-sm d-toggle-primary'
};
// Marks a required field left empty
const FIELD_ERROR_CLASS = {
  text: 'd-input-error',
  number: 'd-input-error',
  'datetime-local': 'd-input-error',
  select: 'd-select-error'
};

// The edit dialogs: a daisyUI modal above preferences (10000) and the popup (10001). It is created
// open and removed on close. modal-overlay, module-edit-overlay and active are hooks for isModalOpen
// and the Escape handler, which clicks the top dialog's module-dialog-close.
const DIALOG_CLASS = {
  overlay: 'modal-overlay module-edit-overlay active d-modal d-modal-open z-[10002] bg-black/70 backdrop-blur-[4px]',
  box: 'd-modal-box flex max-h-[80vh] w-[90vw] max-w-[500px] flex-col border border-line bg-base-200 p-0',
  header: 'flex items-center justify-between gap-3 border-b border-line px-5 py-4',
  title: 'flex items-center gap-2.5 text-base font-semibold',
  close: 'modal-close module-dialog-close d-btn d-btn-sm d-btn-circle d-btn-ghost text-muted',
  body: 'min-h-0 flex-1 overflow-y-auto p-5',
  footer: 'mt-5 flex justify-end gap-2.5'
};

// An edit dialog's box. closeClass is added to its close and Cancel buttons; saveHtml is the Save
// button's content. titleHtml and bodyHtml are inserted as HTML.
function editDialogHTML({ icon, titleHtml, bodyHtml, closeClass = '', saveId, saveHtml = 'Save' }) {
  const closeClasses = closeClass ? `${DIALOG_CLASS.close} ${closeClass}` : DIALOG_CLASS.close;
  const cancelClasses = closeClass ? `${PREF_CLASS.btn} module-dialog-close ${closeClass}` : `${PREF_CLASS.btn} module-dialog-close`;
  return `
    <div class="${DIALOG_CLASS.box}" role="dialog" aria-modal="true">
      <div class="${DIALOG_CLASS.header}">
        <h2 class="${DIALOG_CLASS.title}"><i class="${icon}"></i> ${titleHtml}</h2>
        <button type="button" class="${closeClasses}" aria-label="Close"><i class="fas fa-times"></i></button>
      </div>
      <div class="${DIALOG_CLASS.body}">
        <div>${bodyHtml}</div>
        <div class="${DIALOG_CLASS.footer}">
          <button type="button" class="${cancelClasses}">Cancel</button>
          <button type="button" class="${PREF_CLASS.primaryBtn}" id="${saveId}">${saveHtml}</button>
        </div>
      </div>
    </div>
  `;
}

// A list's empty state
function prefEmptyHTML(text) {
  return `<div class="${PREF_CLASS.empty}">${text}</div>`;
}

// The icon at the start of a list row
function prefIconHTML(icon) {
  return `<div class="${PREF_CLASS.itemIcon}"><i class="fas ${icon}"></i></div>`;
}

// The drag handle at the start of a list row
function prefHandleHTML(title = 'Drag to reorder') {
  return `<div class="${PREF_CLASS.itemHandle}" title="${title}"><i class="fas fa-grip-vertical"></i></div>`;
}

// A list row's name and description. Both are inserted as HTML.
function prefInfoHTML(nameHtml, descHtml = '') {
  return `<div class="${PREF_CLASS.itemInfo}"><div class="${PREF_CLASS.itemName}">${nameHtml}</div>${descHtml ? `<div class="${PREF_CLASS.itemDesc}">${descHtml}</div>` : ''}</div>`;
}

// A square icon button in a list row. hookClass is the class the module looks for; attrs is
// inserted as is, for data-index, title and disabled.
function prefButtonHTML(hookClass, icon, attrs = '') {
  return `<button class="${PREF_CLASS.iconBtn} ${hookClass}" ${attrs}><i class="fas ${icon}"></i></button>`;
}

function isModalOpen() {
  const modals = document.querySelectorAll('.modal-overlay');
  for (const modal of modals) {
    if (modal.classList.contains('active') ||
        (modal.style.display && modal.style.display !== 'none')) {
      return true;
    }
  }
  return false;
}

// Fetch with timeout wrapper
function fetchWithTimeout(url, options = {}, timeout = 5000) {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => {
    if (window.debugLog) window.debugLog('core', 'fetchWithTimeout: Aborting request to', url, 'after', timeout, 'ms');
    controller.abort();
  }, timeout);

  return fetch(url, {
    ...options,
    signal: controller.signal
  })
    .then((response) => {
      clearTimeout(timeoutId);
      if (window.debugLog) window.debugLog('core', 'fetchWithTimeout: Request succeeded to', url);
      return response;
    })
    .catch((error) => {
      clearTimeout(timeoutId);
      if (window.debugLog) window.debugLog('core', 'fetchWithTimeout: Request failed to', url, error.name, error.message);
      throw error;
    });
}

// Storage sync queue for failed backend syncs
const storageSyncQueue = [];
let storageSyncInProgress = false;

// Sync status tracking
let syncStatus = {
  state: 'idle', // 'idle', 'syncing', 'success', 'error', 'offline'
  lastSync: null,
  errorCount: 0,
  pendingCount: 0
};

// Update sync status indicator
function updateSyncStatusIndicator() {
  const statusEl = document.getElementById('syncStatus');
  if (!statusEl) return;

  const iconEl = statusEl.querySelector('.sync-icon');
  const textEl = statusEl.querySelector('.sync-text');

  if (!iconEl) return;

  // Hide text element, only show icon
  if (textEl) {
    textEl.style.display = 'none';
  }

  statusEl.style.display = 'inline-flex';

  let tooltip = '';
  let iconClass = '';

  switch (syncStatus.state) {
    case 'syncing':
      iconClass = 'sync-icon fas fa-sync fa-spin text-primary';
      tooltip = 'Syncing data to backend...';
      break;
    case 'success':
      iconClass = 'sync-icon fas fa-check-circle text-success';
      tooltip = 'Data synced to backend successfully';
      // Hide after 2 seconds
      setTimeout(() => {
        if (syncStatus.state === 'success') {
          syncStatus.state = 'idle';
          updateSyncStatusIndicator();
        }
      }, 2000);
      break;
    case 'error':
      iconClass = 'sync-icon fas fa-exclamation-circle text-error';
      tooltip = `Sync error (${syncStatus.errorCount} failed). Data is saved locally and will sync when connection is restored.`;
      break;
    case 'offline':
      iconClass = 'sync-icon fas fa-wifi text-warning';
      tooltip = 'Offline. Data is saved locally and will sync when connection is restored.';
      break;
    case 'idle':
    default:
      if (syncStatus.pendingCount > 0) {
        iconClass = 'sync-icon fas fa-clock text-muted';
        tooltip = `${syncStatus.pendingCount} sync operation(s) pending`;
      } else {
        // Show synced icon when idle (data is synced)
        iconClass = 'sync-icon fas fa-cloud-check text-muted';
        tooltip = 'Data synced to backend. All preferences and settings are backed up on the server.';
      }
      break;
  }

  iconEl.className = iconClass;
  statusEl.title = tooltip;
  
  // Only hide if idle with no pending operations (but we show the synced icon)
  if (syncStatus.state === 'idle' && syncStatus.pendingCount === 0) {
    // Keep it visible to show sync status
    statusEl.style.display = 'inline-flex';
  }
}

// Storage version metadata (tracks lastModified timestamp for each key)
function getStorageVersion(key) {
  try {
    const metaKey = key + '_meta';
    const meta = localStorage.getItem(metaKey);
    if (meta) {
      const parsed = JSON.parse(meta);
      return parsed.version || 0;
    }
  } catch (e) {
    if (window.debugError) window.debugError('core', 'Error getting storage version:', key, e);
  }
  return 0;
}

function setStorageVersion(key, version) {
  try {
    const metaKey = key + '_meta';
    const meta = {
      version: version,
      lastModified: Date.now()
    };
    localStorage.setItem(metaKey, JSON.stringify(meta));
  } catch (e) {
    if (window.debugError) window.debugError('core', 'Error setting storage version:', key, e);
  }
}

/** If local *_meta version is behind the server, bump local meta to match so the next save sync wins (avoids rejected writes then refresh restoring old layout/maxWidth). */
async function alignLocalStorageVersionWithBackendKey(key) {
  try {
    const res = await fetch('/api/storage/get?key=' + encodeURIComponent(key), { cache: 'no-store' });
    if (!res.ok) return;
    const data = await res.json();
    const backendVer = parseInt(data && data.version, 10);
    if (isNaN(backendVer) || backendVer < 0) return;
    const localVer = getStorageVersion(key);
    if (localVer < backendVer) {
      setStorageVersion(key, backendVer);
    }
  } catch (e) {
    if (window.debugError) window.debugError('core', 'alignLocalStorageVersionWithBackendKey', key, e);
  }
}

// Sync single key to backend (async, non-blocking)
function syncToBackend(key, value, version) {
  // Skip sync if backend sync is disabled
  const syncDisabled = window.loadFromStorage('backendSyncDisabled');
  if (syncDisabled === 'true' || syncDisabled === true) {
    return;
  }

  // Update status
  syncStatus.pendingCount++;
  if (syncStatus.state === 'idle') {
    syncStatus.state = 'syncing';
    updateSyncStatusIndicator();
  }

  const syncData = {
    key: key,
    value: value,
    version: version,
    timestamp: Date.now()
  };

  // Try to sync immediately
  fetch('/api/storage/sync', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(syncData)
  })
    .then(response => {
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }
      return response.json();
    })
    .then(data => {
      if (window.debugLog) window.debugLog('core', 'Synced to backend:', key, 'version:', version);
      // Update local version if backend returned a new version
      if (data.version && data.version > version) {
        setStorageVersion(key, data.version);
      }
      
      // Update status
      syncStatus.pendingCount = Math.max(0, syncStatus.pendingCount - 1);
      syncStatus.lastSync = Date.now();
      syncStatus.errorCount = 0;
      syncStatus.state = syncStatus.pendingCount > 0 ? 'syncing' : 'success';
      updateSyncStatusIndicator();
    })
    .catch(error => {
      if (window.debugError) window.debugError('core', 'Failed to sync to backend:', key, error);
      
      // Update status
      syncStatus.pendingCount = Math.max(0, syncStatus.pendingCount - 1);
      syncStatus.errorCount++;
      syncStatus.state = 'error';
      updateSyncStatusIndicator();
      
      // Queue for retry
      storageSyncQueue.push({ key, value, version, retries: 0 });
      // Try to process queue
      processStorageSyncQueue();
    });
}

// Process sync queue (retry failed syncs)
function processStorageSyncQueue() {
  if (storageSyncInProgress || storageSyncQueue.length === 0) {
    if (storageSyncQueue.length === 0 && syncStatus.pendingCount === 0) {
      syncStatus.state = syncStatus.errorCount > 0 ? 'error' : 'success';
      updateSyncStatusIndicator();
    }
    return;
  }

  storageSyncInProgress = true;
  syncStatus.state = 'syncing';
  updateSyncStatusIndicator();

  const item = storageSyncQueue.shift();

  // Max 3 retries
  if (item.retries >= 3) {
    if (window.debugError) window.debugError('core', 'Max retries reached for:', item.key);
    syncStatus.errorCount++;
    storageSyncInProgress = false;
    processStorageSyncQueue(); // Process next item
    return;
  }

  item.retries++;
  const syncData = {
    key: item.key,
    value: item.value,
    version: item.version,
    timestamp: Date.now()
  };

  fetch('/api/storage/sync', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(syncData)
  })
    .then(response => {
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }
      return response.json();
    })
    .then(data => {
      if (window.debugLog) window.debugLog('core', 'Retry sync succeeded:', item.key);
      syncStatus.errorCount = Math.max(0, syncStatus.errorCount - 1);
      syncStatus.lastSync = Date.now();
      storageSyncInProgress = false;
      processStorageSyncQueue(); // Process next item
    })
    .catch(error => {
      if (window.debugError) window.debugError('core', 'Retry sync failed:', item.key, error);
      syncStatus.errorCount++;
      // Re-queue with delay
      setTimeout(() => {
        storageSyncQueue.push(item);
        storageSyncInProgress = false;
        processStorageSyncQueue();
      }, 5000 * item.retries); // Exponential backoff
    });
}

// localStorage helpers with JSON support and backend sync
function saveToStorage(key, value) {
  try {
    // Save to localStorage first (immediate, local-first)
    // Always JSON stringify for consistency (handles objects, arrays, booleans, numbers, null)
    // Only store plain strings as-is to avoid double-stringifying
    if (typeof value === 'string') {
      localStorage.setItem(key, value);
    } else {
      // Object, array, boolean, number, null - JSON stringify
      localStorage.setItem(key, JSON.stringify(value));
    }

    // Update version (increment)
    const currentVersion = getStorageVersion(key);
    const newVersion = currentVersion + 1;
    setStorageVersion(key, newVersion);

    // Sync to backend (async, non-blocking)
    syncToBackend(key, value, newVersion);
  } catch (e) {
    if (window.debugError) window.debugError('core', 'Error saving to localStorage:', key, e);
  }
}

function loadFromStorage(key, defaultValue = null) {
  try {
    const value = localStorage.getItem(key);
    if (value === null) return defaultValue;
    // Try to parse as JSON, if fails return as string
    try {
      return JSON.parse(value);
    } catch {
      return value;
    }
  } catch (e) {
    if (window.debugError) window.debugError('core', 'Error loading from localStorage:', key, e);
    return defaultValue;
  }
}

// Check backend for newer version and update if needed
async function syncFromBackend(key) {
  try {
    const response = await fetch(`/api/storage/get?key=${encodeURIComponent(key)}`);
    if (!response.ok) {
      return false; // Backend doesn't have this key or error
    }

    const data = await response.json();
    if (!data || !data.value) {
      return false; // No data from backend
    }

    const localVersion = getStorageVersion(key);
    const backendVersion = data.version || 0;

    // If backend has newer version, update localStorage
    if (backendVersion > localVersion) {
      if (window.debugLog) window.debugLog('core', 'Updating from backend:', key, 'local:', localVersion, 'backend:', backendVersion);
      
      // Use saveToStorage to maintain version tracking, but don't sync back (avoid loop)
      // Temporarily disable sync for this update
      const wasDisabled = window.loadFromStorage('backendSyncDisabled');
      if (!wasDisabled) {
        window.saveToStorage('backendSyncDisabled', 'true');
      }
      
      // Save to localStorage using our wrapper (but sync is disabled)
      if (typeof data.value === 'string') {
        localStorage.setItem(key, data.value);
      } else {
        localStorage.setItem(key, JSON.stringify(data.value));
      }
      
      // Update version
      setStorageVersion(key, backendVersion);
      
      // Re-enable sync if it wasn't disabled
      if (!wasDisabled) {
        localStorage.removeItem('backendSyncDisabled');
      }
      
      return true; // Updated
    }

    return false; // No update needed
  } catch (e) {
    if (window.debugError) window.debugError('core', 'Error syncing from backend:', key, e);
    return false;
  }
}

// Sync all keys from backend on initialization
async function syncAllFromBackend() {
  try {
    syncStatus.state = 'syncing';
    updateSyncStatusIndicator();

    const response = await fetch('/api/storage/get-all');
    if (!response.ok) {
      syncStatus.state = 'offline';
      updateSyncStatusIndicator();
      return { updatedCount: 0, updatedKeys: [] };
    }

    const data = await response.json();
    if (!data || !data.items) {
      syncStatus.state = 'success';
      syncStatus.lastSync = Date.now();
      updateSyncStatusIndicator();
      return { updatedCount: 0, updatedKeys: [] };
    }

    let updatedCount = 0;
    const updatedKeys = [];
    for (const item of data.items) {
      const localVersion = getStorageVersion(item.key);
      const backendVersion = item.version || 0;

      if (backendVersion > localVersion) {
        if (window.debugLog) window.debugLog('core', 'Updating from backend:', item.key);
        
        // Temporarily disable sync to avoid sync loop
        const wasDisabled = window.loadFromStorage('backendSyncDisabled');
        if (!wasDisabled) {
          window.saveToStorage('backendSyncDisabled', 'true');
        }
        
        // Save to localStorage
        if (typeof item.value === 'string') {
          localStorage.setItem(item.key, item.value);
        } else {
          localStorage.setItem(item.key, JSON.stringify(item.value));
        }
        
        // Update version
        setStorageVersion(item.key, backendVersion);
        
        // Re-enable sync if it wasn't disabled
        if (!wasDisabled) {
          localStorage.removeItem('backendSyncDisabled');
        }
        
        updatedCount++;
        if (item.key) {
          updatedKeys.push(item.key);
        }
      }
    }

    if (updatedCount > 0 && window.debugLog) {
      window.debugLog('core', 'Synced', updatedCount, 'keys from backend');
    }

    syncStatus.state = 'success';
    syncStatus.lastSync = Date.now();
    syncStatus.errorCount = 0;
    updateSyncStatusIndicator();
    return { updatedCount, updatedKeys };
  } catch (e) {
    if (window.debugError) window.debugError('core', 'Error syncing all from backend:', e);
    syncStatus.state = 'offline';
    syncStatus.errorCount++;
    updateSyncStatusIndicator();
    return { updatedCount: 0, updatedKeys: [] };
  }
}

// Array manipulation helpers
function moveArrayItemUp(array, index) {
  if (index <= 0 || index >= array.length) return false;
  const temp = array[index];
  array[index] = array[index - 1];
  array[index - 1] = temp;
  return true;
}

function moveArrayItemDown(array, index) {
  if (index < 0 || index >= array.length - 1) return false;
  const temp = array[index];
  array[index] = array[index + 1];
  array[index + 1] = temp;
  return true;
}

function moveArrayItem(array, fromIndex, toIndex) {
  if (fromIndex === toIndex || fromIndex < 0 || fromIndex >= array.length || toIndex < 0 || toIndex >= array.length) {
    return false;
  }
  const item = array.splice(fromIndex, 1)[0];
  array.splice(toIndex, 0, item);
  return true;
}

// Drag and drop setup for module lists
// Uses a shared draggedIndex variable stored on the list element
// Optional dragHandle: only that element starts a drag (row stays non-draggable). Use inside
// draggable module cards with stopPropagation so layout card DnD is not triggered.
function setupDragAndDrop(item, index, array, onMove, onUpdate, dragHandle) {
  const list = item.closest('.module-list') || item.parentElement;
  if (!list._draggedIndex) {
    list._draggedIndex = null;
  }

  const dragSource = dragHandle || item;
  const isolateFromParent = !!dragHandle;
  if (dragHandle) {
    item.draggable = false;
    dragHandle.draggable = true;
  }

  dragSource.addEventListener('dragstart', (e) => {
    list._draggedIndex = index;
    item.classList.add('dragging');
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/html', item.innerHTML);
    if (isolateFromParent) e.stopPropagation();
  });

  dragSource.addEventListener('dragend', (e) => {
    item.classList.remove('dragging');
    if (list) {
      list.querySelectorAll('.module-item').forEach(i => {
        i.classList.remove('drag-over');
      });
    }
    list._draggedIndex = null;
    if (isolateFromParent) e.stopPropagation();
  });

  item.addEventListener('dragover', (e) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    if (isolateFromParent) e.stopPropagation();
    if (list._draggedIndex !== null && list._draggedIndex !== index) {
      item.classList.add('drag-over');
    }
  });

  item.addEventListener('dragleave', (e) => {
    item.classList.remove('drag-over');
    if (isolateFromParent) e.stopPropagation();
  });

  item.addEventListener('drop', (e) => {
    e.preventDefault();
    if (isolateFromParent) e.stopPropagation();
    item.classList.remove('drag-over');
    if (list._draggedIndex !== null && list._draggedIndex !== index) {
      if (onMove) {
        onMove(list._draggedIndex, index);
      } else if (moveArrayItem(array, list._draggedIndex, index)) {
        if (onUpdate) onUpdate();
      }
    }
  });
}

// Setup move up/down buttons for module items
function setupMoveButtons(item, index, arrayLength, upBtnClass, downBtnClass, onMoveUp, onMoveDown) {
  const canMoveUp = index > 0;
  const canMoveDown = index < arrayLength - 1;

  const upBtn = item.querySelector('.' + upBtnClass);
  const downBtn = item.querySelector('.' + downBtnClass);

  if (upBtn && canMoveUp) {
    upBtn.addEventListener('click', () => {
      if (onMoveUp) onMoveUp(index);
    });
  }

  if (downBtn && canMoveDown) {
    downBtn.addEventListener('click', () => {
      if (onMoveDown) onMoveDown(index);
    });
  }
}

// Generic module list item renderer
function createModuleListItem(config) {
  const {
    index,
    icon = 'fa-circle',
    title,
    description = '',
    canMoveUp = false,
    canMoveDown = false,
    moveUpBtnClass = 'move-up-btn',
    moveDownBtnClass = 'move-down-btn',
    editBtnClass = 'edit-btn',
    deleteBtnClass = 'delete-btn',
    customContent = '',
    draggable = true
  } = config;

  // The row itself is a div with PREF_CLASS.item.
  return `
    ${draggable ? prefHandleHTML() : ''}
    ${prefIconHTML(icon)}
    ${prefInfoHTML(title, description)}
    <div class="${PREF_CLASS.itemControls}">
      ${prefButtonHTML(moveUpBtnClass, 'fa-arrow-up', `data-index="${index}" ${!canMoveUp ? 'disabled' : ''} title="Move up"`)}
      ${prefButtonHTML(moveDownBtnClass, 'fa-arrow-down', `data-index="${index}" ${!canMoveDown ? 'disabled' : ''} title="Move down"`)}
      ${editBtnClass ? prefButtonHTML(editBtnClass, 'fa-edit', `data-index="${index}"`) : ''}
      ${deleteBtnClass ? prefButtonHTML(deleteBtnClass, 'fa-trash', `data-index="${index}"`) : ''}
      ${customContent}
    </div>
  `;
}

// Debug logging utility
function isDebugEnabled(module) {
  try {
    const debugPrefs = window.loadFromStorage('debugPrefs', {});
    return debugPrefs[module] === true;
  } catch (e) {
    return false;
  }
}

function debugLog(module, ...args) {
  if (isDebugEnabled(module)) {
    console.log(`[${module}]`, ...args);
  }
}

function debugError(module, ...args) {
  if (isDebugEnabled(module)) {
    console.error(`[${module}]`, ...args);
  }
}

// Sync debug preferences to IndexedDB for service worker access
function syncDebugPrefsToIndexedDB() {
  try {
    const debugPrefs = window.loadFromStorage('debugPrefs', {});
    const request = indexedDB.open('homepage-debug', 1);
    request.onupgradeneeded = (event) => {
      const db = event.target.result;
      if (!db.objectStoreNames.contains('prefs')) {
        db.createObjectStore('prefs');
      }
    };
    request.onsuccess = (event) => {
      const db = event.target.result;
      const transaction = db.transaction(['prefs'], 'readwrite');
      const store = transaction.objectStore('prefs');
      store.put(debugPrefs, 'debugPrefs');
    };
  } catch (e) {
    // Ignore errors
  }
}

// Initialize IndexedDB and sync on load
if (typeof indexedDB !== 'undefined') {
  syncDebugPrefsToIndexedDB();
  // Also sync when debug preferences change
  const originalSetItem = Storage.prototype.setItem;
  Storage.prototype.setItem = function(key, value) {
    originalSetItem.call(this, key, value);
    if (key === 'debugPrefs') {
      syncDebugPrefsToIndexedDB();
    }
  };
}

function initGlobalEscapeToClose() {
  if (window.__homepageGlobalEsc) return;
  window.__homepageGlobalEsc = true;
  document.addEventListener('keydown', function(e) {
    if (e.key !== 'Escape') return;
    const moduleOverlays = document.querySelectorAll('.module-edit-overlay.active');
    if (moduleOverlays.length) {
      e.preventDefault();
      e.stopPropagation();
      const top = moduleOverlays[moduleOverlays.length - 1];
      const closeBtn = top.querySelector('.module-dialog-close');
      if (closeBtn) closeBtn.click();
      return;
    }
    if (window.closePopupIfOpen && window.closePopupIfOpen()) {
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    const prefs = document.getElementById('prefsModal');
    if (prefs && prefs.classList.contains('active')) {
      const eventForm = document.getElementById('eventForm');
      if (eventForm && eventForm.style.display === 'block') {
        e.preventDefault();
        e.stopPropagation();
        if (window.hideEventForm) window.hideEventForm();
        return;
      }
      e.preventDefault();
      e.stopPropagation();
      if (window.closePreferencesModal) window.closePreferencesModal();
      return;
    }
    // Grid layout edit mode: Escape cancels a drag in progress, otherwise leaves edit mode
    const layout = window.layoutSystem;
    if (layout && layout.handleEscape && layout.handleEscape()) {
      e.preventDefault();
      e.stopPropagation();
    }
  }, true);
}

// Export to window
window.initGlobalEscapeToClose = initGlobalEscapeToClose;
window.timers = timers;
window.updateTimer = updateTimer;
window.startTimer = startTimer;
window.updateTimerStatus = updateTimerStatus;
// formatBytes and fmtUptime removed - backend always provides formatted values
window.escapeHtml = escapeHtml;
window.CARD_CLASS = CARD_CLASS;
window.CARD_NOTE_CLASS = CARD_NOTE_CLASS;
window.STATUS_TEXT_CLASS = STATUS_TEXT_CLASS;
window.STATUS_ICON_HTML = STATUS_ICON_HTML;
window.setStatusTextClass = setStatusTextClass;
window.cardRowHTML = cardRowHTML;
window.cardNoteHTML = cardNoteHTML;
window.STAT_EMPTY_HTML = STAT_EMPTY_HTML;
window.cardStatRowHTML = cardStatRowHTML;
window.cardStatCellHTML = cardStatCellHTML;
window.statMonoHTML = statMonoHTML;
window.cardIconButtonHTML = cardIconButtonHTML;
window.cardHeaderHTML = cardHeaderHTML;
window.PREF_CLASS = PREF_CLASS;
window.DIALOG_CLASS = DIALOG_CLASS;
window.FIELD_INPUT_CLASS = FIELD_INPUT_CLASS;
window.editDialogHTML = editDialogHTML;
window.prefEmptyHTML = prefEmptyHTML;
window.prefIconHTML = prefIconHTML;
window.prefHandleHTML = prefHandleHTML;
window.prefInfoHTML = prefInfoHTML;
window.prefButtonHTML = prefButtonHTML;
window.isModalOpen = isModalOpen;
window.fetchWithTimeout = fetchWithTimeout;
window.saveToStorage = saveToStorage;
window.loadFromStorage = loadFromStorage;
window.syncFromBackend = syncFromBackend;
window.syncAllFromBackend = syncAllFromBackend;
window.getStorageVersion = getStorageVersion;
window.setStorageVersion = setStorageVersion;
window.alignLocalStorageVersionWithBackendKey = alignLocalStorageVersionWithBackendKey;
window.updateSyncStatusIndicator = updateSyncStatusIndicator;
window.moveArrayItemUp = moveArrayItemUp;
window.moveArrayItemDown = moveArrayItemDown;
window.moveArrayItem = moveArrayItem;
window.setupDragAndDrop = setupDragAndDrop;
window.setupMoveButtons = setupMoveButtons;
window.createModuleListItem = createModuleListItem;
window.isDebugEnabled = isDebugEnabled;
window.debugLog = debugLog;
window.debugError = debugError;
window.syncDebugPrefsToIndexedDB = syncDebugPrefsToIndexedDB;
