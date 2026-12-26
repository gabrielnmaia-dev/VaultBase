import { describe, expect, it } from 'vitest';

import { parseThemeMode } from './theme-context';

describe('parseThemeMode', () => {
  it('mapeia presets legados para os modos atuais', () => {
    expect(parseThemeMode('obsidian')).toBe('dark');
    expect(parseThemeMode('midnight')).toBe('dark');
    expect(parseThemeMode('dark')).toBe('dark');
    expect(parseThemeMode(null)).toBe('dark');
    expect(parseThemeMode('light')).toBe('light');
    expect(parseThemeMode('sepia')).toBe('light');
    expect(parseThemeMode('system')).toBe('system');
    expect(parseThemeMode('hackthebox')).toBe('hackthebox');
    expect(parseThemeMode('hack-the-box')).toBe('hackthebox');
    expect(parseThemeMode('desconhecido')).toBe('dark');
  });
});
