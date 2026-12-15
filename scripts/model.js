import { parse, sn } from './utils.js';

/**
 * Measures a model element based on its attributes.
 * @param {{k: string, at: string}} node
 * @returns {{w: number, h: number}}
 */
export function size(node) {
  const count = parse(node.at).length;
  return node.k === 'e'
    ? { w: 176, h: 34 + Math.max(1, count) * 18 }
    : { w: 136, h: count ? 36 + count * 17 : 36 };
}

/**
 * Returns a node's center point.
 * @param {{x: number, y: number, k: string, at: string}} node
 * @returns {[number, number]}
 */
export function ctr(node) {
  const dimensions = size(node);
  return [node.x + dimensions.w / 2, node.y + dimensions.h / 2];
}

/**
 * Finds the nearest edge point on a node to the supplied coordinates.
 * @param {{x: number, y: number, k: string, at: string}} node
 * @param {number} x
 * @param {number} y
 * @returns {{side: string, x: number, y: number}}
 */
export function handlePoint(node, x, y) {
  const dimensions = size(node);
  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
  const inset = 10;
  const edges = [
    { side: 'top', x: clamp(x - node.x, inset, dimensions.w - inset), y: 0 },
    { side: 'right', x: dimensions.w, y: clamp(y - node.y, inset, dimensions.h - inset) },
    { side: 'bottom', x: clamp(x - node.x, inset, dimensions.w - inset), y: dimensions.h },
    { side: 'left', x: 0, y: clamp(y - node.y, inset, dimensions.h - inset) }
  ];
  const distance = edge => Math.hypot(node.x + edge.x - x, node.y + edge.y - y);
  return edges.reduce((closest, edge) =>
    distance(edge) < distance(closest) ? edge : closest
  );
}

/**
 * Finds the point where a line from a node's center exits its boundary.
 * @param {{x: number, y: number, k: string, at: string}} node
 * @param {number} targetX
 * @param {number} targetY
 * @returns {{x: number, y: number, ux: number, uy: number}}
 */
export function exitPt(node, targetX, targetY) {
  const dimensions = size(node);
  const [centerX, centerY] = ctr(node);
  const dx = targetX - centerX;
  const dy = targetY - centerY;
  const length = Math.hypot(dx, dy) || 1;
  const scale = Math.min(
    dx ? dimensions.w / 2 / Math.abs(dx) : 1e9,
    dy ? dimensions.h / 2 / Math.abs(dy) : 1e9
  );
  return {
    x: centerX + dx * scale,
    y: centerY + dy * scale,
    ux: dx / length,
    uy: dy / length
  };
}

/**
 * Builds relational tables and validation warnings from a conceptual model.
 * @param {{n: object[], l: object[]}} model
 * @returns {{T: object[], W: string[]}}
 */
export function buildModel(model) {
  const tables = [];
  const warnings = [];
  const byId = {};

  model.n.filter(node => node.k === 'e').forEach(entity => {
    const columns = parse(entity.at).map(attribute => ({
      n: sn(attribute.n),
      t: attribute.t,
      pk: attribute.id,
      nl: !attribute.nn
    }));

    if (!columns.some(column => column.pk)) {
      columns.unshift({ n: 'id_' + sn(entity.name), t: 'INTEGER', pk: true });
      warnings.push(`${entity.name}: no identifier (prefix a line with #), surrogate key added.`);
    }

    byId[entity.id] = { name: sn(entity.name), cols: columns, fk: [] };
    tables.push(byId[entity.id]);
  });

  const foreignKeyColumns = (source, destination, prefix) =>
    destination.cols.filter(column => column.pk).map(column => {
      let name = column.n;
      if (source.cols.some(existing => existing.n === name)) name = prefix + '_' + column.n;
      return { n: name, t: column.t, rc: column.n };
    });

  model.n.filter(node => node.k === 'a').forEach(association => {
    const links = model.l.filter(link => link.a === association.id && byId[link.e]);
    const ownColumns = parse(association.at).map(attribute => ({
      n: sn(attribute.n),
      t: attribute.t,
      pk: false,
      nl: !attribute.nn
    }));

    if (links.length < 2) {
      warnings.push(`${association.name}: needs at least 2 links, ignored.`);
      return;
    }

    const one = links.filter(link => link.c.slice(-1) === '1');
    if (links.length === 2 && one.length &&
      !(one.length === 2 && links[0].c === '0,1' && links[1].c === '0,1')) {
      const sourceLink = one[0];
      const destinationLink = links.find(link => link !== sourceLink);
      const source = byId[sourceLink.e];
      const destination = byId[destinationLink.e];
      const foreignColumns = foreignKeyColumns(source, destination, sn(association.name));

      foreignColumns.forEach(column => source.cols.push({
        n: column.n,
        t: column.t,
        pk: false,
        nl: sourceLink.c[0] === '0',
        f: true
      }));
      source.fk.push({
        c: foreignColumns.map(column => column.n),
        r: destination.name,
        rc: foreignColumns.map(column => column.rc)
      });
      ownColumns.forEach(column => source.cols.push(column));
    } else {
      const table = { name: sn(association.name), cols: [], fk: [] };
      links.forEach((link, index) => {
        const destination = byId[link.e];
        const foreignColumns = foreignKeyColumns(table, destination, destination.name + (index || ''));
        foreignColumns.forEach(column => table.cols.push({
          n: column.n,
          t: column.t,
          pk: true,
          f: true
        }));
        table.fk.push({
          c: foreignColumns.map(column => column.n),
          r: destination.name,
          rc: foreignColumns.map(column => column.rc)
        });
      });
      ownColumns.forEach(column => table.cols.push(column));
      tables.push(table);
    }
  });

  return { T: tables, W: warnings };
}
