/**
 * Selects the first element matching a CSS selector.
 * @param {string} selector
 * @returns {Element | null}
 */
export const $ = selector => document.querySelector(selector);
