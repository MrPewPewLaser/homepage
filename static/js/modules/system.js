// System modules: CPU, RAM, Disk, CPU Info

// Disk modules configuration (stored separately, can have multiple)
const defaultDiskModules = [];

let diskModules = [];
try {
  const saved = window.loadFromStorage('diskModules');
  if (saved) {
    diskModules = saved;
  } else {
    diskModules = defaultDiskModules;
  }
} catch (e) {
  diskModules = defaultDiskModules;
}

function saveDiskModules() {
  window.saveToStorage('diskModules', diskModules);
}

async function refreshCPU() {
  // Start timer immediately when refresh begins
  if (window.startTimer) window.startTimer("cpu");
  try {
    const res = await fetch("/api/system", {cache:"no-store"});
    const j = await res.json();
    if (j.cpu && j.cpu.usage !== undefined) {
      const usage = j.cpu.usage.toFixed(1);
      document.getElementById("cpuUsage").textContent = usage + "%";
      // Cores are fetched from cpuid API, not system API
      window.updateCpuGraph(parseFloat(usage));
    }
  } catch(err) {
    if (window.debugError) window.debugError('system', "Error refreshing CPU:", err);
    // Ensure timer is still running even on error
    if (window.startTimer) window.startTimer("cpu");
  }
}

async function refreshRAM() {
  // Start timer immediately when refresh begins
  if (window.startTimer) window.startTimer("ram");
  try {
    const res = await fetch("/api/system", {cache:"no-store"});
    const j = await res.json();
    if (j.ram && j.ram.percent !== undefined) {
      // Use formatted values from backend
      const total = j.ram.totalFormatted || j.ram.total;
      const used = j.ram.usedFormatted || j.ram.used;
      const free = j.ram.freeFormatted || j.ram.available;
      const usedPercent = j.ram.percent;
      const freePercent = 100 - usedPercent;

      // Format: "31.1GB / 19.52(62%)GB / 11.56(38%)GB"
      document.getElementById("ramSummary").textContent = 
        total + " / " + used + "(" + usedPercent.toFixed(0) + "%) / " + free + "(" + freePercent.toFixed(0) + "%)";
      window.updateRamGraph(usedPercent);
    }
  } catch(err) {
    if (window.debugError) window.debugError('system', "Error refreshing RAM:", err);
    // Ensure timer is still running even on error
    if (window.startTimer) window.startTimer("ram");
  }
}

async function refreshDiskSingle(mountPoint) {
  try {
    const mount = mountPoint || "/";
    const res = await fetch("/api/disk?mount=" + encodeURIComponent(mount), {cache:"no-store"});
    const j = await res.json();

    const safeMount = mount.replace(/[^a-zA-Z0-9]/g, '_');
    const summaryEl = document.getElementById("diskSummary_" + safeMount);
    const errEl = document.getElementById("diskErr_" + safeMount);
    const graphEl = document.getElementById("diskGraph_" + safeMount);

    if (j.error) {
      if (errEl) errEl.textContent = j.error;
      if (summaryEl) summaryEl.textContent = "—";
      return;
    }

    if (j.percent !== undefined) {
      // Use formatted values from backend
      const total = j.totalFormatted || j.total;
      const used = j.usedFormatted || j.used;
      const free = j.freeFormatted || j.free;
      const usedPercent = j.percent;
      const freePercent = 100 - usedPercent;

      // Format: "31.1GB / 19.52(62%)GB / 11.56(38%)GB"
      if (summaryEl) {
        summaryEl.textContent = 
          total + " / " + used + "(" + usedPercent.toFixed(0) + "%) / " + free + "(" + freePercent.toFixed(0) + "%)";
      }
      if (errEl) errEl.textContent = "";
      if (graphEl && window.updateDiskGraph) {
        window.updateDiskGraph(usedPercent, safeMount);
      }
    }
  } catch(err) {
    if (window.debugError) window.debugError('system', "Error refreshing Disk:", err);
    const safeMount = (mountPoint || "/").replace(/[^a-zA-Z0-9]/g, '_');
    const errEl = document.getElementById("diskErr_" + safeMount);
    if (errEl) errEl.textContent = "Error loading disk";
  }
}

async function refreshAllDisks() {
  if (!diskModules || diskModules.length === 0) return;
  for (const mod of diskModules) {
    if (mod.enabled && mod.mountPoint) {
      await refreshDiskSingle(mod.mountPoint);
    }
  }
  window.startTimer("disk");
}

async function refreshCPUInfo() {
  try {
    const res = await fetch("/api/cpuid", {cache:"no-store"});
    const j = await res.json();

    const el = document.getElementById("cpuidContent");
    if (!el) return;

    // Update vendor icon/logo in title
    const titleEl = document.querySelector('[data-module="cpuid"] h3');
    if (!titleEl) {
      if (window.debugError) window.debugError('system', 'CPU Info: Title element not found');
      return;
    }

    // Remove existing vendor icon/text if any
    const existingVendor = titleEl.querySelector('.vendor-icon, .vendor-text');
    if (existingVendor) existingVendor.remove();

    // Find the header-icons div
    const headerIcons = titleEl.querySelector('.header-icons');
    if (!headerIcons) {
      if (window.debugError) window.debugError('system', 'CPU Info: Header icons element not found');
      return;
    }

    if (!j.vendor) {
      if (window.debugError) window.debugError('system', 'CPU Info: No vendor in response', j);
      return;
    }

    const vendorLower = j.vendor.toLowerCase();
    let vendorIcon = null;
    let iconClass = 'fab';

    // Check for vendor brand icons (Font Awesome Brands)
    // Note: Only Apple has a brand icon in Font Awesome, others will show as text
    if (vendorLower.includes('apple')) {
      vendorIcon = 'fa-apple';
    }

    if (vendorIcon) {
      // Show vendor logo icon (only for Apple)
      const iconEl = document.createElement('i');
      iconEl.className = `${iconClass} ${vendorIcon} vendor-icon ml-2 inline-block size-7 align-middle text-[28px] text-base-content`;
      titleEl.insertBefore(iconEl, headerIcons);
        if (window.debugLog) window.debugLog('system', 'CPU Info: Added vendor icon', vendorIcon, iconClass);
    } else {
      // Show vendor name as text (for AMD, Intel, RISC-V, etc.)
      const textEl = document.createElement('span');
      textEl.className = 'vendor-text ml-2 align-middle text-[0.75em] font-medium text-base-content';
      textEl.textContent = j.vendor;
      titleEl.insertBefore(textEl, headerIcons);
        if (window.debugLog) window.debugLog('system', 'CPU Info: Added vendor text', j.vendor);
    }

    let html = '';

    // CPU Name (no label, just the name)
    if (j.name) {
      html += window.cardRowHTML('', `${j.name}`, { mono: true });
    }

    // Family/Model/Stepping
    if (j.family !== undefined || j.model !== undefined || j.stepping !== undefined) {
      let fmsStr = '';
      if (j.family !== undefined) fmsStr += 'Family ' + j.family;
      if (j.model !== undefined) fmsStr += (fmsStr ? ', ' : '') + 'Model ' + j.model;
      if (j.stepping !== undefined) fmsStr += (fmsStr ? ', ' : '') + 'Stepping ' + j.stepping;
      html += window.cardRowHTML('Signature', `${fmsStr}`, { mono: true });
    }

    // Cores
    if (j.physicalCores !== undefined || j.virtualCores !== undefined) {
      const physical = j.physicalCores || 'N/A';
      const virtual = j.virtualCores || 'N/A';
      html += window.cardRowHTML('Cores', `${physical} physical / ${virtual} logical`, { mono: true });
    }

    // Hybrid CPU info (Intel P-core/E-core)
    if (j.hybridCPU && j.coreType) {
      html += window.cardRowHTML('Core Type', `${j.coreType} (Hybrid CPU)`, { mono: true });
    }

    // Cache info - special handling for L1
    if (j.cache && j.cache.length > 0) {
      let cacheHtml = '';
      let l1Data = null;
      let l1Instruction = null;
      const otherCaches = [];

      // Separate L1 caches
      j.cache.forEach((c) => {
        if (c.level === 1) {
          if (c.type && c.type.toLowerCase().includes('data')) {
            l1Data = c;
          } else if (c.type && c.type.toLowerCase().includes('instruction')) {
            l1Instruction = c;
          } else if (!l1Data && !l1Instruction) {
            // If no type specified, assume it's data or instruction based on order
            if (!l1Data) l1Data = c;
            else if (!l1Instruction) l1Instruction = c;
          }
        } else {
          otherCaches.push(c);
        }
      });

      // L1 cache - single line with Data and Instruction
      if (l1Data || l1Instruction) {
        const l1Parts = [];
        if (l1Data) {
          const sizeStr = l1Data.sizeKB >= 1024 ? (l1Data.sizeKB / 1024).toFixed(1) + ' MB' : l1Data.sizeKB + ' KB';
          l1Parts.push(`Data: ${sizeStr}`);
        }
        if (l1Instruction) {
          const sizeStr = l1Instruction.sizeKB >= 1024 ? (l1Instruction.sizeKB / 1024).toFixed(1) + ' MB' : l1Instruction.sizeKB + ' KB';
          l1Parts.push(`Instruction: ${sizeStr}`);
        }
        if (l1Parts.length > 0) {
          cacheHtml += window.cardRowHTML('L1', l1Parts.join(', '), { mono: true, group: true });
        }
      }

      // L2 and L3 caches
      otherCaches.forEach((c) => {
        const sizeStr = c.sizeKB >= 1024 ? (c.sizeKB / 1024).toFixed(1) + ' MB' : c.sizeKB + ' KB';
        const label = 'L' + c.level;
        const valueStr = c.type ? `${c.type}: ${sizeStr}` : sizeStr;
        cacheHtml += window.cardRowHTML(label, valueStr, { mono: true });
      });

      html += cacheHtml;
    }

    el.innerHTML = html || '<div class="text-muted">No CPU info available</div>';
  } catch(err) {
    if (window.debugError) window.debugError('system', "Error refreshing CPU Info:", err);
  }
}

async function refreshRAMInfo() {
  try {
    const res = await fetch("/api/raminfo", {cache:"no-store"});
    const j = await res.json();

    const el = document.getElementById("raminfoContent");
    if (!el) return;

    if (j.error) {
      el.innerHTML = window.cardNoteHTML(j.error);
      return;
    }

    let html = '';

    // Total Size
    if (j.totalSizeString) {
      html += window.cardRowHTML('Total Size', `${j.totalSizeString}`, { mono: true });
    }

    // Modules
    if (j.modules && j.modules.length > 0) {
      html += `<div class="${window.CARD_CLASS.rowGroup}"><div class="${window.CARD_CLASS.key}">Modules</div><div class="font-mono text-[0.9em] font-semibold">`;
      j.modules.forEach((module, idx) => {
        // First line: Size, Type, Form Factor, Max Speed/Current Speed
        const line1Parts = [];
        if (module.sizeString) line1Parts.push(module.sizeString);
        if (module.type) line1Parts.push(module.type);
        if (module.formFactor) line1Parts.push(module.formFactor);
        // Format speed: Always show both "Max/Current MHz" if both are available
        if (module.speed && module.configuredSpeed) {
          line1Parts.push(`${module.speed}/${module.configuredSpeed} MHz`);
        } else if (module.speedString) {
          line1Parts.push(module.speedString);
        } else if (module.speed) {
          line1Parts.push(`${module.speed} MHz`);
        } else if (module.configuredSpeed) {
          line1Parts.push(`${module.configuredSpeed} MHz`);
        }

        // Second line: Manufacturer, Part Number
        const line2Parts = [];
        if (module.manufacturer) line2Parts.push(module.manufacturer);
        if (module.partNumber) line2Parts.push(module.partNumber);

        const line1 = line1Parts.length > 0 ? line1Parts.join(' • ') : 'Unknown module';
        const line2 = line2Parts.length > 0 ? line2Parts.join(' • ') : '';

        html += `<div class="break-words not-last:mb-1.5">${line1}${line2 ? '<br>' + line2 : ''}</div>`;
      });
      html += `</div></div>`;
    }

    el.innerHTML = html || '<div class="text-muted">No RAM info available</div>';
  } catch(err) {
    if (window.debugError) window.debugError('system', "Error refreshing RAM Info:", err);
    const el = document.getElementById("raminfoContent");
    if (el) {
      el.innerHTML = window.cardNoteHTML('Error loading RAM info');
    }
  }
}

async function refreshFirmwareInfo() {
  try {
    const res = await fetch("/api/firmware", {cache:"no-store"});
    const j = await res.json();

    const el = document.getElementById("firmwareContent");
    if (!el) return;

    if (j.error) {
      el.innerHTML = window.cardNoteHTML(j.error);
      return;
    }

    let html = '';

    // Vendor
    if (j.vendor) {
      html += window.cardRowHTML('Vendor', `${j.vendor}`, { mono: true });
    }

    // Version
    if (j.version) {
      html += window.cardRowHTML('Version', `${j.version}`, { mono: true });
    }

    // Release Date
    if (j.releaseDate) {
      html += window.cardRowHTML('Release Date', `${j.releaseDate}`, { mono: true });
    }

    el.innerHTML = html || '<div class="text-muted">No firmware info available</div>';
  } catch(err) {
    if (window.debugError) window.debugError('system', "Error refreshing Firmware Info:", err);
    const el = document.getElementById("firmwareContent");
    if (el) {
      el.innerHTML = window.cardNoteHTML('Error loading firmware info');
    }
  }
}

async function refreshSystemInfo() {
  try {
    const res = await fetch("/api/systeminfo", {cache:"no-store"});
    const j = await res.json();

    const el = document.getElementById("systeminfoContent");
    if (!el) return;

    if (j.error) {
      el.innerHTML = window.cardNoteHTML(j.error);
      return;
    }

    let html = '';

    // Manufacturer
    if (j.manufacturer) {
      html += window.cardRowHTML('Manufacturer', `${j.manufacturer}`, { mono: true });
    }

    // Product Name
    if (j.productName) {
      html += window.cardRowHTML('Product', `${j.productName}`, { mono: true });
    }

    // Version
    if (j.version) {
      html += window.cardRowHTML('Version', `${j.version}`, { mono: true });
    }

    // Serial Number
    if (j.serialNumber) {
      html += window.cardRowHTML('Serial Number', `${j.serialNumber}`, { mono: true });
    }

    // UUID
    if (j.uuid) {
      html += window.cardRowHTML('UUID', `${j.uuid}`, { mono: true });
    }

    // Wake Up Type
    if (j.wakeUpType) {
      html += window.cardRowHTML('Wake Up Type', `${j.wakeUpType}`, { mono: true });
    }

    // SKU Number
    if (j.skuNumber) {
      html += window.cardRowHTML('SKU', `${j.skuNumber}`, { mono: true });
    }

    // Family
    if (j.family) {
      html += window.cardRowHTML('Family', `${j.family}`, { mono: true });
    }

    el.innerHTML = html || '<div class="text-muted">No system info available</div>';
  } catch(err) {
    if (window.debugError) window.debugError('system', "Error refreshing System Info:", err);
    const el = document.getElementById("systeminfoContent");
    if (el) {
      el.innerHTML = window.cardNoteHTML('Error loading system info');
    }
  }
}

async function refreshBaseboardInfo() {
  try {
    const res = await fetch("/api/baseboard", {cache:"no-store"});
    const j = await res.json();

    const el = document.getElementById("baseboardContent");
    if (!el) return;

    if (j.error) {
      el.innerHTML = window.cardNoteHTML(j.error);
      return;
    }

    let html = '';

    // Manufacturer
    if (j.manufacturer) {
      html += window.cardRowHTML('Manufacturer', `${j.manufacturer}`, { mono: true });
    }

    // Product
    if (j.product) {
      html += window.cardRowHTML('Product', `${j.product}`, { mono: true });
    }

    // Version
    if (j.version) {
      html += window.cardRowHTML('Version', `${j.version}`, { mono: true });
    }

    // Serial Number
    if (j.serialNumber) {
      html += window.cardRowHTML('Serial Number', `${j.serialNumber}`, { mono: true });
    }

    // Asset Tag
    if (j.assetTag) {
      html += window.cardRowHTML('Asset Tag', `${j.assetTag}`, { mono: true });
    }

    // Location in Chassis
    if (j.locationInChassis) {
      html += window.cardRowHTML('Location', `${j.locationInChassis}`, { mono: true });
    }

    // Board Type
    if (j.boardType) {
      html += window.cardRowHTML('Board Type', `${j.boardType}`, { mono: true });
    }

    // Feature Flags
    if (j.featureFlags && j.featureFlags.length > 0) {
      html += window.cardRowHTML('Features', `${j.featureFlags.join(', ')}`, { mono: true });
    }

    el.innerHTML = html || '<div class="text-muted">No baseboard info available</div>';
  } catch(err) {
    if (window.debugError) window.debugError('system', "Error refreshing Baseboard Info:", err);
    const el = document.getElementById("baseboardContent");
    if (el) {
      el.innerHTML = window.cardNoteHTML('Error loading baseboard info');
    }
  }
}

// Render disk modules dynamically
function renderDiskModules() {
  const container = document.getElementById('diskModulesContainer');
  if (!container) return;
  container.innerHTML = '';

  diskModules.forEach((mod, index) => {
    if (!mod.enabled) return;

    // Check if the card already exists in the DOM (in the grid or elsewhere)
    const existingCard = document.querySelector(`[data-module="${mod.id}"]`);
    if (existingCard) return;

    const safeMount = mod.mountPoint.replace(/[^a-zA-Z0-9]/g, '_');
    const displayName = mod.mountPoint === '/' ? 'Disk' : `Disk ${mod.mountPoint}`;

    const card = document.createElement('div');
    card.className = window.CARD_CLASS.span4;
    card.setAttribute('data-module', mod.id);
    card.setAttribute('draggable', 'true');

    // First disk module gets the main disk timer
    const hasTimer = index === 0;
    const timerId = hasTimer ? 'diskTimer' : '';

    card.innerHTML = window.cardHeaderHTML({ icon: 'fa-hdd', titleHtml: displayName, timerId }) + `
      <div class="flex flex-col gap-1">
        <div class="text-[0.75em] text-muted">Total / Used (%) / Free (%)</div>
        <div class="font-mono font-semibold" id="diskSummary_${safeMount}">—</div>
      </div>
      <div class="${window.CARD_NOTE_CLASS.muted}" id="diskErr_${safeMount}"></div>
      <div class="usage-graph" id="diskGraph_${safeMount}"></div>
    `;

    container.appendChild(card);

    // Initialize graph for this disk
    if (window.initGraphs) {
      window.initGraphs();
    }

    // Add double-click handler for the timer (first module only)
    if (hasTimer) {
      const timerEl = document.getElementById('diskTimer');
      if (timerEl) {
        timerEl.addEventListener('dblclick', (e) => {
          e.preventDefault();
          e.stopPropagation();
          refreshAllDisks();
        });
      }
    }
  });

  if (window.initDragAndDrop) {
    setTimeout(() => window.initDragAndDrop(), 50);
  }

  refreshAllDisks();
}

// Render disk module list in preferences
function renderDiskModuleList() {
  const list = document.getElementById('diskModuleList');
  if (!list) return;
  list.innerHTML = '';

  if (!diskModules || diskModules.length === 0) {
    list.innerHTML = window.prefEmptyHTML('No disk modules added yet. Click "Add" to create one.');
    return;
  }

  diskModules.forEach((mod, index) => {
    const item = document.createElement('div');
    item.className = window.PREF_CLASS.item + (mod.enabled ? '' : ' disabled');
    item.innerHTML = `
      <div class="${window.PREF_CLASS.itemIcon}"><i class="fas fa-hdd"></i></div>
      <div class="${window.PREF_CLASS.itemInfo}">
        <div class="${window.PREF_CLASS.itemName}">${mod.mountPoint === '/' ? 'Disk (Root)' : mod.mountPoint}</div>
        <div class="${window.PREF_CLASS.itemDesc}">${mod.mountPoint}</div>
      </div>
      <div class="${window.PREF_CLASS.itemControls}">
        ${window.layoutSystem && window.layoutSystem.getModuleHeightModeSelectHtml ? window.layoutSystem.getModuleHeightModeSelectHtml(mod.id) : ''}
        <button class="${window.PREF_CLASS.iconBtn} edit-disk-btn" data-index="${index}"><i class="fas fa-edit"></i></button>
        <button class="${window.PREF_CLASS.iconBtn} delete-disk-btn" data-index="${index}"><i class="fas fa-trash"></i></button>
        <input type="checkbox" class="${window.PREF_CLASS.toggle}" ${mod.enabled ? 'checked' : ''} data-index="${index}" title="Enable/disable">
      </div>
    `;
    list.appendChild(item);

    if (window.createGraphOptions) {
      item.querySelector('.module-info').append(window.createGraphOptions(mod.id));
    }

    const checkbox = item.querySelector('input[type="checkbox"]');
    checkbox.addEventListener('change', () => {
      diskModules[index].enabled = checkbox.checked;
      item.classList.toggle('disabled', !checkbox.checked);
      saveDiskModules();
      renderDiskModules();
    });

    const heightModeSelect = item.querySelector('.module-height-mode-select');
    if (heightModeSelect) {
      heightModeSelect.addEventListener('change', () => {
        if (window.layoutSystem && window.layoutSystem.setModuleHeightMode) {
          window.layoutSystem.setModuleHeightMode(mod.id, heightModeSelect.value);
          if (window.layoutSystem.applyModuleHeights) window.layoutSystem.applyModuleHeights();
        }
      });
    }

    const editBtn = item.querySelector('.edit-disk-btn');
    editBtn.addEventListener('click', () => {
      showDiskEditDialog(index);
    });

    const deleteBtn = item.querySelector('.delete-disk-btn');
    deleteBtn.addEventListener('click', async () => {
      const confirmed = await window.popup.confirm(`Delete disk module "${mod.mountPoint === '/' ? 'Disk (Root)' : mod.mountPoint}"?`, 'Confirm Delete');
      if (confirmed) {
        diskModules.splice(index, 1);
        saveDiskModules();
        renderDiskModuleList();
        renderDiskModules();
      }
    });
  });
}

function showDiskEditDialog(index) {
  const mod = index >= 0 ? diskModules[index] : { id: '', mountPoint: '', enabled: true };
  const isNew = index < 0;

  // Fetch available disks first
  fetch('/api/disks', {cache:"no-store"})
    .then(async res => {
      const data = await res.json();
      if (data.error || !data.partitions || data.partitions.length === 0) {
        await window.popup.alert('No disks available', 'No Disks');
        return;
      }
      return data;
    })
    .then(data => {
      if (!data) return;

      const mountPointOptions = data.partitions.map(partition => ({
        value: partition.mountPoint,
        label: `${partition.mountPoint} (${partition.device}, ${partition.fsType})`
      }));

      const fields = [
        {
          id: 'mountPoint',
          label: 'Mount Point',
          type: 'select',
          options: [
            { value: '', label: 'Select a disk...' },
            ...mountPointOptions
          ],
          required: true
        }
      ];

      showModuleEditDialog({
        title: `${isNew ? 'Add' : 'Edit'} Disk Module`,
        icon: 'fas fa-hdd',
        fields: fields,
        values: {
          mountPoint: mod.mountPoint || ''
        },
        onSave: async (formData) => {
          const mountPoint = formData.mountPoint.trim();

          if (!mountPoint) {
            await window.popup.alert('Mount point is required', 'Input Required');
            return;
          }

          if (isNew) {
            const safeMount = mountPoint.replace(/[^a-zA-Z0-9]/g, '_');
            const exists = diskModules.find(m => m.mountPoint === mountPoint);
            if (exists) {
              await window.popup.alert('This disk is already added', 'Duplicate');
              return;
            }
            diskModules.push({
              id: 'disk-' + safeMount,
              mountPoint: mountPoint,
              enabled: true
            });
          } else {
            const safeMount = mountPoint.replace(/[^a-zA-Z0-9]/g, '_');
            const exists = diskModules.find((m, i) => m.mountPoint === mountPoint && i !== index);
            if (exists) {
              await window.popup.alert('This disk is already added', 'Duplicate');
              return;
            }
            diskModules[index].mountPoint = mountPoint;
            diskModules[index].id = 'disk-' + safeMount;
          }

          saveDiskModules();
          window.diskModules = diskModules;
          renderDiskModuleList();
          renderDiskModules();
          // Force layout system to pick up new modules
          if (window.layoutSystem && window.layoutSystem.renderLayout) {
            setTimeout(() => {
              window.layoutSystem.renderLayout();
              if (window.initDragAndDrop) window.initDragAndDrop();
            }, 200);
          }
        }
      });
    })
    .catch(async err => {
      if (window.debugError) window.debugError('system', 'Error fetching disks:', err);
      await window.popup.alert('Error loading disks', 'Error');
    });
}

function initDisk() {
  const addBtn = document.getElementById('addDiskBtn');
  if (addBtn) {
    addBtn.addEventListener('click', () => {
      showDiskEditDialog(-1);
    });
  }

  const prefsBtn = document.getElementById('prefsBtn');
  if (prefsBtn) {
    prefsBtn.addEventListener('click', () => {
      renderDiskModuleList();
    });
  }

  renderDiskModules();
}

// Export to window
window.refreshCPU = refreshCPU;
window.refreshRAM = refreshRAM;
window.refreshDisk = refreshAllDisks;
window.refreshDiskSingle = refreshDiskSingle;
window.refreshAllDisks = refreshAllDisks;
window.renderDiskModules = renderDiskModules;
window.renderDiskModuleList = renderDiskModuleList;
window.refreshCPUInfo = refreshCPUInfo;
window.refreshRAMInfo = refreshRAMInfo;
window.refreshFirmwareInfo = refreshFirmwareInfo;
window.refreshSystemInfo = refreshSystemInfo;
window.refreshBaseboardInfo = refreshBaseboardInfo;
window.diskModules = diskModules;
window.saveDiskModules = saveDiskModules;
window.initDisk = initDisk;
