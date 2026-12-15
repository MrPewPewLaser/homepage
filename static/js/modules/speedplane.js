// Speedplane module

let speedplaneConfig = null;

function loadSpeedplaneConfig() {
  try {
    const saved = window.loadFromStorage('speedplaneConfig');
    if (saved) {
      speedplaneConfig = saved;
    }
  } catch (e) {}
}

function saveSpeedplaneConfig() {
  try {
    window.saveToStorage('speedplaneConfig', speedplaneConfig);
  } catch (e) {}
}

function formatMbps(mbps) {
  return mbps.toFixed(2) + ' Mbps';
}

function formatMs(ms) {
  return ms.toFixed(2) + ' ms';
}

function formatPct(pct) {
  if (pct < 0) return 'N/A';
  return pct.toFixed(2) + '%';
}

function constructServiceUrl(host, port) {
  // Check if host already contains a protocol
  if (host.includes('://')) {
    return host;
  }
  // Otherwise construct with http://
  return `http://${host}:${port}`;
}


function renderSpeedplane() {
  const container = document.getElementById('speedplaneContainer');
  if (!container) return;

  if (!speedplaneConfig || !speedplaneConfig.host || !speedplaneConfig.port) {
    container.innerHTML = window.cardNoteHTML('Click the edit button to configure Speedplane');
    return;
  }

  // Check if structure already exists
  const statusEl = document.getElementById('speedplane-status');
  const dataEl = document.getElementById('speedplane-data');

  // Only create structure if it doesn't exist
  if (!statusEl || !dataEl) {
    // Initial render - create elements
    const nameText = window.escapeHtml(speedplaneConfig.name || speedplaneConfig.host + ':' + speedplaneConfig.port);
    const serviceUrl = constructServiceUrl(speedplaneConfig.host, speedplaneConfig.port);
    container.innerHTML = `
      <div class="${window.CARD_CLASS.serviceHeader}">
        <div class="${window.CARD_CLASS.key}">
          <span id="speedplane-status">${window.STATUS_ICON_HTML.idle}</span> ${nameText}
          <a class="${window.CARD_CLASS.serviceLink}" href="${serviceUrl}" target="_blank" rel="noreferrer" title="Open Speedplane service"><i class="fas fa-external-link-alt"></i></a>
        </div>
        <div class="${window.CARD_CLASS.valueMono}" id="speedplane-timestamp">—</div>
      </div>
      <div id="speedplane-data">
        <div class="text-muted">Loading...</div>
      </div>
    `;
  }
}

function showSpeedplaneEditDialog() {
  const config = speedplaneConfig || { name: '', host: '', port: '' };

  const dialog = document.createElement('div');
  dialog.className = window.DIALOG_CLASS.overlay;
  dialog.innerHTML = window.editDialogHTML({
    icon: 'fas fa-tachometer-alt',
    titleHtml: `${speedplaneConfig ? 'Edit' : 'Configure'} Speedplane`,
    closeClass: 'speedplane-dialog-close',
    saveId: 'speedplane-save',
    bodyHtml: `
      <div class="${window.PREF_CLASS.row}">
        <label class="${window.PREF_CLASS.label}" for="speedplane-edit-name">Name (optional)</label>
        <input type="text" class="${window.FIELD_INPUT_CLASS.text}" id="speedplane-edit-name" placeholder="e.g., Home Server" value="${config.name || ''}">
      </div>
      <div class="${window.PREF_CLASS.row}">
        <label class="${window.PREF_CLASS.label}" for="speedplane-edit-host">Host / IP / URL</label>
        <input type="text" class="${window.FIELD_INPUT_CLASS.text}" id="speedplane-edit-host" placeholder="192.168.1.1, hostname, or http://example.com" value="${config.host || ''}">
      </div>
      <div class="${window.PREF_CLASS.row}">
        <label class="${window.PREF_CLASS.label}" for="speedplane-edit-port">Port (optional if URL provided)</label>
        <input type="number" class="${window.FIELD_INPUT_CLASS.number}" id="speedplane-edit-port" placeholder="8080" min="1" max="65535" value="${config.port || ''}">
      </div>
    `
  });
  document.body.appendChild(dialog);

  function closeDialog() {
    dialog.remove();
  }

  dialog.querySelectorAll('.speedplane-dialog-close').forEach(btn => {
    btn.addEventListener('click', closeDialog);
  });

  // A click outside the box closes it, as in the other edit dialogs
  dialog.addEventListener('click', (e) => {
    if (e.target === dialog) closeDialog();
  });

  document.getElementById('speedplane-save').addEventListener('click', async () => {
    const name = document.getElementById('speedplane-edit-name').value.trim();
    let host = document.getElementById('speedplane-edit-host').value.trim();
    let port = parseInt(document.getElementById('speedplane-edit-port').value) || 0;

    if (!host) {
      await window.popup.alert('Please fill in host', 'Input Required');
      return;
    }

    // Parse host and port if full URL provided
    if (host.includes('://')) {
      try {
        const url = new URL(host);
        const parsedHost = url.hostname;
        const parsedPort = url.port || (url.protocol === 'https:' ? '443' : '80');

        // Update the fields with parsed values
        host = parsedHost;
        port = parsedPort;
        document.getElementById('speedplane-edit-host').value = host;
        document.getElementById('speedplane-edit-port').value = port;
      } catch (e) {
        await window.popup.alert('Invalid URL format', 'Input Error');
        return;
      }
    } else if (!port) {
      await window.popup.alert('Please fill in port', 'Input Required');
      return;
    }

    // Validate using backend
    try {
      const res = await fetch('/api/utils/validate-input', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: 'speedplane',
          data: { name, host, port }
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
      if (window.debugError) window.debugError('speedplane', 'Error validating speedplane:', e);
      await window.popup.alert('Validation error: Unable to connect to server', 'Error');
      return;
    }

    speedplaneConfig = { name, host, port };
    saveSpeedplaneConfig();
    window.speedplaneConfig = speedplaneConfig;
    renderSpeedplane();
    refreshSpeedplane();
    closeDialog();
  });
}

async function checkSpeedplane() {
  if (!speedplaneConfig || !speedplaneConfig.host) {
    return;
  }

  const statusEl = document.getElementById('speedplane-status');
  const dataEl = document.getElementById('speedplane-data');
  const timestampEl = document.getElementById('speedplane-timestamp');

  // Only render structure if it doesn't exist
  if (!statusEl || !dataEl) {
    renderSpeedplane();
    // Wait a bit for DOM to update, then try again
    setTimeout(() => checkSpeedplane(), 100);
    return;
  }

  statusEl.innerHTML = window.STATUS_ICON_HTML.checking;

  try {
    // Parse host and port - handle full URLs
    let host = speedplaneConfig.host;
    let port = speedplaneConfig.port;

    if (host.includes('://')) {
      // Full URL provided
      const url = new URL(host);
      host = url.hostname;
      port = url.port || (url.protocol === 'https:' ? '443' : '80');
    }

    const url = `/api/speedplane?host=${encodeURIComponent(host)}&port=${encodeURIComponent(port)}`;
    const res = await fetch(url, {cache: "no-store"});
    const data = await res.json();

    if (data.success && data.data) {
      statusEl.innerHTML = window.STATUS_ICON_HTML.up;

      const speedData = data.data;
      let html = '';

      // Format timestamp (header right column)
      if (speedData.timestamp) {
        try {
          const timestamp = new Date(speedData.timestamp);
          if (timestampEl) timestampEl.textContent = timestamp.toLocaleString();
        } catch (e) {
          if (timestampEl) timestampEl.textContent = speedData.timestamp;
        }
      } else {
        if (timestampEl) timestampEl.textContent = '—';
      }

      const downloadHtml =
        speedData.download_mbps !== undefined
          ? window.statMonoHTML(formatMbps(speedData.download_mbps))
          : window.STAT_EMPTY_HTML;
      const uploadHtml =
        speedData.upload_mbps !== undefined
          ? window.statMonoHTML(formatMbps(speedData.upload_mbps))
          : window.STAT_EMPTY_HTML;
      const pingHtml =
        speedData.ping_ms !== undefined
          ? window.statMonoHTML(formatMs(speedData.ping_ms))
          : window.STAT_EMPTY_HTML;
      const jitterHtml =
        speedData.jitter_ms !== undefined
          ? window.statMonoHTML(formatMs(speedData.jitter_ms))
          : window.STAT_EMPTY_HTML;
      const packetLossHtml =
        speedData.packet_loss_pct !== undefined
          ? window.statMonoHTML(formatPct(speedData.packet_loss_pct))
          : window.STAT_EMPTY_HTML;
      const ispHtml = speedData.isp
        ? window.escapeHtml(speedData.isp)
        : window.STAT_EMPTY_HTML;
      const extIpHtml = speedData.external_ip
        ? window.statMonoHTML(window.escapeHtml(speedData.external_ip))
        : window.STAT_EMPTY_HTML;
      let serverHtml = window.STAT_EMPTY_HTML;
      if (speedData.server_name || speedData.server_country) {
        const serverParts = [];
        if (speedData.server_name) serverParts.push(window.escapeHtml(speedData.server_name));
        if (speedData.server_country) serverParts.push(window.escapeHtml(speedData.server_country));
        if (serverParts.length > 0) serverHtml = serverParts.join(', ');
      }

      const row = window.cardStatRowHTML;
      const cell = window.cardStatCellHTML;
      html +=
        '<div class="' + window.CARD_CLASS.statGrid + '">' +
        row(cell('Download', downloadHtml), cell('Upload', uploadHtml)) +
        row(cell('Ping', pingHtml), cell('Jitter', jitterHtml)) +
        row(cell('Packet loss', packetLossHtml), cell('External IP', extIpHtml)) +
        row(cell('ISP', ispHtml), cell('Server', serverHtml)) +
        '</div>';

      dataEl.innerHTML = html;
    } else {
      statusEl.innerHTML = window.STATUS_ICON_HTML.down;
      dataEl.innerHTML = '<div class="text-status-error">' + (data.error || 'Error fetching data') + '</div>';
      if (timestampEl) timestampEl.textContent = '—';
    }
  } catch (err) {
    statusEl.innerHTML = window.STATUS_ICON_HTML.down;
    dataEl.innerHTML = '<div class="text-status-error">Error: ' + window.escapeHtml(err.message) + '</div>';
    if (timestampEl) timestampEl.textContent = '—';
  }
}

function refreshSpeedplane() {
  checkSpeedplane();
  window.startTimer('speedplane');
}

function initSpeedplane() {
  loadSpeedplaneConfig();
  renderSpeedplane();

  // Initial check and interval
  setTimeout(refreshSpeedplane, 2000);
  // Refresh is now handled via WebSocket refresh notifications (fallback only if WebSocket not connected)
  setInterval(() => {
    if (!window.wsIsConnected || !window.wsIsConnected()) {
      refreshSpeedplane();
    }
  }, window.timers ? window.timers.speedplane.interval : 300000);
}

// Export to window
window.speedplaneConfig = speedplaneConfig;
window.renderSpeedplane = renderSpeedplane;
window.showSpeedplaneEditDialog = showSpeedplaneEditDialog;
window.refreshSpeedplane = refreshSpeedplane;
window.initSpeedplane = initSpeedplane;
