/**
 * Pure helpers for the inline `/` (slash) and `@` (mention) menus.
 */

export type InlineMenuKind = 'slash' | 'mention';

/** key of the trailing "New doc" item in the mention list */
export const CREATE_ITEM_KEY = '__new';

/**
 * Whether typing `trigger` should open the menu. The trigger must start a word:
 * it opens only at the start of the block or after whitespace, so `bob@acme.com`
 * does not open the doc-link menu.
 * `textBeforeCaret` must end with the trigger character just typed.
 */
export function opensMenu(trigger: '/' | '@', textBeforeCaret: string): boolean {
  if (!textBeforeCaret.endsWith(trigger)) return false;
  const prevChar = textBeforeCaret.slice(-2, -1);
  return !prevChar || /\s/.test(prevChar);
}

/**
 * Index of the item highlighted when the menu (re)opens or its query changes.
 * -1 means nothing is highlighted: Enter then closes the menu and the keystroke
 * behaves normally. A mention menu whose only item is the create item starts
 * with nothing highlighted so Enter never creates a doc implicitly.
 */
export function defaultActive(kind: InlineMenuKind, items: { key: string }[]): number {
  if (kind === 'slash') return 0;
  return items.some((i) => i.key !== CREATE_ITEM_KEY) ? 0 : -1;
}
