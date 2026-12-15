/**
 * Registers the application-wide keyboard shortcut handler.
 * @param {(event: KeyboardEvent) => void} handler
 */
export function bindKeyboardEvents(handler) {
  window.addEventListener('keydown', handler);
}
