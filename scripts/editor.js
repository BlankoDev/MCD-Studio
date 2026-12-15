import { $ } from './dom.js';
import { attributeTypes } from './state.js';
import { parse, sn } from './utils.js';

/**
 * Sets up the model-element and relationship editors.
 * @param {{
 *   getModel: () => {n: object[], l: object[]},
 *   setSelection: (id: string | null) => void,
 *   draw: () => void,
 *   refresh: () => void,
 *   notify: (message: string, isError?: boolean) => void,
 *   discardNewElement: (node: object) => void
 * }} actions
 */
export function createEditors({
  getModel,
  setSelection,
  draw,
  refresh,
  notify,
  discardNewElement
}) {
  const editor = $('#nodeEditor');
  const editorForm = $('#editorForm');
  const cardinalityEditor = $('#cardinalityEditor');
  const cardinalityForm = $('#cardinalityForm');
  let editorTarget = null;
  let editorIsNew = false;
  let editorCommitted = false;
  let editorSession = 0;
  const pendingEditorClosures = [];
  let cardinalityTarget = null;
  let cardinalitySession = 0;
  const pendingCardinalityClosures = [];

  let memeLinks = {};
  fetch(new URL('../memes.json', import.meta.url))
    .then(response => {
      if (!response.ok) throw new Error(`Request failed with status ${response.status}`);
      return response.json();
    })
    .then(links => {
      if (!links || typeof links !== 'object' || Array.isArray(links)) {
        throw new TypeError('Expected an object mapping names to URLs');
      }
      memeLinks = links;
    })
    .catch(error => {
      console.error('Unable to load memes.json', error);
      notify('Unable to load memes.json', true);
    });

  function addAttributeRow(container, attribute, isEntity) {
    const row = document.createElement('div');
    row.className = 'attributeRow';

    const name = document.createElement('input');
    name.className = 'attributeName';
    name.placeholder = 'Attribute name';
    name.setAttribute('aria-label', 'Attribute name');
    name.value = attribute.n || '';

    const type = document.createElement('select');
    type.setAttribute('aria-label', 'Attribute type');
    attributeTypes.forEach(value => type.add(new Option(value, value)));
    type.add(new Option('Other…', 'CUSTOM'));

    const customWrap = document.createElement('div');
    customWrap.className = 'customType';
    customWrap.hidden = true;
    const custom = document.createElement('input');
    custom.className = 'customTypeInput';
    custom.placeholder = 'SQL type';
    custom.setAttribute('aria-label', 'Custom SQL type');
    customWrap.append(custom);

    if (attributeTypes.includes(attribute.t)) {
      type.value = attribute.t;
    } else if (attribute.t) {
      type.value = 'CUSTOM';
      custom.value = attribute.t;
    } else {
      type.value = 'VARCHAR(100)';
    }

    const updateCustomType = () => {
      const showCustom = type.value === 'CUSTOM';
      customWrap.hidden = !showCustom;
      custom.required = showCustom && Boolean(name.value.trim());
    };
    type.addEventListener('change', updateCustomType);
    name.addEventListener('input', updateCustomType);
    updateCustomType();

    row.append(name, type, customWrap);

    const notNullLabel = document.createElement('label');
    notNullLabel.className = 'notNullOption';
    const notNull = document.createElement('input');
    notNull.type = 'checkbox';
    notNull.className = 'isNotNull';
    notNull.checked = attribute.nn !== false;
    notNull.setAttribute('aria-label', 'Attribute is not null');
    notNullLabel.append(notNull, document.createTextNode('Not null'));
    row.append(notNullLabel);

    if (isEntity) {
      const identifierLabel = document.createElement('label');
      identifierLabel.className = 'identifierOption';
      const identifier = document.createElement('input');
      identifier.type = 'checkbox';
      identifier.className = 'isIdentifier';
      identifier.checked = Boolean(attribute.id);
      identifier.setAttribute('aria-label', 'Use as entity identifier');
      identifier.addEventListener('change', () => {
        if (!identifier.checked) return;
        container.querySelectorAll('.isIdentifier').forEach(other => {
          if (other !== identifier) other.checked = false;
        });
      });
      identifierLabel.append(identifier, document.createTextNode('Identifier'));
      row.append(identifierLabel);
    }

    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'removeAttribute';
    remove.setAttribute('aria-label', 'Remove attribute');
    remove.textContent = '×';
    remove.addEventListener('click', () => {
      row.remove();
      showAttributeEmptyState(container);
    });
    row.append(remove);
    container.append(row);
  }

  function showAttributeEmptyState(container) {
    if (container.querySelector('.attributeRow')) return;
    const empty = document.createElement('p');
    empty.className = 'hint emptyAttributes';
    empty.textContent = 'No attributes yet. Add one to define the structure.';
    container.append(empty);
  }

  function openEditor(node, isNew = false) {
    editorSession += 1;
    editorTarget = node;
    editorIsNew = isNew;
    editorCommitted = false;
    $('#editorTitle').textContent = `Edit ${node.k === 'e' ? 'entity' : 'association'}`;
    $('#editorName').value = node.name;

    const rows = $('#attributeRows');
    rows.replaceChildren();
    $('#associationTransform').hidden = node.k !== 'a';
    const attributes = parse(node.at);
    if (attributes.length) {
      attributes.forEach(attribute => addAttributeRow(rows, attribute, node.k === 'e'));
    } else {
      showAttributeEmptyState(rows);
    }

    editor.showModal();
    $('#editorName').focus();
  }

  function openEditorForNode(id) {
    const node = getModel().n.find(item => item.id === id);
    if (!node) return;
    setSelection(node.id);
    draw();
    openEditor(node);
  }

  function openCardinalityEditor(link) {
    cardinalitySession += 1;
    cardinalityTarget = link;
    const model = getModel();
    const entity = model.n.find(node => node.id === link.e);
    const association = model.n.find(node => node.id === link.a);
    $('#cardinalityTitle').textContent =
      `Cardinality: ${entity?.name || 'entity'} to ${association?.name || 'association'}`;
    const value = ['0,1', '1,1', '0,N', '1,N'].includes(link.c) ? link.c : '0,N';
    cardinalityForm.querySelector(`input[value="${value}"]`).checked = true;
    cardinalityEditor.showModal();
  }

  function closeCardinalityEditor() {
    pendingCardinalityClosures.push(cardinalitySession);
    cardinalityEditor.close();
  }

  $('#cardinalityCancel').addEventListener('click', closeCardinalityEditor);
  $('#cardinalityClose').addEventListener('click', closeCardinalityEditor);
  cardinalityEditor.addEventListener('close', () => {
    const closedSession = pendingCardinalityClosures.shift();
    if (closedSession === cardinalitySession) cardinalityTarget = null;
  });

  cardinalityForm.addEventListener('submit', event => {
    event.preventDefault();
    if (!cardinalityTarget) return;
    const value = cardinalityForm.querySelector('input[name="cardinality"]:checked')?.value;
    if (!value) return;
    cardinalityTarget.c = value;
    refresh();
    closeCardinalityEditor();
  });

  $('#addAttribute').addEventListener('click', () => {
    const rows = $('#attributeRows');
    rows.querySelector('.emptyAttributes')?.remove();
    addAttributeRow(rows, {}, editorTarget?.k === 'e');
    rows.querySelector('.attributeRow:last-child .attributeName')?.focus();
  });

  $('#transformAssociation').addEventListener('click', () => {
    if (!editorTarget || editorTarget.k !== 'a') return;

    const association = editorTarget;
    const attributes = [];
    let invalidType = false;
    $('#attributeRows').querySelectorAll('.attributeRow').forEach(row => {
      const name = row.querySelector('.attributeName').value.trim();
      if (!name) return;
      const type = row.querySelector('select').value === 'CUSTOM'
        ? row.querySelector('.customTypeInput').value.trim()
        : row.querySelector('select').value;
      if (!type) {
        row.querySelector('.customTypeInput').reportValidity();
        invalidType = true;
        return;
      }
      attributes.push({
        n: name,
        t: type,
        id: false,
        nn: row.querySelector('.isNotNull')?.checked !== false
      });
    });
    if (invalidType) return;

    association.name = $('#editorName').value.trim() || association.name;
    association.k = 'e';
    const model = getModel();
    model.l = model.l.filter(link => link.a !== association.id);

    if (!attributes.some(attribute => attribute.id)) {
      const idName = 'id_' + sn(association.name);
      const existingId = attributes.find(attribute => sn(attribute.n) === idName);
      if (existingId) {
        existingId.id = true;
      } else {
        attributes.unshift({ n: idName, t: 'INTEGER', id: true });
      }
    }
    association.at = attributes.map(attribute =>
      `${attribute.id ? '#' : ''}${attribute.n} : ${attribute.t}${attribute.nn === false ? ' ?' : ''}`
    ).join('\n');

    $('#editorTitle').textContent = 'Edit entity';
    $('#associationTransform').hidden = true;
    $('#attributeRows').replaceChildren();
    if (attributes.length) {
      attributes.forEach(attribute => addAttributeRow($('#attributeRows'), attribute, true));
    } else {
      showAttributeEmptyState($('#attributeRows'));
    }
    refresh();
    notify('Association transformed into an entity');
  });

  function closeEditor() {
    pendingEditorClosures.push({
      session: editorSession,
      target: editorTarget,
      isNew: editorIsNew,
      committed: editorCommitted
    });
    editor.close();
  }

  $('#editorCancel').addEventListener('click', closeEditor);
  $('#editorClose').addEventListener('click', closeEditor);
  editor.addEventListener('keydown', event => {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    closeEditor();
  });
  editor.addEventListener('close', () => {
    const closedEditor = pendingEditorClosures.shift();
    if (!closedEditor) return;
    if (closedEditor.isNew && !closedEditor.committed && closedEditor.target) {
      discardNewElement(closedEditor.target);
    }
    if (closedEditor.session === editorSession) {
      editorTarget = null;
      editorIsNew = false;
    }
  });

  editorForm.addEventListener('submit', event => {
    event.preventDefault();
    if (!editorTarget) return;

    const attributes = [];
    let invalidType = false;
    $('#attributeRows').querySelectorAll('.attributeRow').forEach(row => {
      const name = row.querySelector('.attributeName').value.trim();
      if (!name) return;
      const type = row.querySelector('select').value === 'CUSTOM'
        ? row.querySelector('.customTypeInput').value.trim()
        : row.querySelector('select').value;
      if (!type) {
        row.querySelector('.customTypeInput').reportValidity();
        invalidType = true;
        return;
      }
      attributes.push({
        name,
        type,
        id: Boolean(row.querySelector('.isIdentifier')?.checked),
        nn: row.querySelector('.isNotNull')?.checked !== false
      });
    });
    if (invalidType) return;

    editorTarget.name = $('#editorName').value.trim();
    editorTarget.at = attributes.map(attribute =>
      `${attribute.id ? '#' : ''}${attribute.name} : ${attribute.type}${attribute.nn === false ? ' ?' : ''}`
    ).join('\n');
    const memeUrl = editorIsNew ? memeLinks[editorTarget.name.toLowerCase()] : null;
    editorCommitted = true;
    refresh();
    closeEditor();
    if (typeof memeUrl === 'string') window.open(memeUrl, '_blank', 'noopener,noreferrer');
  });

  return { openEditor, openEditorForNode, openCardinalityEditor };
}
