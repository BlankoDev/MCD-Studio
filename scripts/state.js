export const state = {
  model: { n: [], l: [] },
  nextId: 1
};

export const canvasState = {
  drag: null,
  lastNodeClick: null,
  lastLinkClick: null,
  linkDrag: null,
  pan: null,
  keyboardLinkSource: null,
  hoverNode: null,
  hoverPoint: null
};

export const attributeTypes = [
  'INTEGER',
  'VARCHAR(100)',
  'TEXT',
  'DATE',
  'DECIMAL(10,2)',
  'BOOLEAN'
];

export const baseCanvasWidth = 2400;
export const baseCanvasHeight = 1600;
