/**
 * Loads the saved model from local storage.
 * @returns {{S: {n: object[], l: object[]}, nid: number} | null}
 */
export function loadModel() {
  try {
    const saved = JSON.parse(localStorage.getItem('mcd'));
    return saved && saved.S ? saved : null;
  } catch {
    return null;
  }
}

/**
 * Saves the current model to local storage.
 * @param {{n: object[], l: object[]}} model
 * @param {number} nextId
 */
export function saveModel(model, nextId) {
  try {
    localStorage.setItem('mcd', JSON.stringify({ S: model, nid: nextId }));
  } catch {
    // Storage may be unavailable or full; the in-memory model remains usable.
  }
}
