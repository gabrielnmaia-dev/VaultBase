import { loadVersioned, saveVersioned } from './versionedStore';

export const LAYOUT_STORAGE_KEY = 'vaultbase:layout';
export const LAYOUT_SCHEMA_VERSION = 1;

export const SIDEBAR_MIN_WIDTH = 220;
export const SIDEBAR_MAX_WIDTH = 380;
export const SIDEBAR_DEFAULT_WIDTH = 260;

export type SidebarTab = 'files' | 'search' | 'databases';
export type RightPanelTab = 'backlinks' | 'graph' | 'props' | 'outline';
export type PageWidth = 'default' | 'full';

export interface LayoutState {
  sidebarWidth: number;
  sidebarCollapsed: boolean;
  sidebarTab: SidebarTab;
  rightPanelOpen: boolean;
  rightPanelTab: RightPanelTab;
  pageWidth: PageWidth;
}

export const DEFAULT_LAYOUT: LayoutState = {
  sidebarWidth: SIDEBAR_DEFAULT_WIDTH,
  sidebarCollapsed: false,
  sidebarTab: 'files',
  // O painel direito nasce fechado; o usuário abre e o estado é lembrado.
  rightPanelOpen: false,
  rightPanelTab: 'backlinks',
  pageWidth: 'default',
};

const SIDEBAR_TABS: SidebarTab[] = ['files', 'search', 'databases'];
const RIGHT_PANEL_TABS: RightPanelTab[] = ['backlinks', 'graph', 'props', 'outline'];

export function clampSidebarWidth(value: number): number {
  if (!Number.isFinite(value)) return SIDEBAR_DEFAULT_WIDTH;
  return Math.round(Math.min(SIDEBAR_MAX_WIDTH, Math.max(SIDEBAR_MIN_WIDTH, value)));
}

/** Normaliza qualquer objeto (inclusive dados antigos) para um layout válido. */
export function sanitizeLayout(raw: unknown): LayoutState {
  if (!raw || typeof raw !== 'object') return DEFAULT_LAYOUT;
  const source = raw as Record<string, unknown>;
  const sidebarTab = SIDEBAR_TABS.includes(source.sidebarTab as SidebarTab)
    ? (source.sidebarTab as SidebarTab)
    : DEFAULT_LAYOUT.sidebarTab;
  const rightPanelTab = RIGHT_PANEL_TABS.includes(source.rightPanelTab as RightPanelTab)
    ? (source.rightPanelTab as RightPanelTab)
    : DEFAULT_LAYOUT.rightPanelTab;

  return {
    sidebarWidth:
      typeof source.sidebarWidth === 'number'
        ? clampSidebarWidth(source.sidebarWidth)
        : DEFAULT_LAYOUT.sidebarWidth,
    sidebarCollapsed:
      typeof source.sidebarCollapsed === 'boolean'
        ? source.sidebarCollapsed
        : DEFAULT_LAYOUT.sidebarCollapsed,
    sidebarTab,
    rightPanelOpen:
      typeof source.rightPanelOpen === 'boolean'
        ? source.rightPanelOpen
        : DEFAULT_LAYOUT.rightPanelOpen,
    rightPanelTab,
    pageWidth: source.pageWidth === 'full' ? 'full' : 'default',
  };
}

export function loadLayout(): LayoutState {
  return loadVersioned<LayoutState>(LAYOUT_STORAGE_KEY, {
    version: LAYOUT_SCHEMA_VERSION,
    fallback: DEFAULT_LAYOUT,
    migrate: (data, fromVersion) => {
      if (fromVersion !== 0) return null;
      // Aceita formato legado sem envelope e completa campos ausentes.
      if (!data || typeof data !== 'object') return null;
      return sanitizeLayout(data);
    },
  });
}

export function saveLayout(layout: LayoutState): void {
  saveVersioned(LAYOUT_STORAGE_KEY, LAYOUT_SCHEMA_VERSION, sanitizeLayout(layout));
}
