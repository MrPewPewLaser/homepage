// Layout system. Flow: cards in list order, packed into 1–4 columns with per-module spans and
// height modes, reordered by HTML5 drag-and-drop. Grid: cards at saved places on a 12-column
// grid, moved and resized with the pointer in edit mode.

const LAYOUT_MIN_COLS = 1;
const LAYOUT_MAX_COLS = 4;
const LAYOUT_DEFAULT_COLS = 3;

let moduleConfig = {};
let grid = null;
let draggedElement = null;

let layoutConfig = {
  maxWidth: 80,
  columns: LAYOUT_DEFAULT_COLS,
  modules: []
};

let moduleHeightModes = {};
let moduleHeightObserver = null;
let moduleResizeObserver = null;
let moduleHeightDebounceTimer = null;

const MODULE_HEIGHT_MODE_AUTO = 'auto';
const MODULE_HEIGHT_MODE_ONE_X = 'oneX';
const MODULE_HEIGHT_MODE_DOUBLE = 'double';
const MODULE_HEIGHT_MODE_FIT = 'fit';
const UNIVERSAL_CARD_DEFAULT_HEIGHT = 230;

// Two layout modes. Flow packs cards into 1–4 columns in list order. Grid puts each card at a
// saved place on a 12-column grid of 20px rows (layout-grid.js does the placing).
const LAYOUT_MODE_FLOW = 'flow';
const LAYOUT_MODE_GRID = 'grid';
const LAYOUT_GAP_PX = 16;
const GRID_ROW_PX = 20;
const GRID_ROW_STEP = GRID_ROW_PX + LAYOUT_GAP_PX;
const GRID_DEFAULT_H = 7; // about UNIVERSAL_CARD_DEFAULT_HEIGHT
// Below this grid width, Grid mode shows one column in reading order
const GRID_NARROW_PX = 640;

// Set while a card is being moved or resized in Grid mode; renders wait until it ends
let gridInteraction = null;
let renderPendingAfterInteraction = false;

function getLayoutMode() {
  return layoutConfig && layoutConfig.mode === LAYOUT_MODE_GRID ? LAYOUT_MODE_GRID : LAYOUT_MODE_FLOW;
}

function isGridMode() {
  return getLayoutMode() === LAYOUT_MODE_GRID;
}

async function loadModuleMetadata() {
  try {
    const res = await fetch("/api/modules", { cache: "no-store" });
    if (res.ok) {
      const data = await res.json();
      if (data.modules && typeof data.modules === 'object') {
        const converted = {};
        Object.keys(data.modules).forEach(key => {
          const mod = data.modules[key];
          converted[key] = {
            name: mod.name || mod.Name,
            icon: mod.icon || mod.Icon,
            desc: mod.desc || mod.Desc,
            hasTimer: mod.hasTimer !== undefined ? mod.hasTimer : (mod.HasTimer !== undefined ? mod.HasTimer : false),
            timerKey: mod.timerKey || mod.TimerKey,
            defaultInterval: mod.defaultInterval || mod.DefaultInterval,
            enabled: mod.enabled !== undefined ? mod.enabled : (mod.Enabled !== undefined ? mod.Enabled : true)
          };
        });
        moduleConfig = converted;
        window.moduleConfig = moduleConfig;
        return true;
      }
    }
  } catch (e) {
    if (window.debugError) window.debugError('layout', 'Error loading module metadata from backend:', e);
  }
  moduleConfig = {};
  window.moduleConfig = moduleConfig;
  return false;
}

function clampInt(v, min, max, fallback) {
  const n = parseInt(v, 10);
  if (isNaN(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function getDefaultSpanForCard(card) {
  if (!card) return 1;
  if (card.classList.contains('span-6')) return 2;
  return 1;
}

function normalizeLayoutConfig() {
  let changed = false;
  if (!layoutConfig || typeof layoutConfig !== 'object') {
    layoutConfig = { maxWidth: 80, columns: LAYOUT_DEFAULT_COLS, modules: [] };
    return true;
  }

  const mw = clampInt(layoutConfig.maxWidth, 1, 100, 80);
  if (layoutConfig.maxWidth !== mw) changed = true;
  layoutConfig.maxWidth = mw;

  const cols = clampInt(layoutConfig.columns, LAYOUT_MIN_COLS, LAYOUT_MAX_COLS, LAYOUT_DEFAULT_COLS);
  if (layoutConfig.columns !== cols) changed = true;
  layoutConfig.columns = cols;

  if (!Array.isArray(layoutConfig.modules)) {
    layoutConfig.modules = [];
    changed = true;
  }

  const normalizedModules = [];
  const seen = new Set();
  layoutConfig.modules.forEach((entry) => {
    if (!entry || typeof entry !== 'object') return;
    const id = typeof entry.id === 'string' ? entry.id.trim() : '';
    if (!id || seen.has(id)) return;
    const span = clampInt(entry.span, 1, LAYOUT_MAX_COLS, 1);
    normalizedModules.push({ id, span });
    seen.add(id);
  });
  if (normalizedModules.length !== layoutConfig.modules.length) changed = true;
  layoutConfig.modules = normalizedModules;

  // mode and grid are only written once Grid mode has been used; missing means Flow
  if (layoutConfig.mode !== undefined && layoutConfig.mode !== LAYOUT_MODE_FLOW && layoutConfig.mode !== LAYOUT_MODE_GRID) {
    layoutConfig.mode = LAYOUT_MODE_FLOW;
    changed = true;
  }
  if (layoutConfig.grid !== undefined) {
    const saved = layoutConfig.grid;
    const normalizedGrid = {};
    if (saved && typeof saved === 'object' && !Array.isArray(saved)) {
      Object.keys(saved).forEach(id => {
        const item = window.layoutGrid.clampItem(saved[id]);
        if (id && item) normalizedGrid[id] = item;
      });
    }
    if (JSON.stringify(normalizedGrid) !== JSON.stringify(saved)) changed = true;
    layoutConfig.grid = normalizedGrid;
  }
  return changed;
}

function migrateLegacyRowsToModules(saved) {
  if (!saved || typeof saved !== 'object') return null;
  if (Array.isArray(saved.modules)) return saved;
  if (!Array.isArray(saved.rows)) return null;

  const modules = [];
  const seen = new Set();
  saved.rows.forEach(row => {
    if (!row || !Array.isArray(row.modules)) return;
    row.modules.forEach(slot => {
      if (Array.isArray(slot)) {
        slot.forEach(id => {
          if (typeof id === 'string' && id && !seen.has(id)) {
            modules.push({ id, span: 1 });
            seen.add(id);
          }
        });
      } else if (typeof slot === 'string' && slot && !seen.has(slot)) {
        modules.push({ id: slot, span: 1 });
        seen.add(slot);
      }
    });
  });

  return {
    maxWidth: saved.maxWidth,
    columns: LAYOUT_DEFAULT_COLS,
    modules
  };
}

function buildDefaultLayoutFromDom() {
  const cards = Array.from(document.querySelectorAll('#moduleGrid .card[data-module]'));
  const modules = [];
  const seen = new Set();
  cards.forEach(card => {
    const id = card.getAttribute('data-module');
    if (!id || seen.has(id)) return;
    modules.push({ id, span: getDefaultSpanForCard(card) });
    seen.add(id);
  });
  return {
    maxWidth: 80,
    columns: LAYOUT_DEFAULT_COLS,
    modules
  };
}

// False until loadLayoutConfig has read the saved layout. Until then layoutConfig is only the
// default above, and app.js already shows and hides cards (applyModuleVisibility, the monitoring
// and SNMP cards) before initLayout runs. A render or save in that window would store the default
// over the saved layout; initLayout renders right after loading instead.
let layoutLoaded = false;

// Also called by app.js and websocket.js (as a global) after a backend sync. A sync that arrives
// during a Grid drag is ignored: the drop saves a newer layout right after.
function loadLayoutConfig() {
  if (gridInteraction) return;
  layoutLoaded = true;
  try {
    const saved = window.loadFromStorage('layoutConfig');
    lastSavedLayoutJson = saved ? layoutJsonForCompare(saved) : null;
    if (saved) {
      layoutConfig = migrateLegacyRowsToModules(saved) || saved;
    } else {
      layoutConfig = buildDefaultLayoutFromDom();
    }
  } catch (e) {
    if (window.debugError) window.debugError('layout', 'Failed to load layout config:', e);
    layoutConfig = buildDefaultLayoutFromDom();
  }
  if (normalizeLayoutConfig()) {
    saveLayoutConfig();
  }
}

// The layout as last loaded or saved. renderLayout saves on every render, and a render follows
// every sync from another browser: without this check the browsers would send each other the
// same layout back and forth, each time with a new version.
// Compared with sorted keys: the backend returns the layout with its keys sorted.
let lastSavedLayoutJson = null;

function layoutJsonForCompare(value) {
  return JSON.stringify(value, (key, v) => {
    if (!v || typeof v !== 'object' || Array.isArray(v)) return v;
    const sorted = {};
    Object.keys(v).sort().forEach(k => { sorted[k] = v[k]; });
    return sorted;
  });
}

function saveLayoutConfig() {
  if (!layoutLoaded) return;
  const json = layoutJsonForCompare(layoutConfig);
  if (json === lastSavedLayoutJson) return;
  lastSavedLayoutJson = json;
  const snapshot = JSON.parse(JSON.stringify(layoutConfig));
  (async () => {
    try {
      if (window.alignLocalStorageVersionWithBackendKey) {
        await window.alignLocalStorageVersionWithBackendKey('layoutConfig');
      }
    } catch (e) {
      if (window.debugError) window.debugError('layout', 'Version align before layout save:', e);
    }
    try {
      window.saveToStorage('layoutConfig', snapshot);
    } catch (e) {
      if (window.debugError) window.debugError('layout', 'Failed to save layout config:', e);
    }
  })();
}

function loadModuleHeightModes() {
  try {
    const saved = window.loadFromStorage('moduleHeightModes');
    if (saved && typeof saved === 'object') {
      moduleHeightModes = saved;
    }
  } catch (e) {
    moduleHeightModes = {};
  }
}

function saveModuleHeightModes() {
  try {
    window.saveToStorage('moduleHeightModes', moduleHeightModes);
  } catch (e) {}
}

function getModuleHeightMode(moduleId) {
  const mode = moduleHeightModes[moduleId];
  if (
    mode === MODULE_HEIGHT_MODE_ONE_X ||
    mode === MODULE_HEIGHT_MODE_DOUBLE ||
    mode === MODULE_HEIGHT_MODE_AUTO ||
    mode === MODULE_HEIGHT_MODE_FIT
  ) {
    return mode;
  }
  // Backward compatibility with older stored value.
  if (mode === 'default') return MODULE_HEIGHT_MODE_ONE_X;
  return MODULE_HEIGHT_MODE_AUTO;
}

function setModuleHeightMode(moduleId, mode) {
  if (!moduleId) return;
  let normalized = mode;
  if (normalized === 'default') normalized = MODULE_HEIGHT_MODE_ONE_X;
  const nextMode = (
    normalized === MODULE_HEIGHT_MODE_ONE_X ||
    normalized === MODULE_HEIGHT_MODE_DOUBLE ||
    normalized === MODULE_HEIGHT_MODE_AUTO ||
    normalized === MODULE_HEIGHT_MODE_FIT
  ) ? normalized : MODULE_HEIGHT_MODE_AUTO;
  moduleHeightModes[moduleId] = nextMode;
  saveModuleHeightModes();
}

function ensureCardBodyWrapper(card) {
  if (!card) return null;
  let body = card.querySelector(':scope > .card-body-scroll');
  if (body) return body;
  const children = Array.from(card.children);
  const header = children.find(el => el.tagName === 'H3');
  body = document.createElement('div');
  body.className = 'card-body-scroll';
  children.forEach(child => {
    if (child !== header) {
      body.appendChild(child);
    }
  });
  card.appendChild(body);
  return body;
}

function getCardNaturalHeight(card, body) {
  if (!card || !body) return 0;
  const prevCardHeight = card.style.height;
  const prevCardMinHeight = card.style.minHeight;
  const prevCardMaxHeight = card.style.maxHeight;
  const prevBodyOverflowY = body.style.overflowY;
  const prevBodyOverflowX = body.style.overflowX;
  const prevBodyHeight = body.style.height;
  const prevBodyMaxHeight = body.style.maxHeight;
  const prevBodyFlex = body.style.flex;

  // Measure unconstrained "natural" height. layout-measuring turns off CSS that makes content fill
  // a Grid card's fixed height (the month calendar), so the content shows at its own size.
  card.classList.add('layout-measuring');
  card.style.height = 'auto';
  card.style.minHeight = '0px';
  card.style.maxHeight = 'none';
  body.style.overflowY = 'visible';
  body.style.overflowX = 'visible';
  body.style.height = 'auto';
  body.style.maxHeight = 'none';
  body.style.flex = '0 0 auto';

  // Force layout and then read full content height.
  const natural = Math.ceil(card.scrollHeight);

  // Restore styles before normal sizing pass continues.
  card.style.height = prevCardHeight;
  card.style.minHeight = prevCardMinHeight;
  card.style.maxHeight = prevCardMaxHeight;
  body.style.overflowY = prevBodyOverflowY;
  body.style.overflowX = prevBodyOverflowX;
  body.style.height = prevBodyHeight;
  body.style.maxHeight = prevBodyMaxHeight;
  body.style.flex = prevBodyFlex;
  card.classList.remove('layout-measuring');

  return natural;
}

function getCardDefaultHeight(card, moduleId, naturalHeight) {
  return UNIVERSAL_CARD_DEFAULT_HEIGHT;
}

function applyModuleHeightForCard(card) {
  if (!card) return;
  const moduleId = card.getAttribute('data-module');
  if (!moduleId) return;
  const body = ensureCardBodyWrapper(card);
  if (!body) return;
  const naturalHeight = getCardNaturalHeight(card, body);
  const defaultHeight = getCardDefaultHeight(card, moduleId, naturalHeight);
  const maxHeight = defaultHeight * 2;
  const mode = getModuleHeightMode(moduleId);

  if (mode === MODULE_HEIGHT_MODE_FIT) {
    // True content-fit mode: do not set a measured fixed height.
    card.style.height = 'auto';
    card.style.minHeight = '0px';
    card.style.maxHeight = 'none';
    body.style.flex = '0 0 auto';
    body.style.overflowY = 'visible';
    body.style.overflowX = 'visible';
  } else {
    let targetHeight = naturalHeight;
    if (mode === MODULE_HEIGHT_MODE_ONE_X) {
      targetHeight = defaultHeight;
    } else if (mode === MODULE_HEIGHT_MODE_DOUBLE) {
      targetHeight = maxHeight;
    } else {
      targetHeight = Math.min(Math.max(naturalHeight, defaultHeight), maxHeight);
    }
    card.style.height = targetHeight + 'px';
    card.style.minHeight = defaultHeight + 'px';
    card.style.maxHeight = maxHeight + 'px';
    body.style.flex = '';
    // Todo keeps its own internal scroll container (#nextTodosList).
    if (moduleId === 'todo') {
      body.style.overflowY = 'hidden';
    } else {
      body.style.overflowY = naturalHeight > targetHeight ? 'auto' : 'hidden';
    }
    body.style.overflowX = 'hidden';
  }
}

function applyModuleHeights() {
  // In Grid mode a card's size comes from its grid cells
  if (isGridMode()) return;
  const cards = document.querySelectorAll('.card[data-module]');
  cards.forEach(card => applyModuleHeightForCard(card));
  applyPackedLayout();
}

function debouncedApplyModuleHeights() {
  if (moduleHeightDebounceTimer) {
    clearTimeout(moduleHeightDebounceTimer);
  }
  moduleHeightDebounceTimer = setTimeout(() => {
    applyModuleHeights();
  }, 120);
}

function applyPackedLayout() {
  if (!grid) {
    grid = document.getElementById('moduleGrid');
  }
  if (!grid || isGridMode()) return;
  const slots = Array.from(grid.querySelectorAll(':scope > .layout-slot'));
  const cols = clampInt(layoutConfig.columns, LAYOUT_MIN_COLS, LAYOUT_MAX_COLS, LAYOUT_DEFAULT_COLS);
  const gap = LAYOUT_GAP_PX;
  const gridWidth = grid.clientWidth;
  if (!gridWidth || slots.length === 0) return;

  const colWidth = (gridWidth - (cols - 1) * gap) / cols;
  const colHeights = Array(cols).fill(0);

  slots.forEach(slot => {
    const card = slot.querySelector(':scope > .card[data-module]');
    if (!card) return;
    const span = Math.min(cols, Math.max(1, clampInt(slot.dataset.span, 1, LAYOUT_MAX_COLS, 1)));

    let bestCol = 0;
    let bestY = Number.POSITIVE_INFINITY;
    for (let start = 0; start <= cols - span; start++) {
      const y = Math.max(...colHeights.slice(start, start + span));
      if (y < bestY) {
        bestY = y;
        bestCol = start;
      }
    }

    const x = bestCol * (colWidth + gap);
    const width = colWidth * span + gap * (span - 1);
    const height = Math.ceil(card.getBoundingClientRect().height);

    slot.style.position = 'absolute';
    slot.style.left = x + 'px';
    slot.style.top = bestY + 'px';
    slot.style.width = width + 'px';
    slot.style.height = height + 'px';

    const nextY = bestY + height + gap;
    for (let c = bestCol; c < bestCol + span; c++) {
      colHeights[c] = nextY;
    }
  });

  const tallest = Math.max(...colHeights, 0);
  grid.style.height = Math.max(0, tallest - gap) + 'px';
}

function setupModuleHeightObserver() {
  if (moduleHeightObserver) {
    moduleHeightObserver.disconnect();
  }
  if (moduleResizeObserver) {
    moduleResizeObserver.disconnect();
  }
  // Grid mode doesn't measure cards, so it needs no observers
  if (isGridMode()) return;
  moduleHeightObserver = new MutationObserver(() => {
    debouncedApplyModuleHeights();
  });
  const gridEl = document.getElementById('moduleGrid');
  if (gridEl) {
    moduleHeightObserver.observe(gridEl, {
      childList: true,
      subtree: true,
      characterData: true,
      attributes: true,
      attributeFilter: ['style', 'class']
    });
  }

  if (typeof ResizeObserver !== 'undefined') {
    moduleResizeObserver = new ResizeObserver(() => {
      debouncedApplyModuleHeights();
    });
    const cards = document.querySelectorAll('.card[data-module]');
    cards.forEach(card => {
      moduleResizeObserver.observe(card);
      const body = card.querySelector(':scope > .card-body-scroll');
      if (body) moduleResizeObserver.observe(body);
    });
  }
}

// The height mode and span selects in a module's preferences row; their first classes are hooks
const MODULE_LAYOUT_CONTROL_CLASS = {
  wrap: 'layout-flow-only inline-flex items-center gap-1.5',
  height: 'module-height-mode-select d-select d-select-xs w-auto min-w-0',
  span: 'module-span-select d-select d-select-xs w-auto min-w-0'
};

function getModuleHeightModeSelectHtml(moduleId) {
  const mode = getModuleHeightMode(moduleId);
  const span = getModuleSpan(moduleId);
  return `
    <div class="${MODULE_LAYOUT_CONTROL_CLASS.wrap}">
      <select class="${MODULE_LAYOUT_CONTROL_CLASS.height}" data-module="${moduleId}" title="Card height mode">
        <option value="${MODULE_HEIGHT_MODE_AUTO}" ${mode === MODULE_HEIGHT_MODE_AUTO ? 'selected' : ''}>Auto</option>
        <option value="${MODULE_HEIGHT_MODE_ONE_X}" ${mode === MODULE_HEIGHT_MODE_ONE_X ? 'selected' : ''}>1x</option>
        <option value="${MODULE_HEIGHT_MODE_DOUBLE}" ${mode === MODULE_HEIGHT_MODE_DOUBLE ? 'selected' : ''}>2x</option>
        <option value="${MODULE_HEIGHT_MODE_FIT}" ${mode === MODULE_HEIGHT_MODE_FIT ? 'selected' : ''}>Fit</option>
      </select>
      <select class="${MODULE_LAYOUT_CONTROL_CLASS.span}" data-module="${moduleId}" title="Card span">
        <option value="1" ${span === 1 ? 'selected' : ''}>Span 1</option>
        <option value="2" ${span === 2 ? 'selected' : ''}>Span 2</option>
        <option value="3" ${span === 3 ? 'selected' : ''}>Span 3</option>
        <option value="4" ${span === 4 ? 'selected' : ''}>Span 4</option>
      </select>
    </div>
  `;
}

/** Remove a module id from the Flow order and its Grid place. Returns true if layout changed. */
function removeModuleFromLayout(moduleId) {
  if (!moduleId || !Array.isArray(layoutConfig.modules)) return false;
  const before = layoutConfig.modules.length;
  layoutConfig.modules = layoutConfig.modules.filter(entry => entry && entry.id !== moduleId);
  let changed = before !== layoutConfig.modules.length;
  if (layoutConfig.grid && layoutConfig.grid[moduleId]) {
    delete layoutConfig.grid[moduleId];
    changed = true;
  }
  return changed;
}

// Helper function to check if a module is enabled
function isModuleEnabled(moduleId) {
  if (!moduleId) return false;
  if (window.moduleConfig && window.moduleConfig[moduleId]) {
    return window.moduleConfig[moduleId].enabled !== false;
  }
  return true; // Default to enabled if not in config
}

// Clean up layout config: remove disabled/non-visible modules from the Flow order. Their Grid
// places are kept, so a card that comes back returns to its old place if it's still free.
function cleanupLayoutConfig() {
  if (!Array.isArray(layoutConfig.modules)) return false;
  let changed = false;
  const removeFromFlowOrder = (moduleId) => {
    const before = layoutConfig.modules.length;
    layoutConfig.modules = layoutConfig.modules.filter(entry => entry && entry.id !== moduleId);
    if (before !== layoutConfig.modules.length) changed = true;
  };
  if (typeof window.shouldSnmpOccupyLayout === 'function' && !window.shouldSnmpOccupyLayout()) {
    removeFromFlowOrder('snmp');
  }
  if (typeof window.shouldMonitoringOccupyLayout === 'function' && !window.shouldMonitoringOccupyLayout()) {
    removeFromFlowOrder('monitoring');
  }
  const before = layoutConfig.modules.length;
  layoutConfig.modules = layoutConfig.modules.filter(entry => {
    return entry && entry.id && isModuleEnabled(entry.id);
  });
  if (before !== layoutConfig.modules.length) changed = true;
  return changed;
}

function renderLayout() {
  // Before the saved layout is loaded there is nothing to render: see layoutLoaded
  if (!layoutLoaded) return;
  const gridEl = document.getElementById('moduleGrid');
  if (!gridEl) return;
  grid = gridEl;

  // Rebuilding the slots mid-drag would drop the card being moved
  if (gridInteraction) {
    renderPendingAfterInteraction = true;
    return;
  }

  // Saved once at the end: cleanup drops hidden modules that are added back below, and saving
  // that in-between state would send a change to other browsers on every render
  normalizeLayoutConfig();
  const entriesBeforeCleanup = layoutConfig.modules.slice();
  cleanupLayoutConfig();

  const allCards = Array.from(document.querySelectorAll('.card[data-module]'));
  const cardsMap = new Map();
  allCards.forEach(card => {
    const id = card.getAttribute('data-module');
    if (!id || cardsMap.has(id)) return;
    const enabled = window.moduleConfig && window.moduleConfig[id] ? window.moduleConfig[id].enabled !== false : true;
    if (enabled) cardsMap.set(id, card);
  });

  // Ensure layout includes all currently enabled cards. Cards that cleanup just took out (the
  // hidden SNMP and monitoring cards) go back at the end in their saved order and span, not in
  // page order: Grid mode orders the page differently, and every browser must get the same list.
  const present = new Set(layoutConfig.modules.map(m => m.id));
  const missing = [];
  cardsMap.forEach((card, id) => {
    if (!present.has(id)) missing.push(id);
  });
  const savedIndex = id => entriesBeforeCleanup.findIndex(e => e.id === id);
  missing
    .map((id, domIndex) => ({ id, domIndex, saved: savedIndex(id) }))
    .sort((a, b) => {
      if (a.saved !== -1 && b.saved !== -1) return a.saved - b.saved;
      if (a.saved !== -1) return -1;
      if (b.saved !== -1) return 1;
      return a.domIndex - b.domIndex;
    })
    .forEach(({ id, saved }) => {
      const span = saved !== -1 ? entriesBeforeCleanup[saved].span : getDefaultSpanForCard(cardsMap.get(id));
      layoutConfig.modules.push({ id, span });
    });

  grid.innerHTML = '';
  grid.className = 'layout-grid';

  layoutConfig.modules.forEach(entry => {
    if (!entry || !entry.id) return;
    const card = cardsMap.get(entry.id);
    if (!card) return;
    const span = Math.min(layoutConfig.columns, Math.max(1, clampInt(entry.span, 1, LAYOUT_MAX_COLS, 1)));
    const slot = document.createElement('div');
    slot.className = 'layout-slot';
    slot.dataset.module = entry.id;
    slot.dataset.span = String(span);
    slot.innerHTML = `
      <div class="insert-drop-zone insert-before" data-target="${entry.id}" data-where="before"></div>
      <div class="insert-drop-zone insert-after" data-target="${entry.id}" data-where="after"></div>
    `;
    card.style.height = 'auto';
    slot.appendChild(card);
    grid.appendChild(slot);
    cardsMap.delete(entry.id);
  });

  // Fallback append for anything that still exists.
  cardsMap.forEach((card, id) => {
    const slot = document.createElement('div');
    slot.className = 'layout-slot';
    slot.dataset.module = id;
    slot.dataset.span = '1';
    slot.innerHTML = `
      <div class="insert-drop-zone insert-before" data-target="${id}" data-where="before"></div>
      <div class="insert-drop-zone insert-after" data-target="${id}" data-where="after"></div>
    `;
    grid.appendChild(slot);
    slot.appendChild(card);
    if (!layoutConfig.modules.some(m => m.id === id)) {
      layoutConfig.modules.push({ id, span: 1 });
    }
  });

  const mainContainer = document.getElementById('mainContainer');
  if (mainContainer) mainContainer.style.maxWidth = layoutConfig.maxWidth + '%';

  // Flow-only controls (columns, spans, height modes) are hidden through this attribute
  const mode = getLayoutMode();
  document.documentElement.dataset.layoutMode = mode;
  syncLayoutModeControls();
  grid.querySelectorAll(':scope > .layout-slot > .card[data-module]').forEach(card => {
    card.draggable = mode === LAYOUT_MODE_FLOW;
  });

  saveLayoutConfig();
  initDragAndDrop();
  if (mode === LAYOUT_MODE_GRID) {
    setupModuleHeightObserver(); // disconnects the Flow observers
    applyGridLayout();
    return;
  }
  // Edit mode is Grid only; this also covers a switch to Flow synced from another browser
  if (layoutEditing) setLayoutEditMode(false);
  setLayoutNarrow(false);
  requestAnimationFrame(() => {
    applyModuleHeights();
    setTimeout(() => applyModuleHeights(), 200);
    setupModuleHeightObserver();
  });
}

// Undo the inline sizes Flow's height modes put on a card and its body
function clearFlowCardSizing(card) {
  const body = ensureCardBodyWrapper(card);
  card.style.height = '';
  card.style.minHeight = '';
  card.style.maxHeight = '';
  if (!body) return;
  body.style.height = '';
  body.style.maxHeight = '';
  body.style.flex = '';
  body.style.overflowY = '';
  body.style.overflowX = '';
}

function getGridSlot(moduleId) {
  return grid ? grid.querySelector(`:scope > .layout-slot[data-module="${moduleId}"]`) : null;
}

// The default Grid width of a card that has no saved place yet: half the grid for wide cards
function getDefaultGridWidth(moduleId) {
  const slot = getGridSlot(moduleId);
  const card = slot && slot.querySelector(':scope > .card[data-module]');
  return getDefaultSpanForCard(card) === 2 ? 6 : 4;
}

// Places for the cards shown now. A card keeps its saved place if no card placed before it
// (top to bottom) is there; otherwise, or if it has no place yet, it goes to the first free
// spot. Changed places are saved. Places of cards not shown are kept.
function placeGridItems(shownIds) {
  const lg = window.layoutGrid;
  if (!layoutConfig.grid || typeof layoutConfig.grid !== 'object') layoutConfig.grid = {};
  const saved = layoutConfig.grid;
  const placed = {};
  let changed = false;

  const withPlace = {};
  shownIds.forEach(id => { if (saved[id]) withPlace[id] = saved[id]; });
  lg.readingOrder(withPlace).forEach(id => {
    const item = saved[id];
    const taken = Object.keys(placed).some(other => lg.collides(item, placed[other]));
    if (taken) {
      saved[id] = lg.firstFreeSpot(placed, item.w, item.h);
      changed = true;
    }
    placed[id] = { ...saved[id] };
  });
  shownIds.filter(id => !saved[id]).forEach(id => {
    saved[id] = lg.firstFreeSpot(placed, getDefaultGridWidth(id), GRID_DEFAULT_H);
    placed[id] = { ...saved[id] };
    changed = true;
  });

  if (changed) saveLayoutConfig();
  return placed;
}

// Below GRID_NARROW_PX Grid mode shows one column; the attribute also hides Edit layout
function setLayoutNarrow(narrow) {
  if (grid) grid.classList.toggle('layout-grid-narrow', narrow);
  document.documentElement.toggleAttribute('data-layout-narrow', narrow);
}

function updateGridNarrow() {
  if (!grid) return;
  const width = grid.clientWidth;
  const narrow = width > 0 && width < GRID_NARROW_PX;
  setLayoutNarrow(narrow);
  // There is no editing in the one-column view
  if (narrow && layoutEditing) setLayoutEditMode(false);
}

// The positions of the slots; `items` overrides the saved places (used while dragging)
function positionGridSlots(items) {
  if (!grid) return;
  grid.querySelectorAll(':scope > .layout-slot').forEach(slot => {
    const item = items[slot.dataset.module];
    slot.style.gridColumn = item ? `${item.x + 1} / span ${item.w}` : '';
    slot.style.gridRow = item ? `${item.y + 1} / span ${item.h}` : '';
  });
}

// Grid mode: each slot is placed in CSS grid cells, and the card fills its slot
function applyGridLayout() {
  if (!grid) return;
  grid.classList.add('layout-grid-mode');
  grid.style.height = '';

  const slots = Array.from(grid.querySelectorAll(':scope > .layout-slot'));
  const shownIds = [];
  slots.forEach(slot => {
    slot.style.position = '';
    slot.style.left = '';
    slot.style.top = '';
    slot.style.width = '';
    slot.style.height = '';
    const card = slot.querySelector(':scope > .card[data-module]');
    if (!card) return;
    clearFlowCardSizing(card);
    const shown = card.style.display !== 'none';
    slot.style.display = shown ? '' : 'none';
    if (shown) shownIds.push(slot.dataset.module);
  });

  const items = placeGridItems(shownIds);
  // Keep the page order the same as the reading order, for the narrow view and screen readers
  window.layoutGrid.readingOrder(items).forEach(id => {
    const slot = getGridSlot(id);
    if (slot) grid.appendChild(slot);
  });
  positionGridSlots(items);
  ensureResizeHandles();
  grid.classList.toggle('layout-editing', layoutEditing);
  updateGridNarrow();
}

// Grid places that copy the Flow layout on screen. Flow must be rendered and measured.
function seedGridFromFlow() {
  if (!grid) return {};
  const slots = Array.from(grid.querySelectorAll(':scope > .layout-slot'))
    .filter(slot => {
      const card = slot.querySelector(':scope > .card[data-module]');
      return card && card.style.display !== 'none' && slot.offsetHeight > 1;
    })
    .map(slot => ({
      id: slot.dataset.module,
      left: slot.offsetLeft,
      top: slot.offsetTop,
      width: slot.offsetWidth,
      height: slot.offsetHeight
    }));
  return window.layoutGrid.seedFromFlow(slots, {
    gridWidth: grid.clientWidth,
    flowCols: clampInt(layoutConfig.columns, LAYOUT_MIN_COLS, LAYOUT_MAX_COLS, LAYOUT_DEFAULT_COLS),
    gap: LAYOUT_GAP_PX,
    rowStep: GRID_ROW_STEP
  });
}

function hasGridPlaces() {
  return !!(layoutConfig.grid && Object.keys(layoutConfig.grid).length);
}

// Switches between Flow and Grid. The first switch to Grid copies the Flow layout, so no card
// moves; after that each mode keeps its own arrangement.
function setLayoutMode(mode) {
  const next = mode === LAYOUT_MODE_GRID ? LAYOUT_MODE_GRID : LAYOUT_MODE_FLOW;
  if (getLayoutMode() === next) return;
  if (next === LAYOUT_MODE_GRID && !hasGridPlaces()) {
    applyModuleHeights();
    layoutConfig.grid = seedGridFromFlow();
  }
  layoutConfig.mode = next;
  saveLayoutConfig();
  renderLayout();
}

// Copies the Flow layout into Grid again, replacing the Grid places. From Grid mode, Flow is
// rendered first and measured once its heights have settled (renderLayout applies them again
// after 200ms), then Grid is shown again.
function resetGrid() {
  if (!isGridMode()) {
    applyModuleHeights();
    layoutConfig.grid = seedGridFromFlow();
    saveLayoutConfig();
    return;
  }
  layoutConfig.mode = LAYOUT_MODE_FLOW;
  renderLayout();
  requestAnimationFrame(() => setTimeout(() => {
    if (getLayoutMode() !== LAYOUT_MODE_FLOW) return; // the mode was changed meanwhile
    applyModuleHeights();
    layoutConfig.grid = seedGridFromFlow();
    layoutConfig.mode = LAYOUT_MODE_GRID;
    saveLayoutConfig();
    renderLayout();
  }, 250));
}

// Copies of the Grid places of the cards shown now
function shownGridItems() {
  const out = {};
  if (!grid || !layoutConfig.grid) return out;
  grid.querySelectorAll(':scope > .layout-slot').forEach(slot => {
    const id = slot.dataset.module;
    const item = layoutConfig.grid[id];
    if (slot.style.display !== 'none' && item) out[id] = { ...item };
  });
  return out;
}

// Pulls the shown cards up to close the gaps above them
function tidyUpGrid() {
  if (!isGridMode() || !layoutConfig.grid || gridInteraction) return;
  Object.assign(layoutConfig.grid, window.layoutGrid.tidyUp(shownGridItems()));
  saveLayoutConfig();
  applyGridLayout();
}

// ---- Grid edit mode: cards are moved and resized with the pointer (mouse, touch or pen) ----
// While editing, the cards' contents don't take clicks (CSS), so a card can be grabbed anywhere.
// A move or resize changes only a working copy; the drop saves it once.

let layoutEditing = false;
// The last press on a resize handle that didn't move it, for the double press that fits the height
let lastHandlePress = null;

function setLayoutEditMode(on) {
  const narrow = !!(grid && grid.classList.contains('layout-grid-narrow'));
  const next = !!on && isGridMode() && !narrow;
  if (!next && gridInteraction) cancelGridInteraction();
  layoutEditing = next;
  document.documentElement.toggleAttribute('data-layout-editing', next);
  if (grid) grid.classList.toggle('layout-editing', next);
  const btn = document.getElementById('layoutEditBtn');
  if (btn) {
    // app-control sets its own background, so it gives way to the primary colour while editing
    btn.classList.toggle('app-control', !next);
    btn.classList.toggle('d-btn-primary', next);
    btn.setAttribute('aria-pressed', String(next));
    const label = btn.querySelector('.layout-edit-label');
    if (label) label.textContent = next ? 'Done' : 'Edit layout';
  }
}

// Escape (core.js): cancels a move or resize, otherwise leaves edit mode. True if handled.
function handleLayoutEscape() {
  if (gridInteraction) {
    cancelGridInteraction();
    return true;
  }
  if (layoutEditing) {
    setLayoutEditMode(false);
    return true;
  }
  return false;
}

function ensureResizeHandles() {
  grid.querySelectorAll(':scope > .layout-slot').forEach(slot => {
    if (slot.querySelector(':scope > .layout-resize-handle')) return;
    const handle = document.createElement('div');
    handle.className = 'layout-resize-handle';
    handle.title = 'Drag to resize. Double-click to fit the height to the content.';
    handle.setAttribute('aria-hidden', 'true');
    slot.appendChild(handle);
  });
}

function sameGridItem(a, b) {
  return a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h;
}

// Shows the working copy: the other cards at their pushed-down places and the placeholder at the
// target. A moved card stays at its start place and follows the pointer with a transform; a
// resized card takes its new size at once.
function showGridPreview(items) {
  const it = gridInteraction;
  const target = items[it.id];
  positionGridSlots(it.kind === 'move' ? { ...items, [it.id]: it.startItems[it.id] } : items);
  it.placeholder.style.gridColumn = `${target.x + 1} / span ${target.w}`;
  it.placeholder.style.gridRow = `${target.y + 1} / span ${target.h}`;
}

// Scrolls the page while the pointer is near its top or bottom edge (the footer covers the bottom)
function autoScrollNearEdge(clientY) {
  if (clientY > window.innerHeight - 90) window.scrollBy(0, 18);
  else if (clientY < 40) window.scrollBy(0, -18);
}

function onGridPointerDown(e) {
  if (!layoutEditing || gridInteraction || !isGridMode()) return;
  if (e.pointerType === 'mouse' && e.button !== 0) return;
  const slot = e.target.closest('.layout-slot');
  if (!slot || slot.parentElement !== grid) return;
  const startItems = shownGridItems();
  const id = slot.dataset.module;
  if (!startItems[id]) return;
  e.preventDefault();

  const resizing = !!e.target.closest('.layout-resize-handle');
  // A second press on the same handle soon after a press that didn't move fits the height.
  // Detected here, not with dblclick: pointer capture and the re-render after each press keep
  // the browser from pairing the presses into clicks.
  const now = Date.now();
  if (resizing && lastHandlePress && lastHandlePress.id === id && now - lastHandlePress.time < 400) {
    lastHandlePress = null;
    fitGridItemHeight(slot);
    return;
  }
  lastHandlePress = null;
  const placeholder = document.createElement('div');
  placeholder.className = 'layout-slot-placeholder';
  grid.appendChild(placeholder);
  gridInteraction = {
    kind: resizing ? 'resize' : 'move',
    id,
    slot,
    placeholder,
    pointerId: e.pointerId,
    startX: e.clientX,
    startY: e.clientY + window.scrollY,
    startItems,
    items: startItems,
    target: { ...startItems[id] },
    moved: false
  };
  try {
    grid.setPointerCapture(e.pointerId);
  } catch (err) {
    // The pointer may already be gone; the move then simply doesn't start
  }
  slot.classList.add(resizing ? 'layout-slot-resizing' : 'layout-slot-dragging');
  grid.classList.add('layout-interacting');
  showGridPreview(startItems);
}

function onGridPointerMove(e) {
  const it = gridInteraction;
  if (!it || e.pointerId !== it.pointerId) return;
  e.preventDefault();
  autoScrollNearEdge(e.clientY);
  const dx = e.clientX - it.startX;
  const dy = e.clientY + window.scrollY - it.startY;
  if (!it.moved && Math.abs(dx) < 4 && Math.abs(dy) < 4) return;
  it.moved = true;

  const lg = window.layoutGrid;
  const colStep = (grid.clientWidth + LAYOUT_GAP_PX) / lg.GRID_COLS;
  const start = it.startItems[it.id];
  let target;
  if (it.kind === 'move') {
    it.slot.style.transform = `translate(${dx}px, ${dy}px)`;
    target = lg.clampItem({
      ...start,
      x: start.x + Math.round(dx / colStep),
      y: start.y + Math.round(dy / GRID_ROW_STEP)
    });
  } else {
    // A resize keeps the left edge, so the width stops at the grid's right edge
    const w = Math.min(lg.GRID_COLS - start.x, Math.max(lg.GRID_MIN_W, start.w + Math.round(dx / colStep)));
    target = lg.clampItem({ ...start, w, h: start.h + Math.round(dy / GRID_ROW_STEP) });
  }
  if (!target || sameGridItem(target, it.target)) return;
  it.target = target;
  it.items = lg.pushDown({ ...it.startItems, [it.id]: target }, it.id);
  showGridPreview(it.items);
}

function finishGridInteraction(commit) {
  const it = gridInteraction;
  if (!it) return;
  gridInteraction = null;
  try {
    grid.releasePointerCapture(it.pointerId);
  } catch (err) {
    // Already released
  }
  it.slot.style.transform = '';
  it.slot.classList.remove('layout-slot-dragging', 'layout-slot-resizing');
  grid.classList.remove('layout-interacting');
  it.placeholder.remove();
  if (commit && it.moved) {
    Object.assign(layoutConfig.grid, it.items);
    saveLayoutConfig();
  }
  lastHandlePress = commit && !it.moved && it.kind === 'resize' ? { id: it.id, time: Date.now() } : null;
  if (renderPendingAfterInteraction) {
    renderPendingAfterInteraction = false;
    renderLayout();
  } else {
    applyGridLayout();
  }
}

function cancelGridInteraction() {
  finishGridInteraction(false);
}

// Double-click on the resize handle: the height that shows all of the card's content
function fitGridItemHeight(slot) {
  const id = slot.dataset.module;
  const card = slot.querySelector(':scope > .card[data-module]');
  const items = shownGridItems();
  if (!card || !items[id]) return;
  const natural = getCardNaturalHeight(card, ensureCardBodyWrapper(card));
  if (!natural) return;
  // h rows are h * 20px plus (h - 1) gaps of 16px high
  const h = Math.ceil((natural + LAYOUT_GAP_PX) / GRID_ROW_STEP);
  const target = window.layoutGrid.clampItem({ ...items[id], h });
  if (!target) return;
  Object.assign(layoutConfig.grid, window.layoutGrid.pushDown({ ...items, [id]: target }, id));
  saveLayoutConfig();
  applyGridLayout();
}

function bindGridEditPointer() {
  if (!grid || grid.dataset.gridEditBound === '1') return;
  grid.dataset.gridEditBound = '1';
  grid.addEventListener('pointerdown', onGridPointerDown);
  grid.addEventListener('pointermove', onGridPointerMove);
  grid.addEventListener('pointerup', e => {
    if (gridInteraction && e.pointerId === gridInteraction.pointerId) finishGridInteraction(true);
  });
  grid.addEventListener('pointercancel', e => {
    if (gridInteraction && e.pointerId === gridInteraction.pointerId) cancelGridInteraction();
  });
  // Nothing inside a card reacts to clicks while editing (CSS also turns off its pointer events)
  grid.addEventListener('click', e => {
    if (!layoutEditing) return;
    e.preventDefault();
    e.stopPropagation();
  }, true);
}

function adjustRowHeights() {
  applyModuleHeights();
}

function setupCardResizeObserver() {
  setupModuleHeightObserver();
}

function setModuleSpan(moduleId, span) {
  const entry = layoutConfig.modules.find(m => m.id === moduleId);
  if (!entry) return;
  entry.span = clampInt(span, 1, LAYOUT_MAX_COLS, 1);
}

function getModuleSpan(moduleId) {
  const entry = layoutConfig.modules.find(m => m.id === moduleId);
  if (!entry) return 1;
  return clampInt(entry.span, 1, LAYOUT_MAX_COLS, 1);
}

function bindLayoutMaxWidthSelectDelegated() {
  if (window._layoutMaxWidthDelegatedBound) return;
  window._layoutMaxWidthDelegatedBound = true;
  function applyFromSelect(sel) {
    if (!sel || sel.id !== 'layoutMaxWidth') return;
    layoutConfig.maxWidth = clampInt(sel.value, 1, 100, 80);
    saveLayoutConfig();
    renderLayout();
  }
  document.addEventListener('change', function(e) {
    if (e.target && e.target.id === 'layoutMaxWidth') applyFromSelect(e.target);
  });
  document.addEventListener('input', function(e) {
    if (e.target && e.target.id === 'layoutMaxWidth') applyFromSelect(e.target);
  });
}

function bindLayoutColumnsSelectDelegated() {
  if (window._layoutColumnsDelegatedBound) return;
  window._layoutColumnsDelegatedBound = true;
  function applyFromSelect(sel) {
    if (!sel || sel.id !== 'layoutColumns') return;
    layoutConfig.columns = clampInt(sel.value, LAYOUT_MIN_COLS, LAYOUT_MAX_COLS, LAYOUT_DEFAULT_COLS);
    // Clamp spans to selected columns.
    layoutConfig.modules.forEach(entry => {
      entry.span = Math.min(layoutConfig.columns, clampInt(entry.span, 1, LAYOUT_MAX_COLS, 1));
    });
    saveLayoutConfig();
    renderLayout();
  }
  document.addEventListener('change', function(e) {
    if (e.target && e.target.id === 'layoutColumns') applyFromSelect(e.target);
  });
}

// Layout mode radios and the Grid buttons in the Layout tab
function bindLayoutModeControlsDelegated() {
  if (window._layoutModeDelegatedBound) return;
  window._layoutModeDelegatedBound = true;
  document.addEventListener('change', function(e) {
    const input = e.target;
    if (input && input.name === 'layoutMode' && input.checked) setLayoutMode(input.value);
  });
  document.addEventListener('click', async function(e) {
    const btn = e.target && e.target.closest
      ? e.target.closest('#layoutTidyUpBtn, #layoutTidyUpFooterBtn, #layoutResetGridBtn, #layoutEditBtn')
      : null;
    if (!btn) return;
    if (btn.id === 'layoutEditBtn') {
      setLayoutEditMode(!layoutEditing);
      return;
    }
    if (btn.id === 'layoutTidyUpBtn' || btn.id === 'layoutTidyUpFooterBtn') {
      tidyUpGrid();
      return;
    }
    const confirmed = window.popup && window.popup.confirm
      ? await window.popup.confirm('Replace the grid with a copy of the Flow layout?', 'Reset Grid')
      : true;
    if (confirmed) resetGrid();
  });
}

function syncLayoutModeControls() {
  const mode = getLayoutMode();
  document.querySelectorAll('input[name="layoutMode"]').forEach(input => {
    input.checked = input.value === mode;
  });
  const tidyBtn = document.getElementById('layoutTidyUpBtn');
  if (tidyBtn) tidyBtn.disabled = mode !== LAYOUT_MODE_GRID;
}

function initLayoutEditor() {
  bindLayoutMaxWidthSelectDelegated();
  bindLayoutColumnsSelectDelegated();
  bindLayoutModeControlsDelegated();

  const maxWidthSelect = document.getElementById('layoutMaxWidth');
  if (maxWidthSelect) maxWidthSelect.value = String(layoutConfig.maxWidth);

  const colsSelect = document.getElementById('layoutColumns');
  if (colsSelect) colsSelect.value = String(layoutConfig.columns);

  syncLayoutModeControls();
}

function bindModuleSpanSelectDelegated() {
  if (window._moduleSpanDelegatedBound) return;
  window._moduleSpanDelegatedBound = true;
  document.addEventListener('change', function(e) {
    const sel = e.target;
    if (!sel || !sel.classList || !sel.classList.contains('module-span-select')) return;
    const moduleId = sel.getAttribute('data-module');
    if (!moduleId) return;
    setModuleSpan(moduleId, parseInt(sel.value, 10));
    saveLayoutConfig();
    renderLayout();
  });
}

function reorderByModuleId(sourceId, targetId) {
  if (!sourceId || !targetId || sourceId === targetId) return false;
  const srcIndex = layoutConfig.modules.findIndex(m => m.id === sourceId);
  const dstIndex = layoutConfig.modules.findIndex(m => m.id === targetId);
  if (srcIndex === -1 || dstIndex === -1) return false;
  const [item] = layoutConfig.modules.splice(srcIndex, 1);
  const nextIndex = srcIndex < dstIndex ? dstIndex : dstIndex;
  layoutConfig.modules.splice(nextIndex, 0, item);
  return true;
}

function swapModulePositions(sourceId, targetId) {
  if (!sourceId || !targetId || sourceId === targetId) return false;
  const srcIndex = layoutConfig.modules.findIndex(m => m.id === sourceId);
  const dstIndex = layoutConfig.modules.findIndex(m => m.id === targetId);
  if (srcIndex === -1 || dstIndex === -1) return false;
  const tmp = layoutConfig.modules[srcIndex];
  layoutConfig.modules[srcIndex] = layoutConfig.modules[dstIndex];
  layoutConfig.modules[dstIndex] = tmp;
  return true;
}

function insertModuleRelative(sourceId, targetId, placeBefore) {
  if (!sourceId || !targetId || sourceId === targetId) return false;
  const srcIndex = layoutConfig.modules.findIndex(m => m.id === sourceId);
  const dstIndex = layoutConfig.modules.findIndex(m => m.id === targetId);
  if (srcIndex === -1 || dstIndex === -1) return false;
  const [item] = layoutConfig.modules.splice(srcIndex, 1);
  const targetIndexAfterRemoval = layoutConfig.modules.findIndex(m => m.id === targetId);
  if (targetIndexAfterRemoval === -1) return false;
  const insertIndex = placeBefore ? targetIndexAfterRemoval : targetIndexAfterRemoval + 1;
  layoutConfig.modules.splice(insertIndex, 0, item);
  return true;
}

function clearDragOrderOverlay() {
  if (!grid) return;
  const badges = grid.querySelectorAll('.drag-order-badge');
  badges.forEach(b => b.remove());
}

function renderDragOrderOverlay() {
  if (!grid) return;
  clearDragOrderOverlay();
  const slots = Array.from(grid.querySelectorAll(':scope > .layout-slot'));
  const gridRect = grid.getBoundingClientRect();
  const slotWithPos = slots
    .map((slot, domIndex) => {
      const card = slot.querySelector(':scope > .card[data-module]');
      if (!card) return null;
      const rect = slot.getBoundingClientRect();
      const style = window.getComputedStyle(card);
      const visible =
        style.display !== 'none' &&
        style.visibility !== 'hidden' &&
        rect.width > 1 &&
        rect.height > 1;
      if (!visible) return null;
      return {
        slot,
        domIndex,
        top: rect.top - gridRect.top,
        left: rect.left - gridRect.left
      };
    })
    .filter(Boolean);

  // Visual reading order: top-to-bottom, then left-to-right.
  // Small tolerance avoids unstable ordering from sub-pixel/rounding noise.
  const TOP_TOLERANCE_PX = 4;
  slotWithPos.sort((a, b) => {
    const dy = a.top - b.top;
    if (Math.abs(dy) > TOP_TOLERANCE_PX) return dy;
    const dx = a.left - b.left;
    if (Math.abs(dx) > 1) return dx;
    return a.domIndex - b.domIndex;
  });

  slotWithPos.forEach((entry, idx) => {
    const badge = document.createElement('div');
    badge.className = 'drag-order-badge';
    badge.textContent = String(idx + 1);
    entry.slot.appendChild(badge);
  });
}

function initDragAndDrop() {
  if (!grid) grid = document.getElementById('moduleGrid');
  if (!grid) return;
  const cards = Array.from(grid.querySelectorAll('.card[data-module]'));
  cards.forEach(card => {
    if (card.dataset.dragInitialized === 'true') return;
    card.dataset.dragInitialized = 'true';

    card.addEventListener('dragstart', function(e) {
      const target = e.target;
      // Grid mode moves cards with pointer events in edit mode instead
      if (isGridMode()) {
        e.preventDefault();
        return false;
      }
      if (target.classList.contains('drag-handle') || target.closest('.drag-handle')) {
        // Allow dragging
      } else if (target.classList.contains('timer-circle') ||
          target.closest('.timer-circle') ||
          target.tagName === 'A' ||
          target.closest('a') ||
          target.tagName === 'BUTTON' ||
          target.closest('button')) {
        e.preventDefault();
        return false;
      }

      draggedElement = this;
      this.style.opacity = '0.5';
      grid.classList.add('dragging-active');
      renderDragOrderOverlay();
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', this.getAttribute('data-module') || '');
    });

    card.addEventListener('dragend', function() {
      this.style.opacity = '1';
      grid.classList.remove('dragging-active');
      const allCards = Array.from(grid.querySelectorAll('.card[data-module]'));
      allCards.forEach(c => c.classList.remove('drag-over'));
      const allZones = Array.from(grid.querySelectorAll('.insert-drop-zone'));
      allZones.forEach(z => z.classList.remove('drag-over'));
      clearDragOrderOverlay();
      draggedElement = null;
    });

    card.addEventListener('dragover', function(e) {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
      if (draggedElement && this !== draggedElement) {
        this.classList.add('drag-over');
      }
      return false;
    });

    card.addEventListener('dragleave', function() {
      this.classList.remove('drag-over');
    });

    card.addEventListener('drop', function(e) {
      e.preventDefault();
      e.stopPropagation();
      this.classList.remove('drag-over');

      if (draggedElement && this !== draggedElement) {
        const draggedModuleId = draggedElement.getAttribute('data-module');
        const targetModuleId = this.getAttribute('data-module');
        if (swapModulePositions(draggedModuleId, targetModuleId)) {
          saveLayoutConfig();
          renderLayout();
        }
      }

      return false;
    });
  });

  const timerCircles = grid.querySelectorAll('.timer-circle');
  timerCircles.forEach(timer => {
    if (timer.dataset.layoutTimerDndGuard === '1') return;
    timer.dataset.layoutTimerDndGuard = '1';

    timer.addEventListener('mousedown', function(e) {
      e.stopPropagation();
    });
    timer.addEventListener('dragstart', function(e) {
      e.preventDefault();
      e.stopPropagation();
      return false;
    });
  });

  const insertZones = Array.from(grid.querySelectorAll('.insert-drop-zone'));
  insertZones.forEach(zone => {
    if (zone.dataset.layoutInsertBound === '1') return;
    zone.dataset.layoutInsertBound = '1';

    zone.addEventListener('dragover', function(e) {
      e.preventDefault();
      e.stopPropagation();
      if (!draggedElement) return;
      this.classList.add('drag-over');
      e.dataTransfer.dropEffect = 'move';
    });

    zone.addEventListener('dragleave', function() {
      this.classList.remove('drag-over');
    });

    zone.addEventListener('drop', function(e) {
      e.preventDefault();
      e.stopPropagation();
      this.classList.remove('drag-over');
      if (!draggedElement) return;
      const sourceId = draggedElement.getAttribute('data-module');
      const targetId = this.dataset.target;
      const where = this.dataset.where;
      if (!sourceId || !targetId || !where) return;
      if (insertModuleRelative(sourceId, targetId, where === 'before')) {
        saveLayoutConfig();
        renderLayout();
      }
    });
  });
}

function initLayout() {
  grid = document.getElementById('moduleGrid');
  if (!grid) {
    if (window.debugError) window.debugError('layout', 'moduleGrid not found');
    return;
  }

  bindLayoutMaxWidthSelectDelegated();
  loadModuleHeightModes();
  bindModuleSpanSelectDelegated();
  bindLayoutModeControlsDelegated();
  bindGridEditPointer();

  loadLayoutConfig();
  setTimeout(() => {
    renderLayout();
    initLayoutEditor();
    // Apply module visibility after layout is rendered
    if (window.applyModuleVisibility) {
      window.applyModuleVisibility();
    }
  }, 100);

  if (!window._layoutPackedResizeBound) {
    window._layoutPackedResizeBound = true;
    let resizeDebounce = null;
    window.addEventListener('resize', () => {
      if (resizeDebounce) clearTimeout(resizeDebounce);
      resizeDebounce = setTimeout(() => {
        if (isGridMode()) updateGridNarrow();
        else applyPackedLayout();
      }, 80);
    });
  }
}

// Expose to window
window.moduleConfig = moduleConfig;
window.loadModuleMetadata = loadModuleMetadata;
window.layoutSystem = {
  renderLayout,
  getModuleHeightMode,
  setModuleHeightMode,
  getModuleHeightModeSelectHtml,
  getModuleSpan,
  applyModuleHeights,
  saveLayoutConfig,
  cleanupLayoutConfig,
  adjustRowHeights,
  removeModuleFromLayout,
  getLayoutConfig: () => layoutConfig,
  getMode: getLayoutMode,
  setMode: setLayoutMode,
  tidyUp: tidyUpGrid,
  resetGrid,
  setEditMode: setLayoutEditMode,
  isEditing: () => layoutEditing,
  handleEscape: handleLayoutEscape
};
window.initDragAndDrop = initDragAndDrop;
window.initLayout = initLayout;
window.cleanupLayoutConfig = cleanupLayoutConfig;
window.adjustRowHeights = adjustRowHeights;
