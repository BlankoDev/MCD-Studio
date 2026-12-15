import { handlePoint, size } from './model.js';

/**
 * Registers pointer and keyboard interactions for the model canvas.
 * @param {{
 *   svg: SVGSVGElement,
 *   canvas: HTMLElement,
 *   getModel: () => {n: object[], l: object[]},
 *   setSelection: (id: string | null) => void,
 *   getZoom: () => number,
 *   state: object,
 *   draw: () => void,
 *   openEditorForNode: (id: string) => void,
 *   openCardinalityEditor: (link: object) => void,
 *   connectNodes: (first: object, second: object) => void,
 *   recordHistory: () => void,
 *   save: () => void,
 *   notify: (message: string, isError?: boolean) => void
 * }} actions
 */
export function bindCanvasEvents({
  svg,
  canvas,
  getModel,
  setSelection,
  getZoom,
  state,
  draw,
  openEditorForNode,
  openCardinalityEditor,
  connectNodes,
  recordHistory,
  save,
  notify
}) {
  function point(event) {
    const bounds = svg.getBoundingClientRect();
    return [
      (event.clientX - bounds.left) / getZoom(),
      (event.clientY - bounds.top) / getZoom()
    ];
  }

  function updateHover(event) {
    if (state.linkDrag || state.pan) return;
    const [x, y] = point(event);
    state.hoverPoint = [x, y];
    const limit = 30 / getZoom();
    let nearest = null;
    let nearestDistance = limit;

    getModel().n.forEach(node => {
      const dimensions = size(node);
      const dx = Math.max(node.x - x, 0, x - node.x - dimensions.w);
      const dy = Math.max(node.y - y, 0, y - node.y - dimensions.h);
      const distance = Math.hypot(dx, dy);
      if (distance <= nearestDistance) {
        nearest = node;
        nearestDistance = distance;
      }
    });

    const next = nearest?.id || null;
    if (next !== state.hoverNode) {
      state.hoverNode = next;
      draw();
      return;
    }

    if (nearest) {
      const handle = handlePoint(nearest, x, y);
      svg.querySelector(`[data-link-handle="${nearest.id}"]`)
        ?.setAttribute('transform', `translate(${handle.x},${handle.y})`);
    }
  }

  svg.addEventListener('pointerdown', event => {
    if (event.button !== 0) return;
    const handle = event.target.closest('[data-link-handle]');
    if (handle) {
      state.lastNodeClick = null;
      state.lastLinkClick = null;
      event.preventDefault();
      const [x, y] = point(event);
      state.hoverNode = handle.dataset.linkHandle;
      state.hoverPoint = [x, y];
      state.linkDrag = {
        source: handle.dataset.linkHandle,
        x,
        y,
        startX: x,
        startY: y
      };
      svg.setPointerCapture(event.pointerId);
      draw();
      return;
    }

    const nodeGroup = event.target.closest('[data-id]');
    const linkGroup = event.target.closest('[data-l]');
    const model = getModel();

    if (nodeGroup) {
      state.lastLinkClick = null;
      state.hoverNode = nodeGroup.dataset.id;
      const node = model.n.find(item => item.id === nodeGroup.dataset.id);
      event.preventDefault();
      const now = performance.now();
      const isDoubleClick = state.lastNodeClick &&
        state.lastNodeClick.id === node.id &&
        now - state.lastNodeClick.time < 500 &&
        Math.hypot(event.clientX - state.lastNodeClick.x, event.clientY - state.lastNodeClick.y) < 8;
      if (isDoubleClick) {
        state.lastNodeClick = null;
        event.preventDefault();
        openEditorForNode(node.id);
        return;
      }

      state.lastNodeClick = {
        id: node.id,
        time: now,
        x: event.clientX,
        y: event.clientY
      };
      setSelection(node.id);
      const [x, y] = point(event);
      state.hoverPoint = [x, y];
      state.drag = {
        node,
        dx: x - node.x,
        dy: y - node.y,
        startX: x,
        startY: y
      };
      svg.setPointerCapture(event.pointerId);
      draw();
    } else if (linkGroup) {
      state.lastNodeClick = null;
      state.hoverNode = null;
      const now = performance.now();
      const isDoubleClick = state.lastLinkClick &&
        state.lastLinkClick.id === linkGroup.dataset.l &&
        now - state.lastLinkClick.time < 500 &&
        Math.hypot(event.clientX - state.lastLinkClick.x, event.clientY - state.lastLinkClick.y) < 8;
      if (isDoubleClick) {
        state.lastLinkClick = null;
        const link = model.l.find(item => item.id === linkGroup.dataset.l);
        if (link) openCardinalityEditor(link);
        return;
      }
      state.lastLinkClick = {
        id: linkGroup.dataset.l,
        time: now,
        x: event.clientX,
        y: event.clientY
      };
      setSelection(linkGroup.dataset.l);
      draw();
    } else {
      state.lastNodeClick = null;
      state.lastLinkClick = null;
      state.hoverNode = null;
      setSelection(null);
      state.pan = {
        x: event.clientX,
        y: event.clientY,
        scrollX: canvas.scrollLeft,
        scrollY: canvas.scrollTop
      };
      canvas.classList.add('isPanning');
      svg.setPointerCapture(event.pointerId);
      draw();
    }
  });

  svg.addEventListener('keydown', event => {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    const handle = event.target.closest('[data-link-handle]');
    if (handle) {
      event.preventDefault();
      state.keyboardLinkSource = handle.dataset.linkHandle;
      notify('Select an opposite-type node to create the link');
      return;
    }

    const nodeGroup = event.target.closest('[data-id]');
    if (!nodeGroup) return;
    event.preventDefault();
    const model = getModel();
    const node = model.n.find(item => item.id === nodeGroup.dataset.id);
    if (state.keyboardLinkSource) {
      const source = model.n.find(item => item.id === state.keyboardLinkSource);
      state.keyboardLinkSource = null;
      connectNodes(source, node);
    } else {
      openEditorForNode(nodeGroup.dataset.id);
    }
  });

  svg.addEventListener('pointermove', event => {
    if (state.linkDrag) {
      [state.linkDrag.x, state.linkDrag.y] = point(event);
      draw();
      return;
    }
    if (state.pan) {
      canvas.scrollLeft = state.pan.scrollX - (event.clientX - state.pan.x);
      canvas.scrollTop = state.pan.scrollY - (event.clientY - state.pan.y);
      return;
    }
    if (!state.drag) return;
    const [x, y] = point(event);
    if (Math.hypot(x - state.drag.startX, y - state.drag.startY) >= 8) {
      state.lastNodeClick = null;
    }
    state.drag.node.x = Math.max(0, Math.round((x - state.drag.dx) / 12) * 12);
    state.drag.node.y = Math.max(0, Math.round((y - state.drag.dy) / 12) * 12);
    state.hoverNode = state.drag.node.id;
    state.hoverPoint = [x, y];
    draw();
  });

  svg.addEventListener('pointermove', event => {
    if (!state.linkDrag && !state.pan && !state.drag) updateHover(event);
  });

  svg.addEventListener('pointerleave', () => {
    if (state.linkDrag || state.drag || state.pan || !state.hoverNode) return;
    state.hoverNode = null;
    draw();
  });

  svg.addEventListener('pointerup', event => {
    if (state.linkDrag) {
      const source = getModel().n.find(node => node.id === state.linkDrag.source);
      const targetElement = document.elementFromPoint(event.clientX, event.clientY);
      const targetGroup = targetElement?.closest('[data-id]');
      const target = targetGroup &&
        getModel().n.find(node => node.id === targetGroup.dataset.id);
      state.linkDrag = null;
      updateHover(event);
      connectNodes(source, target);
      draw();
    }
    if (state.pan) {
      state.pan = null;
      canvas.classList.remove('isPanning');
    }
    if (state.drag) {
      state.drag = null;
      recordHistory();
      save();
      updateHover(event);
    }
  });

  svg.addEventListener('pointercancel', () => {
    state.linkDrag = null;
    state.pan = null;
    state.drag = null;
    canvas.classList.remove('isPanning');
    draw();
  });
}
