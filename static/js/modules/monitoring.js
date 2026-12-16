// Monitoring module

const defaultMonitors = [];
let monitors = [];
const monitorDownSince = {};
let monitorColumns = 1;
let monitorShowFavicons = true;
let monitorRequestTimeoutMs = 10000;

// Load from localStorage
(function() {
  try {
    const saved = window.loadFromStorage('monitors');
    if (saved) {
      monitors = saved;
    } else {
      monitors = defaultMonitors;
    }
  } catch (e) {
    monitors = defaultMonitors;
  }

  try {
    const savedInterval = window.loadFromStorage('monitorInterval');
    if (savedInterval !== null && savedInterval !== undefined && window.timers) {
      const interval = typeof savedInterval === 'number' ? savedInterval : parseInt(savedInterval);
      window.timers.monitoring.interval = interval * 1000;
    }
  } catch (e) {}
})();

function saveMonitors() {
  try {
    window.saveToStorage('monitors', monitors);
  } catch (e) {}
}

function saveMonitorInterval(seconds) {
  try {
    // Save as number
    window.saveToStorage('monitorInterval', seconds);
    if (window.timers) {
      window.timers.monitoring.interval = seconds * 1000;
    }
  } catch (e) {}
}

function getSavedMonitorTimeoutMs() {
  try {
    const saved = window.loadFromStorage('monitorTimeoutSeconds');
    if (saved !== null && saved !== undefined) {
      const seconds = typeof saved === 'number' ? saved : parseInt(saved, 10);
      if (!Number.isNaN(seconds)) {
        return Math.max(1, Math.min(120, seconds)) * 1000;
      }
    }
  } catch (e) {}
  return 10000;
}

function saveMonitorTimeout(seconds) {
  const clamped = Math.max(1, Math.min(120, parseInt(seconds, 10) || 10));
  monitorRequestTimeoutMs = clamped * 1000;
  try {
    window.saveToStorage('monitorTimeoutSeconds', clamped);
  } catch (e) {}
}

function getSavedMonitorColumns() {
  try {
    const saved = window.loadFromStorage('monitorColumns');
    const parsed = parseInt(saved, 10);
    if (parsed >= 1 && parsed <= 3) {
      return parsed;
    }
  } catch (e) {}
  return 1;
}

function getSavedMonitorShowFavicons() {
  try {
    const saved = window.loadFromStorage('monitorShowFavicons');
    if (saved === null || saved === undefined) return true;
    if (typeof saved === 'boolean') return saved;
    return saved === 'true';
  } catch (e) {}
  return true;
}

// Classes for the monitoring card's column setting. Narrow screens get fewer columns.
const MONITOR_COLUMNS_CLASS = {
  1: 'grid grid-cols-1 gap-2',
  2: 'grid grid-cols-1 gap-2 min-[641px]:grid-cols-2',
  3: 'grid grid-cols-1 gap-2 min-[641px]:grid-cols-2 min-[901px]:grid-cols-3'
};
// Rows have separator lines only in a single column.
const MONITOR_ROW_CLASS = {
  1: 'monitor-row flex min-w-0 justify-between gap-2.5 border-t border-line py-2 first-of-type:border-t-0 first-of-type:pt-0',
  2: 'monitor-row flex min-w-0 justify-between gap-2.5 py-2',
  3: 'monitor-row flex min-w-0 justify-between gap-2.5 py-2'
};
// The SSL lock next to an https service
const MONITOR_SSL_ICON_CLASS = {
  expired: 'fas fa-lock-open text-status-error',
  expiring: 'fas fa-lock text-status-warning',
  valid: 'fas fa-lock text-status-success'
};
const MONITOR_FAVICON_CLASS = 'inline-flex size-3.5 items-center justify-center text-xs text-muted';

function monitorFaviconImgHTML(src) {
  return '<img class="size-3.5 rounded-[3px]" src="' + src + '" width="14" height="14" alt="">';
}

function applyMonitorColumns(columns) {
  const container = document.getElementById('monitoringContainer');
  if (!container) return;
  container.className = MONITOR_COLUMNS_CLASS[columns] || MONITOR_COLUMNS_CLASS[1];
  const rowClass = MONITOR_ROW_CLASS[columns] || MONITOR_ROW_CLASS[1];
  container.querySelectorAll(':scope > .monitor-row').forEach(row => { row.className = rowClass; });
}

function saveMonitorColumns(columns) {
  const clamped = Math.max(1, Math.min(3, parseInt(columns, 10) || 1));
  monitorColumns = clamped;
  try {
    window.saveToStorage('monitorColumns', clamped);
  } catch (e) {}
  applyMonitorColumns(clamped);
  updateMonitorLayoutButtons();
}

function saveMonitorShowFavicons(enabled) {
  monitorShowFavicons = !!enabled;
  try {
    window.saveToStorage('monitorShowFavicons', monitorShowFavicons);
  } catch (e) {}
}

function updateMonitorLayoutButtons() {
  const buttons = document.querySelectorAll('.monitor-layout-btn');
  buttons.forEach(btn => {
    const cols = parseInt(btn.dataset.cols, 10);
    btn.classList.toggle('active', cols === monitorColumns);
  });
}

function getFaviconCache() {
  try {
    const cache = window.loadFromStorage('faviconCache');
    return cache || {};
  } catch (e) {
    return {};
  }
}

function saveFaviconCache(cache) {
  try {
    window.saveToStorage('faviconCache', cache);
  } catch (e) {}
}

function getCachedFavicon(url) {
  try {
    const cache = getFaviconCache();
    const cacheKey = new URL(url).origin;
    if (cache[cacheKey] && cache[cacheKey].expires > Date.now()) {
      return cache[cacheKey].data;
    }
  } catch (e) {}
  return null;
}

async function fetchAndCacheFavicon(url) {
  try {
    const cacheKey = new URL(url).origin;
    const cache = getFaviconCache();
    if (cache[cacheKey] && cache[cacheKey].expires > Date.now()) {
      return cache[cacheKey].data;
    }

    const res = await fetch('/api/favicon?url=' + encodeURIComponent(url));
    const data = await res.json();
    if (data && data.favicon) {
      cache[cacheKey] = {
        data: data.favicon,
        expires: Date.now() + (7 * 24 * 60 * 60 * 1000)
      };
      saveFaviconCache(cache);
      return data.favicon;
    }
  } catch (e) {
    if (window.debugError) window.debugError('monitoring', 'Error fetching monitor favicon:', e);
  }
  return null;
}

function shouldMonitoringOccupyLayout() {
  const globallyEnabled = !!(
    window.moduleConfig &&
    window.moduleConfig.monitoring &&
    window.moduleConfig.monitoring.enabled
  );
  return globallyEnabled && monitors.length > 0;
}

function refreshMonitoringCardVisibility() {
  const card = document.querySelector('.card[data-module="monitoring"]');
  if (!card) return;
  const visible = shouldMonitoringOccupyLayout();
  const prev = card.style.display;
  card.style.display = visible ? '' : 'none';
  if (prev !== card.style.display && window.layoutSystem && window.layoutSystem.renderLayout) {
    window.layoutSystem.renderLayout();
  }
}

function formatTimeSince(ms) {
  const seconds = Math.floor(ms / 1000);
  const minutes = Math.floor(seconds / 60);
  const hours = Math.floor(minutes / 60);
  const days = Math.floor(hours / 24);

  if (days > 0) {
    const remainingHours = hours % 24;
    return days + 'd' + (remainingHours > 0 ? ' ' + remainingHours + 'h' : '');
  } else if (hours > 0) {
    const remainingMinutes = minutes % 60;
    return hours + 'h' + (remainingMinutes > 0 ? ' ' + remainingMinutes + 'm' : '');
  } else if (minutes > 0) {
    const remainingSeconds = seconds % 60;
    return minutes + 'm' + (remainingSeconds > 0 ? ' ' + remainingSeconds + 's' : '');
  } else {
    return seconds + 's';
  }
}

function renderMonitors() {
  const container = document.getElementById('monitoringContainer');
  if (!container) return;
  applyMonitorColumns(monitorColumns);

  if (monitors.length === 0) {
    container.innerHTML = window.cardNoteHTML('Add services in Preferences → Monitoring');
    refreshMonitoringCardVisibility();
    return;
  }

  container.innerHTML = '';
  monitors.forEach((mon, index) => {
    const row = document.createElement('div');
    row.className = MONITOR_ROW_CLASS[monitorColumns] || MONITOR_ROW_CLASS[1];
    row.dataset.index = index;

    const k = document.createElement('div');
    k.className = 'flex min-w-0 items-center gap-1.5 text-muted';
    const isHttps = mon.type === 'http' && mon.url && mon.url.startsWith('https://');
    const sslIconHtml = isHttps ? '<span class="ml-1" id="mon-ssl-' + index + '"></span>' : '';
    let faviconHtml = '';
    if (monitorShowFavicons && isHttps) {
      const cachedFavicon = getCachedFavicon(mon.url);
      if (cachedFavicon) {
        faviconHtml = '<span class="' + MONITOR_FAVICON_CLASS + '">' + monitorFaviconImgHTML(cachedFavicon) + '</span>';
      } else {
        faviconHtml = '<span class="' + MONITOR_FAVICON_CLASS + '" id="mon-favicon-' + index + '"><i class="fas fa-globe"></i></span>';
      }
    }
    k.innerHTML = '<span id="mon-status-' + index + '">' + window.STATUS_ICON_HTML.idle + '</span>' + sslIconHtml + faviconHtml + ' <span class="truncate">' + mon.name + '</span>';

    const v = document.createElement('div');
    v.className = 'font-mono font-semibold whitespace-nowrap';
    v.id = 'mon-result-' + index;
    v.textContent = '—';

    row.appendChild(k);
    row.appendChild(v);
    container.appendChild(row);

    if (monitorShowFavicons && isHttps && !getCachedFavicon(mon.url)) {
      const faviconEl = document.getElementById('mon-favicon-' + index);
      if (faviconEl) {
        fetchAndCacheFavicon(mon.url).then(favicon => {
          if (favicon) {
            faviconEl.innerHTML = monitorFaviconImgHTML(favicon);
          } else {
            faviconEl.innerHTML = '<i class="fas fa-globe"></i>';
          }
        });
      }
    }
  });
  refreshMonitoringCardVisibility();
}

async function checkMonitor(mon, index) {
  const statusEl = document.getElementById('mon-status-' + index);
  const resultEl = document.getElementById('mon-result-' + index);
  const sslEl = document.getElementById('mon-ssl-' + index);

  if (!statusEl || !resultEl) return;

  statusEl.innerHTML = window.STATUS_ICON_HTML.checking;

  try {
    let url = '/api/monitor?type=' + mon.type;
    if (mon.type === 'http') {
      url += '&url=' + encodeURIComponent(mon.url);
    } else if (mon.type === 'port') {
      url += '&host=' + encodeURIComponent(mon.host) + '&port=' + mon.port;
    } else if (mon.type === 'ping') {
      url += '&host=' + encodeURIComponent(mon.host);
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), monitorRequestTimeoutMs);
    let res;
    try {
      res = await fetch(url, { cache: 'no-store', signal: controller.signal });
    } finally {
      clearTimeout(timeout);
    }
    const data = await res.json();

    if (data.success) {
      delete monitorDownSince[index];
      statusEl.innerHTML = window.STATUS_ICON_HTML.up;
      resultEl.textContent = data.latency ? data.latency + 'ms' : 'OK';
      window.setStatusTextClass(resultEl, 'normal');
    } else {
      if (!monitorDownSince[index]) {
        monitorDownSince[index] = Date.now();
      }
      const timeoutLike = typeof data.error === 'string' && /timeout|timed out/i.test(data.error);
      if (timeoutLike) {
        statusEl.innerHTML = window.STATUS_ICON_HTML.slow;
        resultEl.textContent = 'timeout';
        window.setStatusTextClass(resultEl, 'warning');
        resultEl.title = data.error;
      } else {
        const timeSince = formatTimeSince(Date.now() - monitorDownSince[index]);
        statusEl.innerHTML = window.STATUS_ICON_HTML.down;
        resultEl.textContent = timeSince;
        window.setStatusTextClass(resultEl, 'error');
        resultEl.title = '';
      }
    }

    if (sslEl) {
      if (data.sslExpiry) {
        const expiry = new Date(data.sslExpiry);
        const now = new Date();
        const daysUntilExpiry = Math.floor((expiry - now) / (1000 * 60 * 60 * 24));
        const expiryStr = expiry.toLocaleDateString() + ' (' + (daysUntilExpiry >= 0 ? daysUntilExpiry + ' days' : 'expired') + ')';

        let sslIconClass;
        if (daysUntilExpiry < 0) {
          sslIconClass = MONITOR_SSL_ICON_CLASS.expired;
        } else if (daysUntilExpiry < 15) {
          sslIconClass = MONITOR_SSL_ICON_CLASS.expiring;
        } else {
          sslIconClass = MONITOR_SSL_ICON_CLASS.valid;
        }
        sslEl.innerHTML = '<i class="' + sslIconClass + '" title="SSL expires: ' + expiryStr + '"></i>';
      } else if (data.sslError) {
        sslEl.innerHTML = '<i class="' + MONITOR_SSL_ICON_CLASS.expired + '" title="SSL error: ' + data.sslError + '"></i>';
      } else {
        sslEl.innerHTML = '';
      }
    }
  } catch (e) {
    if (!monitorDownSince[index]) {
      monitorDownSince[index] = Date.now();
    }
    if (e && e.name === 'AbortError') {
      statusEl.innerHTML = window.STATUS_ICON_HTML.slow;
      resultEl.textContent = 'timeout';
      window.setStatusTextClass(resultEl, 'warning');
      resultEl.title = 'Request timed out';
    } else {
      const timeSince = formatTimeSince(Date.now() - monitorDownSince[index]);
      statusEl.innerHTML = window.STATUS_ICON_HTML.down;
      resultEl.textContent = timeSince;
      window.setStatusTextClass(resultEl, 'error');
      resultEl.title = '';
    }
    if (sslEl) sslEl.innerHTML = '';
  }
}

function updateDownMonitorsDisplay() {
  Object.keys(monitorDownSince).forEach(index => {
    const resultEl = document.getElementById('mon-result-' + index);
    if (resultEl && monitorDownSince[index]) {
      const timeSince = formatTimeSince(Date.now() - monitorDownSince[index]);
      resultEl.textContent = timeSince;
    }
  });
}

async function refreshMonitoring() {
  const checks = monitors.map((mon, index) => checkMonitor(mon, index));
  await Promise.allSettled(checks);
  window.startTimer('monitoring');
}

function showMonitorEditDialog(index) {
  const monitor = index >= 0 ? monitors[index] : { name: '', type: 'http', url: '', host: '', port: '' };
  const isNew = index < 0;

  const fields = [
    {
      id: 'name',
      label: 'Name',
      type: 'text',
      placeholder: 'e.g., Web Server',
      required: true
    },
    {
      id: 'type',
      label: 'Type',
      type: 'select',
      options: [
        { value: 'http', label: 'HTTP Check' },
        { value: 'port', label: 'Port Check' },
        { value: 'ping', label: 'Ping' }
      ],
      required: false,
      onChange: (dialog, field, element) => {
        updateMonitorFieldsVisibility(dialog, element.value);
      }
    },
    {
      id: 'url',
      label: 'URL',
      type: 'text',
      placeholder: 'e.g., https://example.com',
      required: false
    },
    {
      id: 'host',
      label: 'Host',
      type: 'text',
      placeholder: 'e.g., 192.168.1.1',
      required: false
    },
    {
      id: 'port',
      label: 'Port',
      type: 'number',
      placeholder: 'e.g., 443',
      min: 1,
      max: 65535,
      required: false
    }
  ];

  showModuleEditDialog({
    title: `${isNew ? 'Add' : 'Edit'} Service`,
    icon: 'fas fa-heartbeat',
    fields: fields,
    values: monitor,
    onDialogCreated: (dialog) => {
      // Set initial field visibility
      updateMonitorFieldsVisibility(dialog, monitor.type || 'http');
    },
    onSave: async (formData) => {
      const name = formData.name.trim();
      const type = formData.type;

      let mon = { id: 'mon-' + Date.now(), name, type };

      if (type === 'http') {
        const url = formData.url.trim();
        mon.url = url;
      } else if (type === 'port') {
        const host = formData.host.trim();
        const port = parseInt(formData.port);
        mon.host = host;
        mon.port = port;
      } else if (type === 'ping') {
        const host = formData.host.trim();
        mon.host = host;
      }

      // Validate using backend
      try {
        const res = await fetch('/api/utils/validate-input', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            type: 'monitoring',
            data: mon
          })
        });
        if (res.ok) {
          const data = await res.json();
          if (!data.valid) {
            await window.popup.alert(data.error || 'Validation failed', 'Validation Error');
            return;
          }
        } else {
          await window.popup.alert('Validation error: Unable to validate input', 'Error');
          return;
        }
      } catch (e) {
        if (window.debugError) window.debugError('monitoring', 'Error validating monitoring:', e);
        await window.popup.alert('Validation error: Unable to connect to server', 'Error');
        return;
      }

      if (isNew) {
        monitors.push(mon);
      } else {
        mon.id = monitors[index].id;
        monitors[index] = mon;
      }

      saveMonitors();
      renderMonitorModuleList();
      renderMonitors();
      refreshMonitoring();
    }
  });
}

function updateMonitorFieldsVisibility(dialog, type) {
  const urlField = dialog.querySelector('#module-edit-url').parentElement;
  const hostField = dialog.querySelector('#module-edit-host').parentElement;
  const portField = dialog.querySelector('#module-edit-port').parentElement;

  if (type === 'http') {
    urlField.style.display = '';
    hostField.style.display = 'none';
    portField.style.display = 'none';
  } else if (type === 'port') {
    urlField.style.display = 'none';
    hostField.style.display = '';
    portField.style.display = '';
  } else if (type === 'ping') {
    urlField.style.display = 'none';
    hostField.style.display = '';
    portField.style.display = 'none';
  }
}

function renderMonitorModuleList() {
  const list = document.getElementById('monitorModuleList');
  if (!list) return;

  list.innerHTML = '';

  monitors.forEach((mon, index) => {
    const typeLabels = { http: 'HTTP', port: 'Port', ping: 'Ping' };
    const typeIcons = { http: 'fa-globe', port: 'fa-plug', ping: 'fa-satellite-dish' };

    let desc = '';
    if (mon.type === 'http') desc = mon.url;
    else if (mon.type === 'port') desc = mon.host + ':' + mon.port;
    else if (mon.type === 'ping') desc = mon.host;

    const item = document.createElement('div');
    item.className = window.PREF_CLASS.item;
    item.innerHTML = `
      <div class="${window.PREF_CLASS.itemIcon}"><i class="fas ${typeIcons[mon.type] || 'fa-heartbeat'}"></i></div>
      <div class="${window.PREF_CLASS.itemInfo}">
        <div class="${window.PREF_CLASS.itemName}">${mon.name}</div>
        <div class="${window.PREF_CLASS.itemDesc}">${typeLabels[mon.type] || mon.type} • ${desc}</div>
      </div>
      <div class="${window.PREF_CLASS.itemControls}">
        <button class="${window.PREF_CLASS.iconBtn} edit-mon-btn" data-index="${index}"><i class="fas fa-edit"></i></button>
        <button class="${window.PREF_CLASS.iconBtn} delete-mon-btn" data-index="${index}"><i class="fas fa-trash"></i></button>
      </div>
    `;
    list.appendChild(item);

    item.querySelector('.edit-mon-btn').addEventListener('click', () => showMonitorEditDialog(index));
    item.querySelector('.delete-mon-btn').addEventListener('click', async () => {
      const confirmed = await window.popup.confirm('Delete service "' + mon.name + '"?', 'Confirm Delete');
      if (confirmed) {
        monitors.splice(index, 1);
        saveMonitors();
        renderMonitorModuleList();
        renderMonitors();
      }
    });
  });
}

function initMonitoring() {
  monitorColumns = getSavedMonitorColumns();
  monitorShowFavicons = getSavedMonitorShowFavicons();
  monitorRequestTimeoutMs = getSavedMonitorTimeoutMs();

  // Set up add button event listener
  const addBtn = document.getElementById('addMonitorBtn');
  if (addBtn) {
    addBtn.addEventListener('click', () => {
      showMonitorEditDialog(-1);
    });
  }

  const monCardAdd = document.getElementById('monCardAddBtn');
  if (monCardAdd) {
    monCardAdd.addEventListener('click', () => {
      showMonitorEditDialog(-1);
    });
  }

  const monitorColsSelect = document.getElementById('monitor-columns');
  if (monitorColsSelect) {
    monitorColsSelect.value = String(monitorColumns);
    monitorColsSelect.addEventListener('change', () => {
      saveMonitorColumns(monitorColsSelect.value);
      renderMonitors();
    });
  }
  const monitorFaviconsCheckbox = document.getElementById('monitor-show-favicons');
  if (monitorFaviconsCheckbox) {
    monitorFaviconsCheckbox.checked = monitorShowFavicons;
    monitorFaviconsCheckbox.addEventListener('change', () => {
      saveMonitorShowFavicons(monitorFaviconsCheckbox.checked);
      renderMonitors();
    });
  }
  const monitorTimeoutInput = document.getElementById('monitor-timeout');
  if (monitorTimeoutInput) {
    monitorTimeoutInput.value = String(Math.round(monitorRequestTimeoutMs / 1000));
    monitorTimeoutInput.addEventListener('change', () => {
      const val = Math.max(1, Math.min(120, parseInt(monitorTimeoutInput.value, 10) || 10));
      monitorTimeoutInput.value = String(val);
      saveMonitorTimeout(val);
    });
  }
  document.querySelectorAll('.monitor-layout-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const cols = parseInt(btn.dataset.cols, 10) || 1;
      saveMonitorColumns(cols);
      if (monitorColsSelect) monitorColsSelect.value = String(monitorColumns);
      renderMonitors();
    });
  });
  updateMonitorLayoutButtons();

  renderMonitorModuleList();
  renderMonitors();

  // Initial check and interval
  setTimeout(refreshMonitoring, 3000);
  // Refresh is now handled via WebSocket refresh notifications (fallback only if WebSocket not connected)
  setInterval(() => {
    if (!window.wsIsConnected || !window.wsIsConnected()) {
      refreshMonitoring();
    }
  }, window.timers ? window.timers.monitoring.interval : 60000);
  setInterval(updateDownMonitorsDisplay, 1000);
}

// Export to window
window.monitors = monitors;
window.saveMonitors = saveMonitors;
window.renderMonitors = renderMonitors;
window.refreshMonitoring = refreshMonitoring;
window.renderMonitorModuleList = renderMonitorModuleList;
window.showMonitorEditDialog = showMonitorEditDialog;
window.initMonitoring = initMonitoring;
window.refreshMonitoringCardVisibility = refreshMonitoringCardVisibility;
window.shouldMonitoringOccupyLayout = shouldMonitoringOccupyLayout;
