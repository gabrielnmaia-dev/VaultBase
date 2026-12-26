import { useCallback, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';

import {
  DEFAULT_SETTINGS,
  EDITOR_FONTS,
  hexToRgba,
  loadSettings,
  readableForeground,
  resolveAccent,
  saveSettings,
  SettingsContext,
  UI_FONTS,
  type SettingsState,
} from '../settings/settings';

export function SettingsProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState<SettingsState>(loadSettings);

  const updateSettings = useCallback((patch: Partial<SettingsState>) => {
    setSettings((previous) => {
      const next = { ...previous, ...patch };
      saveSettings(next);
      return next;
    });
  }, []);

  const resetSettings = useCallback(() => {
    setSettings(DEFAULT_SETTINGS);
    saveSettings(DEFAULT_SETTINGS);
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    const accent = resolveAccent(settings);
    if (accent) {
      root.style.setProperty('--vb-accent', accent);
      root.style.setProperty('--vb-accent-strong', accent);
      root.style.setProperty('--vb-accent-soft', hexToRgba(accent, 0.16));
      root.style.setProperty('--vb-selection', hexToRgba(accent, 0.24));
      root.style.setProperty('--vb-accent-fg', readableForeground(accent));
    } else {
      root.style.removeProperty('--vb-accent');
      root.style.removeProperty('--vb-accent-strong');
      root.style.removeProperty('--vb-accent-soft');
      root.style.removeProperty('--vb-selection');
      root.style.removeProperty('--vb-accent-fg');
    }

    const uiFont = UI_FONTS.find((font) => font.id === settings.uiFont) ?? UI_FONTS[0];
    const editorFont =
      EDITOR_FONTS.find((font) => font.id === settings.editorFont) ?? EDITOR_FONTS[0];
    root.style.setProperty('--vb-ui-font', uiFont.stack);
    root.style.setProperty('--vb-editor-font', editorFont.stack);
    root.style.setProperty('--vb-editor-font-size', `${settings.editorFontSize}px`);
    root.style.setProperty('--vb-editor-line-height', String(settings.editorLineHeight));
  }, [settings]);

  useEffect(() => {
    const root = document.documentElement;
    root.dataset.density = settings.density;
    root.dataset.wordWrap = settings.wordWrap ? 'on' : 'off';
    root.dataset.graphLabels = settings.graphShowLabels ? 'on' : 'off';
  }, [settings.density, settings.wordWrap, settings.graphShowLabels]);

  const value = useMemo(
    () => ({ settings, updateSettings, resetSettings }),
    [settings, updateSettings, resetSettings],
  );

  return <SettingsContext.Provider value={value}>{children}</SettingsContext.Provider>;
}
