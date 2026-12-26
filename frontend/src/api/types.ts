export interface Health {
  status: string;
}

export interface NoteSummary {
  path: string;
  title: string;
  updated_at: number;
}

export interface NoteDetail {
  path: string;
  title: string;
  body: string;
  updated_at: number;
  version: string;
  tags: string[];
  props: Record<string, string>;
  links: string[];
}

export interface NoteCreate {
  title: string;
  body?: string;
  tags?: string[];
  path?: string;
  folder?: string;
}

export interface NotePropertiesPatch {
  set?: Record<string, unknown>;
  unset?: string[];
}

export interface NoteUpdate {
  title: string;
  body: string;
  tags?: string[];
  set?: Record<string, unknown>;
  unset?: string[];
}

export interface Backlink {
  path: string;
  title: string;
}

export interface SearchHit {
  path: string;
  title: string;
  snippet: string;
  score: number;
}

export interface GraphNode {
  id: string;
  title: string;
  tags: string[];
  degree: number;
  resolved: boolean;
}

export interface GraphEdge {
  source: string;
  target: string;
}

export interface GraphResponse {
  nodes: GraphNode[];
  edges: GraphEdge[];
  truncated: boolean;
}

export interface RebuildResponse {
  status: string;
}

export type PropertyType =
  | 'text'
  | 'number'
  | 'checkbox'
  | 'date'
  | 'select'
  | 'multi_select'
  | 'url'
  | 'relation'
  | 'list';

export type ViewType = 'table' | 'board' | 'calendar';
export type SortDir = 'asc' | 'desc';

export type FilterOperator =
  | 'eq'
  | 'neq'
  | 'contains'
  | 'not_contains'
  | 'gt'
  | 'gte'
  | 'lt'
  | 'lte'
  | 'before'
  | 'after'
  | 'in'
  | 'is_empty'
  | 'is_not_empty';

export interface FilterLeaf {
  prop: string;
  op: FilterOperator;
  value?: unknown;
}

export type FilterNode =
  | FilterLeaf
  | { and: FilterNode[] }
  | { or: FilterNode[] };

export interface SortRule {
  prop: string;
  dir: SortDir;
}

export interface PropertyDefinition {
  type: PropertyType;
  options?: string[];
  target?: string | null;
}

export interface ViewDefinition {
  id: string;
  name: string;
  type: ViewType;
  columns?: string[] | null;
  sort?: SortRule[];
  filter?: FilterNode | null;
  group_by?: string | null;
  date_prop?: string | null;
}

export interface DatabaseSource {
  folder?: string | null;
  where?: Record<string, unknown>;
}

export interface DatabaseDefinition {
  name: string;
  source: DatabaseSource;
  properties: Record<string, PropertyDefinition>;
  views: ViewDefinition[];
}

export interface DatabaseSummary {
  path: string;
  name: string;
  has_errors: boolean;
  errors: string[];
  updated_at: number;
  views_count: number;
}

export interface DatabaseDetail {
  path: string;
  name: string;
  version: string;
  definition: DatabaseDefinition | null;
  errors: string[];
  updated_at: number;
}

export interface DatabaseCreate {
  path: string;
  name: string;
  source: DatabaseSource;
  properties?: Record<string, PropertyDefinition>;
  views?: ViewDefinition[];
}

export interface DatabaseCellValue {
  value: unknown;
  type: string;
  valid: boolean;
}

export interface DatabaseRow {
  path: string;
  title: string;
  version: string;
  props: Record<string, DatabaseCellValue>;
}

export interface DatabaseGroup {
  key: string;
  label: string;
  count: number;
  rows: DatabaseRow[];
}

export interface DatabaseRowsResponse {
  rows: DatabaseRow[];
  total: number;
  groups: DatabaseGroup[] | null;
}

export interface DatabaseRowCreate {
  title: string;
  props?: Record<string, unknown>;
  template?: string | null;
  view?: string | null;
}

export interface FolderCreate {
  path: string;
}

export interface FolderCreated {
  path: string;
}

export interface LinkUpdate {
  path: string;
  title: string;
  replacements: number;
}

export interface NoteMoveRequest {
  new_path: string;
  dry_run?: boolean;
  update_links?: boolean;
  new_title?: string | null;
}

export interface NoteMoveResponse {
  dry_run: boolean;
  from_path: string;
  to_path: string;
  updated_links: LinkUpdate[];
  note: NoteDetail | null;
}

export interface NoteTrashResponse {
  status: string;
  from_path: string;
  trash_path: string;
}

export interface IndexStatus {
  vault_path: string;
  note_count: number;
  folder_count: number;
  database_count: number;
  tag_count: number;
  link_count: number;
  last_rebuild_at: number | null;
  last_rebuild_ok: boolean;
}

export interface IndexClearResponse {
  status: string;
  note_count: number;
}
