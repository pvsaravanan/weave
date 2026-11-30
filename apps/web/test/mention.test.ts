import { describe, it, expect } from 'vitest';
import { opensMenu, defaultActive, CREATE_ITEM_KEY } from '../src/editor/mention';

describe('opensMenu', () => {
  it('opens @ at the start of a block', () => {
    expect(opensMenu('@', '@')).toBe(true);
  });

  it('opens @ after a space or other whitespace', () => {
    expect(opensMenu('@', 'see @')).toBe(true);
    expect(opensMenu('@', 'see @')).toBe(true);
  });

  it('does not open @ mid-word, as in an email address', () => {
    expect(opensMenu('@', 'bob@')).toBe(false);
    expect(opensMenu('@', 'mail bob@')).toBe(false);
  });

  it('keeps the / rules: opens at start or after whitespace, not mid-word', () => {
    expect(opensMenu('/', '/')).toBe(true);
    expect(opensMenu('/', 'hello /')).toBe(true);
    expect(opensMenu('/', 'and/')).toBe(false);
  });

  it('does not open when the text does not end with the trigger', () => {
    expect(opensMenu('@', 'hi')).toBe(false);
    expect(opensMenu('/', '@')).toBe(false);
  });
});

describe('defaultActive', () => {
  it('highlights nothing when the only mention item is the create item', () => {
    expect(defaultActive('mention', [{ key: CREATE_ITEM_KEY }])).toBe(-1);
  });

  it('highlights the first item when docs match', () => {
    expect(defaultActive('mention', [{ key: 'doc1' }, { key: CREATE_ITEM_KEY }])).toBe(0);
  });

  it('highlights the first item for slash menus', () => {
    expect(defaultActive('slash', [{ key: 'heading' }])).toBe(0);
    expect(defaultActive('slash', [])).toBe(0);
  });
});
