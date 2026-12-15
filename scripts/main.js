import { $ } from './dom.js';
import { state, canvasState, baseCanvasHeight, baseCanvasWidth } from './state.js';
import { size } from './model.js';
import { loadModel, saveModel } from './api.js';
import { drawCanvas, renderOutput, showToast as notify } from './ui.js';
import { bindKeyboardEvents } from './events.js';
import { createEditors } from './editor.js';
import { bindCanvasEvents } from './canvas-events.js';

const sv = $('#sv');
const cv = $('#cv');
let S = state.model;
let historyState = JSON.stringify(S);
const undoStack = [];
const redoStack = [];
let restoringHistory = false;
let sel = null;
let tab = 'mld';
let nid = state.nextId;
let zoom = 1;
let canvasWidth = baseCanvasWidth;
let canvasHeight = baseCanvasHeight;
let contextMenuTarget = null;
let contextMenuPoint = null;
let copiedNode = null;

const { openEditor, openEditorForNode, openCardinalityEditor } = createEditors({
  getModel: () => S,
  setSelection: id => {
    sel = id;
  },
  draw,
  refresh: ref,
  notify,
  discardNewElement
});

bindCanvasEvents({
  svg: sv,
  canvas: cv,
  getModel: () => S,
  setSelection: id => {
    sel = id;
  },
  getZoom: () => zoom,
  state: canvasState,
  draw,
  openEditorForNode,
  openCardinalityEditor,
  connectNodes,
  recordHistory,
  save,
  notify
});

function setModel(model) {
  S = model;
  state.model = model;
}

function discardNewElement(node) {
  S.n = S.n.filter(item => item !== node);
  if (sel === node.id) sel = null;
  ref();
}

function updateHistoryButtons() {
  $('[data-menu-action="undo"]').disabled = undoStack.length === 0;
  $('[data-menu-action="redo"]').disabled = redoStack.length === 0;
}

function updateEditMenuButtons() {
  const hasNode = S.n.some(node => node.id === sel);
  const hasLink = S.l.some(link => link.id === sel);
  $('[data-menu-action="edit"]').disabled = !hasNode && !hasLink;
  $('[data-menu-action="copy"]').disabled = !hasNode;
  $('[data-menu-action="cut"]').disabled = !hasNode;
  $('[data-menu-action="duplicate"]').disabled = !hasNode;
  $('[data-menu-action="delete"]').disabled = !hasNode && !hasLink;
}

function updatePasteButtons() {
  document.querySelectorAll('[data-menu-action="paste"], [data-context-action="paste"]')
    .forEach(button => {
      button.disabled = !copiedNode;
    });
}

function recordHistory() {
  const current = JSON.stringify(S);
  if (current === historyState) return;
  undoStack.push(historyState);
  if (undoStack.length > 100) undoStack.shift();
  redoStack.length = 0;
  historyState = current;
  updateHistoryButtons();
}

function restoreHistoryState(snapshot) {
  restoringHistory = true;
  setModel(JSON.parse(snapshot));
  historyState = snapshot;
  sel = null;
  ref();
  restoringHistory = false;
  updateHistoryButtons();
}

function undoModel() {
  if (!undoStack.length) return;
  redoStack.push(historyState);
  restoreHistoryState(undoStack.pop());
}

function redoModel() {
  if (!redoStack.length) return;
  undoStack.push(historyState);
  restoreHistoryState(redoStack.pop());
}

function updateCanvasSize() {
  sv.setAttribute('width', String(canvasWidth));
  sv.setAttribute('height', String(canvasHeight));
  sv.setAttribute('viewBox', `0 0 ${canvasWidth} ${canvasHeight}`);
  sv.style.width = `${canvasWidth * zoom}px`;
  sv.style.height = `${canvasHeight * zoom}px`;
  sv.style.backgroundSize = `${24 * zoom}px ${24 * zoom}px`;
}

function fitCanvasToNodes() {
  canvasWidth = S.n.reduce(
    (width, node) => Math.max(width, node.x + size(node).w + 120),
    baseCanvasWidth
  );
  canvasHeight = S.n.reduce(
    (height, node) => Math.max(height, node.y + size(node).h + 120),
    baseCanvasHeight
  );
  updateCanvasSize();
}

function save() {
  state.model = S;
  state.nextId = nid;
  saveModel(S, nid);
}

function load() {
  const saved = loadModel();
  if (!saved) return;
  setModel(saved.S);
  nid = saved.nid || 100;
  state.nextId = nid;
}

function draw() {
  drawCanvas({
    model: S,
    selectedId: sel,
    linkDrag: canvasState.linkDrag,
    hoverNode: canvasState.hoverNode,
    hoverPoint: canvasState.hoverPoint
  });
}

function out() {
  renderOutput(S, tab);
}

function ref() {
  if (!restoringHistory) recordHistory();
  fitCanvasToNodes();
  draw();
  out();
  save();
}

function applyModel(model) {
  if (!model || !Array.isArray(model.n) || !Array.isArray(model.l)) {
    throw new Error('Invalid MCD Studio model');
  }

  const validNodes = model.n.filter(node =>
    node &&
    typeof node.id === 'string' &&
    (node.k === 'e' || node.k === 'a') &&
    typeof node.name === 'string' &&
    Number.isFinite(node.x) &&
    Number.isFinite(node.y)
  );
  const validNodeIds = new Set(validNodes.map(node => node.id));
  const validLinks = model.l.filter(link =>
    link &&
    typeof link.id === 'string' &&
    validNodeIds.has(link.e) &&
    validNodeIds.has(link.a) &&
    ['0,1', '1,1', '0,N', '1,N'].includes(link.c)
  );

  if (validNodes.length !== model.n.length || validLinks.length !== model.l.length) {
    throw new Error('The model contains invalid elements or links');
  }

  setModel({ n: validNodes, l: validLinks });
  nid = Math.max(
    100,
    ...S.n.map(node => {
      const value = /^n(\d+)$/.exec(node.id);
      return value ? Number(value[1]) + 1 : 100;
    }),
    ...S.l.map(link => {
      const value = /^k(\d+)$/.exec(link.id);
      return value ? Number(value[1]) + 1 : 100;
    })
  );
  sel = null;
  ref();
}

function add(k, point) {
  const o = {
    id: 'n' + nid++,
    k,
    name: k === 'e' ? 'Entity' : 'Association',
    x: 60 + (nid % 6) * 40,
    y: 60 + (nid % 7) * 50,
    at: k === 'e' ? '#id : INTEGER' : ''
  };
  if (point) {
    const position = canvasPoint(point.x, point.y);
    const dimensions = size(o);
    o.x = Math.max(0, position.x - dimensions.w / 2);
    o.y = Math.max(0, position.y - dimensions.h / 2);
  }
  S.n.push(o);
  sel = o.id;
  openEditor(o, true);
}

function deleteNode(id) {
  const removedLinks = new Set(
    S.l.filter(link => link.e === id || link.a === id).map(link => link.id)
  );
  S.n = S.n.filter(n => n.id !== id);
  S.l = S.l.filter(l => l.id !== id && l.e !== id && l.a !== id);
  if (sel === id || removedLinks.has(sel)) sel = null;
  ref();
}

function del() {
  if (!sel) return;
  deleteNode(sel);
}

function canvasPoint(clientX, clientY) {
  const bounds = cv.getBoundingClientRect();
  return {
    x: (clientX - bounds.left + cv.scrollLeft) / zoom,
    y: (clientY - bounds.top + cv.scrollTop) / zoom
  };
}

function copyNode(node, showToast = true) {
  copiedNode = { k: node.k, name: node.name, at: node.at };
  updatePasteButtons();
  if (showToast) notify('Element copied');
}

function pasteNode(point) {
  if (!copiedNode) return;
  const bounds = cv.getBoundingClientRect();
  const anchor = point || {
    x: bounds.left + bounds.width / 2,
    y: bounds.top + bounds.height / 2
  };
  const position = canvasPoint(anchor.x, anchor.y);
  const node = {
    ...copiedNode,
    id: 'n' + nid++,
    name: `${copiedNode.name} (copy)`,
    x: 0,
    y: 0
  };
  const dimensions = size(node);
  node.x = Math.max(0, position.x - dimensions.w / 2);
  node.y = Math.max(0, position.y - dimensions.h / 2);
  S.n.push(node);
  sel = node.id;
  ref();
  notify('Element pasted');
}

function duplicateNode(node) {
  copyNode(node, false);
  const duplicate = {
    ...copiedNode,
    id: 'n' + nid++,
    name: `${node.name} (copy)`,
    x: node.x + 32,
    y: node.y + 32
  };
  S.n.push(duplicate);
  sel = duplicate.id;
  ref();
  notify('Element duplicated');
}

function editSelected() {
  const node = S.n.find(item => item.id === sel);
  if (node) {
    openEditorForNode(node.id);
    return;
  }
  const link = S.l.find(item => item.id === sel);
  if (link) openCardinalityEditor(link);
}

function cutSelected() {
  const node = S.n.find(item => item.id === sel);
  if (!node) return;
  copiedNode = { k: node.k, name: node.name, at: node.at };
  updatePasteButtons();
  deleteNode(node.id);
}

function newModel() {
  setModel({ n: [], l: [] });
  sel = null;
  ref();
}

function cleanNodes() {
  if (!S.n.length) return;

  const neighbors = new Map(S.n.map(node => [node.id, []]));
  S.l.forEach(link => {
    if (!neighbors.has(link.e) || !neighbors.has(link.a)) return;
    neighbors.get(link.e).push(link.a);
    neighbors.get(link.a).push(link.e);
  });
  const compareNodes = (first, second) =>
    first.y - second.y ||
    first.x - second.x ||
    first.name.localeCompare(second.name);
  const visited = new Set();
  const components = [];

  S.n.slice().sort(compareNodes).forEach(start => {
    if (visited.has(start.id)) return;
    const component = [];
    const pending = [start];
    visited.add(start.id);
    while (pending.length) {
      const node = pending.pop();
      component.push(node);
      neighbors.get(node.id).forEach(id => {
        if (visited.has(id)) return;
        visited.add(id);
        pending.push(S.n.find(item => item.id === id));
      });
    }
    components.push(component.sort(compareNodes));
  });

  components.sort((first, second) => compareNodes(first[0], second[0]));
  let x = 80;
  let y = 80;
  let rowHeight = 0;
  const columnGap = 180;
  const rowGap = 32;
  const componentGap = 80;
  const rowLimit = baseCanvasWidth - 80;

  components.forEach(component => {
    const entities = component.filter(node => node.k === 'e');
    const associations = component.filter(node => node.k === 'a');
    const entityWidth = entities.reduce((width, node) => Math.max(width, size(node).w), 0);
    const associationWidth = associations.reduce((width, node) => Math.max(width, size(node).w), 0);
    const gap = entities.length && associations.length ? columnGap : 0;
    const componentWidth = entityWidth + gap + associationWidth;
    const stackHeight = nodes =>
      nodes.reduce((height, node) => height + size(node).h, 0) +
      Math.max(0, nodes.length - 1) * rowGap;
    const componentHeight = Math.max(stackHeight(entities), stackHeight(associations));

    if (x > 80 && x + componentWidth > rowLimit) {
      x = 80;
      y += rowHeight + componentGap;
      rowHeight = 0;
    }

    const placeColumn = (nodes, columnX) => {
      let nodeY = y;
      nodes.forEach(node => {
        node.x = columnX;
        node.y = nodeY;
        nodeY += size(node).h + rowGap;
      });
    };
    placeColumn(entities, x);
    placeColumn(associations, x + entityWidth + gap);

    x += componentWidth + componentGap;
    rowHeight = Math.max(rowHeight, componentHeight);
  });

  sel = null;
  cv.scrollLeft = 0;
  cv.scrollTop = 0;
  ref();
  notify('Layout cleaned');
}

const contextMenu = $('#contextMenu');
function hideContextMenu() {
  contextMenu.hidden = true;
  contextMenuTarget = null;
}

cv.addEventListener('contextmenu', event => {
  if (event.target.closest('.zoomControls')) return;
  event.preventDefault();

  const nodeGroup = event.target.closest('[data-id]');
  contextMenuTarget = nodeGroup?.dataset.id || null;
  contextMenuPoint = { x: event.clientX, y: event.clientY };
  contextMenu.querySelector('[data-void-menu]').hidden = Boolean(nodeGroup);
  contextMenu.querySelector('[data-node-menu]').hidden = !nodeGroup;
  contextMenu.setAttribute('aria-label', nodeGroup ? 'Element actions' : 'Canvas actions');

  contextMenu.hidden = false;
  const bounds = contextMenu.getBoundingClientRect();
  contextMenu.style.left = `${Math.max(8, Math.min(event.clientX, innerWidth - bounds.width - 8))}px`;
  contextMenu.style.top = `${Math.max(8, Math.min(event.clientY, innerHeight - bounds.height - 8))}px`;
  [...contextMenu.querySelectorAll('[role="menuitem"]:not([disabled])')]
    .find(item => !item.closest('[hidden]'))
    ?.focus();
});

contextMenu.addEventListener('click', event => {
  const button = event.target.closest('[data-context-action]');
  if (!button || button.disabled) return;

  const action = button.dataset.contextAction;
  const target = S.n.find(node => node.id === contextMenuTarget);
  const point = contextMenuPoint;
  hideContextMenu();

  if (action === 'add-entity') add('e', point);
  if (action === 'add-association') add('a', point);
  if (action === 'paste') pasteNode(point);
  if (action === 'clean') cleanNodes();
  if (action === 'delete' && target) deleteNode(target.id);
  if (action === 'copy' && target) copyNode(target);
  if (action === 'edit' && target) openEditorForNode(target.id);
});

contextMenu.addEventListener('keydown', event => {
  if (event.key === 'Escape') {
    event.preventDefault();
    hideContextMenu();
    return;
  }
  if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
  const items = [...contextMenu.querySelectorAll('[role="menuitem"]:not([disabled])')]
    .filter(item => !item.closest('[hidden]'));
  if (!items.length) return;
  event.preventDefault();
  const current = items.indexOf(document.activeElement);
  const direction = event.key === 'ArrowDown' ? 1 : -1;
  items[(current + direction + items.length) % items.length].focus();
});

document.addEventListener('pointerdown', event => {
  if (!contextMenu.hidden && !contextMenu.contains(event.target)) hideContextMenu();
  if (!event.target.closest('.menuContainer')) hideAppMenus();
});

document.addEventListener('click', event => {
  if (!contextMenu.hidden && !contextMenu.contains(event.target)) hideContextMenu();
  if (!event.target.closest('.menuContainer')) hideAppMenus();
});

window.addEventListener('resize', hideContextMenu);

function hideAppMenus(focusToggle) {
  document.querySelectorAll('.appMenu').forEach(menu => {
    menu.hidden = true;
  });
  document.querySelectorAll('.menuToggle').forEach(toggle => {
    toggle.setAttribute('aria-expanded', 'false');
  });
  focusToggle?.focus();
}

function appMenuItems(menu) {
  return [...menu.querySelectorAll('[role="menuitem"]:not(:disabled)')];
}

function toggleAppMenu(toggle) {
  const menu = document.getElementById(toggle.dataset.menuToggle);
  const shouldOpen = menu.hidden;
  hideAppMenus();
  if (!shouldOpen) return;
  updateEditMenuButtons();
  menu.hidden = false;
  toggle.setAttribute('aria-expanded', 'true');
  appMenuItems(menu)[0]?.focus();
}

document.querySelectorAll('.menuToggle').forEach(toggle => {
  toggle.addEventListener('click', () => toggleAppMenu(toggle));
  toggle.addEventListener('keydown', event => {
    if (event.key !== 'ArrowDown') return;
    event.preventDefault();
    if (toggle.getAttribute('aria-expanded') !== 'true') toggleAppMenu(toggle);
    else appMenuItems(document.getElementById(toggle.dataset.menuToggle))[0]?.focus();
  });
});

const brandLogo = $('#brandLogo');
let logoClickCount = 0;
let logoClickTimer;
brandLogo.addEventListener('click', () => {
  logoClickCount += 1;
  window.clearTimeout(logoClickTimer);
  if (logoClickCount >= 5) {
    brandLogo.classList.add('upsideDown');
    logoClickCount = 0;
    return;
  }
  logoClickTimer = window.setTimeout(() => {
    logoClickCount = 0;
  }, 900);
});

document.querySelectorAll('.appMenu').forEach(menu => {
  menu.addEventListener('keydown', event => {
    const items = appMenuItems(menu);
    const current = items.indexOf(document.activeElement);
    if (event.key === 'Escape') {
      event.preventDefault();
      hideAppMenus(document.querySelector(`[aria-controls="${menu.id}"]`));
      return;
    }
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp' &&
      event.key !== 'Home' && event.key !== 'End') return;
    event.preventDefault();
    const next = event.key === 'Home'
      ? 0
      : event.key === 'End'
        ? items.length - 1
        : (current + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
    items[next]?.focus();
  });
});

function runMenuAction(action) {
  if (action === 'new') newModel();
  if (action === 'import') importModel();
  if (action === 'export') exportModel();
  if (action === 'undo') undoModel();
  if (action === 'redo') redoModel();
  if (action === 'add-entity') add('e');
  if (action === 'add-association') add('a');
  if (action === 'edit') editSelected();
  if (action === 'copy') {
    const node = S.n.find(item => item.id === sel);
    if (node) copyNode(node);
  }
  if (action === 'cut') cutSelected();
  if (action === 'paste') pasteNode();
  if (action === 'duplicate') {
    const node = S.n.find(item => item.id === sel);
    if (node) duplicateNode(node);
  }
  if (action === 'delete') del();
  if (action === 'clean') cleanNodes();
}

document.querySelectorAll('.appMenu [data-menu-action]').forEach(button => {
  button.addEventListener('click', () => {
    if (button.disabled) return;
    const menu = button.closest('.appMenu');
    hideAppMenus(document.querySelector(`[aria-controls="${menu.id}"]`));
    runMenuAction(button.dataset.menuAction);
  });
});

function connectNodes(first, second) {
  if (!first || !second || first.id === second.id || first.k === second.k) return;
  const entity = first.k === 'e' ? first : second;
  const association = first.k === 'a' ? first : second;
  const link = {
    id: 'k' + nid++,
    e: entity.id,
    a: association.id,
    c: '0,N'
  };
  S.l.push(link);
  sel = link.id;
  ref();
}

function applyZoom(value, anchor) {
  const next = Math.max(0.25, Math.min(2, value));
  if (next === zoom) return;

  const bounds = cv.getBoundingClientRect();
  const x = anchor ? anchor.clientX - bounds.left : 0;
  const y = anchor ? anchor.clientY - bounds.top : 0;
  const ratio = next / zoom;
  const scrollX = cv.scrollLeft + x;
  const scrollY = cv.scrollTop + y;

  zoom = next;
  updateCanvasSize();
  $('#zoomLevel').textContent = `${Math.round(zoom * 100)}%`;

  if (anchor) {
    cv.scrollLeft = scrollX * ratio - x;
    cv.scrollTop = scrollY * ratio - y;
  }
}

$('#zoomIn').addEventListener('click', () => applyZoom(zoom * 1.2));
$('#zoomOut').addEventListener('click', () => applyZoom(zoom / 1.2));
$('#zoomReset').addEventListener('click', () => applyZoom(1));
cv.addEventListener('wheel', e => {
  if (!e.ctrlKey) return;
  e.preventDefault();
  applyZoom(zoom * Math.pow(1.1, -e.deltaY / 100), e);
}, { passive: false });

$('#toggleOutput').addEventListener('click', e => {
  const collapsed = $('#outputPanel').classList.toggle('collapsed');
  $('main').classList.toggle('output-collapsed', collapsed);
  e.currentTarget.setAttribute('aria-expanded', String(!collapsed));
  e.currentTarget.setAttribute('aria-label', `${collapsed ? 'Expand' : 'Collapse'} output panel`);
  e.currentTarget.title = `${collapsed ? 'Expand' : 'Collapse'} output panel`;
});

function exportModel() {
  const data = JSON.stringify(S, null, 2);
  const blob = new Blob([data], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  const date = new Date().toISOString().slice(0, 10);
  link.href = url;
  link.download = `mcd-studio-model-${date}.json`;
  document.body.append(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
  notify('Model exported');
}

function importModel() {
  $('#importFile').click();
}

$('#importFile').addEventListener('change', async event => {
  const file = event.target.files?.[0];
  if (!file) return;

  try {
    const text = await file.text();
    applyModel(JSON.parse(text));
    notify(`Imported ${file.name}`);
  } catch (error) {
    notify(error instanceof Error ? error.message : 'Could not import model', true);
  } finally {
    event.target.value = '';
  }
});

function handleKeyboardEvent(e) {
  const key = e.key.toLowerCase();
  if (e.key === 'Escape') {
    if (!contextMenu.hidden) hideContextMenu();
    hideAppMenus();
    return;
  }

  if (!e.ctrlKey && !e.metaKey && e.altKey && (key === 'f' || key === 'e')) {
    e.preventDefault();
    toggleAppMenu(key === 'f' ? $('#fileMenuToggle') : $('#editMenuToggle'));
    return;
  }

  if ($('#nodeEditor').open || $('#cardinalityEditor').open || !contextMenu.hidden ||
    document.querySelector('.appMenu:not([hidden])')) return;

  const target = e.target;
  const tagName = target?.tagName || '';
  if (target?.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(tagName)) return;

  const modifier = e.ctrlKey || e.metaKey;
  if (modifier) {
    if (key === 'n' && !e.shiftKey) {
      e.preventDefault();
      newModel();
      return;
    }
    if (key === 'o') {
      e.preventDefault();
      importModel();
      return;
    }
    if (key === 's') {
      e.preventDefault();
      exportModel();
      return;
    }
    if (key === 'z') {
      e.preventDefault();
      if (e.shiftKey) redoModel();
      else undoModel();
      return;
    }
    if (key === 'y') {
      e.preventDefault();
      redoModel();
      return;
    }
    if (key === 'c' || key === 'x') {
      const node = S.n.find(item => item.id === sel);
      if (!node) return;
      e.preventDefault();
      if (key === 'c') copyNode(node);
      else cutSelected();
      return;
    }
    if (key === 'v' && copiedNode) {
      e.preventDefault();
      pasteNode();
      return;
    }
    if (key === 'd') {
      const node = S.n.find(item => item.id === sel);
      if (!node) return;
      e.preventDefault();
      duplicateNode(node);
      return;
    }
    if (key === 'l' && e.shiftKey) {
      e.preventDefault();
      cleanNodes();
      return;
    }
    if (key === '0') {
      e.preventDefault();
      applyZoom(1);
      return;
    }
    if (e.key === '+' || e.key === '=') {
      e.preventDefault();
      applyZoom(zoom * 1.2);
      return;
    }
    if (e.key === '-') {
      e.preventDefault();
      applyZoom(zoom / 1.2);
      return;
    }
  }

  if (e.altKey) return;
  if (key === 'e') {
    e.preventDefault();
    add('e');
    return;
  }
  if (key === 'a') {
    e.preventDefault();
    add('a');
    return;
  }
  if (e.key === 'F2') {
    e.preventDefault();
    editSelected();
    return;
  }
  if (e.key === 'Delete' || e.key === 'Backspace') {
    if (!sel) return;
    e.preventDefault();
    del();
    return;
  }

  const node = S.n.find(item => item.id === sel);
  if (!node || !['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) return;
  e.preventDefault();
  const step = e.shiftKey ? 48 : 12;
  if (e.key === 'ArrowUp') node.y = Math.max(0, node.y - step);
  if (e.key === 'ArrowDown') node.y += step;
  if (e.key === 'ArrowLeft') node.x = Math.max(0, node.x - step);
  if (e.key === 'ArrowRight') node.x += step;
  ref();
}

bindKeyboardEvents(handleKeyboardEvent);

document.querySelectorAll('.tabs button').forEach(b => {
  b.addEventListener('click', () => {
    tab = b.dataset.t;
    document.querySelectorAll('.tabs button').forEach(x => {
      x.classList.toggle('on', x === b);
      x.setAttribute('aria-selected', String(x === b));
    });

    const j = tab === 'js';
    $('#outputPanel').classList.toggle('is-json', j);
    out();
  });
});

$('#bLd').addEventListener('click', () => {
  try {
    const d = JSON.parse($('#js').value);
    applyModel(d);
    notify('Model loaded');
  } catch (e) {
    $('#js').classList.add('invalid');
    notify('Could not load model', true);
  }
});

$('#bCp').addEventListener('click', async () => {
  const t = tab === 'js' ? $('#js').value : $('#out').innerText;
  try {
    await navigator.clipboard.writeText(t);
    $('#bCp').textContent = 'Copied';
  } catch (e) {
    $('#bCp').textContent = 'Select and copy manually';
  }
  setTimeout(() => {
    $('#bCp').textContent = 'Copy';
  }, 1500);
});

load();
historyState = JSON.stringify(S);
ref();
updateHistoryButtons();
updatePasteButtons();
