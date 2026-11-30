import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { LanguagePicker, languageLabel } from '../src/editor/LanguagePicker';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
let host: HTMLDivElement;
const onChange = vi.fn();
const open = () => act(async () => host.querySelector<HTMLButtonElement>('.lang-button')!.click());
const input = () => document.querySelector<HTMLInputElement>('.lang-menu input')!;
const items = () => [...document.querySelectorAll<HTMLButtonElement>('.lang-menu .lang-option')].map((b) => b.textContent!);
const key = (k: string) => act(async () => void input().dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true })));
const type = (text: string) =>
  act(async () => {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
    setter.call(input(), text);
    input().dispatchEvent(new Event('input', { bubbles: true }));
  });

beforeEach(async () => {
  onChange.mockReset();
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => root.render(createElement(LanguagePicker, { value: 'cpp', onChange })));
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
});

describe('code language picker', () => {
  it('shows proper names, and the current language with a check', async () => {
    expect(host.querySelector('.lang-button')!.textContent).toBe('C++');
    expect(languageLabel(undefined)).toBe('Plain text');
    await open();
    expect(items()).toContain('JavaScript');
    expect(document.querySelector('[role="option"][aria-selected="true"]')!.textContent).toContain('C++');
  });

  it('filters by name or alias and picks with the keyboard', async () => {
    await open();
    await type('yml');
    expect(items()).toEqual(['YAML']);
    await key('Enter');
    expect(onChange).toHaveBeenLastCalledWith('yaml');
    expect(document.querySelector('.lang-menu')).toBeNull();
  });

  it('moves through the list with the arrows and closes on Escape without changing anything', async () => {
    await open();
    await type('java');
    expect(items()).toEqual(['JavaScript', 'Java']);
    await key('ArrowDown');
    await key('Enter');
    expect(onChange).toHaveBeenLastCalledWith('java');
    await open();
    await key('Escape');
    expect(document.querySelector('.lang-menu')).toBeNull();
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it('cannot be changed in a read-only doc', async () => {
    await act(async () => root.render(createElement(LanguagePicker, { value: 'go', onChange, disabled: true })));
    expect(host.querySelector<HTMLButtonElement>('.lang-button')!.disabled).toBe(true);
  });
});
