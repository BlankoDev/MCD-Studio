import { $ } from './dom.js';
import { buildModel, ctr, exitPt, handlePoint, size } from './model.js';
import { esc, parse } from './utils.js';

/**
 * Renders model nodes, links, and active pointer interactions into the SVG.
 * @param {{model: {n: object[], l: object[]}, selectedId: string | null, linkDrag: object | null, hoverNode: string | null, hoverPoint: number[] | null}} view
 */
export function drawCanvas({ model, selectedId, linkDrag, hoverNode, hoverPoint }) {
  const svg = $('#sv');
  let html = '';

  model.l.forEach(link => {
    const entity = model.n.find(node => node.id === link.e);
    const association = model.n.find(node => node.id === link.a);
    if (!entity || !association) return;

    const [entityX, entityY] = ctr(entity);
    const [associationX, associationY] = ctr(association);
    const point = exitPt(entity, associationX, associationY);
    const selected = selectedId === link.id;

    html += `<g data-l="${link.id}">
      <line x1="${entityX}" y1="${entityY}" x2="${associationX}" y2="${associationY}" stroke="${selected ? 'var(--acc)' : 'var(--line)'}" stroke-width="${selected ? 3 : 1.6}"/>
      <line x1="${entityX}" y1="${entityY}" x2="${associationX}" y2="${associationY}" stroke="transparent" stroke-width="14"/>
      <text x="${point.x + point.ux * 24 - point.uy * 10}" y="${point.y + point.uy * 24 + point.ux * 10 + 4}" text-anchor="middle" font-size="13" font-weight="600" fill="var(--acc)">${link.c}</text>
    </g>`;
  });

  if (linkDrag) {
    const source = model.n.find(node => node.id === linkDrag.source);
    if (source) {
      const start = handlePoint(source, linkDrag.startX, linkDrag.startY);
      html += `<line x1="${source.x + start.x}" y1="${source.y + start.y}" x2="${linkDrag.x}" y2="${linkDrag.y}" stroke="var(--acc)" stroke-width="2" stroke-dasharray="6 5" pointer-events="none"/>`;
    }
  }

  model.n.forEach(node => {
    const dimensions = size(node);
    const attributes = parse(node.at);
    const selected = selectedId === node.id || (linkDrag && linkDrag.source === node.id);
    const isEntity = node.k === 'e';
    const showHandle = hoverNode === node.id || linkDrag?.source === node.id;
    const handleOrigin = linkDrag?.source === node.id
      ? [linkDrag.startX, linkDrag.startY]
      : hoverPoint || [node.x + dimensions.w / 2, node.y + dimensions.h / 2];
    const handle = showHandle
      ? handlePoint(node, handleOrigin[0], handleOrigin[1])
      : null;

    html += `<g data-id="${node.id}" role="button" tabindex="0" aria-label="${esc(node.name)} ${isEntity ? 'entity' : 'association'}" transform="translate(${node.x},${node.y})">
      <rect width="${dimensions.w}" height="${dimensions.h}" rx="${isEntity ? 4 : 18}" fill="${isEntity ? 'var(--card)' : 'var(--assoc)'}" stroke="${selected ? 'var(--acc)' : 'var(--line)'}" stroke-width="${selected ? 3 : 1.5}"/>
      ${isEntity ? `<path d="M0 30V4a4 4 0 014-4h168a4 4 0 014 4v26z" fill="var(--head)"/>` : ''}
      <text x="${dimensions.w / 2 - 16}" y="${isEntity ? 20 : 23}" text-anchor="middle" font-weight="700" font-size="14" fill="var(--ink)">${esc(node.name)}</text>
      ${handle ? `<g class="nodeLinkHandle" data-link-handle="${node.id}" role="button" tabindex="0" aria-label="Drag to link ${esc(node.name)}" transform="translate(${handle.x},${handle.y})">
        <circle class="handleHitArea" r="10"/>
        <circle class="handleDot" r="5"/>
      </g>` : ''}
      ${(isEntity || attributes.length) ? `<line x1="0" x2="${dimensions.w}" y1="${isEntity ? 30 : 32}" y2="${isEntity ? 30 : 32}" stroke="var(--line)" stroke-width="1"/>` : ''}
      ${attributes.map((attribute, index) => `<text x="10" y="${(isEntity ? 47 : 48) + index * (isEntity ? 18 : 17)}" font-size="12.5" fill="var(--ink)"${attribute.id ? ' text-decoration="underline" font-weight="600"' : ''}>${esc(attribute.n)}<tspan fill="var(--mute)" font-size="11" font-weight="400"> : ${esc(attribute.t)}</tspan></text>`).join('')}
    </g>`;
  });

  svg.innerHTML = html;
}

/**
 * Renders the selected model output format.
 * @param {{n: object[], l: object[]}} model
 * @param {string} tab
 */
export function renderOutput(model, tab) {
  const output = buildModel(model);
  const outputElement = $('#out');

  if (tab === 'js') {
    $('#js').value = JSON.stringify(model, null, 1);
    return;
  }

  let text = '';
  if (tab === 'mld') {
    text = output.T.map(table =>
      `<b>${esc(table.name)}</b> (` +
      table.cols.map(column =>
        column.pk ? `<u>${esc(column.n)}</u>` : column.f ? '#' + esc(column.n) : esc(column.n)
      ).join(', ') +
      ')'
    ).join('\n') || '<span class="hint">No tables yet.</span>';
  } else {
    text = output.T.map(table =>
      `CREATE TABLE ${table.name} (\n` +
      table.cols.map(column =>
        `  ${column.n} ${column.t}${column.nl ? '' : ' NOT NULL'}`
      ).join(',\n') +
      (table.cols.some(column => column.pk)
        ? `,\n  PRIMARY KEY (${table.cols.filter(column => column.pk).map(column => column.n).join(', ')})`
        : '') +
      '\n);'
    ).join('\n\n');

    const foreignKeys = output.T.flatMap(table => table.fk.map(key =>
      `ALTER TABLE ${table.name}\n  ADD FOREIGN KEY (${key.c.join(', ')}) REFERENCES ${key.r} (${key.rc.join(', ')});`
    ));
    text = esc(text + (foreignKeys.length ? '\n\n' + foreignKeys.join('\n') : '')) || '-- No tables yet.';
  }

  outputElement.innerHTML = text + (output.W.length
    ? '\n\n' + output.W.map(warning => `<span class="warn">⚠ ${esc(warning)}</span>`).join('\n')
    : '');
}

/**
 * Displays a temporary application notification.
 * @param {string} message
 * @param {boolean} isError
 */
export function showToast(message, isError = false) {
  let toast = $('#toast');
  if (!toast) {
    toast = document.createElement('div');
    toast.id = 'toast';
    document.body.append(toast);
  }
  toast.textContent = message;
  toast.classList.toggle('error', isError);
  toast.classList.add('show');
  clearTimeout(showToast.timer);
  showToast.timer = setTimeout(() => toast.classList.remove('show'), 2800);
}
