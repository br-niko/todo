/**
 * E-Ink Todoist App
 * - Tipografia IBM Plex Sans com linhas finas e visual balanceado
 * - Sincroniza diretamente com a Unified API v1 do Todoist (https://api.todoist.com/api/v1)
 * - Usa #label na digitação, e exibe o texto limpo da label (sem o #)
 * - Suporta subtarefas (parent_id) com botão e modal dedicado
 * - Suporta datas personalizadas (seletor de calendário ou @25/12, @hoje, @amanha)
 * - Edição inline com ícones SVG nítidos e proporcionais
 * - Checkbox com preenchimento preto anti-ghosting e contagem regressiva
 */

const TODOIST_API_BASE = 'https://api.todoist.com/api/v1';

const ICONS = {
  EDIT: `<svg class="icon-svg icon-sm" viewBox="0 0 24 24" aria-hidden="true"><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/></svg>`,
  CLOSE: `<svg class="icon-svg icon-sm" viewBox="0 0 24 24" aria-hidden="true"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>`,
  CHECK: `<svg class="icon-svg icon-sm" viewBox="0 0 24 24" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg>`,
  SUBTASK: `<svg class="icon-svg icon-sm" viewBox="0 0 24 24" aria-hidden="true"><polyline points="15 10 20 15 15 20"/><path d="M4 4v7a4 4 0 0 0 4 4h12"/></svg>`,
  DRAG: `<svg class="icon-svg icon-sm" viewBox="0 0 24 24" aria-hidden="true"><line x1="4" y1="7" x2="20" y2="7"/><line x1="4" y1="12" x2="20" y2="12"/><line x1="4" y1="17" x2="20" y2="17"/></svg>`
};

const STORAGE_KEYS = {
  TOKEN: 'eink_todoist_token',
  TASKS: 'eink_todoist_tasks_cache',
  LABELS: 'eink_todoist_labels_cache',
  LAST_SYNC: 'eink_todoist_last_sync',
  ACTIVE_FILTER: 'eink_todoist_active_filter',
  SHOPPING: 'eink_shopping_list_cache',
  VIEW: 'eink_active_view',
  MARKET_MODE: 'eink_shopping_market_mode'
};

const state = {
  token: localStorage.getItem(STORAGE_KEYS.TOKEN) || '',
  tasks: JSON.parse(localStorage.getItem(STORAGE_KEYS.TASKS) || '[]'),
  labels: JSON.parse(localStorage.getItem(STORAGE_KEYS.LABELS) || '[]'),
  activeFilter: localStorage.getItem(STORAGE_KEYS.ACTIVE_FILTER) || 'all', // 'all', 'today' ou 'label:<name>'
  currentView: localStorage.getItem(STORAGE_KEYS.VIEW) || 'tasks', // 'tasks' ou 'shopping'
  isMarketMode: localStorage.getItem(STORAGE_KEYS.MARKET_MODE) === 'true',
  isShoppingReorderMode: false,
  shoppingList: JSON.parse(localStorage.getItem(STORAGE_KEYS.SHOPPING) || '[]'),
  isSyncing: false,
  pendingCompletions: new Map(), // taskId -> { intervalId, remainingDots, li, checkbox, dotsContainer, task }
  pendingShoppingCompletions: new Map(), // itemId -> { intervalId, remainingDots, li, checkbox, dotsContainer }
  editingTaskId: null,
  activeParentTask: null // Tarefa pai aberta no modal de subtarefas
};

let shoppingDrag = null;

// Elementos DOM
const els = {
  viewTabTasks: document.getElementById('view-tab-tasks'),
  viewTabShopping: document.getElementById('view-tab-shopping'),
  tasksMain: document.getElementById('tasks-main'),
  projectsNav: document.querySelector('.projects-nav'),
  syncStatus: document.getElementById('sync-status'),
  btnToggleAdd: document.getElementById('btn-toggle-add'),
  btnSync: document.getElementById('btn-sync'),
  btnSettings: document.getElementById('btn-settings'),
  projectsBar: document.getElementById('projects-bar'),
  projectChips: document.getElementById('project-chips'),
  addTaskSection: document.getElementById('add-task-section'),
  addTaskForm: document.getElementById('add-task-form'),
  taskInput: document.getElementById('task-input'),
  taskDescInput: document.getElementById('task-desc-input'),
  btnCancelAdd: document.getElementById('btn-cancel-add'),
  taskDueSelect: document.getElementById('task-due-select'),
  taskCustomDate: document.getElementById('task-custom-date'),
  taskPrioritySelect: document.getElementById('task-priority-select'),
  alertBox: document.getElementById('alert-box'),
  tasksList: document.getElementById('tasks-list'),
  emptyState: document.getElementById('empty-state'),
  // Lista de Compras
  shoppingSection: document.getElementById('shopping-section'),
  shoppingAddForm: document.getElementById('shopping-add-form'),
  shoppingInput: document.getElementById('shopping-input'),
  shoppingList: document.getElementById('shopping-list'),
  shoppingEmpty: document.getElementById('shopping-empty'),
  shoppingCountText: document.getElementById('shopping-count-text'),
  btnToggleMarketMode: document.getElementById('btn-toggle-market-mode'),
  btnToggleReorderShopping: document.getElementById('btn-toggle-reorder-shopping'),
  tasksCount: document.getElementById('tasks-count'),
  footerTag: document.getElementById('footer-tag'),
  lastSyncTime: document.getElementById('sync-status'),
  // Modal de Subtarefas
  subtasksModal: document.getElementById('subtasks-modal'),
  subtasksParentName: document.getElementById('subtasks-parent-name'),
  subtasksList: document.getElementById('subtasks-list'),
  subtasksEmpty: document.getElementById('subtasks-empty'),
  addSubtaskForm: document.getElementById('add-subtask-form'),
  subtaskInput: document.getElementById('subtask-input'),
  subtaskDescInput: document.getElementById('subtask-desc-input'),
  btnCloseSubtasks: document.getElementById('btn-close-subtasks'),
  btnDoneSubtasks: document.getElementById('btn-done-subtasks'),
  // Modal de Configurações
  settingsModal: document.getElementById('settings-modal'),
  btnCloseSettings: document.getElementById('btn-close-settings'),
  apiTokenInput: document.getElementById('api-token-input'),
  toggleShowToken: document.getElementById('toggle-show-token'),
  newProjectInput: document.getElementById('new-project-input'),
  btnCreateProject: document.getElementById('btn-create-project'),
  btnClearCache: document.getElementById('btn-clear-cache'),
  btnSaveSettings: document.getElementById('btn-save-settings')
};

/* ==========================================================================
   INICIALIZAÇÃO
   ========================================================================== */
function init() {
  bindEvents();

  const initialShoppingCount = state.shoppingList.length;
  state.shoppingList = state.shoppingList.filter(it => !it.completed);
  if (state.shoppingList.length !== initialShoppingCount) {
    saveShoppingList();
  }

  switchView(state.currentView, true);

  const lastSync = localStorage.getItem(STORAGE_KEYS.LAST_SYNC);
  if (lastSync) {
    updateSyncStatus(`sincronizado às ${lastSync}`, true);
  } else {
    updateSyncStatus('nunca sincronizado', false);
  }

  if (state.token) {
    syncWithTodoist();
  } else {
    updateSyncStatus('modo local', false);
    showAlert(
      'Você está no Modo Local. Clique no ícone de engrenagem no topo para colar seu Token do Todoist.'
    );
  }
}

function saveCache() {
  localStorage.setItem(STORAGE_KEYS.TASKS, JSON.stringify(state.tasks));
  localStorage.setItem(STORAGE_KEYS.LABELS, JSON.stringify(state.labels));
  localStorage.setItem(STORAGE_KEYS.ACTIVE_FILTER, state.activeFilter);
}

/* ==========================================================================
   COMUNICAÇÃO COM A API DO TODOIST (UNIFIED API v1)
   ========================================================================== */
async function todoistFetch(endpoint, options = {}) {
  if (!state.token) {
    throw new Error('Token da API não configurado.');
  }

  const headers = {
    Authorization: `Bearer ${state.token}`,
    ...(options.body ? { 'Content-Type': 'application/json' } : {}),
    ...(options.headers || {})
  };

  const response = await fetch(`${TODOIST_API_BASE}${endpoint}`, {
    ...options,
    headers
  });

  if (!response.ok) {
    if (response.status === 401 || response.status === 403) {
      throw new Error('Token inválido ou sem permissão (Erro 401/403). Verifique nas configurações.');
    }
    throw new Error(`Erro na API do Todoist (${response.status})`);
  }

  if (response.status === 204) {
    return null;
  }
  return response.json();
}

async function todoistFetchAll(endpoint) {
  let items = [];
  let cursor = null;

  do {
    const sep = endpoint.includes('?') ? '&' : '?';
    const url = cursor ? `${endpoint}${sep}cursor=${encodeURIComponent(cursor)}` : endpoint;
    const data = await todoistFetch(url);

    if (Array.isArray(data)) {
      items = items.concat(data);
      cursor = null;
    } else if (data && Array.isArray(data.results)) {
      items = items.concat(data.results);
      cursor = data.next_cursor || null;
    } else {
      cursor = null;
    }
  } while (cursor);

  return items;
}

async function syncWithTodoist() {
  if (!state.token) {
    openSettingsModal();
    return;
  }
  if (state.isSyncing) return;

  state.isSyncing = true;
  updateSyncStatus('sincronizando...', false);
  hideAlert();

  try {
    const [tasks, labels] = await Promise.all([
      todoistFetchAll('/tasks'),
      todoistFetchAll('/labels').catch(() => [])
    ]);

    state.tasks = tasks.filter(t => !t.checked && !t.is_deleted);
    state.labels = labels.filter(l => !l.is_deleted);

    const nowStr = new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
    localStorage.setItem(STORAGE_KEYS.LAST_SYNC, nowStr);
    updateSyncStatus(`sincronizado às ${nowStr}`, true);

    saveCache();
    renderAll();
    if (state.activeParentTask) {
      renderSubtasksModalList();
    }
  } catch (err) {
    updateSyncStatus('erro no sync', false);
    showAlert(err.message);
  } finally {
    state.isSyncing = false;
  }
}

/* ==========================================================================
   PARSER DE SINTAXE RÁPIDA (#label, datas e prioridades p1..p4)
   ========================================================================== */
function normalizeStr(str) {
  return (str || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, '');
}

function parseTaskInput(rawText, defaultPriority = null, isEditMode = false) {
  let content = rawText.trim();
  const extractedLabels = new Set();

  let priority = defaultPriority !== null ? defaultPriority : (parseInt(els.taskPrioritySelect.value, 10) || 1);
  let hasPriorityOverride = false;

  let dueDateIso = null;
  let dueString = '';
  let hasDueOverride = false;

  if (!isEditMode) {
    const selVal = els.taskDueSelect.value;
    if (selVal === 'custom' && els.taskCustomDate.value) {
      dueDateIso = els.taskCustomDate.value;
    } else if (selVal && selVal !== 'custom') {
      dueString = selVal;
    }
  }

  const hashRegex = /(?:^|\s)#([^\s#@]+)/g;
  let hashMatch;
  const hashesFound = [];
  while ((hashMatch = hashRegex.exec(content)) !== null) {
    hashesFound.push({ full: hashMatch[0], name: hashMatch[1].trim() });
  }

  hashesFound.forEach(h => {
    const norm = normalizeStr(h.name);
    const knownLabel = state.labels.find(l => normalizeStr(l.name) === norm);
    extractedLabels.add(knownLabel ? knownLabel.name : h.name);
    content = content.replace(h.full, ' ').trim();
  });

  const atRegex = /(?:^|\s)@([^\s#@]+)/g;
  let atMatch;
  const atsFound = [];
  while ((atMatch = atRegex.exec(content)) !== null) {
    atsFound.push({ full: atMatch[0], token: atMatch[1].trim() });
  }

  atsFound.forEach(a => {
    const lower = a.token.toLowerCase();
    if (lower === 'hoje' || lower === 'today') {
      dueDateIso = getTodayIso();
      dueString = '';
      hasDueOverride = true;
    } else if (lower.startsWith('amanh') || lower === 'tomorrow') {
      dueDateIso = getOffsetDateIso(1);
      dueString = '';
      hasDueOverride = true;
    } else if (/^\d{1,2}\/\d{1,2}(?:\/\d{2,4})?$/.test(lower)) {
      const parsed = parseBrDateToIso(lower);
      if (parsed) {
        dueDateIso = parsed;
        dueString = '';
        hasDueOverride = true;
      }
    } else if (/^\d{4}-\d{2}-\d{2}$/.test(lower)) {
      dueDateIso = lower;
      dueString = '';
      hasDueOverride = true;
    } else {
      const knownLabel = state.labels.find(l => normalizeStr(l.name) === normalizeStr(a.token));
      extractedLabels.add(knownLabel ? knownLabel.name : a.token);
    }
    content = content.replace(a.full, ' ').trim();
  });

  const prioRegex = /(?:^|\s)(p[1-4])(?=\s|$)/i;
  const prioMatch = content.match(prioRegex);
  if (prioMatch) {
    const pTag = prioMatch[1].toLowerCase();
    const mapPrio = { p1: 4, p2: 3, p3: 2, p4: 1 };
    priority = mapPrio[pTag] || priority;
    hasPriorityOverride = true;
    content = content.replace(prioMatch[0], ' ').trim();
  }

  if (!isEditMode && extractedLabels.size === 0 && state.activeFilter.startsWith('label:')) {
    const activeLabelName = state.activeFilter.slice('label:'.length);
    if (activeLabelName) extractedLabels.add(activeLabelName);
  }

  if (!dueDateIso && !dueString && !isEditMode && state.activeFilter === 'today') {
    dueDateIso = getTodayIso();
  }

  return {
    content: content.replace(/\s+/g, ' ').trim() || rawText.trim(),
    labels: Array.from(extractedLabels),
    priority,
    hasPriorityOverride,
    dueDateIso,
    dueString,
    hasDueOverride
  };
}

function parseBrDateToIso(brStr) {
  const parts = brStr.split('/');
  const day = parseInt(parts[0], 10);
  const month = parseInt(parts[1], 10);
  const now = new Date();
  let year = parts[2] ? parseInt(parts[2], 10) : now.getFullYear();
  if (year < 100) year += 2000;
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/* ==========================================================================
   OPERAÇÕES DE TAREFAS, LABELS E SUBTAREFAS
   ========================================================================== */
async function createLabel(name) {
  const cleanName = name.trim().replace(/^[#@]/, '');
  if (!cleanName) return null;

  if (state.token) {
    const newLbl = await todoistFetch('/labels', {
      method: 'POST',
      body: JSON.stringify({ name: cleanName })
    });
    state.labels.push(newLbl);
    saveCache();
    renderAll();
    return newLbl;
  } else {
    const localLbl = {
      id: 'local-lbl-' + Date.now(),
      name: cleanName
    };
    state.labels.push(localLbl);
    saveCache();
    renderAll();
    return localLbl;
  }
}

async function handleAddTask(e) {
  e.preventDefault();
  const rawText = els.taskInput.value.trim();
  if (!rawText) return;

  const description = els.taskDescInput ? els.taskDescInput.value.trim() : '';

  const {
    content,
    labels,
    priority,
    dueDateIso,
    dueString
  } = parseTaskInput(rawText, null, false);

  els.taskInput.disabled = true;
  if (els.taskDescInput) els.taskDescInput.disabled = true;

  try {
    if (state.token) {
      const payload = {
        content,
        priority
      };
      if (description) {
        payload.description = description;
      }
      if (labels && labels.length > 0) {
        payload.labels = labels;
      }
      if (dueDateIso) {
        payload.due_date = dueDateIso;
      } else if (dueString) {
        payload.due_string = dueString;
        payload.due_lang = 'pt';
      }

      const createdTask = await todoistFetch('/tasks', {
        method: 'POST',
        body: JSON.stringify(payload)
      });

      state.tasks.push(createdTask);
    } else {
      const todayIso = getTodayIso();
      const tomorrowIso = getOffsetDateIso(1);
      let dueObj = null;
      if (dueDateIso) dueObj = { date: dueDateIso, string: dueDateIso };
      else if (dueString === 'today') dueObj = { date: todayIso, string: 'Hoje' };
      else if (dueString === 'tomorrow') dueObj = { date: tomorrowIso, string: 'Amanhã' };
      else if (dueString) dueObj = { date: getOffsetDateIso(7), string: dueString };

      state.tasks.push({
        id: 'local-task-' + Date.now(),
        content,
        description: description || '',
        labels: labels || [],
        priority,
        due: dueObj,
        added_at: new Date().toISOString()
      });
    }

    els.taskInput.value = '';
    if (els.taskDescInput) els.taskDescInput.value = '';
    els.taskDueSelect.value = '';
    els.taskCustomDate.value = '';
    els.taskCustomDate.classList.add('hidden');
    els.taskPrioritySelect.value = '1';
    closeAddTaskBox();
    saveCache();
    renderAll();
  } catch (err) {
    showAlert(`Não foi possível criar a tarefa: ${err.message}`);
  } finally {
    els.taskInput.disabled = false;
    if (els.taskDescInput) els.taskDescInput.disabled = false;
  }
}

/**
 * Adiciona uma subtarefa vinculada à tarefa pai aberta no modal
 */
async function handleAddSubtask(e) {
  e.preventDefault();
  if (!state.activeParentTask) return;

  const rawText = els.subtaskInput.value.trim();
  if (!rawText) return;

  const subDesc = els.subtaskDescInput ? els.subtaskDescInput.value.trim() : '';
  const parentId = String(state.activeParentTask.id);
  els.subtaskInput.disabled = true;
  if (els.subtaskDescInput) els.subtaskDescInput.disabled = true;

  try {
    if (state.token && !parentId.startsWith('local-')) {
      const payload = {
        content: rawText,
        parent_id: parentId
      };
      if (subDesc) {
        payload.description = subDesc;
      }

      const createdSubtask = await todoistFetch('/tasks', {
        method: 'POST',
        body: JSON.stringify(payload)
      });

      state.tasks.push(createdSubtask);
    } else {
      state.tasks.push({
        id: 'local-task-' + Date.now(),
        content: rawText,
        description: subDesc || '',
        parent_id: parentId,
        priority: 1,
        added_at: new Date().toISOString()
      });
    }

    els.subtaskInput.value = '';
    if (els.subtaskDescInput) els.subtaskDescInput.value = '';
    saveCache();
    renderSubtasksModalList();
    renderTasks();
  } catch (err) {
    showAlert(`Não foi possível criar a subtarefa: ${err.message}`);
  } finally {
    els.subtaskInput.disabled = false;
    if (els.subtaskDescInput) els.subtaskDescInput.disabled = false;
    els.subtaskInput.focus();
  }
}

function openSubtasksModal(task) {
  state.activeParentTask = task;
  els.subtasksParentName.textContent = `Tarefa: "${task.content}"`;
  renderSubtasksModalList();
  els.subtasksModal.classList.remove('hidden');
  setTimeout(() => {
    els.subtaskInput.focus();
  }, 40);
}

function closeSubtasksModal() {
  state.activeParentTask = null;
  els.subtasksModal.classList.add('hidden');
  renderAll();
}

function getDescendantTaskIds(taskId) {
  const result = new Set([String(taskId)]);
  const queue = [String(taskId)];
  while (queue.length > 0) {
    const current = queue.shift();
    state.tasks.forEach(t => {
      if (String(t.parent_id) === current) {
        const childId = String(t.id);
        if (!result.has(childId)) {
          result.add(childId);
          queue.push(childId);
        }
      }
    });
  }
  return result;
}

function getSubtasksOf(parentId) {
  const key = String(parentId);
  return state.tasks
    .filter(t => String(t.parent_id) === key)
    .sort((a, b) => (a.child_order ?? a.order ?? 0) - (b.child_order ?? b.order ?? 0));
}

function buildInlineSubtasksList(parentId, depth = 0) {
  if (depth > 3) return null;
  const subtasks = getSubtasksOf(parentId);
  if (subtasks.length === 0) return null;

  const ul = document.createElement('ul');
  ul.className = 'inline-subtasks-list';

  subtasks.forEach(sub => {
    const subKey = String(sub.id);
    const subLi = document.createElement('li');
    subLi.className = 'inline-subtask-item';
    subLi.dataset.id = subKey;

    const subRow = document.createElement('div');
    subRow.className = 'inline-subtask-row';

    const subCheckboxWrap = document.createElement('div');
    subCheckboxWrap.className = 'inline-subtask-checkbox-wrap';

    const subCheckbox = document.createElement('button');
    subCheckbox.type = 'button';
    subCheckbox.className = `inline-subtask-checkbox priority-${sub.priority || 1}`;
    subCheckbox.setAttribute('aria-label', 'Concluir subtarefa');
    subCheckbox.textContent = sub.priority === 4 ? '!' : '';

    const subDots = document.createElement('div');
    subDots.className = 'countdown-dots hidden';

    const pending = state.pendingCompletions.get(subKey);
    if (pending) {
      subLi.classList.add('completing');
      subCheckbox.textContent = '✓';
      subDots.classList.remove('hidden');
      renderVerticalDots(subDots, pending.remainingDots);
      pending.li = subLi;
      pending.checkbox = subCheckbox;
      pending.dotsContainer = subDots;
      pending.task = sub;
    }

    subCheckboxWrap.appendChild(subCheckbox);
    subCheckboxWrap.appendChild(subDots);

    const subContent = document.createElement('div');
    subContent.className = 'inline-subtask-content';

    const subTitle = document.createElement('div');
    subTitle.className = 'inline-subtask-title';
    subTitle.textContent = sub.content;
    subContent.appendChild(subTitle);

    if (sub.description && sub.description.trim()) {
      const subDesc = document.createElement('div');
      subDesc.className = 'inline-subtask-desc task-desc';
      subDesc.innerHTML = renderMarkdown(sub.description);
      subContent.appendChild(subDesc);
    }

    const subMeta = document.createElement('div');
    subMeta.className = 'inline-subtask-meta';

    if (sub.priority && sub.priority > 1) {
      const prioMap = { 4: 'P1', 3: 'P2', 2: 'P3' };
      const prioTag = document.createElement('span');
      prioTag.className = 'tag-priority';
      prioTag.textContent = prioMap[sub.priority];
      subMeta.appendChild(prioTag);
    }

    if (sub.due && sub.due.date) {
      const dueTag = document.createElement('span');
      const overdue = isOverdue(sub);
      const isTodayDue = sub.due.date.substring(0, 10) === getTodayIso();
      dueTag.className = `tag-due ${overdue ? 'overdue' : ''} ${isTodayDue ? 'today' : ''}`.trim();
      dueTag.textContent = formatDueDate(sub.due.date);
      subMeta.appendChild(dueTag);
    }

    if (subMeta.children.length > 0) {
      subContent.appendChild(subMeta);
    }

    subRow.appendChild(subCheckboxWrap);
    subRow.appendChild(subContent);

    subRow.addEventListener('click', (e) => {
      if (e.target.closest('a')) return;
      toggleCompleteTaskWithCountdown(sub, subLi, subCheckbox, subDots);
    });

    subLi.appendChild(subRow);

    const nestedList = buildInlineSubtasksList(sub.id, depth + 1);
    if (nestedList) {
      subLi.appendChild(nestedList);
    }

    ul.appendChild(subLi);
  });

  return ul;
}

function renderSubtasksModalList() {
  if (!state.activeParentTask) return;

  const parentId = String(state.activeParentTask.id);
  const subtasks = getSubtasksOf(parentId);

  els.subtasksList.innerHTML = '';

  if (subtasks.length === 0) {
    els.subtasksEmpty.classList.remove('hidden');
  } else {
    els.subtasksEmpty.classList.add('hidden');
  }

  subtasks.forEach(sub => {
    const subKey = String(sub.id);
    const li = document.createElement('li');
    li.className = 'task-item';

    const left = document.createElement('div');
    left.className = 'task-left';

    const checkboxWrap = document.createElement('div');
    checkboxWrap.className = 'task-checkbox-wrap';

    const checkbox = document.createElement('button');
    checkbox.type = 'button';
    checkbox.className = `task-checkbox priority-${sub.priority || 1}`;
    checkbox.setAttribute('aria-label', 'Concluir subtarefa');
    checkbox.textContent = sub.priority === 4 ? '!' : '';

    const dotsContainer = document.createElement('div');
    dotsContainer.className = 'countdown-dots hidden';

    const pending = state.pendingCompletions.get(subKey);
    if (pending) {
      li.classList.add('completing');
      checkbox.textContent = '✓';
      dotsContainer.classList.remove('hidden');
      renderVerticalDots(dotsContainer, pending.remainingDots);
      pending.li = li;
      pending.checkbox = checkbox;
      pending.dotsContainer = dotsContainer;
      pending.task = sub;
    }

    checkbox.addEventListener('click', () =>
      toggleCompleteTaskWithCountdown(sub, li, checkbox, dotsContainer)
    );

    checkboxWrap.appendChild(checkbox);
    checkboxWrap.appendChild(dotsContainer);

    const contentWrap = document.createElement('div');
    contentWrap.className = 'task-content-wrap';

    const title = document.createElement('div');
    title.className = 'task-title';
    title.textContent = sub.content;
    contentWrap.appendChild(title);

    if (sub.description && sub.description.trim()) {
      const subDesc = document.createElement('div');
      subDesc.className = 'task-desc';
      subDesc.innerHTML = renderMarkdown(sub.description);
      contentWrap.appendChild(subDesc);
    }

    left.appendChild(checkboxWrap);
    left.appendChild(contentWrap);

    const actions = document.createElement('div');
    actions.className = 'task-actions';

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'btn-task-action';
    delBtn.title = 'Excluir subtarefa';
    delBtn.setAttribute('aria-label', 'Excluir subtarefa');
    delBtn.innerHTML = ICONS.CLOSE;
    delBtn.addEventListener('click', () => deleteTask(sub.id));

    actions.appendChild(delBtn);

    li.appendChild(left);
    li.appendChild(actions);
    els.subtasksList.appendChild(li);
  });
}

async function saveEditedTask(task, newRawText, newDateValue, newDescription = '') {
  const trimmed = newRawText.trim();
  if (!trimmed) {
    state.editingTaskId = null;
    renderAll();
    return;
  }

  const {
    content,
    labels,
    priority,
    hasPriorityOverride,
    dueDateIso,
    dueString,
    hasDueOverride
  } = parseTaskInput(trimmed, task.priority || 1, true);

  const finalDueDate = newDateValue || dueDateIso || null;
  const previousDueDate = task.due?.date ? task.due.date.substring(0, 10) : '';
  const dateChangedByPicker = newDateValue !== previousDueDate;
  const finalDesc = (newDescription || '').trim();

  try {
    if (state.token && !String(task.id).startsWith('local-')) {
      const payload = {
        content,
        labels,
        description: finalDesc
      };
      if (hasPriorityOverride) {
        payload.priority = priority;
      }
      if (finalDueDate && (dateChangedByPicker || hasDueOverride)) {
        payload.due_date = finalDueDate;
      } else if (!newDateValue && dateChangedByPicker && !hasDueOverride) {
        payload.due_string = 'no date';
      } else if (hasDueOverride && dueString) {
        payload.due_string = dueString;
        payload.due_lang = 'pt';
      }

      const updated = await todoistFetch(`/tasks/${task.id}`, {
        method: 'POST',
        body: JSON.stringify(payload)
      });

      const idx = state.tasks.findIndex(t => String(t.id) === String(task.id));
      if (idx !== -1) {
        state.tasks[idx] = { ...state.tasks[idx], ...updated };
      }
    } else {
      const idx = state.tasks.findIndex(t => String(t.id) === String(task.id));
      if (idx !== -1) {
        state.tasks[idx].content = content;
        state.tasks[idx].description = finalDesc;
        state.tasks[idx].labels = labels;
        if (hasPriorityOverride) state.tasks[idx].priority = priority;
        if (finalDueDate) {
          state.tasks[idx].due = { date: finalDueDate, string: finalDueDate };
        } else if (dateChangedByPicker && !newDateValue) {
          state.tasks[idx].due = null;
        }
      }
    }

    state.editingTaskId = null;
    saveCache();
    renderAll();
  } catch (err) {
    showAlert(`Erro ao editar tarefa: ${err.message}`);
  }
}

function toggleCompleteTaskWithCountdown(task, liElement, checkboxBtn, dotsContainer) {
  const key = String(task.id);

  if (state.pendingCompletions.has(key)) {
    const pending = state.pendingCompletions.get(key);
    clearInterval(pending.intervalId);
    state.pendingCompletions.delete(key);
    const targetLi = pending.li || liElement;
    const targetCheckbox = pending.checkbox || checkboxBtn;
    const targetDots = pending.dotsContainer || dotsContainer;
    if (targetLi) targetLi.classList.remove('completing');
    if (targetCheckbox) targetCheckbox.textContent = task.priority === 4 ? '!' : '';
    if (targetDots) {
      targetDots.innerHTML = '';
      targetDots.classList.add('hidden');
    }
    return;
  }

  liElement.classList.add('completing');
  checkboxBtn.textContent = '✓';
  dotsContainer.classList.remove('hidden');

  const entry = {
    intervalId: null,
    remainingDots: 3,
    li: liElement,
    checkbox: checkboxBtn,
    dotsContainer,
    task
  };

  renderVerticalDots(entry.dotsContainer, entry.remainingDots);

  entry.intervalId = setInterval(async () => {
    entry.remainingDots -= 1;

    if (entry.remainingDots > 0) {
      if (entry.dotsContainer) {
        renderVerticalDots(entry.dotsContainer, entry.remainingDots);
      }
    } else {
      clearInterval(entry.intervalId);
      state.pendingCompletions.delete(key);
      if (entry.dotsContainer) {
        entry.dotsContainer.innerHTML = '';
      }

      try {
        if (state.token && !key.startsWith('local-')) {
          await todoistFetch(`/tasks/${task.id}/close`, { method: 'POST' });
        }
        const removedIds = getDescendantTaskIds(key);
        removedIds.forEach(id => {
          if (id !== key && state.pendingCompletions.has(id)) {
            const childPending = state.pendingCompletions.get(id);
            clearInterval(childPending.intervalId);
            state.pendingCompletions.delete(id);
          }
        });
        state.tasks = state.tasks.filter(t => !removedIds.has(String(t.id)));
        saveCache();
        renderAll();
        if (state.activeParentTask) {
          renderSubtasksModalList();
        }
      } catch (err) {
        if (entry.li) entry.li.classList.remove('completing');
        if (entry.checkbox) entry.checkbox.textContent = task.priority === 4 ? '!' : '';
        if (entry.dotsContainer) entry.dotsContainer.classList.add('hidden');
        showAlert(`Erro ao concluir tarefa: ${err.message}`);
      }
    }
  }, 650);

  state.pendingCompletions.set(key, entry);
}

function renderVerticalDots(container, count) {
  container.innerHTML = '';
  for (let i = 0; i < count; i++) {
    const dot = document.createElement('span');
    dot.className = 'countdown-dot';
    container.appendChild(dot);
  }
}

async function deleteTask(taskId) {
  const key = String(taskId);
  const taskToDel = state.tasks.find(t => String(t.id) === key);
  const taskName = taskToDel ? `"${taskToDel.content}"` : 'esta tarefa';
  if (!confirm(`Deseja realmente excluir ${taskName}?`)) {
    return;
  }

  const removedIds = getDescendantTaskIds(key);
  removedIds.forEach(id => {
    if (state.pendingCompletions.has(id)) {
      const pending = state.pendingCompletions.get(id);
      clearInterval(pending.intervalId);
      state.pendingCompletions.delete(id);
    }
  });

  try {
    if (state.token && !key.startsWith('local-')) {
      await todoistFetch(`/tasks/${taskId}`, { method: 'DELETE' });
    }
    state.tasks = state.tasks.filter(t => !removedIds.has(String(t.id)));
    saveCache();
    renderAll();
    if (state.activeParentTask) {
      renderSubtasksModalList();
    }
  } catch (err) {
    showAlert(`Erro ao excluir tarefa: ${err.message}`);
  }
}

/* ==========================================================================
   VISÕES: TASKS vs LISTA DE COMPRAS (LOCAL E ISOLADA)
   ========================================================================== */
function switchView(viewName, isInitial = false) {
  state.currentView = viewName === 'shopping' ? 'shopping' : 'tasks';
  localStorage.setItem(STORAGE_KEYS.VIEW, state.currentView);

  const isShopping = state.currentView === 'shopping';

  if (els.viewTabTasks) {
    els.viewTabTasks.classList.toggle('active', !isShopping);
  }
  if (els.viewTabShopping) {
    els.viewTabShopping.classList.toggle('active', isShopping);
  }

  if (isShopping) {
    if (els.tasksMain) els.tasksMain.classList.add('hidden');
    if (els.projectsNav) els.projectsNav.classList.add('hidden');
    if (els.addTaskSection) els.addTaskSection.classList.add('hidden');
    if (els.shoppingSection) els.shoppingSection.classList.remove('hidden');
    if (els.btnSync) els.btnSync.classList.add('hidden');
    if (els.btnToggleAdd) els.btnToggleAdd.classList.add('hidden');

    renderShoppingList();
    if (!isInitial && els.shoppingInput) {
      setTimeout(() => els.shoppingInput.focus(), 50);
    }
  } else {
    cancelShoppingDrag();
    state.isShoppingReorderMode = false;
    if (els.shoppingSection) els.shoppingSection.classList.add('hidden');
    if (els.tasksMain) els.tasksMain.classList.remove('hidden');
    if (els.projectsNav) els.projectsNav.classList.remove('hidden');
    if (els.btnSync) els.btnSync.classList.remove('hidden');
    if (els.btnToggleAdd) els.btnToggleAdd.classList.remove('hidden');

    renderAll();
    const lastSync = localStorage.getItem(STORAGE_KEYS.LAST_SYNC);
    if (lastSync) {
      updateSyncStatus(`sincronizado às ${lastSync}`, true);
    } else {
      updateSyncStatus(state.token ? 'nunca sincronizado' : 'modo local', false);
    }
  }
}

function saveShoppingList() {
  localStorage.setItem(STORAGE_KEYS.SHOPPING, JSON.stringify(state.shoppingList));
}

function renderShoppingList() {
  if (!els.shoppingList) return;
  cancelShoppingDrag();
  els.shoppingList.innerHTML = '';

  const items = state.shoppingList || [];
  const total = items.length;

  if (state.isShoppingReorderMode && total < 2) {
    state.isShoppingReorderMode = false;
  }

  const isMarket = !!state.isMarketMode;
  const isReorder = !!state.isShoppingReorderMode;

  if (els.shoppingSection) {
    els.shoppingSection.classList.toggle('is-market-mode', isMarket);
    els.shoppingSection.classList.toggle('is-reorder-mode', isReorder);
  }

  if (els.btnToggleMarketMode) {
    els.btnToggleMarketMode.classList.toggle('active', isMarket);
    els.btnToggleMarketMode.textContent = isMarket ? '✓ No Mercado' : 'Modo Mercado';
    els.btnToggleMarketMode.title = isMarket
      ? 'Clique para sair do Modo Mercado e voltar a adicionar itens'
      : 'Ocultar campo de adição e focar apenas nas compras';
  }

  if (els.btnToggleReorderShopping) {
    els.btnToggleReorderShopping.disabled = total < 2 && !isReorder;
    els.btnToggleReorderShopping.classList.toggle('active', isReorder);
    els.btnToggleReorderShopping.textContent = isReorder ? '✓ Reordenar' : 'Reordenar';
    els.btnToggleReorderShopping.title = isReorder
      ? 'Concluir reordenação da lista de compras'
      : 'Ativar modo de reordenação por arraste';
  }

  if (total === 0) {
    if (els.shoppingEmpty) els.shoppingEmpty.classList.remove('hidden');
  } else {
    if (els.shoppingEmpty) els.shoppingEmpty.classList.add('hidden');
  }

  if (els.shoppingCountText) {
    els.shoppingCountText.textContent = isReorder
      ? 'arraste para ordenar'
      : `${total} ${total === 1 ? 'item' : 'itens'}`;
  }

  // Atualiza rodapé
  if (els.tasksCount) {
    els.tasksCount.textContent = `${total} a comprar`;
  }
  if (els.footerTag) {
    if (isReorder) {
      els.footerTag.textContent = 'reordenar';
      els.footerTag.className = 'footer-tag today';
      els.footerTag.title = 'Reordenando lista de compras';
    } else if (isMarket) {
      els.footerTag.textContent = 'mercado';
      els.footerTag.className = 'footer-tag today';
      els.footerTag.title = 'No Modo Mercado';
    } else {
      els.footerTag.textContent = 'compras';
      els.footerTag.className = 'footer-tag';
      els.footerTag.title = 'Lista de compras local';
    }
    els.footerTag.classList.remove('hidden');
  }
  if (isReorder) {
    updateSyncStatus('arraste os itens', true);
  } else if (isMarket) {
    updateSyncStatus('modo mercado', true);
  } else {
    updateSyncStatus('lista local', false);
  }

  items.forEach(item => {
    const key = String(item.id);
    const li = document.createElement('li');
    li.className = 'task-item shopping-item';
    li.dataset.id = key;

    const left = document.createElement('div');
    left.className = 'task-left';

    const contentWrap = document.createElement('div');
    contentWrap.className = 'task-content-wrap';

    const title = document.createElement('div');
    title.className = 'task-title';
    title.textContent = item.text;
    contentWrap.appendChild(title);

    if (isReorder) {
      const handle = document.createElement('span');
      handle.className = 'shopping-drag-handle';
      handle.setAttribute('aria-label', `Arrastar ${item.text}`);
      handle.innerHTML = ICONS.DRAG;

      left.appendChild(handle);
      left.appendChild(contentWrap);
      li.appendChild(left);

      attachShoppingDragEvents(li, handle);
    } else {
      const checkboxWrap = document.createElement('div');
      checkboxWrap.className = 'task-checkbox-wrap';

      const checkbox = document.createElement('button');
      checkbox.type = 'button';
      checkbox.className = 'task-checkbox';
      checkbox.setAttribute('aria-label', 'Marcar item como comprado');

      const dotsContainer = document.createElement('div');
      dotsContainer.className = 'countdown-dots hidden';

      const pending = state.pendingShoppingCompletions.get(key);
      if (pending) {
        li.classList.add('completing');
        checkbox.textContent = '✓';
        checkbox.setAttribute('aria-label', 'Cancelar conclusão do item');
        dotsContainer.classList.remove('hidden');
        renderVerticalDots(dotsContainer, pending.remainingDots);
        pending.li = li;
        pending.checkbox = checkbox;
        pending.dotsContainer = dotsContainer;
      }

      checkboxWrap.appendChild(checkbox);
      checkboxWrap.appendChild(dotsContainer);

      left.appendChild(checkboxWrap);
      left.appendChild(contentWrap);

      // Toda a linha responde ao clique (exceto botão remover)
      li.addEventListener('click', (e) => {
        if (e.target.closest('.btn-task-action')) return;
        toggleCompleteShoppingItemWithCountdown(item, li, checkbox, dotsContainer);
      });

      const actions = document.createElement('div');
      actions.className = 'task-actions';

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'btn-task-action';
      delBtn.title = 'Remover item';
      delBtn.setAttribute('aria-label', 'Remover item');
      delBtn.innerHTML = ICONS.CLOSE;
      delBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        deleteShoppingItem(item.id);
      });
      actions.appendChild(delBtn);

      li.appendChild(left);
      li.appendChild(actions);
    }

    els.shoppingList.appendChild(li);
  });

  updateShoppingListFitsViewport();
}

function handleAddShopping(e) {
  e.preventDefault();
  const text = els.shoppingInput.value.trim();
  if (!text) return;

  const newItem = {
    id: 'shop-' + Date.now() + '-' + Math.random().toString(36).substr(2, 4),
    text,
    completed: false,
    created_at: new Date().toISOString()
  };

  state.shoppingList.unshift(newItem);
  saveShoppingList();
  renderShoppingList();

  els.shoppingInput.value = '';
  els.shoppingInput.focus();
}

function cancelPendingShoppingCompletion(id) {
  const key = String(id);
  const pending = state.pendingShoppingCompletions.get(key);
  if (!pending) return;

  clearInterval(pending.intervalId);
  state.pendingShoppingCompletions.delete(key);

  if (pending.li) pending.li.classList.remove('completing');
  if (pending.checkbox) {
    pending.checkbox.textContent = '';
    pending.checkbox.setAttribute('aria-label', 'Marcar item como comprado');
  }
  if (pending.dotsContainer) {
    pending.dotsContainer.innerHTML = '';
    pending.dotsContainer.classList.add('hidden');
  }
}

function cancelAllPendingShoppingCompletions() {
  Array.from(state.pendingShoppingCompletions.keys()).forEach(cancelPendingShoppingCompletion);
}

function toggleCompleteShoppingItemWithCountdown(item, liElement, checkboxBtn, dotsContainer) {
  const key = String(item.id);

  if (state.pendingShoppingCompletions.has(key)) {
    cancelPendingShoppingCompletion(key);
    return;
  }

  liElement.classList.add('completing');
  checkboxBtn.textContent = '✓';
  checkboxBtn.setAttribute('aria-label', 'Cancelar conclusão do item');
  dotsContainer.classList.remove('hidden');

  const entry = {
    intervalId: null,
    remainingDots: 3,
    li: liElement,
    checkbox: checkboxBtn,
    dotsContainer
  };

  renderVerticalDots(entry.dotsContainer, entry.remainingDots);

  entry.intervalId = setInterval(() => {
    entry.remainingDots -= 1;

    if (entry.remainingDots > 0) {
      if (entry.dotsContainer) {
        renderVerticalDots(entry.dotsContainer, entry.remainingDots);
      }
    } else {
      clearInterval(entry.intervalId);
      state.pendingShoppingCompletions.delete(key);
      if (entry.dotsContainer) {
        entry.dotsContainer.innerHTML = '';
      }

      state.shoppingList = state.shoppingList.filter(it => String(it.id) !== key);
      saveShoppingList();
      if (state.currentView === 'shopping') {
        renderShoppingList();
      }
    }
  }, 650);

  state.pendingShoppingCompletions.set(key, entry);
}

function deleteShoppingItem(id) {
  cancelPendingShoppingCompletion(id);
  const key = String(id);
  state.shoppingList = state.shoppingList.filter(it => String(it.id) !== key);
  saveShoppingList();
  renderShoppingList();
}

function updateShoppingListFitsViewport() {
  if (!els.shoppingList) return;
  const docEl = document.documentElement;
  const viewportH = window.innerHeight || docEl.clientHeight || 0;
  const fits = docEl.scrollHeight <= viewportH + 2;
  els.shoppingList.classList.toggle('shopping-list-fits', fits);
}

function attachShoppingDragEvents(li, handle) {
  li.addEventListener('pointerdown', (e) => {
    if (!state.isShoppingReorderMode || shoppingDrag) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;

    const onHandle = Boolean(e.target.closest('.shopping-drag-handle'));
    const listFits = Boolean(els.shoppingList && els.shoppingList.classList.contains('shopping-list-fits'));

    if (e.pointerType === 'mouse' || onHandle || listFits) {
      e.preventDefault();
      startShoppingDrag(li, e.clientY, 'pointer', e.pointerId, onHandle ? handle : li);
    }
  });

  li.addEventListener('touchstart', (e) => {
    if (!state.isShoppingReorderMode || shoppingDrag) return;
    if (e.target.closest('.shopping-drag-handle')) return;
    if (els.shoppingList && els.shoppingList.classList.contains('shopping-list-fits')) return;
    if (!e.touches || e.touches.length !== 1) return;

    const touch = e.touches[0];
    const drag = {
      mode: 'touch-hold',
      item: li,
      pointerId: null,
      captureTarget: null,
      touchId: touch.identifier,
      startX: touch.clientX,
      startY: touch.clientY,
      lastY: touch.clientY,
      active: false,
      didMove: false,
      holdTimer: null,
      autoScrollTimer: null
    };
    drag.holdTimer = setTimeout(() => {
      if (shoppingDrag !== drag || drag.active) return;
      activateShoppingDrag(drag);
    }, 200);
    shoppingDrag = drag;
  }, { passive: true });
}

function activateShoppingDrag(drag) {
  if (!drag || drag.active) return;
  drag.active = true;
  if (drag.holdTimer) {
    clearTimeout(drag.holdTimer);
    drag.holdTimer = null;
  }
  drag.item.classList.add('is-dragging');
  document.body.classList.add('is-shopping-dragging');

  if (drag.mode === 'pointer' && drag.captureTarget && drag.pointerId !== null) {
    try {
      if (typeof drag.captureTarget.setPointerCapture === 'function') {
        drag.captureTarget.setPointerCapture(drag.pointerId);
      }
    } catch (_) {}
  }

  updateShoppingAutoScroll(drag.lastY);
}

function startShoppingDrag(li, clientY, mode = 'pointer', pointerId = null, captureTarget = null) {
  const drag = {
    mode,
    item: li,
    pointerId,
    captureTarget,
    touchId: null,
    startX: 0,
    startY: clientY,
    lastY: clientY,
    active: false,
    didMove: false,
    holdTimer: null,
    autoScrollTimer: null
  };
  shoppingDrag = drag;
  activateShoppingDrag(drag);
}

function reorderDraggedItemAtY(clientY) {
  if (!shoppingDrag || !shoppingDrag.active || !els.shoppingList) return;
  const dragEl = shoppingDrag.item;
  const list = els.shoppingList;
  const siblings = Array.from(list.children).filter(el => el !== dragEl);
  if (siblings.length === 0) return;

  let insertBeforeEl = null;
  for (const sibling of siblings) {
    const rect = sibling.getBoundingClientRect();
    const midpoint = rect.top + rect.height / 2;
    if (clientY < midpoint) {
      insertBeforeEl = sibling;
      break;
    }
  }

  if (insertBeforeEl) {
    if (dragEl.nextElementSibling !== insertBeforeEl) {
      list.insertBefore(dragEl, insertBeforeEl);
      shoppingDrag.didMove = true;
    }
  } else if (list.lastElementChild !== dragEl) {
    list.appendChild(dragEl);
    shoppingDrag.didMove = true;
  }
}

function updateShoppingAutoScroll(clientY) {
  const drag = shoppingDrag;
  if (!drag || !drag.active) return;

  const EDGE_PX = 60;
  const STEP_PX = 24;
  const viewportH = window.innerHeight || document.documentElement.clientHeight || 0;

  let delta = 0;
  if (clientY < EDGE_PX) {
    delta = -STEP_PX;
  } else if (viewportH > 0 && clientY > viewportH - EDGE_PX) {
    delta = STEP_PX;
  }

  if (delta === 0) {
    if (drag.autoScrollTimer) {
      clearInterval(drag.autoScrollTimer);
      drag.autoScrollTimer = null;
    }
    return;
  }

  if (!drag.autoScrollTimer) {
    drag.autoScrollTimer = setInterval(() => {
      if (shoppingDrag !== drag || !drag.active) {
        clearInterval(drag.autoScrollTimer);
        drag.autoScrollTimer = null;
        return;
      }
      const vh = window.innerHeight || document.documentElement.clientHeight || 0;
      let step = 0;
      if (drag.lastY < EDGE_PX) {
        step = -STEP_PX;
      } else if (vh > 0 && drag.lastY > vh - EDGE_PX) {
        step = STEP_PX;
      }
      if (step === 0) {
        clearInterval(drag.autoScrollTimer);
        drag.autoScrollTimer = null;
        return;
      }
      window.scrollBy(0, step);
      reorderDraggedItemAtY(drag.lastY);
    }, 50);
  }
}

function cleanupShoppingDragVisuals(drag) {
  if (!drag) return;
  if (drag.holdTimer) {
    clearTimeout(drag.holdTimer);
    drag.holdTimer = null;
  }
  if (drag.autoScrollTimer) {
    clearInterval(drag.autoScrollTimer);
    drag.autoScrollTimer = null;
  }
  if (drag.item) {
    drag.item.classList.remove('is-dragging');
  }
  document.body.classList.remove('is-shopping-dragging');

  if (drag.mode === 'pointer' && drag.captureTarget && drag.pointerId !== null) {
    try {
      if (typeof drag.captureTarget.releasePointerCapture === 'function') {
        drag.captureTarget.releasePointerCapture(drag.pointerId);
      }
    } catch (_) {}
  }
}

function finishShoppingDrag() {
  const drag = shoppingDrag;
  if (!drag) return;
  shoppingDrag = null;
  const shouldPersist = drag.active && drag.didMove;
  cleanupShoppingDragVisuals(drag);

  if (shouldPersist && els.shoppingList) {
    const orderedIds = Array.from(els.shoppingList.children)
      .map(el => el.dataset.id)
      .filter(Boolean);
    const byId = new Map(state.shoppingList.map(it => [String(it.id), it]));
    const nextList = [];
    const seen = new Set();

    orderedIds.forEach(id => {
      const item = byId.get(id);
      if (item && !seen.has(id)) {
        nextList.push(item);
        seen.add(id);
      }
    });

    state.shoppingList.forEach(item => {
      const id = String(item.id);
      if (!seen.has(id)) {
        nextList.push(item);
        seen.add(id);
      }
    });

    state.shoppingList = nextList;
    saveShoppingList();
  }
}

function cancelShoppingDrag() {
  const drag = shoppingDrag;
  if (!drag) return;
  shoppingDrag = null;
  cleanupShoppingDragVisuals(drag);
}

function onShoppingPointerMove(e) {
  if (!shoppingDrag || shoppingDrag.mode !== 'pointer' || e.pointerId !== shoppingDrag.pointerId) return;
  if (e.cancelable) e.preventDefault();
  shoppingDrag.lastY = e.clientY;
  reorderDraggedItemAtY(e.clientY);
  updateShoppingAutoScroll(e.clientY);
}

function onShoppingPointerEnd(e) {
  if (!shoppingDrag || shoppingDrag.mode !== 'pointer' || e.pointerId !== shoppingDrag.pointerId) return;
  finishShoppingDrag();
}

function onShoppingTouchMove(e) {
  if (!shoppingDrag) return;
  if (shoppingDrag.mode === 'pointer') {
    if (e.cancelable) e.preventDefault();
    return;
  }
  if (shoppingDrag.mode !== 'touch-hold') return;

  const touches = e.touches ? Array.from(e.touches) : [];
  const touch = touches.find(t => t.identifier === shoppingDrag.touchId);
  if (!touch) return;

  if (!shoppingDrag.active) {
    const dx = touch.clientX - shoppingDrag.startX;
    const dy = touch.clientY - shoppingDrag.startY;
    if (Math.hypot(dx, dy) > 8) {
      cancelShoppingDrag();
    }
    return;
  }

  if (e.cancelable) e.preventDefault();
  shoppingDrag.lastY = touch.clientY;
  reorderDraggedItemAtY(touch.clientY);
  updateShoppingAutoScroll(touch.clientY);
}

function onShoppingTouchEnd(e) {
  if (!shoppingDrag || shoppingDrag.mode !== 'touch-hold') return;
  const remaining = e.touches ? Array.from(e.touches) : [];
  const stillDown = remaining.some(t => t.identifier === shoppingDrag.touchId);
  if (!stillDown) {
    finishShoppingDrag();
  }
}

/* ==========================================================================
   FILTRAGEM E RENDERIZAÇÃO
   ========================================================================== */
function getTodayIso() {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function getOffsetDateIso(daysOffset) {
  const d = new Date();
  d.setDate(d.getDate() + daysOffset);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function isDueTodayOrOverdue(task) {
  if (!task.due || !task.due.date) return false;
  const taskDate = task.due.date.substring(0, 10);
  return taskDate <= getTodayIso();
}

function isOverdue(task) {
  if (!task.due || !task.due.date) return false;
  const taskDate = task.due.date.substring(0, 10);
  return taskDate < getTodayIso();
}

function getFilteredTasks() {
  let list = state.tasks.filter(t => !t.parent_id);

  if (state.activeFilter === 'today') {
    list = list.filter(isDueTodayOrOverdue);
  } else if (state.activeFilter.startsWith('label:')) {
    const labelName = state.activeFilter.slice('label:'.length);
    list = list.filter(t => Array.isArray(t.labels) && t.labels.includes(labelName));
  }

  list.sort((a, b) => {
    const prioDiff = (b.priority || 1) - (a.priority || 1);
    if (prioDiff !== 0) return prioDiff;

    const dateA = a.due?.date ? a.due.date.substring(0, 10) : '9999-99-99';
    const dateB = b.due?.date ? b.due.date.substring(0, 10) : '9999-99-99';
    return dateA.localeCompare(dateB);
  });

  return list;
}

function getActiveLabelsWithCounts() {
  const counts = new Map();
  state.tasks.filter(t => !t.parent_id).forEach(t => {
    if (Array.isArray(t.labels)) {
      t.labels.forEach(lbl => {
        counts.set(lbl, (counts.get(lbl) || 0) + 1);
      });
    }
  });
  return Array.from(counts.entries()).map(([name, count]) => ({ name, count }));
}

function renderAll() {
  if (state.activeFilter !== 'all') {
    if (
      state.activeFilter !== 'today' &&
      !state.activeFilter.startsWith('label:')
    ) {
      state.activeFilter = 'all';
    } else if (getFilteredTasks().length === 0) {
      state.activeFilter = 'all';
    }
  }

  renderLabelsNav();
  renderQuickLabelChips();
  renderTasks();
}

function renderLabelsNav() {
  els.projectsBar.innerHTML = '';

  const rootTasks = state.tasks.filter(t => !t.parent_id);
  const totalCount = rootTasks.length;
  const todayCount = rootTasks.filter(isDueTodayOrOverdue).length;

  els.projectsBar.appendChild(
    createFilterTab('all', 'Todas', totalCount)
  );

  if (todayCount > 0) {
    els.projectsBar.appendChild(
      createFilterTab('today', 'Hoje', todayCount)
    );
  }

  // Mostra as abas no topo apenas com o nome da tag (sem o #)
  const activeLabels = getActiveLabelsWithCounts();
  activeLabels.forEach(lbl => {
    els.projectsBar.appendChild(
      createFilterTab(`label:${lbl.name}`, lbl.name, lbl.count)
    );
  });

  // No topo, sempre manter "tarefas"
  if (els.viewTitle) {
    els.viewTitle.textContent = 'tasks';
  }
}

function createFilterTab(filterId, labelText, count) {
  const btn = document.createElement('button');
  btn.type = 'button';
  const activeClass = String(state.activeFilter) === String(filterId) ? 'active' : '';
  btn.className = `project-tab ${activeClass}`.trim();
  btn.innerHTML = `<span>${escapeHtml(labelText)}</span><span class="project-count">${count}</span>`;
  btn.addEventListener('click', () => {
    state.activeFilter = String(filterId);
    saveCache();
    renderAll();
  });
  return btn;
}

function renderQuickLabelChips() {
  els.projectChips.innerHTML = '';

  const activeLabels = getActiveLabelsWithCounts();

  activeLabels.forEach(lbl => {
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = 'chip';
    const tagText = `#${lbl.name.replace(/\s+/g, '')}`;
    // No chip exibe apenas o texto da tag (sem o #), mas ao clicar insere com o #
    chip.textContent = lbl.name;
    chip.title = `Inserir ${tagText} na tarefa`;
    chip.addEventListener('click', () => insertLabelTagInInput(tagText));
    els.projectChips.appendChild(chip);
  });
}

function insertLabelTagInInput(tag) {
  openAddTaskBox();
  const current = els.taskInput.value.trim();
  if (!current.includes(tag)) {
    els.taskInput.value = current ? `${current} ${tag} ` : `${tag} `;
  }
  els.taskInput.focus();
}

function openAddTaskBox() {
  els.addTaskSection.classList.remove('hidden');
  els.taskInput.focus();
}

function closeAddTaskBox() {
  els.addTaskSection.classList.add('hidden');
  els.taskInput.value = '';
  if (els.taskDescInput) els.taskDescInput.value = '';
}

function renderMarkdown(rawText) {
  if (!rawText || !rawText.trim()) return '';

  let text = String(rawText)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

  // 1. Extrair blocos de código ``` ... ```
  const codeBlocks = [];
  text = text.replace(/```([a-zA-Z0-9_-]*)\n?([\s\S]*?)```/g, (match, lang, code) => {
    const idx = codeBlocks.length;
    codeBlocks.push(`<pre class="md-code-block"><code>${code.trim()}</code></pre>`);
    return `@@CODEBLOCK${idx}@@`;
  });

  // 2. Extrair código inline `...`
  const inlineCodes = [];
  text = text.replace(/`([^`\n]+)`/g, (match, code) => {
    const idx = inlineCodes.length;
    inlineCodes.push(`<code class="md-inline-code">${code}</code>`);
    return `@@INLINECODE${idx}@@`;
  });

  // 3. Cabeçalhos (# H1 a ###### H6)
  text = text.replace(/^######\s+(.+)$/gm, '<h6 class="md-h">$1</h6>');
  text = text.replace(/^#####\s+(.+)$/gm, '<h5 class="md-h">$1</h5>');
  text = text.replace(/^####\s+(.+)$/gm, '<h4 class="md-h">$1</h4>');
  text = text.replace(/^###\s+(.+)$/gm, '<h3 class="md-h">$1</h3>');
  text = text.replace(/^##\s+(.+)$/gm, '<h2 class="md-h">$1</h2>');
  text = text.replace(/^#\s+(.+)$/gm, '<h1 class="md-h">$1</h1>');

  // 4. Citações e linhas horizontais
  text = text.replace(/^>\s+(.+)$/gm, '<blockquote class="md-quote">$1</blockquote>');
  text = text.replace(/^(?:---|\*\*\*|___)\s*$/gm, '<hr class="md-hr">');

  // 5. Checklists (- [ ] ou - [x])
  text = text.replace(/^[\*\-]\s+\[([ xX])\]\s+(.+)$/gm, (m, check, item) => {
    const isChecked = check.toLowerCase() === 'x';
    return `<div class="md-checklist-item"><span class="md-checkbox">${isChecked ? '☑' : '☐'}</span> <span>${item}</span></div>`;
  });

  // 6. Listas não-ordenadas (* ou -)
  text = text.replace(/(?:^[\*\-]\s+(.+)$\n?)+/gm, match => {
    const lines = match.trim().split('\n');
    const items = lines.map(l => l.replace(/^[\*\-]\s+/, '').trim());
    return `<ul class="md-ul">${items.map(it => `<li>${it}</li>`).join('')}</ul>\n`;
  });

  // 7. Listas numeradas (1. 2. etc.)
  text = text.replace(/(?:^\d+\.\s+(.+)$\n?)+/gm, match => {
    const lines = match.trim().split('\n');
    const items = lines.map(l => l.replace(/^\d+\.\s+/, '').trim());
    return `<ol class="md-ol">${items.map(it => `<li>${it}</li>`).join('')}</ol>\n`;
  });

  // 8. Links [texto](url)
  const links = [];
  text = text.replace(/\[([^\]]+)\]\(([^)]+)\)/g, (match, label, url) => {
    const cleanUrl = url.trim();
    if (/^(https?:\/\/|mailto:|\/)/i.test(cleanUrl)) {
      const idx = links.length;
      links.push(`<a href="${cleanUrl}" target="_blank" rel="noopener noreferrer" class="md-link">${label}</a>`);
      return `@@LINK${idx}@@`;
    }
    return label;
  });

  // Links automáticos (https://...)
  text = text.replace(/(^|[^\w"\'\/\=])(https?:\/\/[^\s<]+)/g, (match, prefix, url) => {
    const idx = links.length;
    links.push(`<a href="${url}" target="_blank" rel="noopener noreferrer" class="md-link">${url}</a>`);
    return `${prefix}@@LINK${idx}@@`;
  });

  // 9. Negrito, itálico, tachado
  text = text.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  text = text.replace(/__([^_]+)__/g, '<strong>$1</strong>');
  text = text.replace(/(^|[^\*])\*([^*]+)\*([^\*]|$)/g, '$1<em>$2</em>$3');
  text = text.replace(/(^|[^\w])_([^_]+)_(?=[^\w]|$)/g, '$1<em>$2</em>');
  text = text.replace(/~~([^~]+)~~/g, '<del>$1</del>');

  // 10. Restaurar links, inline code e code blocks
  text = text.replace(/@@LINK(\d+)@@/g, (match, idx) => links[idx] || '');
  text = text.replace(/@@INLINECODE(\d+)@@/g, (match, idx) => inlineCodes[idx] || '');
  text = text.replace(/@@CODEBLOCK(\d+)@@/g, (match, idx) => codeBlocks[idx] || '');

  // 11. Quebras de linha fora de tags de bloco
  const blockTags = /(<\/?(?:ul|ol|li|pre|code|blockquote|h[1-6]|hr|div)[^>]*>)/gi;
  const tokens = text.split(blockTags);
  let result = '';
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];
    if (blockTags.test(token)) {
      result += token;
    } else {
      result += token.replace(/\n/g, '<br>');
    }
  }

  return result.trim().replace(/(?:<br>\s*)+$/g, '');
}

function renderTasks() {
  const filtered = getFilteredTasks();
  els.tasksList.innerHTML = '';

  if (filtered.length === 0) {
    els.emptyState.classList.remove('hidden');
  } else {
    els.emptyState.classList.add('hidden');
  }

  filtered.forEach(task => {
    const taskKey = String(task.id);
    const isEditing = String(state.editingTaskId) === taskKey;
    const subtasks = getSubtasksOf(task.id);

    const li = document.createElement('li');
    li.className = 'task-item';

    const left = document.createElement('div');
    left.className = 'task-left';

    const checkboxWrap = document.createElement('div');
    checkboxWrap.className = 'task-checkbox-wrap';

    const checkbox = document.createElement('button');
    checkbox.type = 'button';
    checkbox.className = `task-checkbox priority-${task.priority || 1}`;
    checkbox.setAttribute('aria-label', 'Concluir tarefa');
    checkbox.textContent = task.priority === 4 ? '!' : '';

    const dotsContainer = document.createElement('div');
    dotsContainer.className = 'countdown-dots hidden';

    if (!isEditing) {
      const pending = state.pendingCompletions.get(taskKey);
      if (pending) {
        li.classList.add('completing');
        checkbox.textContent = '✓';
        dotsContainer.classList.remove('hidden');
        renderVerticalDots(dotsContainer, pending.remainingDots);
        pending.li = li;
        pending.checkbox = checkbox;
        pending.dotsContainer = dotsContainer;
        pending.task = task;
      }
    }

    checkbox.addEventListener('click', () =>
      toggleCompleteTaskWithCountdown(task, li, checkbox, dotsContainer)
    );

    checkboxWrap.appendChild(checkbox);
    checkboxWrap.appendChild(dotsContainer);

    const contentWrap = document.createElement('div');
    contentWrap.className = 'task-content-wrap';

    const taskLabels = Array.isArray(task.labels) ? task.labels : [];

    if (isEditing) {
      li.classList.add('is-editing');

      const editForm = document.createElement('form');
      editForm.className = 'task-edit-form';
      editForm.autocomplete = 'off';

      const editInput = document.createElement('input');
      editInput.type = 'text';
      editInput.className = 'task-edit-input';
      editInput.placeholder = 'Nome da tarefa...';

      const currentLabelsSuffix = taskLabels.length > 0
        ? ' ' + taskLabels.map(l => `#${l}`).join(' ')
        : '';
      editInput.value = `${task.content}${currentLabelsSuffix}`;

      const editDescInput = document.createElement('textarea');
      editDescInput.className = 'task-edit-desc';
      editDescInput.placeholder = 'Descrição (suporta markdown)...';
      editDescInput.rows = 3;
      editDescInput.value = task.description || '';

      const editActionsRow = document.createElement('div');
      editActionsRow.className = 'edit-actions-row';

      const editDateInput = document.createElement('input');
      editDateInput.type = 'date';
      editDateInput.className = 'task-edit-date';
      editDateInput.title = 'Data de vencimento';
      editDateInput.value = task.due?.date ? task.due.date.substring(0, 10) : '';

      const editButtonsWrap = document.createElement('div');
      editButtonsWrap.className = 'edit-buttons-wrap';

      const cancelBtn = document.createElement('button');
      cancelBtn.type = 'button';
      cancelBtn.className = 'btn-edit-action btn-edit-cancel';
      cancelBtn.textContent = 'Cancelar';
      cancelBtn.title = 'Cancelar edição (Esc)';
      cancelBtn.addEventListener('click', () => {
        state.editingTaskId = null;
        renderAll();
      });

      const saveBtn = document.createElement('button');
      saveBtn.type = 'submit';
      saveBtn.className = 'btn-edit-action btn-edit-save';
      saveBtn.textContent = 'Salvar';
      saveBtn.title = 'Salvar alterações (Enter ou Ctrl+Enter)';

      editButtonsWrap.appendChild(cancelBtn);
      editButtonsWrap.appendChild(saveBtn);

      editActionsRow.appendChild(editDateInput);
      editActionsRow.appendChild(editButtonsWrap);

      editDescInput.addEventListener('keydown', e => {
        if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
          e.preventDefault();
          editForm.requestSubmit();
        } else if (e.key === 'Escape') {
          state.editingTaskId = null;
          renderAll();
        }
      });

      editInput.addEventListener('keydown', e => {
        if (e.key === 'Escape') {
          state.editingTaskId = null;
          renderAll();
        }
      });

      editForm.addEventListener('submit', e => {
        e.preventDefault();
        saveEditedTask(task, editInput.value, editDateInput.value, editDescInput.value);
      });

      editForm.appendChild(editInput);
      editForm.appendChild(editDescInput);
      editForm.appendChild(editActionsRow);
      contentWrap.appendChild(editForm);

      setTimeout(() => {
        editInput.focus();
        editInput.setSelectionRange(editInput.value.length, editInput.value.length);
      }, 0);
    } else {
      const title = document.createElement('div');
      title.className = 'task-title';
      title.textContent = task.content;
      contentWrap.appendChild(title);

      if (task.description && task.description.trim()) {
        const desc = document.createElement('div');
        desc.className = 'task-desc';
        desc.innerHTML = renderMarkdown(task.description);
        contentWrap.appendChild(desc);
      }

      const meta = document.createElement('div');
      meta.className = 'task-meta';

      // Mostra as tags da tarefa APENAS com o texto (sem o #)
      taskLabels.forEach(lbl => {
        const lblTag = document.createElement('span');
        lblTag.className = 'tag-project';
        lblTag.textContent = lbl;
        lblTag.title = `Filtrar por ${lbl}`;
        lblTag.addEventListener('click', () => {
          state.activeFilter = `label:${lbl}`;
          saveCache();
          renderAll();
        });
        meta.appendChild(lblTag);
      });

      if (task.priority && task.priority > 1) {
        const prioMap = { 4: 'P1', 3: 'P2', 2: 'P3' };
        const prioTag = document.createElement('span');
        prioTag.className = 'tag-priority';
        prioTag.textContent = prioMap[task.priority];
        meta.appendChild(prioTag);
      }

      if (task.due && task.due.date) {
        const dueTag = document.createElement('span');
        const overdue = isOverdue(task);
        const isTodayDue = task.due.date.substring(0, 10) === getTodayIso();
        dueTag.className = `tag-due ${overdue ? 'overdue' : ''} ${isTodayDue ? 'today' : ''}`.trim();
        dueTag.textContent = formatDueDate(task.due.date);
        meta.appendChild(dueTag);
      }

      if (meta.children.length > 0) {
        contentWrap.appendChild(meta);
      }
    }

    if (!isEditing) {
      left.appendChild(checkboxWrap);
    }
    left.appendChild(contentWrap);

    // Durante a edição, os botões de ação e excluir NUNCA são renderizados
    if (!isEditing) {
      const actions = document.createElement('div');
      actions.className = 'task-actions';

      const subtaskBtn = document.createElement('button');
      subtaskBtn.type = 'button';
      subtaskBtn.className = 'btn-task-action';
      subtaskBtn.title = `Subtarefas (${subtasks.length})`;
      subtaskBtn.setAttribute('aria-label', `Subtarefas (${subtasks.length})`);
      if (subtasks.length > 0) {
        subtaskBtn.innerHTML = `${ICONS.SUBTASK}<span class="btn-subtask-count">${subtasks.length}</span>`;
      } else {
        subtaskBtn.innerHTML = ICONS.SUBTASK;
      }
      subtaskBtn.addEventListener('click', () => openSubtasksModal(task));
      actions.appendChild(subtaskBtn);

      const editBtn = document.createElement('button');
      editBtn.type = 'button';
      editBtn.className = 'btn-task-action';
      editBtn.title = 'Editar tarefa';
      editBtn.setAttribute('aria-label', 'Editar tarefa');
      editBtn.innerHTML = ICONS.EDIT;
      editBtn.addEventListener('click', () => {
        state.editingTaskId = String(task.id);
        renderAll();
      });
      actions.appendChild(editBtn);

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'btn-task-action';
      delBtn.title = 'Excluir tarefa';
      delBtn.setAttribute('aria-label', 'Excluir tarefa');
      delBtn.innerHTML = ICONS.CLOSE;
      delBtn.addEventListener('click', () => deleteTask(task.id));
      actions.appendChild(delBtn);

      const inlineSubtasksList = subtasks.length > 0 ? buildInlineSubtasksList(task.id, 0) : null;
      if (inlineSubtasksList) {
        li.classList.add('has-inline-subtasks');
        const mainRow = document.createElement('div');
        mainRow.className = 'task-main-row';
        mainRow.appendChild(left);
        mainRow.appendChild(actions);
        li.appendChild(mainRow);
        li.appendChild(inlineSubtasksList);
      } else {
        li.appendChild(left);
        li.appendChild(actions);
      }
    } else {
      li.appendChild(left);
    }
    els.tasksList.appendChild(li);
  });

  els.tasksCount.textContent = `${filtered.length} ${filtered.length === 1 ? 'task' : 'tasks'}`;

  if (els.footerTag) {
    if (state.activeFilter === 'today') {
      els.footerTag.textContent = 'hoje';
      els.footerTag.className = 'footer-tag today';
      els.footerTag.title = 'Filtrando por hoje (clique para limpar)';
      els.footerTag.classList.remove('hidden');
    } else if (state.activeFilter.startsWith('label:')) {
      const lblName = state.activeFilter.slice('label:'.length);
      els.footerTag.textContent = lblName;
      els.footerTag.className = 'footer-tag';
      els.footerTag.title = `Filtrando por ${lblName} (clique para limpar)`;
      els.footerTag.classList.remove('hidden');
    } else {
      els.footerTag.textContent = '';
      els.footerTag.className = 'footer-tag hidden';
    }
  }
}

function formatDueDate(dateStr) {
  const cleanDate = dateStr.substring(0, 10);
  const today = getTodayIso();
  const tomorrow = getOffsetDateIso(1);
  if (cleanDate === today) return 'Hoje';
  if (cleanDate === tomorrow) return 'Amanhã';
  if (cleanDate < today) return `Atrasada (${cleanDate.split('-').reverse().slice(0, 2).join('/')})`;
  const parts = cleanDate.split('-');
  return `${parts[2]}/${parts[1]}`;
}

/* ==========================================================================
   INTERFACE AUXILIAR & EVENTOS
   ========================================================================== */
function updateSyncStatus(text, isSynced = false) {
  if (!els.syncStatus) return;
  const lower = String(text || '').toLowerCase();
  els.syncStatus.textContent = lower;
  const isSyncing = lower.includes('sincronizando');
  els.syncStatus.className = 'meta-sync' + (isSynced ? ' synced' : (isSyncing ? ' syncing' : ''));
}

function updateSyncBadge(text, isSyncing) {
  updateSyncStatus(text, !isSyncing && String(text).toLowerCase().includes('ok'));
}

function showAlert(msg) {
  els.alertBox.innerHTML = `
    <span>${escapeHtml(msg)}</span>
    <button type="button" class="btn btn-icon" onclick="document.getElementById('alert-box').classList.add('hidden')" aria-label="Fechar alerta">${ICONS.CLOSE}</button>
  `;
  els.alertBox.classList.remove('hidden');
}

function hideAlert() {
  els.alertBox.classList.add('hidden');
}

function openSettingsModal() {
  els.apiTokenInput.value = state.token;
  els.settingsModal.classList.remove('hidden');
}

function closeSettingsModal() {
  els.settingsModal.classList.add('hidden');
}

function saveTokenAndSync() {
  const newToken = els.apiTokenInput.value.trim();
  state.token = newToken;
  localStorage.setItem(STORAGE_KEYS.TOKEN, newToken);
  closeSettingsModal();
  if (newToken) {
    syncWithTodoist();
  } else {
    updateSyncStatus('modo local', false);
    renderAll();
  }
}

function bindEvents() {
  els.btnToggleAdd.addEventListener('click', () => {
    if (els.addTaskSection.classList.contains('hidden')) {
      openAddTaskBox();
    } else {
      closeAddTaskBox();
    }
  });

  els.btnCancelAdd.addEventListener('click', closeAddTaskBox);

  // Eventos do modal de subtarefas
  els.addSubtaskForm.addEventListener('submit', handleAddSubtask);
  els.btnCloseSubtasks.addEventListener('click', closeSubtasksModal);
  els.btnDoneSubtasks.addEventListener('click', closeSubtasksModal);

  els.taskInput.addEventListener('keydown', e => {
    if (e.key === 'Escape') {
      closeAddTaskBox();
    }
  });

  if (els.taskDescInput) {
    els.taskDescInput.addEventListener('keydown', e => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        e.preventDefault();
        els.addTaskForm.requestSubmit();
      } else if (e.key === 'Escape') {
        closeAddTaskBox();
      }
    });
  }

  els.addTaskForm.addEventListener('submit', handleAddTask);

  els.taskDueSelect.addEventListener('change', () => {
    if (els.taskDueSelect.value === 'custom') {
      els.taskCustomDate.classList.remove('hidden');
      if (!els.taskCustomDate.value) {
        els.taskCustomDate.value = getTodayIso();
      }
      els.taskCustomDate.focus();
    } else {
      els.taskCustomDate.classList.add('hidden');
    }
  });

  els.btnSync.addEventListener('click', () => {
    syncWithTodoist();
  });

  if (els.syncStatus) {
    els.syncStatus.addEventListener('click', () => {
      syncWithTodoist();
    });
  }

  if (els.footerTag) {
    els.footerTag.addEventListener('click', () => {
      if (state.currentView === 'shopping') {
        switchView('tasks');
      } else {
        state.activeFilter = 'all';
        saveCache();
        renderAll();
      }
    });
  }

  if (els.viewTabTasks) {
    els.viewTabTasks.addEventListener('click', () => switchView('tasks'));
  }

  if (els.viewTabShopping) {
    els.viewTabShopping.addEventListener('click', () => switchView('shopping'));
  }

  if (els.shoppingAddForm) {
    els.shoppingAddForm.addEventListener('submit', handleAddShopping);
  }

  if (els.btnToggleMarketMode) {
    els.btnToggleMarketMode.addEventListener('click', () => {
      if (state.isShoppingReorderMode) {
        cancelShoppingDrag();
        state.isShoppingReorderMode = false;
      }
      state.isMarketMode = !state.isMarketMode;
      localStorage.setItem(STORAGE_KEYS.MARKET_MODE, state.isMarketMode);
      renderShoppingList();
    });
  }

  if (els.btnToggleReorderShopping) {
    els.btnToggleReorderShopping.addEventListener('click', () => {
      const nextMode = !state.isShoppingReorderMode;
      if (nextMode) {
        if (state.shoppingList.length < 2) return;
        cancelAllPendingShoppingCompletions();
      } else {
        cancelShoppingDrag();
      }
      state.isShoppingReorderMode = nextMode;
      renderShoppingList();
    });
  }

  document.addEventListener('pointermove', onShoppingPointerMove);
  document.addEventListener('pointerup', onShoppingPointerEnd);
  document.addEventListener('pointercancel', onShoppingPointerEnd);
  document.addEventListener('touchmove', onShoppingTouchMove, { passive: false });
  document.addEventListener('touchend', onShoppingTouchEnd);
  document.addEventListener('touchcancel', onShoppingTouchEnd);
  window.addEventListener('resize', () => {
    if (state.currentView === 'shopping') {
      updateShoppingListFitsViewport();
    }
  });
  window.addEventListener('blur', finishShoppingDrag);

  els.btnSettings.addEventListener('click', openSettingsModal);
  els.btnCloseSettings.addEventListener('click', closeSettingsModal);

  els.toggleShowToken.addEventListener('change', e => {
    els.apiTokenInput.type = e.target.checked ? 'text' : 'password';
  });

  els.btnSaveSettings.addEventListener('click', saveTokenAndSync);

  els.apiTokenInput.addEventListener('keydown', e => {
    if (e.key === 'Enter') {
      e.preventDefault();
      saveTokenAndSync();
    }
  });

  els.btnCreateProject.addEventListener('click', async () => {
    const name = els.newProjectInput.value.trim();
    if (!name) return;
    els.btnCreateProject.disabled = true;
    try {
      await createLabel(name);
      els.newProjectInput.value = '';
    } catch (err) {
      showAlert(`Erro ao criar label: ${err.message}`);
    } finally {
      els.btnCreateProject.disabled = false;
    }
  });

  els.newProjectInput.addEventListener('keydown', e => {
    if (e.key === 'Enter') {
      e.preventDefault();
      els.btnCreateProject.click();
    }
  });

  els.btnClearCache.addEventListener('click', () => {
    localStorage.removeItem(STORAGE_KEYS.TASKS);
    localStorage.removeItem(STORAGE_KEYS.LABELS);
    localStorage.removeItem(STORAGE_KEYS.LAST_SYNC);
    state.tasks = [];
    state.labels = [];
    renderAll();
    closeSettingsModal();
  });

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && state.token) {
      syncWithTodoist();
    }
  });

  setupAutoClosePairs();
}

function setupAutoClosePairs() {
  const OPEN_TO_CLOSE = { '(': ')', '[': ']' };
  const CLOSING_CHARS = new Set([')', ']']);

  function isEligibleField(el) {
    if (!el) return false;
    if (el.id === 'api-token-input' || el.readOnly || el.disabled) return false;
    if (el.tagName === 'TEXTAREA') return true;
    if (el.tagName === 'INPUT') {
      const type = (el.type || 'text').toLowerCase();
      return type === 'text' || type === 'search';
    }
    return false;
  }

  function insertPair(el, openChar, closeChar) {
    const start = el.selectionStart;
    const end = el.selectionEnd;
    if (start == null || end == null) return false;

    const val = el.value;
    const selected = val.slice(start, end);
    el.value = val.slice(0, start) + openChar + selected + closeChar + val.slice(end);

    if (selected.length > 0) {
      el.setSelectionRange(start + 1, end + 1);
    } else {
      el.setSelectionRange(start + 1, start + 1);
    }
    return true;
  }

  document.addEventListener('keydown', e => {
    const el = e.target;
    if (!isEligibleField(el)) return;
    if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;

    const start = el.selectionStart;
    const end = el.selectionEnd;
    if (start == null || end == null) return;

    // 1. Abrir ( ou [ -> fecha automaticamente e posiciona o cursor dentro
    if (OPEN_TO_CLOSE[e.key]) {
      e.preventDefault();
      insertPair(el, e.key, OPEN_TO_CLOSE[e.key]);
      return;
    }

    // 2. Digitar ) ou ] logo antes do mesmo fechamento -> apenas avança o cursor
    if (CLOSING_CHARS.has(e.key) && start === end && el.value[start] === e.key) {
      e.preventDefault();
      el.setSelectionRange(start + 1, start + 1);
      return;
    }

    // 3. Backspace dentro de um par vazio () ou [] -> apaga ambos
    if (e.key === 'Backspace' && start === end && start > 0) {
      const prev = el.value[start - 1];
      const next = el.value[start];
      if (OPEN_TO_CLOSE[prev] === next) {
        e.preventDefault();
        el.value = el.value.slice(0, start - 1) + el.value.slice(start + 1);
        el.setSelectionRange(start - 1, start - 1);
      }
    }
  });

  // Suporte a teclados virtuais móveis (iOS / Android / E-Ink)
  document.addEventListener('beforeinput', e => {
    const el = e.target;
    if (!isEligibleField(el)) return;
    if (e.inputType !== 'insertText' || !e.data || e.data.length !== 1) return;

    const ch = e.data;
    const start = el.selectionStart;
    const end = el.selectionEnd;
    if (start == null || end == null) return;

    if (OPEN_TO_CLOSE[ch] && e.cancelable) {
      e.preventDefault();
      insertPair(el, ch, OPEN_TO_CLOSE[ch]);
      return;
    }

    if (CLOSING_CHARS.has(ch) && start === end && el.value[start] === ch && e.cancelable) {
      e.preventDefault();
      el.setSelectionRange(start + 1, start + 1);
    }
  });

  // Fallback para IMEs móveis onde beforeinput não é cancelável (ex: Gboard Android)
  document.addEventListener('input', e => {
    const el = e.target;
    if (!isEligibleField(el)) return;
    if (e.inputType !== 'insertText' || !e.data || e.data.length !== 1) return;

    const ch = e.data;
    if (!OPEN_TO_CLOSE[ch]) return;

    const pos = el.selectionStart;
    if (pos == null || pos < 1) return;

    const val = el.value;
    if (val[pos - 1] === ch) {
      el.value = val.slice(0, pos) + OPEN_TO_CLOSE[ch] + val.slice(pos);
      el.setSelectionRange(pos, pos);
    }
  });
}

function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}

init();
