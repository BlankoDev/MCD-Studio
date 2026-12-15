/**
 * Escapes text for safe insertion into HTML.
 * @param {unknown} value
 * @returns {string}
 */
export const esc = value => String(value).replace(/[&<>"]/g, character => ({
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;'
}[character]));

/**
 * Converts a name to a lowercase, underscore-separated identifier.
 * @param {unknown} value
 * @returns {string}
 */
export const sn = value => (String(value)
  .normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '')
  .replace(/\W+/g, '_')
  .replace(/^_+|_+$/g, '')
  .toLowerCase()) || 'x';

/**
 * Parses the line-based attribute format used by model elements.
 * @param {string} text
 * @returns {{n: string, t: string, id: boolean, nn: boolean}[]}
 */
export function parse(text) {
  return (text || '').split('\n').map(line => line.trim()).filter(Boolean).map(line => {
    const id = line[0] === '#';
    if (id) line = line.slice(1).trim();
    const parts = line.split(':');
    let type = (parts[1] || '').trim() || 'VARCHAR(100)';
    const nullable = /\s*\?$/.test(type);
    type = type.replace(/\s*[?!]$/, '').trim();
    return {
      n: parts[0].trim(),
      t: type,
      id,
      nn: !nullable
    };
  });
}
