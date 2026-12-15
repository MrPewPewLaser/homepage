// DNSPlane dashboard status (proxied via /api/dnsplane).

let dnsplaneConfig = null;

function loadDnsplaneConfig() {
  try {
    const saved = window.loadFromStorage('dnsplaneConfig');
    if (saved) dnsplaneConfig = saved;
  } catch (e) {}
  window.dnsplaneConfig = dnsplaneConfig;
}

function saveDnsplaneConfig() {
  try {
    window.saveToStorage('dnsplaneConfig', dnsplaneConfig);
  } catch (e) {}
}

function constructServiceUrl(host, port) {
  if (host && host.includes('://')) return host.replace(/\/+$/, '');
  return 'http://' + host + ':' + port;
}

function dashboardUrl(host, port) {
  return constructServiceUrl(host, port) + '/stats/dashboard';
}

function findFeature(features, key) {
  if (!features || !Array.isArray(features)) return null;
  for (let i = 0; i < features.length; i++) {
    if (features[i].key === key) return features[i];
  }
  return null;
}

const DNSPLANE_UP_WORDS = [
  'on',
  'enabled',
  'yes',
  'true',
  'up',
  'active',
  'ok',
  'running',
  'connected',
  'loaded',
  'indexed',
  'ready',
  'healthy',
  'open'
];
const DNSPLANE_DOWN_WORDS = [
  'off',
  'disabled',
  'no',
  'false',
  'down',
  'inactive',
  'stopped',
  'disconnected',
  'error',
  'failed'
];

/** Same green/red as boolLabel for feature rows (local_records, cache, etc.). */
function featureValueColoredHtml(features, key) {
  const f = findFeature(features, key);
  if (!f) return window.STAT_EMPTY_HTML;
  if (typeof f.ok === 'boolean') return boolLabel(f.ok);
  if (typeof f.enabled === 'boolean') return boolLabel(f.enabled);
  if (typeof f.up === 'boolean') return boolLabel(f.up);
  const v = f.value;
  if (typeof v === 'boolean') return boolLabel(v);
  const s = v != null ? String(v).trim() : '';
  if (!s) return window.STAT_EMPTY_HTML;
  const lower = s.toLowerCase();
  if (DNSPLANE_UP_WORDS.includes(lower)) {
    return window.statMonoHTML(window.escapeHtml(s), 'success');
  }
  if (DNSPLANE_DOWN_WORDS.includes(lower)) {
    return window.statMonoHTML(window.escapeHtml(s), 'error');
  }
  const digitsOnly = s.replace(/,/g, '');
  if (/^\d+$/.test(digitsOnly)) {
    return window.statMonoHTML(window.escapeHtml(s), 'success');
  }
  return window.statMonoHTML(window.escapeHtml(s));
}

function boolLabel(ok) {
  if (ok === true) return window.statMonoHTML('up', 'success');
  if (ok === false) return window.statMonoHTML('down', 'error');
  return window.STAT_EMPTY_HTML;
}


function renderDnsplane() {
  const container = document.getElementById('dnsplaneContainer');
  if (!container) return;

  if (!dnsplaneConfig || !dnsplaneConfig.host || !dnsplaneConfig.port) {
    container.innerHTML =
      window.cardNoteHTML('Use Preferences → Modules → configure (edit) to set host and API port.');
    return;
  }

  const statusEl = document.getElementById('dnsplane-status');
  const dataEl = document.getElementById('dnsplane-data');
  if (!statusEl || !dataEl) {
    const nameText = window.escapeHtml(dnsplaneConfig.name || dnsplaneConfig.host + ':' + dnsplaneConfig.port);
    const dashUrl = dashboardUrl(dnsplaneConfig.host, dnsplaneConfig.port);
    container.innerHTML =
      '<div class="' + window.CARD_CLASS.serviceHeader + '">' +
      '<div class="' + window.CARD_CLASS.key + '">' +
      '<span id="dnsplane-status">' + window.STATUS_ICON_HTML.idle + '</span> ' +
      nameText +
      ' <a class="' + window.CARD_CLASS.serviceLink + '" href="' +
      window.escapeHtml(dashUrl) +
      '" target="_blank" rel="noreferrer" title="Open DNSPlane dashboard"><i class="fas fa-external-link-alt"></i></a>' +
      '</div>' +
      '<div class="' + window.CARD_CLASS.valueMono + '" id="dnsplane-subtitle">—</div>' +
      '</div>' +
      '<div id="dnsplane-data"><div class="text-muted">Loading…</div></div>';
  }
}

function showDnsplaneEditDialog() {
  const config = dnsplaneConfig || { name: '', host: '', port: '' };

  const dialog = document.createElement('div');
  dialog.className = window.DIALOG_CLASS.overlay;
  dialog.innerHTML = window.editDialogHTML({
    icon: 'fas fa-network-wired',
    titleHtml: (dnsplaneConfig ? 'Edit' : 'Configure') + ' DNSPlane',
    closeClass: 'dnsplane-dialog-close',
    saveId: 'dnsplane-save',
    bodyHtml:
      '<div class="' + window.PREF_CLASS.row + '"><label class="' + window.PREF_CLASS.label + '" for="dnsplane-edit-name">Name (optional)</label>' +
      '<input type="text" class="' + window.FIELD_INPUT_CLASS.text + '" id="dnsplane-edit-name" placeholder="e.g. Home DNS" value="' +
      window.escapeHtml(config.name || '') +
      '"></div>' +
      '<div class="' + window.PREF_CLASS.row + '"><label class="' + window.PREF_CLASS.label + '" for="dnsplane-edit-host">Host / IP</label>' +
      '<input type="text" class="' + window.FIELD_INPUT_CLASS.text + '" id="dnsplane-edit-host" placeholder="192.168.1.1" value="' +
      window.escapeHtml(config.host || '') +
      '"></div>' +
      '<div class="' + window.PREF_CLASS.row + '"><label class="' + window.PREF_CLASS.label + '" for="dnsplane-edit-port">API port</label>' +
      '<input type="number" class="' + window.FIELD_INPUT_CLASS.number + '" id="dnsplane-edit-port" placeholder="8083" min="1" max="65535" value="' +
      (config.port ? String(config.port) : '') +
      '"></div>' +
      '<p class="' + window.PREF_CLASS.hint + '">Dashboard JSON path is fixed to <span class="font-mono">/stats/dashboard/data</span> on that port.</p>'
  });
  document.body.appendChild(dialog);

  function closeDialog() {
    dialog.remove();
  }

  dialog.querySelectorAll('.dnsplane-dialog-close').forEach(function(btn) {
    btn.addEventListener('click', closeDialog);
  });

  // A click outside the box closes it, as in the other edit dialogs
  dialog.addEventListener('click', function(e) {
    if (e.target === dialog) closeDialog();
  });

  document.getElementById('dnsplane-save').addEventListener('click', async function() {
    const name = document.getElementById('dnsplane-edit-name').value.trim();
    let host = document.getElementById('dnsplane-edit-host').value.trim();
    let port = parseInt(document.getElementById('dnsplane-edit-port').value, 10) || 0;

    if (!host) {
      await window.popup.alert('Host is required.', 'Input required');
      return;
    }

    if (host.includes('://')) {
      try {
        const u = new URL(host);
        host = u.hostname;
        port = parseInt(u.port, 10) || (u.protocol === 'https:' ? 443 : 80);
        document.getElementById('dnsplane-edit-host').value = host;
        document.getElementById('dnsplane-edit-port').value = String(port);
      } catch (err) {
        await window.popup.alert('Invalid URL.', 'Input error');
        return;
      }
    } else if (!port) {
      await window.popup.alert('API port is required.', 'Input required');
      return;
    }

    try {
      const res = await fetch('/api/utils/validate-input', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: 'dnsplane',
          data: { name: name, host: host, port: port }
        })
      });
      if (res.ok) {
        const data = await res.json();
        if (!data.valid) {
          await window.popup.alert(data.error || 'Validation failed', 'Validation');
          return;
        }
      } else {
        await window.popup.alert('Could not validate with server.', 'Error');
        return;
      }
    } catch (e) {
      if (window.debugError) window.debugError('dnsplane', 'validate', e);
      await window.popup.alert('Validation request failed.', 'Error');
      return;
    }

    dnsplaneConfig = { name: name, host: host, port: port };
    saveDnsplaneConfig();
    window.dnsplaneConfig = dnsplaneConfig;
    renderDnsplane();
    refreshDnsplane();
    closeDialog();
  });
}

async function checkDnsplane() {
  if (!dnsplaneConfig || !dnsplaneConfig.host || !dnsplaneConfig.port) return;

  let statusEl = document.getElementById('dnsplane-status');
  let dataEl = document.getElementById('dnsplane-data');
  const subEl = document.getElementById('dnsplane-subtitle');

  if (!statusEl || !dataEl) {
    renderDnsplane();
    setTimeout(function() {
      checkDnsplane();
    }, 100);
    return;
  }

  statusEl.innerHTML = window.STATUS_ICON_HTML.checking;

  let host = dnsplaneConfig.host;
  let port = dnsplaneConfig.port;
  if (host.includes('://')) {
    const u = new URL(host);
    host = u.hostname;
    port = parseInt(u.port, 10) || (u.protocol === 'https:' ? 443 : 80);
  }

  try {
    const url =
      '/api/dnsplane?host=' + encodeURIComponent(host) + '&port=' + encodeURIComponent(String(port));
    const res = await fetch(url, { cache: 'no-store' });
    const pack = await res.json();

    if (pack.success && pack.data) {
      statusEl.innerHTML = window.STATUS_ICON_HTML.up;
      const d = pack.data;
      const st = d.status || {};
      const feats = st.features;
      const build = d.build || {};
      const counters = d.counters || {};

      if (subEl) {
        const ver = build.version ? 'v' + window.escapeHtml(String(build.version)) : '';
        const arch = build.arch && build.os ? window.escapeHtml(build.os + '/' + build.arch) : '';
        subEl.innerHTML = [ver, arch].filter(Boolean).join(' · ') || '—';
      }

      const tui = st.tui || {};
      const tuiConnected = !!tui.connected;
      let tuiLine = tuiConnected ? 'Connected' : 'Not connected';
      if (tuiConnected && tui.addr) tuiLine += ' · ' + String(tui.addr);
      if (tuiConnected && tui.since_rfc3339) tuiLine += ' · since ' + String(tui.since_rfc3339);

      const row = window.cardStatRowHTML;
      const cell = window.cardStatCellHTML;
      dataEl.innerHTML =
        '<div class="' + window.CARD_CLASS.statGrid + '">' +
        row(cell('DNS', boolLabel(st.dns_up === true)), cell('API', boolLabel(st.api_up === true))) +
        row(
          cell('Ready', boolLabel(st.ready === true)),
          cell('Local records', featureValueColoredHtml(feats, 'local_records'))
        ) +
        row(
          cell('Resolver cache', featureValueColoredHtml(feats, 'cache')),
          cell('TUI client', '<span class="text-[0.88em] leading-[1.35]">' + window.escapeHtml(tuiLine) + '</span>')
        ) +
        row(
          cell(
            'Queries / answered',
            window.statMonoHTML(
              (counters.total_queries != null ? Number(counters.total_queries).toLocaleString() : '—') +
              ' / ' +
              (counters.total_queries_answered != null
                ? Number(counters.total_queries_answered).toLocaleString()
                : '—')
            )
          )
        ) +
        '</div>';
    } else {
      statusEl.innerHTML = window.STATUS_ICON_HTML.down;
      dataEl.innerHTML =
        '<div class="text-status-error">' +
        window.escapeHtml(pack.error || 'Error fetching dashboard') +
        '</div>';
      if (subEl) subEl.textContent = '—';
    }
  } catch (err) {
    statusEl.innerHTML = window.STATUS_ICON_HTML.down;
    dataEl.innerHTML =
      '<div class="text-status-error">' + window.escapeHtml(err.message || String(err)) + '</div>';
    if (subEl) subEl.textContent = '—';
  }
}

function refreshDnsplane() {
  checkDnsplane();
  window.startTimer('dnsplane');
}

function initDnsplane() {
  loadDnsplaneConfig();
  renderDnsplane();
  setTimeout(refreshDnsplane, 2000);
  setInterval(function() {
    if (!window.wsIsConnected || !window.wsIsConnected()) {
      refreshDnsplane();
    }
  }, window.timers && window.timers.dnsplane ? window.timers.dnsplane.interval : 60000);
}

window.dnsplaneConfig = dnsplaneConfig;
window.renderDnsplane = renderDnsplane;
window.showDnsplaneEditDialog = showDnsplaneEditDialog;
window.refreshDnsplane = refreshDnsplane;
window.initDnsplane = initDnsplane;
