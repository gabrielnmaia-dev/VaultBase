export type SettingsSectionId =
  | 'general'
  | 'appearance'
  | 'editor'
  | 'files'
  | 'graph'
  | 'vault'
  | 'shortcuts'
  | 'about';

export interface SettingsSection {
  id: SettingsSectionId;
  label: string;
}

export const SETTINGS_SECTIONS: SettingsSection[] = [
  { id: 'general', label: 'Geral' },
  { id: 'appearance', label: 'Aparência' },
  { id: 'editor', label: 'Editor' },
  { id: 'files', label: 'Arquivos e links' },
  { id: 'graph', label: 'Grafo' },
  { id: 'vault', label: 'Vault' },
  { id: 'shortcuts', label: 'Atalhos' },
  { id: 'about', label: 'Sobre' },
];

export function resolveSettingsSection(raw?: string): SettingsSectionId {
  const found = SETTINGS_SECTIONS.find((section) => section.id === raw);
  return found ? found.id : 'general';
}
