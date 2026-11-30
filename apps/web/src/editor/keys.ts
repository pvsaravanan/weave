/** Decisions for the doc page's global shortcuts (kept pure so they can be tested). */

/**
 * Text fields whose value lives in the doc, so ⌘Z should undo the doc there. Every other input
 * or textarea (comment drafts, picker searches, the formula editor, column names, settings…)
 * keeps the browser's own undo for what was typed into it.
 */
const DOC_FIELDS = '[data-editable], .db-input, .db-title, .row-modal-title, .caption, .quote-cite, .bookmark-title';

/** Whether ⌘Z / ⇧⌘Z / ⌘Y pressed in `target` should undo / redo the doc. */
export function wantsDocUndo(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return true;
  if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement)
    return target.matches(DOC_FIELDS);
  return true;
}

const isTextField = (t: EventTarget | null) =>
  t instanceof HTMLElement &&
  (t.isContentEditable ||
    !!t.closest('[contenteditable="true"], [contenteditable=""]') ||
    t instanceof HTMLInputElement ||
    t instanceof HTMLTextAreaElement);

/**
 * Whether a keydown is the ⌥S page / edgeless switch. ⌥S also types characters: "ß" on a Mac,
 * "ś" with AltGr on Polish and other keyboards (AltGr reports Ctrl+Alt on Windows). In a text field
 * the key only switches modes when it would type a plain "s" anyway; elsewhere it always does.
 */
export function isModeSwitch(e: Pick<KeyboardEvent, 'altKey' | 'ctrlKey' | 'metaKey' | 'code' | 'key' | 'target'>): boolean {
  if (!e.altKey || e.ctrlKey || e.metaKey || e.code !== 'KeyS') return false;
  return !isTextField(e.target) || e.key.toLowerCase() === 's';
}
