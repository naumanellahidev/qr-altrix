import { beforeEach, describe, expect, it } from 'vitest';
import { clearAllKept, clearKept, readKept, writeKept } from '@/lib/hooks/use-kept-work';

class MemoryStorage {
  private m = new Map<string, string>();
  get length() { return this.m.size; }
  key(i: number) { return [...this.m.keys()][i] ?? null; }
  getItem(k: string) { return this.m.get(k) ?? null; }
  setItem(k: string, v: string) { this.m.set(k, String(v)); }
  removeItem(k: string) { this.m.delete(k); }
  clear() { this.m.clear(); }
}

describe('kept work (QR builder survives the phone reloading the app)', () => {
  beforeEach(() => { (globalThis as { localStorage?: unknown }).localStorage = new MemoryStorage(); });

  it('gives back what was kept', () => {
    writeKept('new', { name: 'Menu', content: { url: 'https://x.pk' } });
    expect(readKept('new')).toEqual({ name: 'Menu', content: { url: 'https://x.pk' } });
  });

  it('forgets work older than a day', () => {
    const now = Date.now();
    writeKept('new', { name: 'old' }, now - 25 * 60 * 60 * 1000);
    expect(readKept('new', now)).toBeNull();
    expect(localStorage.getItem('qra.keep:new')).toBeNull();
  });

  it('clears one key, and everything on sign-out without touching other storage', () => {
    writeKept('new', 1); writeKept('edit:a', 2); writeKept('bulk', 3);
    localStorage.setItem('theme', 'dark');
    clearKept('new');
    expect(readKept('new')).toBeNull();
    clearAllKept();
    expect(readKept('edit:a')).toBeNull();
    expect(readKept('bulk')).toBeNull();
    expect(localStorage.getItem('theme')).toBe('dark');
  });

  it('a broken or blocked store never throws', () => {
    localStorage.setItem('qra.keep:new', '{not json');
    expect(readKept('new')).toBeNull();
    (globalThis as { localStorage?: unknown }).localStorage = undefined;
    expect(() => writeKept('new', 1)).not.toThrow();
    expect(readKept('new')).toBeNull();
  });
});
