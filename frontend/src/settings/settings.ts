import { createContext } from 'react';

import { loadVersioned, saveVersioned } from './versionedStore';

export const SETTINGS_STORAGE_KEY = 'vaultbase:settings';
export const SETTINGS_SCHEMA_VERSION = 1;

export type AccentPreset = 'default' | 'blue' | 'green' | 'orange' | 'purple' | 'pink' | 'custom';
export type UiFont = 'inter' | 'system' | 'mono' | 'serif';
export type EditorFont = 'inter' | 'mono' | 'serif';
export type Density = 'compact' | 'normal' | 'comfortable';

export interface SettingsState {
  accent: AccentPreset;
  customAccent: string;
  uiFont: UiFont;
  editorFont: EditorFont;
  editorFontSize: number;
  editorLineHeight: number;
  density: Density;
  autosaveDelayMs: number;
  wordWrap: boolean;
  spellcheck: boolean;
  updateLinksOnRename: boolean;
  graphShowLabels: boolean;
}

export const DEFAULT_SETTINGS: SettingsState = {
  accent: 'default',
  customAccent: '#4fb3c8',
  uiFont: 'inter',
  editorFont: 'inter',
  editorFontSize: 16,
  editorLineHeight: 1.7,
  density: 'normal',
  autosaveDelayMs: 900,
  wordWrap: true,
  spellcheck: false,
  updateLinksOnRename: true,
  graphShowLabels: true,
};

export const ACCENT_PRESETS: { id: AccentPreset; label: string; color?: string }[] = [
  { id: 'default', label: 'Turquesa padrão' },
  { id: 'blue', label: 'Azul', color: '#4f8ff7' },
  { id: 'green', label: 'Verde', color: '#3fbf8f' },
  { id: 'orange', label: 'Laranja', color: '#e39a4f' },
  { id: 'purple', label: 'Roxo', color: '#a78bfa' },
  { id: 'pink', label: 'Rosa', color: '#e879a6' },
  { id: 'custom', label: 'Personalizada' },
];

export const UI_FONTS: { id: UiFont; label: string; stack: string }[] = [
  {
    id: 'inter',
    label: 'Inter (padrão)',
    stack: "'Inter Variable', Inter, ui-sans-serif, system-ui, sans-serif",
  },
  {
    id: 'system',
    label: 'Fonte do sistema',
    stack: 'system-ui, -apple-system, “Segoe UI”, Roboto, sans-serif',
  },
  {
    id: 'mono',
    label: 'Monoespaçada',
    stack: "ui-monospace, 'SFMono-Regular', Menlo, Consolas, monospace",
  },
  {
    id: 'serif',
    label: 'Serifada',
    stack: "Georgia, 'Times New Roman', serif",
  },
];

export const EDITOR_FONTS: { id: EditorFont; label: string; stack: string }[] = [
  {
    id: 'inter',
    label: 'Inter',
    stack: "'Inter Variable', Inter, ui-sans-serif, system-ui, sans-serif",
  },
  {
    id: 'mono',
    label: 'Monoespaçada',
    stack: "ui-monospace, 'SFMono-Regular', Menlo, Consolas, monospace",
  },
  {
    id: 'serif',
    label: 'Serifada',
    stack: "Georgia, 'Times New Roman', serif",
  },
];

const ACCENT_IDS: AccentPreset[] = ['default', 'blue', 'green', 'orange', 'purple', 'pink', 'custom'];
const UI_FONT_IDS: UiFont[] = ['inter', 'system', 'mono', 'serif'];
const EDITOR_FONT_IDS: EditorFont[] = ['inter', 'mono', 'serif'];
const DENSITY_IDS: Density[] = ['compact', 'normal', 'comfortable'];

function clamp(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, value));
}

function isHex(value: string): boolean {
  return /^#[0-9a-fA-F]{6}$/.test(value);
}

export function sanitizeSettings(raw: unknown): SettingsState {
  if (!raw || typeof raw !== 'object') return DEFAULT_SETTINGS;
  const source = raw as Record<string, unknown>;
  return {
    accent: ACCENT_IDS.includes(source.accent as AccentPreset)
      ? (source.accent as AccentPreset)
      : DEFAULT_SETTINGS.accent,
    customAccent:
      typeof source.customAccent === 'string' && isHex(source.customAccent)
        ? source.customAccent.toLowerCase()
        : DEFAULT_SETTINGS.customAccent,
    uiFont: UI_FONT_IDS.includes(source.uiFont as UiFont)
      ? (source.uiFont as UiFont)
      : DEFAULT_SETTINGS.uiFont,
    editorFont: EDITOR_FONT_IDS.includes(source.editorFont as EditorFont)
      ? (source.editorFont as EditorFont)
      : DEFAULT_SETTINGS.editorFont,
    editorFontSize: clamp(source.editorFontSize, 13, 24, DEFAULT_SETTINGS.editorFontSize),
    editorLineHeight: clamp(source.editorLineHeight, 1.3, 2.2, DEFAULT_SETTINGS.editorLineHeight),
    density: DENSITY_IDS.includes(source.density as Density)
      ? (source.density as Density)
      : DEFAULT_SETTINGS.density,
    autosaveDelayMs: clamp(source.autosaveDelayMs, 250, 5000, DEFAULT_SETTINGS.autosaveDelayMs),
    wordWrap: typeof source.wordWrap === 'boolean' ? source.wordWrap : DEFAULT_SETTINGS.wordWrap,
    spellcheck:
      typeof source.spellcheck === 'boolean' ? source.spellcheck : DEFAULT_SETTINGS.spellcheck,
    updateLinksOnRename:
      typeof source.updateLinksOnRename === 'boolean'
        ? source.updateLinksOnRename
        : DEFAULT_SETTINGS.updateLinksOnRename,
    graphShowLabels:
      typeof source.graphShowLabels === 'boolean'
        ? source.graphShowLabels
        : DEFAULT_SETTINGS.graphShowLabels,
  };
}

export function loadSettings(): SettingsState {
  return loadVersioned<SettingsState>(SETTINGS_STORAGE_KEY, {
    version: SETTINGS_SCHEMA_VERSION,
    fallback: DEFAULT_SETTINGS,
    migrate: (data, fromVersion) => (fromVersion === 0 ? sanitizeSettings(data) : null),
  });
}

export function saveSettings(state: SettingsState): void {
  saveVersioned(SETTINGS_STORAGE_KEY, SETTINGS_SCHEMA_VERSION, sanitizeSettings(state));
}

/** Resolve a cor do acento efetiva (preset ou personalizada). */
export function resolveAccent(state: Pick<SettingsState, 'accent' | 'customAccent'>): string | null {
  if (state.accent === 'default') return null;
  if (state.accent === 'custom') return state.customAccent;
  return ACCENT_PRESETS.find((preset) => preset.id === state.accent)?.color ?? null;
}

export function readableForeground(hex: string): string {
  const color = hex.replace('#', '');
  const r = parseInt(color.slice(0, 2), 16);
  const g = parseInt(color.slice(2, 4), 16);
  const b = parseInt(color.slice(4, 6), 16);
  // Luminância relativa (sRGB simplificada) para escolher texto claro/escuro.
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.6 ? '#111111' : '#ffffff';
}

export function hexToRgba(hex: string, alpha: number): string {
  const color = hex.replace('#', '');
  const r = parseInt(color.slice(0, 2), 16);
  const g = parseInt(color.slice(2, 4), 16);
  const b = parseInt(color.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export interface SettingsContextValue {
  settings: SettingsState;
  updateSettings: (patch: Partial<SettingsState>) => void;
  resetSettings: () => void;
}

export const SettingsContext = createContext<SettingsContextValue | null>(null);
