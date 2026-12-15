// Quicklinks module

const defaultQuicklinks = [
  { id: 'ql-1', title: 'Router', url: 'http://192.168.1.1', icon: 'fa-network-wired' }
];

let quicklinks = [];
let quicklinksLayout = 1;
let quicklinksIconsOnly = false;
let quicklinksEqualSize = false;

// Load from localStorage
(function() {
  try {
    const saved = window.loadFromStorage('quicklinks');
    if (saved) {
      quicklinks = saved;
    } else {
      quicklinks = defaultQuicklinks;
    }
  } catch (e) {
    quicklinks = defaultQuicklinks;
  }

  try {
    const savedLayout = window.loadFromStorage('quicklinksLayout');
    if (savedLayout !== null && savedLayout !== undefined) {
      quicklinksLayout = typeof savedLayout === 'number' ? savedLayout : parseInt(savedLayout) || 1;
    }
  } catch (e) {}

  try {
    const savedIconsOnly = window.loadFromStorage('quicklinksIconsOnly');
    if (savedIconsOnly !== null && savedIconsOnly !== undefined) {
      // Handle both string and boolean values
      if (typeof savedIconsOnly === 'boolean') {
        quicklinksIconsOnly = savedIconsOnly;
      } else {
        quicklinksIconsOnly = savedIconsOnly === 'true' || savedIconsOnly === true;
      }
    }
  } catch (e) {}

  try {
    const savedEqualSize = window.loadFromStorage('quicklinksEqualSize');
    if (savedEqualSize !== null && savedEqualSize !== undefined) {
      // Handle both string and boolean values
      if (typeof savedEqualSize === 'boolean') {
        quicklinksEqualSize = savedEqualSize;
      } else {
        quicklinksEqualSize = savedEqualSize === 'true' || savedEqualSize === true;
      }
    }
  } catch (e) {}
})();

// Function to reload quicklinks settings after backend sync
function reloadQuicklinksSettings() {
  try {
    const savedIconsOnly = window.loadFromStorage('quicklinksIconsOnly');
    if (savedIconsOnly !== null && savedIconsOnly !== undefined) {
      if (typeof savedIconsOnly === 'boolean') {
        quicklinksIconsOnly = savedIconsOnly;
      } else {
        quicklinksIconsOnly = savedIconsOnly === 'true' || savedIconsOnly === true;
      }
    }
  } catch (e) {}

  try {
    const savedEqualSize = window.loadFromStorage('quicklinksEqualSize');
    if (savedEqualSize !== null && savedEqualSize !== undefined) {
      if (typeof savedEqualSize === 'boolean') {
        quicklinksEqualSize = savedEqualSize;
      } else {
        quicklinksEqualSize = savedEqualSize === 'true' || savedEqualSize === true;
      }
    }
  } catch (e) {}

  // Re-render quicklinks with updated settings
  if (window.renderQuicklinks) {
    window.renderQuicklinks();
  }
  
  // Update checkbox states if preferences modal is open
  updateEqualSizeCheckboxState();
  const iconsOnlyCheckbox = document.getElementById('quicklinksIconsOnly');
  if (iconsOnlyCheckbox) {
    iconsOnlyCheckbox.checked = quicklinksIconsOnly;
  }
  const equalSizeCheckbox = document.getElementById('quicklinksEqualSize');
  if (equalSizeCheckbox) {
    equalSizeCheckbox.checked = quicklinksEqualSize;
  }
}

function saveQuicklinks() {
  try {
    window.saveToStorage('quicklinks', quicklinks);
  } catch (e) {}
}

function saveQuicklinksLayout(cols) {
  quicklinksLayout = cols;
  try {
    // Save as number
    window.saveToStorage('quicklinksLayout', cols);
  } catch (e) {}
}

function updateLayoutButtons() {
  const buttons = document.querySelectorAll('.layout-btn');
  buttons.forEach(btn => {
    const cols = parseInt(btn.dataset.cols);
    btn.classList.toggle('active', cols === quicklinksLayout);
  });
}

// Favicon cache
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

async function fetchAndCacheFavicon(url) {
  const cache = getFaviconCache();
  const cacheKey = new URL(url).origin;

  if (cache[cacheKey] && cache[cacheKey].expires > Date.now()) {
    return cache[cacheKey].data;
  }

  try {
    const res = await fetch('/api/favicon?url=' + encodeURIComponent(url));
    const data = await res.json();

    if (data.favicon) {
      cache[cacheKey] = {
        data: data.favicon,
        expires: Date.now() + (7 * 24 * 60 * 60 * 1000)
      };
      saveFaviconCache(cache);
      return data.favicon;
    }
  } catch (e) {
    if (window.debugError) window.debugError('quicklinks', 'Error fetching favicon:', e);
  }

  return null;
}

// Classes for the Quick Links card. Text tiles and icon tiles use the column setting; equal-size
// icon tiles are squares that wrap.
const QUICKLINKS_GRID_CLASS = {
  1: 'grid grid-cols-1 gap-2',
  2: 'grid grid-cols-2 gap-2',
  3: 'grid grid-cols-3 gap-2',
  equalSize: 'flex flex-wrap gap-2'
};
const QUICKLINKS_TILE_CLASS = {
  text: 'flex w-full min-w-0 items-center gap-2 overflow-hidden rounded-selector border border-line bg-base-300 px-2.5 py-2 transition-colors hover:border-primary',
  icon: 'flex w-full min-w-0 items-center justify-center gap-2 overflow-hidden rounded-selector border border-line bg-base-300 p-2 transition-colors hover:border-primary',
  equalSize: 'flex aspect-square flex-none items-center justify-center overflow-hidden rounded-selector border border-line bg-base-300 p-2 transition-colors hover:border-primary'
};
const QUICKLINKS_LINK_CLASS = {
  text: 'flex min-w-0 flex-1 items-center gap-1.5 overflow-hidden text-[13px] text-base-content no-underline hover:text-primary',
  icon: 'flex min-w-0 flex-1 items-center justify-center gap-1.5 overflow-hidden text-[13px] text-base-content no-underline hover:text-primary'
};
const QUICKLINKS_ICON_CLASS = 'flex size-3.5 shrink-0 items-center justify-center text-sm text-primary';
const QUICKLINKS_TITLE_CLASS = 'min-w-0 shrink truncate';

function quicklinkIconHTML(inner) {
  return '<span class="' + QUICKLINKS_ICON_CLASS + '">' + inner + '</span>';
}

function quicklinkFaviconHTML(src) {
  return '<img class="size-3.5 shrink-0" src="' + src + '" width="14" height="14">';
}

function quicklinkTitleHTML(title) {
  return quicklinksIconsOnly ? '' : '<span class="' + QUICKLINKS_TITLE_CLASS + '">' + title + '</span>';
}

function renderQuicklinks() {
  const container = document.getElementById('quicklinksContainer');
  if (!container) return;

  if (quicklinks.length === 0) {
    container.innerHTML = window.cardNoteHTML('Add links in Preferences → Quicklinks');
    return;
  }

  container.innerHTML = '';
  const grid = document.createElement('div');
  const equalSize = quicklinksIconsOnly && quicklinksEqualSize;
  grid.className = equalSize ? QUICKLINKS_GRID_CLASS.equalSize : (QUICKLINKS_GRID_CLASS[quicklinksLayout] || QUICKLINKS_GRID_CLASS[1]);
  const tileClass = equalSize ? QUICKLINKS_TILE_CLASS.equalSize : (quicklinksIconsOnly ? QUICKLINKS_TILE_CLASS.icon : QUICKLINKS_TILE_CLASS.text);
  const linkClass = quicklinksIconsOnly ? QUICKLINKS_LINK_CLASS.icon : QUICKLINKS_LINK_CLASS.text;

  quicklinks.forEach(link => {
    const item = document.createElement('div');
    item.className = tileClass;

    const a = document.createElement('a');
    a.className = linkClass;
    a.href = link.url;
    a.target = '_blank';
    a.rel = 'noreferrer';
    if (quicklinksIconsOnly) {
      a.title = link.title; // Use title as tooltip when icons only
    }

    if (link.icon) {
      a.innerHTML = quicklinkIconHTML('<i class="fas ' + link.icon + '"></i>') + quicklinkTitleHTML(link.title);
    } else {
      const cache = getFaviconCache();
      try {
        const cacheKey = new URL(link.url).origin;
        if (cache[cacheKey] && cache[cacheKey].expires > Date.now()) {
          a.innerHTML = quicklinkIconHTML(quicklinkFaviconHTML(cache[cacheKey].data)) + quicklinkTitleHTML(link.title);
        } else {
          const iconSpan = document.createElement('span');
          iconSpan.className = QUICKLINKS_ICON_CLASS;
          iconSpan.innerHTML = '<i class="fas fa-spinner fa-spin"></i>';
          if (!quicklinksIconsOnly) {
            const titleSpan = document.createElement('span');
            titleSpan.className = QUICKLINKS_TITLE_CLASS;
            titleSpan.textContent = link.title;
            a.appendChild(titleSpan);
          }
          a.appendChild(iconSpan);

          fetchAndCacheFavicon(link.url).then(favicon => {
            if (favicon) {
              iconSpan.innerHTML = quicklinkFaviconHTML(favicon);
            } else {
              iconSpan.innerHTML = '<i class="fas fa-link"></i>';
            }
          });
        }
      } catch (e) {
        a.innerHTML = quicklinkIconHTML('<i class="fas fa-link"></i>') + quicklinkTitleHTML(link.title);
      }
    }

    item.appendChild(a);
    grid.appendChild(item);
  });

  container.appendChild(grid);
}

function moveQuicklinkUp(index) {
  if (window.moveArrayItemUp && window.moveArrayItemUp(quicklinks, index)) {
    saveQuicklinks();
    renderQuicklinksList();
    renderQuicklinks();
  }
}

function moveQuicklinkDown(index) {
  if (window.moveArrayItemDown && window.moveArrayItemDown(quicklinks, index)) {
    saveQuicklinks();
    renderQuicklinksList();
    renderQuicklinks();
  }
}

function moveQuicklink(fromIndex, toIndex) {
  if (window.moveArrayItem && window.moveArrayItem(quicklinks, fromIndex, toIndex)) {
    saveQuicklinks();
    renderQuicklinksList();
    renderQuicklinks();
  }
}

// The link list in preferences: up to three compact rows to a line. module-item and drag-handle are
// hooks for setupDragAndDrop; dragging and drag-over are set while a row is dragged.
const QUICKLINKS_PREF_CLASS = {
  grid: 'grid grid-cols-1 gap-3 sm:grid-cols-2 2xl:grid-cols-3',
  item: 'module-item flex w-full min-w-0 items-center gap-2 overflow-hidden rounded-field border border-line bg-base-100 px-2 py-1.5 transition-colors hover:border-primary [&.drag-over]:-mt-0.5 [&.drag-over]:border-t-2 [&.drag-over]:border-t-primary [&.dragging]:cursor-grabbing [&.dragging]:opacity-50',
  handle: 'drag-handle flex size-4 shrink-0 cursor-grab items-center justify-center text-[10px] text-muted active:cursor-grabbing',
  icon: 'flex size-6 shrink-0 items-center justify-center rounded-field bg-primary/10 text-xs text-primary',
  info: 'module-info min-w-0 flex-1 overflow-hidden',
  name: 'truncate text-xs font-semibold',
  controls: 'flex shrink-0 items-center gap-1',
  button: 'd-btn d-btn-xs d-btn-square border-line bg-base-100 font-normal hover:border-primary hover:text-primary'
};

function renderQuicklinksList() {
  const list = document.getElementById('quicklinksList');
  if (!list) return;
  list.innerHTML = '';

  if (quicklinks.length === 0) {
    list.innerHTML = window.prefEmptyHTML('No quicklinks yet. Click "Add" to create one.');
    return;
  }

  // Create a grid container for 3-column layout
  const grid = document.createElement('div');
  grid.className = QUICKLINKS_PREF_CLASS.grid;

  quicklinks.forEach((link, index) => {
    const item = document.createElement('div');
    item.className = QUICKLINKS_PREF_CLASS.item;
    item.draggable = true;
    item.dataset.index = index;
    const canMoveUp = index > 0;
    const canMoveDown = index < quicklinks.length - 1;
    item.innerHTML = `
      <div class="${QUICKLINKS_PREF_CLASS.handle}" title="Drag to reorder">
        <i class="fas fa-grip-vertical"></i>
      </div>
      <div class="${QUICKLINKS_PREF_CLASS.icon}"><i class="fas ${link.icon || 'fa-link'}"></i></div>
      <div class="${QUICKLINKS_PREF_CLASS.info}">
        <div class="${QUICKLINKS_PREF_CLASS.name}">${link.title}</div>
      </div>
      <div class="${QUICKLINKS_PREF_CLASS.controls}">
        <button class="${QUICKLINKS_PREF_CLASS.button} move-ql-up-btn" data-index="${index}" ${!canMoveUp ? 'disabled' : ''} title="Move up">
          <i class="fas fa-arrow-up"></i>
        </button>
        <button class="${QUICKLINKS_PREF_CLASS.button} move-ql-down-btn" data-index="${index}" ${!canMoveDown ? 'disabled' : ''} title="Move down">
          <i class="fas fa-arrow-down"></i>
        </button>
        <button class="${QUICKLINKS_PREF_CLASS.button} edit-ql-btn" data-index="${index}"><i class="fas fa-edit"></i></button>
        <button class="${QUICKLINKS_PREF_CLASS.button} delete-ql-btn" data-index="${index}"><i class="fas fa-trash"></i></button>
      </div>
    `;
    list.appendChild(item);

    // Setup drag and drop using common function
    if (window.setupDragAndDrop) {
      window.setupDragAndDrop(item, index, quicklinks, (fromIndex, toIndex) => {
        moveQuicklink(fromIndex, toIndex);
      }, () => {
        saveQuicklinks();
        renderQuicklinksList();
        renderQuicklinks();
      });
    }

    // Setup move buttons using common function
    if (window.setupMoveButtons) {
      window.setupMoveButtons(item, index, quicklinks.length,
        'move-ql-up-btn', 'move-ql-down-btn',
        () => moveQuicklinkUp(index),
        () => moveQuicklinkDown(index)
      );
    }

    item.querySelector('.edit-ql-btn').addEventListener('click', () => {
      editQuicklink(index);
    });

    item.querySelector('.delete-ql-btn').addEventListener('click', async () => {
      const confirmed = await window.popup.confirm('Delete quicklink "' + link.title + '"?', 'Confirm Delete');
      if (confirmed) {
        quicklinks.splice(index, 1);
        saveQuicklinks();
        renderQuicklinksList();
        renderQuicklinks();
      }
    });
    
    grid.appendChild(item);
  });
  
  list.appendChild(grid);
}

function showQuicklinkEditDialog(index) {
  const link = index >= 0 ? quicklinks[index] : { title: '', url: '', icon: '' };
  const isNew = index < 0;

  const fields = [
    {
      id: 'title',
      label: 'Title',
      type: 'text',
      placeholder: 'e.g., Router',
      required: true
    },
    {
      id: 'url',
      label: 'URL',
      type: 'text',
      placeholder: 'e.g., http://192.168.1.1',
      required: true
    },
    {
      id: 'icon',
      label: 'Icon',
      type: 'select',
      options: [
        { value: '', label: 'Use favicon' },
        { value: 'fa-network-wired', label: 'Network' },
        { value: 'fa-server', label: 'Server' },
        { value: 'fa-hdd', label: 'Storage' },
        { value: 'fa-database', label: 'Database' },
        { value: 'fa-cloud', label: 'Cloud' },
        { value: 'fa-home', label: 'Home' },
        { value: 'fa-cog', label: 'Settings' },
        { value: 'fa-chart-line', label: 'Charts' },
        { value: 'fa-router', label: 'Router' },
        { value: 'fa-wifi', label: 'WiFi' },
        { value: 'fa-shield-alt', label: 'Security' },
        { value: 'fa-camera', label: 'Camera' },
        { value: 'fa-music', label: 'Music' },
        { value: 'fa-play', label: 'Media' },
        { value: 'fa-envelope', label: 'Mail' },
        { value: 'fa-user', label: 'User' },
        { value: 'fa-users', label: 'Users' },
        { value: 'fa-globe', label: 'Web' },
        { value: 'fa-code', label: 'Code' },
        { value: 'fa-terminal', label: 'Terminal' }
      ],
      required: false
    }
  ];

  showModuleEditDialog({
    title: `${isNew ? 'Add' : 'Edit'} Quick Link`,
    icon: 'fas fa-link',
    fields: fields,
    values: link,
    onSave: async (formData) => {
      const title = formData.title.trim();
      const url = formData.url.trim();
      const icon = formData.icon;

      if (!title || !url) {
        await window.popup.alert('Please enter a title and URL', 'Input Required');
        return;
      }

      const linkData = {
        id: isNew ? 'ql-' + Date.now() : link.id,
        title: title,
        url: url,
        icon: icon
      };

      if (isNew) {
        quicklinks.push(linkData);
      } else {
        quicklinks[index] = linkData;
      }

      saveQuicklinks();
      renderQuicklinks();
      renderQuicklinksList();
    }
  });
}

function editQuicklink(index) {
  showQuicklinkEditDialog(index);
}

function saveQuicklinksIconsOnly(enabled) {
  quicklinksIconsOnly = enabled;
  try {
    // Save as boolean (will be JSON stringified by saveToStorage)
    window.saveToStorage('quicklinksIconsOnly', enabled);
  } catch (e) {}
  // Update equal size checkbox state
  updateEqualSizeCheckboxState();
}

function saveQuicklinksEqualSize(enabled) {
  quicklinksEqualSize = enabled;
  try {
    // Save as boolean (will be JSON stringified by saveToStorage)
    window.saveToStorage('quicklinksEqualSize', enabled);
  } catch (e) {}
}

function updateEqualSizeCheckboxState() {
  const equalSizeCheckbox = document.getElementById('quicklinksEqualSize');
  const equalSizeLabel = document.getElementById('quicklinksEqualSizeLabel');
  if (equalSizeCheckbox && equalSizeLabel) {
    if (quicklinksIconsOnly) {
      equalSizeCheckbox.disabled = false;
      equalSizeLabel.style.opacity = '1';
      equalSizeLabel.style.pointerEvents = 'auto';
    } else {
      equalSizeCheckbox.disabled = true;
      equalSizeCheckbox.checked = false;
      quicklinksEqualSize = false;
      saveQuicklinksEqualSize(false);
      equalSizeLabel.style.opacity = '0.5';
      equalSizeLabel.style.pointerEvents = 'none';
    }
  }
}

function initQuicklinks() {
  // Icons Only checkbox
  const iconsOnlyCheckbox = document.getElementById('quicklinksIconsOnly');
  if (iconsOnlyCheckbox) {
    iconsOnlyCheckbox.checked = quicklinksIconsOnly;
    iconsOnlyCheckbox.addEventListener('change', () => {
      saveQuicklinksIconsOnly(iconsOnlyCheckbox.checked);
      renderQuicklinks();
    });
  }

  // Equal Size checkbox
  const equalSizeCheckbox = document.getElementById('quicklinksEqualSize');
  if (equalSizeCheckbox) {
    equalSizeCheckbox.checked = quicklinksEqualSize;
    equalSizeCheckbox.addEventListener('change', () => {
      saveQuicklinksEqualSize(equalSizeCheckbox.checked);
      renderQuicklinks();
    });
  }

  // Update equal size checkbox state on init
  updateEqualSizeCheckboxState();

  // Layout buttons
  document.querySelectorAll('.layout-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const cols = parseInt(btn.dataset.cols);
      saveQuicklinksLayout(cols);
      updateLayoutButtons();
      renderQuicklinks();
    });
  });

  // Observe modal for layout button updates
  const prefsModal = document.getElementById('prefsModal');
  if (prefsModal) {
    const observer = new MutationObserver(() => {
      if (prefsModal.classList.contains('active')) {
        updateLayoutButtons();
        if (iconsOnlyCheckbox) {
          iconsOnlyCheckbox.checked = quicklinksIconsOnly;
        }
        if (equalSizeCheckbox) {
          equalSizeCheckbox.checked = quicklinksEqualSize;
        }
        updateEqualSizeCheckboxState();
      }
    });
    observer.observe(prefsModal, { attributes: true, attributeFilter: ['class'] });
  }

  // Add button
  const addBtn = document.getElementById('addQuicklinkBtn');
  if (addBtn) {
    addBtn.addEventListener('click', () => {
      editQuicklink(-1);
    });
  }

  const qlCardAdd = document.getElementById('qlCardAddBtn');
  if (qlCardAdd) {
    qlCardAdd.addEventListener('click', () => {
      showQuicklinkEditDialog(-1);
    });
  }

  renderQuicklinks();
}

// Export to window
window.quicklinks = quicklinks;
window.saveQuicklinks = saveQuicklinks;
window.renderQuicklinks = renderQuicklinks;
window.renderQuicklinksList = renderQuicklinksList;
window.initQuicklinks = initQuicklinks;
window.showQuicklinkEditDialog = showQuicklinkEditDialog;
window.reloadQuicklinksSettings = reloadQuicklinksSettings;