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
  tags: string[];
  props: Record<string, string>;
  links: string[];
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
