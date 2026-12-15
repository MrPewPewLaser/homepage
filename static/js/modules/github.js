// GitHub module

const defaultGitHubModules = [
  { id: 'github-1', accountType: 'user', displayType: 'repos', name: 'Earentir', url: 'https://github.com/Earentir', enabled: true, sort: 'created', order: 'desc' },
  { id: 'github-2', accountType: 'org', displayType: 'repos', name: 'network-plane', url: 'https://github.com/network-plane', enabled: true, sort: 'created', order: 'desc' }
];

// Sort options based on display type
const githubSortOptions = {
  repos: [
    { value: 'created', label: 'Created Date' },
    { value: 'updated', label: 'Updated Date' },
    { value: 'pushed', label: 'Last Push' },
    { value: 'full_name', label: 'Name' }
  ],
  prs: [
    { value: 'created', label: 'Created Date' },
    { value: 'updated', label: 'Updated Date' },
    { value: 'popularity', label: 'Popularity' },
    { value: 'long-running', label: 'Long Running' }
  ],
  commits: [
    { value: 'date', label: 'Commit Date' }
  ],
  issues: [
    { value: 'created', label: 'Created Date' },
    { value: 'updated', label: 'Updated Date' },
    { value: 'comments', label: 'Comments' }
  ],
  stats: [
    { value: 'created', label: 'Created Date' }
  ]
};

const githubOrderOptions = [
  { value: 'desc', label: 'Descending' },
  { value: 'asc', label: 'Ascending' }
];

const githubDisplayTypes = {
  repos: { name: 'Repositories', icon: 'fa-folder', desc: 'Show recent repositories' },
  prs: { name: 'Pull Requests', icon: 'fa-code-branch', desc: 'Show open pull requests' },
  commits: { name: 'Commits', icon: 'fa-code-commit', desc: 'Show recent commits' },
  stats: { name: 'Stats', icon: 'fa-chart-bar', desc: 'Show repository statistics' },
  issues: { name: 'Issues', icon: 'fa-exclamation-circle', desc: 'Show open issues' }
};

let githubModules = [];
try {
  const saved = window.loadFromStorage('githubModules');
  // Must accept [] — otherwise deleting all modules reverts to defaults on next load.
  if (Array.isArray(saved)) {
    githubModules = saved;
  } else {
    githubModules = defaultGitHubModules;
  }
} catch (e) {
  githubModules = defaultGitHubModules;
}

function saveGitHubModules() {
  window.saveToStorage('githubModules', githubModules);
}

// GitHub data cache functions
function getGitHubCache() {
  try {
    const cache = window.loadFromStorage('githubDataCache');
    return cache || {};
  } catch (e) {
    return {};
  }
}

function saveGitHubCache(cache) {
  try {
    window.saveToStorage('githubDataCache', cache);
  } catch (e) {
    if (window.debugError) window.debugError('github', 'Error saving GitHub cache:', e);
  }
}

function getCachedGitHubData(moduleId, displayType) {
  const cacheKey = `${moduleId}-${displayType}`;
  const cache = getGitHubCache();
  const cached = cache[cacheKey];
  if (cached) {
    const cacheAge = Date.now() - cached.timestamp;
    const timer = window.timers && window.timers.github;
    const maxAge = timer ? timer.interval : 900000; // Default 15 minutes
    if (cacheAge < maxAge) {
      return cached.data;
    }
    delete cache[cacheKey];
    saveGitHubCache(cache);
  }
  return null;
}

function setCachedGitHubData(moduleId, displayType, data) {
  const cacheKey = `${moduleId}-${displayType}`;
  const cache = getGitHubCache();
  cache[cacheKey] = {
    data: data,
    timestamp: Date.now()
  };
  saveGitHubCache(cache);
}

// Classes for the lists of repositories, pull requests, commits and issues.
const GITHUB_ITEM_CLASS = {
  item: 'border-t border-line py-2.5 first:border-t-0 first:pt-0 last:pb-0',
  name: 'mb-1 flex items-center gap-2 font-semibold',
  link: 'text-primary no-underline hover:underline',
  desc: 'mb-1.5 text-xs leading-[1.4] text-muted',
  meta: 'flex flex-wrap gap-3 text-[11px] text-muted',
  metaItem: 'flex items-center gap-1'
};
// Badges for the state of a pull request or issue
const GITHUB_STATE_BADGE_CLASS = {
  open: 'd-badge d-badge-xs d-badge-success',
  closed: 'd-badge d-badge-xs d-badge-neutral'
};

function githubStateBadgeHTML(state) {
  const s = state || 'open';
  return `<span class="${GITHUB_STATE_BADGE_CLASS[s] || 'd-badge d-badge-xs d-badge-ghost'}">${s}</span>`;
}

// One entry of a list: a linked title with an icon, then a line of details.
function githubListItemHTML(url, icon, title, metaHtml) {
  return `
        <div class="${GITHUB_ITEM_CLASS.name}"><a class="${GITHUB_ITEM_CLASS.link}" href="${url}" target="_blank" rel="noreferrer"><i class="fas ${icon}"></i> ${title}</a></div>
        <div class="${GITHUB_ITEM_CLASS.meta}">${metaHtml}</div>
      `;
}

function githubMetaHTML(icon, text) {
  return `<span class="${GITHUB_ITEM_CLASS.metaItem}"><i class="fas ${icon}"></i> ${text}</span>`;
}

function renderGitHubContent(moduleId, displayType, data, maxItems, accountType) {
  const container = document.getElementById("content-" + moduleId);
  const countEl = document.getElementById("count-" + moduleId);
  const errEl = document.getElementById("err-" + moduleId);
  const limit = maxItems || 5;

  if (!container) return;

  if (data.error) {
    container.innerHTML = window.cardNoteHTML(`Error: ${data.error}`, 'error');
    if (errEl) errEl.textContent = data.error;
    if (countEl) countEl.textContent = "Error";
    return;
  }

  container.innerHTML = "";
  if (errEl) errEl.textContent = "";
  if (displayType === 'repos') {
    renderReposList(container, countEl, data, limit);
  } else if (displayType === 'prs') {
    renderPRsList(container, countEl, data, limit);
  } else if (displayType === 'commits') {
    renderCommitsList(container, countEl, data, limit);
  } else if (displayType === 'issues') {
    renderIssuesList(container, countEl, data, limit);
  } else if (displayType === 'stats') {
    renderStats(container, countEl, data, accountType);
  } else {
    renderReposList(container, countEl, data, limit);
  }
}

function renderReposList(container, countEl, data, maxItems) {
  const limit = maxItems || 5;
  if (data.repos && data.repos.length > 0) {
    if (countEl) countEl.textContent = (data.total || data.repos.length) + " repositories";
    data.repos.slice(0, limit).forEach((repo) => {
      const item = document.createElement("div");
      item.className = GITHUB_ITEM_CLASS.item;
      const name = document.createElement("div");
      name.className = GITHUB_ITEM_CLASS.name;
      const link = document.createElement("a");
      link.className = GITHUB_ITEM_CLASS.link;
      link.href = repo.url;
      link.target = "_blank";
      link.rel = "noreferrer";
      link.innerHTML = '<i class="fab fa-github"></i> ' + repo.fullName;
      name.appendChild(link);
      item.appendChild(name);
      if (repo.description) {
        const desc = document.createElement("div");
        desc.className = GITHUB_ITEM_CLASS.desc;
        desc.textContent = repo.description;
        item.appendChild(desc);
      }
      const meta = document.createElement("div");
      meta.className = GITHUB_ITEM_CLASS.meta;
      if (repo.stars > 0) {
        const stars = document.createElement("span");
        stars.className = GITHUB_ITEM_CLASS.metaItem;
        stars.innerHTML = '<i class="fas fa-star"></i> ' + repo.stars;
        meta.appendChild(stars);
      }
      if (repo.language) {
        const lang = document.createElement("span");
        lang.className = GITHUB_ITEM_CLASS.metaItem;
        lang.innerHTML = '<i class="fas fa-code"></i> ' + repo.language;
        meta.appendChild(lang);
      }
      if (repo.updated) {
        const updated = document.createElement("span");
        updated.className = GITHUB_ITEM_CLASS.metaItem;
        updated.innerHTML = '<i class="fas fa-clock"></i> ' + repo.updated;
        meta.appendChild(updated);
      }
      item.appendChild(meta);
      container.appendChild(item);
    });
  } else {
    container.innerHTML = window.cardNoteHTML('No repositories found.');
    if (countEl) countEl.textContent = "0 repositories";
  }
}

function renderPRsList(container, countEl, data, maxItems) {
  const limit = maxItems || 5;
  if (data.items && data.items.length > 0) {
    if (countEl) countEl.textContent = (data.total || data.items.length) + " pull requests";
    data.items.slice(0, limit).forEach((pr) => {
      const item = document.createElement("div");
      item.className = GITHUB_ITEM_CLASS.item;
      item.innerHTML = githubListItemHTML(pr.url, 'fa-code-branch', pr.title,
        githubMetaHTML('fa-user', pr.user || 'Unknown') + githubMetaHTML('fa-clock', pr.created || '') + githubStateBadgeHTML(pr.state));
      container.appendChild(item);
    });
  } else {
    container.innerHTML = window.cardNoteHTML('No pull requests found.');
    if (countEl) countEl.textContent = "0 pull requests";
  }
}

function renderCommitsList(container, countEl, data, maxItems) {
  const limit = maxItems || 5;
  if (data.items && data.items.length > 0) {
    if (countEl) countEl.textContent = (data.items.length) + " recent commits";
    data.items.slice(0, limit).forEach((commit) => {
      const item = document.createElement("div");
      item.className = GITHUB_ITEM_CLASS.item;
      item.innerHTML = githubListItemHTML(commit.url, 'fa-code-commit', commit.message,
        githubMetaHTML('fa-user', commit.author || 'Unknown') + githubMetaHTML('fa-clock', commit.date || ''));
      container.appendChild(item);
    });
  } else {
    container.innerHTML = window.cardNoteHTML('No commits found.');
    if (countEl) countEl.textContent = "0 commits";
  }
}

function renderIssuesList(container, countEl, data, maxItems) {
  const limit = maxItems || 5;
  if (data.items && data.items.length > 0) {
    if (countEl) countEl.textContent = (data.total || data.items.length) + " issues";
    data.items.slice(0, limit).forEach((issue) => {
      const item = document.createElement("div");
      item.className = GITHUB_ITEM_CLASS.item;
      item.innerHTML = githubListItemHTML(issue.url, 'fa-exclamation-circle', issue.title,
        githubMetaHTML('fa-user', issue.user || 'Unknown') + githubMetaHTML('fa-clock', issue.created || '') + githubStateBadgeHTML(issue.state));
      container.appendChild(item);
    });
  } else {
    container.innerHTML = window.cardNoteHTML('No issues found.');
    if (countEl) countEl.textContent = "0 issues";
  }
}

function renderStats(container, countEl, data, accountType) {
  if (data.stats) {
    let statsTitle = "Repository stats";
    let statsHTML = '';

    if (accountType === 'repo') {
      // Repository stats
      statsTitle = "Repository stats";
      let repoStats = `
        ${window.cardRowHTML('Stars/Forks/Watchers', `${data.stats.stars || 0}/${data.stats.forks || 0}/${data.stats.watchers || 0}`)}
        ${window.cardRowHTML('Issues', `${data.stats.openIssues || 0}/${data.stats.totalIssues || 0}`)}
        ${window.cardRowHTML('PRs', `${data.stats.openPRs || 0}/${data.stats.totalPRs || 0}`)}
        ${window.cardRowHTML('Languages', `${data.stats.languages && data.stats.languages.length > 0 ? data.stats.languages.join(', ') : 'N/A'}`)}
        ${window.cardRowHTML('Created/Updated', `${data.stats.repoCreatedAt || 'N/A'}/${data.stats.repoUpdatedAt || 'N/A'}`)}
        ${window.cardRowHTML('Size', `${data.stats.size ? Math.round(data.stats.size / 1024 * 100) / 100 + ' MB' : 'N/A'}`)}`;

      if (data.stats.license) {
        repoStats += `${window.cardRowHTML('License', `${data.stats.license}`)}`;
      }

      if (data.stats.isFork) {
        repoStats += `${window.cardRowHTML('Type', `Fork`)}`;
      } else if (data.stats.isArchived) {
        repoStats += `${window.cardRowHTML('Status', `Archived`)}`;
      }

      if (data.stats.topics && data.stats.topics.length > 0) {
        repoStats += `${window.cardRowHTML('Topics', `${data.stats.topics.slice(0, 3).join(', ')}${data.stats.topics.length > 3 ? '...' : ''}`)}`;
      }

      statsHTML = repoStats;
    } else {
      // User/Organization stats
      statsTitle = accountType === 'org' ? "Organization stats" : "User stats";
      const accountTypeLabel = accountType === 'org' ? 'Organization' : 'User';

      statsHTML = `
        ${window.cardRowHTML('Public Repos', `${data.stats.publicRepos || 0}`)}`;

      // Show private repos for organizations
      if (accountType === 'org' && data.stats.privateRepos > 0) {
        statsHTML += `${window.cardRowHTML('Private Repos', `${data.stats.privateRepos || 0}`)}`;
      }

      statsHTML += `${window.cardRowHTML('Followers/Following', `${data.stats.followers || 0}/${data.stats.following || 0}`)}`;

      if (data.stats.starredRepos > 0) {
        statsHTML += `${window.cardRowHTML('Starred Repos', `${data.stats.starredRepos}`)}`;
      }

      if (accountType === 'user' && data.stats.gists > 0) {
        statsHTML += `${window.cardRowHTML('Gists', `${data.stats.gists}`)}`;
      }


      // Show PRs and Issues for both users and organizations
      statsHTML += `${window.cardRowHTML('PRs', `${data.stats.openPRs || 0}/${data.stats.totalPRs || 0}`)}`;
      statsHTML += `${window.cardRowHTML('Issues', `${data.stats.openIssues || 0}/${data.stats.totalIssues || 0}`)}`;

      if (accountType === 'user' && data.stats.totalCommits > 0) {
        statsHTML += `${window.cardRowHTML('Recent Commits', `${data.stats.totalCommits}`)}`;
      }


      // Always show creation date if available
      if (data.stats.accountCreatedAt) {
        statsHTML += `${window.cardRowHTML('Created/Updated', `${data.stats.accountCreatedAt}/${data.stats.accountUpdatedAt || 'N/A'}`)}`;
      }

      // Show other optional fields only if they have values
      if (data.stats.location) {
        statsHTML += `${window.cardRowHTML('Location', `${data.stats.location}`)}`;
      }

      if (data.stats.company) {
        statsHTML += `${window.cardRowHTML('Company', `${data.stats.company}`)}`;
      }

      if (data.stats.bio) {
        statsHTML += `${window.cardRowHTML('Bio', `${data.stats.bio.substring(0, 50)}${data.stats.bio.length > 50 ? '...' : ''}`)}`;
      }

      if (data.stats.blog) {
        statsHTML += `${window.cardRowHTML('Website', `<a class="d-link" href="${data.stats.blog}" target="_blank" rel="noreferrer">${data.stats.blog}</a>`)}`;
      }
    }

    if (countEl) countEl.textContent = statsTitle;
    container.innerHTML = statsHTML;
  } else {
    container.innerHTML = window.cardNoteHTML('No stats available.');
    if (countEl) countEl.textContent = "No stats";
  }
}

async function refreshGitHubModule(mod, forceRefresh = false) {
  try {
    const displayType = mod.displayType || 'repos';
    const accountType = mod.accountType || mod.type || 'user';

    // Check if we should use cached data (unless forced refresh)
    if (!forceRefresh) {
      const timer = window.timers && window.timers.github;
      let shouldUseCache = false;

      if (timer && timer.lastUpdate > 0) {
        // Timer has been started, check if it has expired
        const elapsed = Date.now() - timer.lastUpdate;
        if (elapsed < timer.interval) {
          // Timer hasn't expired, use cached data if available
          shouldUseCache = true;
        }
      } else {
        // Timer not started yet, use cached data if available (for initial load)
        shouldUseCache = true;
      }

      if (shouldUseCache) {
        const cachedData = getCachedGitHubData(mod.id, displayType);
        // Don't use cached data if it contains an error (especially old "not implemented" errors)
        if (cachedData && !cachedData.error) {
          renderGitHubContent(mod.id, displayType, cachedData, mod.maxItems || 5, mod.accountType || mod.type || 'user');
          return;
        }
        // If cached data has an error, clear it and fetch fresh
        if (cachedData && cachedData.error) {
          const cacheKey = `${mod.id}-${displayType}`;
          const cache = getGitHubCache();
          delete cache[cacheKey];
          saveGitHubCache(cache);
        }
      }
    }

    // Fetch from API (timer expired or forced refresh or no cache)
    const githubToken = window.loadFromStorage('githubToken') || '';
    const maxItems = mod.maxItems || 5;
    const sort = mod.sort || 'created';
    const order = mod.order || 'desc';
    let url = "/api/github/" + displayType + "?name=" + encodeURIComponent(mod.name) + "&type=" + accountType + "&count=" + maxItems + "&sort=" + sort + "&order=" + order;
    if (githubToken) url += "&token=" + encodeURIComponent(githubToken);
    const res = await fetch(url, {cache:"no-store"});
    const data = await res.json();

    // Store in cache
    setCachedGitHubData(mod.id, displayType, data);
    renderGitHubContent(mod.id, displayType, data, maxItems, accountType);
  } catch(err) {
    if (window.debugError) window.debugError('github', "Error refreshing GitHub module " + mod.id + ":", err);
    // Try to use cached data on error
    const cachedData = getCachedGitHubData(mod.id, displayType);
    if (cachedData) {
      renderGitHubContent(mod.id, displayType, cachedData, mod.maxItems || 5, mod.accountType || mod.type || 'user');
    } else {
      const errEl = document.getElementById("err-" + mod.id);
      if (errEl) errEl.textContent = "Error loading data";
    }
  }
}

async function refreshGitHub(forceRefresh = false) {
  try {
    const promises = githubModules.filter(m => m.enabled).map(mod => refreshGitHubModule(mod, forceRefresh));
    await Promise.all(promises);
    window.startTimer("github");
  } catch(err) {
    if (window.debugError) window.debugError('github', "Error refreshing GitHub:", err);
  }
}

function renderGitHubModules() {
  const container = document.getElementById('githubModulesContainer');
  if (!container) return;
  container.innerHTML = '';

  githubModules.forEach((mod, index) => {
    const displayType = mod.displayType || 'repos';
    const typeInfo = githubDisplayTypes[displayType] || githubDisplayTypes.repos;

    const card = document.createElement('div');
    card.className = window.CARD_CLASS.span6;
    card.setAttribute('data-module', mod.id);
    card.setAttribute('draggable', 'true');

    const hasTimer = index === 0;
    const titleSuffix = displayType !== 'repos' ? ' - ' + typeInfo.name : '';

    card.innerHTML = window.cardHeaderHTML({ titleHtml: mod.name + titleSuffix, link: String(mod.url), timerId: hasTimer ? 'githubTimer' : '' }) + `
      <div id="content-${mod.id}">
        ${window.cardNoteHTML('Loading...')}
      </div>
      <div class="${window.CARD_NOTE_CLASS.muted}" id="err-${mod.id}"></div>
    `;

    container.appendChild(card);

    // Load cached data on initial render
    const cachedData = getCachedGitHubData(mod.id, displayType);
    if (cachedData) {
      renderGitHubContent(mod.id, displayType, cachedData, mod.maxItems || 5, mod.accountType || mod.type || 'user');
    }
  });

  if (window.initDragAndDrop) {
    setTimeout(() => window.initDragAndDrop(), 50);
  }
}

function renderGitHubModuleList() {
  const list = document.getElementById('githubModuleList');
  if (!list) return;
  list.innerHTML = '';

  githubModules.forEach((mod, index) => {
    const accountType = mod.accountType || mod.type || 'user';
    const displayType = mod.displayType || 'repos';
    const displayInfo = githubDisplayTypes[displayType] || githubDisplayTypes.repos;
    const accountLabel = accountType === 'org' ? 'Organization' : (accountType === 'repo' ? 'Repository' : 'User');

    const item = document.createElement('div');
    item.className = window.PREF_CLASS.item + (mod.enabled ? '' : ' disabled');
    item.innerHTML = `
      <div class="${window.PREF_CLASS.itemIcon}"><i class="fab fa-github"></i></div>
      <div class="${window.PREF_CLASS.itemInfo}">
        <div class="${window.PREF_CLASS.itemName}">${mod.name}</div>
        <div class="${window.PREF_CLASS.itemDesc}">${accountLabel} • ${displayInfo.name}</div>
      </div>
      <div class="${window.PREF_CLASS.itemControls}">
        ${window.layoutSystem && window.layoutSystem.getModuleHeightModeSelectHtml ? window.layoutSystem.getModuleHeightModeSelectHtml(mod.id) : ''}
        <button class="${window.PREF_CLASS.iconBtn} edit-github-btn" data-index="${index}"><i class="fas fa-edit"></i></button>
        <button class="${window.PREF_CLASS.iconBtn} delete-github-btn" data-index="${index}"><i class="fas fa-trash"></i></button>
        <input type="checkbox" class="${window.PREF_CLASS.toggle}" ${mod.enabled ? 'checked' : ''} data-index="${index}" title="Enable/disable">
      </div>
    `;
    list.appendChild(item);

    // Enable/disable handler
    const checkbox = item.querySelector('input[type="checkbox"]');
    checkbox.addEventListener('change', () => {
      githubModules[index].enabled = checkbox.checked;
      item.classList.toggle('disabled', !checkbox.checked);
      saveGitHubModules();
      renderGitHubModules();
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

    // Edit button
    const editBtn = item.querySelector('.edit-github-btn');
    editBtn.addEventListener('click', () => {
      showGitHubEditDialog(index);
    });

    // Delete button
    const deleteBtn = item.querySelector('.delete-github-btn');
    deleteBtn.addEventListener('click', async () => {
      const confirmed = await window.popup.confirm('Delete GitHub module "' + mod.name + '"?', 'Confirm Delete');
      if (confirmed) {
        const removedId = githubModules[index].id;
        githubModules.splice(index, 1);
        saveGitHubModules();
        if (window.layoutSystem && window.layoutSystem.removeModuleFromLayout) {
          if (window.layoutSystem.removeModuleFromLayout(removedId)) {
            window.layoutSystem.saveLayoutConfig();
            window.layoutSystem.renderLayout();
            if (window.layoutSystem.renderLayoutEditor) {
              window.layoutSystem.renderLayoutEditor();
            }
          }
        }
        renderGitHubModuleList();
        renderGitHubModules();
        if (window.initDragAndDrop) {
          setTimeout(() => window.initDragAndDrop(), 50);
        }
      }
    });
  });
}

function showGitHubEditDialog(index) {
  const mod = index >= 0 ? githubModules[index] : { id: 'github-' + Date.now(), type: 'user', name: '', url: '', enabled: true, maxItems: 5 };
  const isNew = index < 0;

  // Ensure default for existing modules
  if (mod.maxItems === undefined) mod.maxItems = 5;

  const fields = [
    {
      id: 'url',
      label: 'GitHub URL',
      type: 'text',
      placeholder: 'https://github.com/username or https://github.com/user/repo',
      required: true,
      onChange: (dialog, field, element) => {
        // Auto-detect type from URL
        const url = element.value.trim();
        const parts = url.replace('https://github.com/', '').split('/').filter(p => p);
        const accountTypeSelect = dialog.querySelector('#module-edit-accountType');
        if (parts.length >= 2) {
          accountTypeSelect.value = 'repo';
        } else if (parts.length === 1) {
          // Could be user or org - default to user
          accountTypeSelect.value = 'user';
        }
      }
    },
    {
      id: 'accountType',
      label: 'Account Type',
      type: 'select',
      options: [
        { value: 'user', label: 'User' },
        { value: 'org', label: 'Organization' },
        { value: 'repo', label: 'Repository' }
      ],
      required: false
    },
    {
      id: 'displayType',
      label: 'Display',
      type: 'select',
      options: [
        { value: 'repos', label: 'Repositories' },
        { value: 'prs', label: 'Pull Requests' },
        { value: 'commits', label: 'Commits' },
        { value: 'issues', label: 'Issues' },
        { value: 'stats', label: 'Stats' }
      ],
      required: false,
      onChange: (dialog, field, element) => {
        // Update sort options based on display type
        const sortSelect = dialog.querySelector('#module-edit-sort');
        if (sortSelect) {
          const displayType = element.value;
          const sortOptions = githubSortOptions[displayType] || githubSortOptions.repos;
          sortSelect.innerHTML = sortOptions.map(opt =>
            `<option value="${opt.value}">${opt.label}</option>`
          ).join('');
          // Default to 'created' if available
          if (sortOptions.some(opt => opt.value === 'created')) {
            sortSelect.value = 'created';
          }
        }
      }
    },
    {
      id: 'maxItems',
      label: 'Items',
      type: 'number',
      min: 1,
      max: 20,
      required: false
    },
    {
      id: 'sort',
      label: 'Sort By',
      type: 'select',
      options: githubSortOptions[mod.displayType || 'repos'] || githubSortOptions.repos,
      required: false,
      dynamicOptions: true
    },
    {
      id: 'order',
      label: 'Order',
      type: 'select',
      options: githubOrderOptions,
      required: false
    }
  ];

  showModuleEditDialog({
    title: `${isNew ? 'Add' : 'Edit'} GitHub Module`,
    icon: 'fab fa-github',
    fields: fields,
    values: {
      url: mod.url || '',
      accountType: mod.accountType || mod.type || 'user',
      displayType: mod.displayType || 'repos',
      maxItems: mod.maxItems || 5,
      sort: mod.sort || 'created',
      order: mod.order || 'desc'
    },
    onSave: async (formData) => {
      const url = formData.url.trim();
      if (!url) {
        await window.popup.alert('Please enter a GitHub URL', 'Input Required');
        return;
      }

      // Extract name from URL
      const parts = url.replace('https://github.com/', '').replace(/\/$/, '').split('/').filter(p => p);
      if (parts.length === 0) {
        await window.popup.alert('Invalid GitHub URL', 'Invalid Input');
        return;
      }

      const accountType = formData.accountType;
      const name = accountType === 'repo' ? parts.join('/') : parts[0];
      const maxItems = Math.max(1, Math.min(20, parseInt(formData.maxItems) || 5));

      if (isNew) {
        githubModules.push({
          id: 'github-' + Date.now(),
          accountType: accountType,
          displayType: formData.displayType,
          name: name,
          url: url.startsWith('https://') ? url : 'https://github.com/' + name,
          enabled: true,
          maxItems: maxItems,
          sort: formData.sort || 'created',
          order: formData.order || 'desc'
        });
      } else {
        githubModules[index].url = url.startsWith('https://') ? url : 'https://github.com/' + name;
        githubModules[index].accountType = accountType;
        githubModules[index].displayType = formData.displayType;
        githubModules[index].name = name;
        githubModules[index].maxItems = maxItems;
        githubModules[index].sort = formData.sort || 'created';
        githubModules[index].order = formData.order || 'desc';
      }

      saveGitHubModules();
      renderGitHubModuleList();
      renderGitHubModules();
      refreshGitHub();
    }
  });
}

function initGitHub() {
  const addBtn = document.getElementById('addGitHubBtn');
  if (addBtn) {
    addBtn.addEventListener('click', () => {
      showGitHubEditDialog(-1);
    });
  }
}

// Export to window
window.githubModules = githubModules;
window.githubDisplayTypes = githubDisplayTypes;
window.saveGitHubModules = saveGitHubModules;
window.renderGitHubModules = renderGitHubModules;
window.refreshGitHub = refreshGitHub;
window.refreshGitHubModule = refreshGitHubModule;
window.renderGitHubModuleList = renderGitHubModuleList;
window.showGitHubEditDialog = showGitHubEditDialog;
window.initGitHub = initGitHub;
