/**
 * Parser e resolução de wikilinks no frontend.
 *
 * O openapi ainda não expõe o caminho resolvido de cada link do corpo (ver
 * docs/BACKEND_GAPS.md), então replicamos aqui a mesma regra determinística do
 * backend (app/core/graph.py): stem sem diferenciar maiúsculas; alvo com "/"
 * casa por sufixo do path; empate escolhe o caminho mais curto e depois a ordem
 * alfabética. Isso é dívida técnica documentada em docs/DECISIONS.md.
 */

export interface ParsedWikiLink {
  target: string;
  section?: string;
  alias?: string;
}

export interface WikiIndex {
  byStem: Map<string, string[]>;
  bySuffix: Map<string, string[]>;
}

/** Separa `Alvo#seção|alias` em partes; devolve null se não houver alvo. */
export function parseWikiLink(inner: string): ParsedWikiLink | null {
  const pipe = inner.indexOf('|');
  const left = pipe === -1 ? inner : inner.slice(0, pipe);
  const aliasRaw = pipe === -1 ? '' : inner.slice(pipe + 1).trim();

  const hash = left.indexOf('#');
  const target = (hash === -1 ? left : left.slice(0, hash)).trim();
  const sectionRaw = hash === -1 ? '' : left.slice(hash + 1).trim();

  if (!target) return null;
  return {
    target,
    ...(sectionRaw ? { section: sectionRaw } : {}),
    ...(aliasRaw ? { alias: aliasRaw } : {}),
  };
}

export function wikiLinkDisplay(link: ParsedWikiLink): string {
  if (link.alias) return link.alias;
  return link.section ? `${link.target}#${link.section}` : link.target;
}

function normalizeTarget(target: string): string {
  // Mesma regra do backend: `.md` não faz parte da identidade do alvo.
  const trimmed = target.trim();
  return trimmed.toLowerCase().endsWith('.md') ? trimmed.slice(0, -3) : trimmed;
}

export function buildWikiIndex(paths: string[]): WikiIndex {
  const byStem = new Map<string, string[]>();
  const bySuffix = new Map<string, string[]>();

  for (const path of paths) {
    const lower = path.toLowerCase();
    const filename = lower.split('/').pop() ?? lower;
    const stem = filename.toLowerCase().endsWith('.md')
      ? filename.slice(0, -3)
      : filename;

    const stemList = byStem.get(stem);
    if (stemList) stemList.push(path);
    else byStem.set(stem, [path]);

    // Cada sufixo do path (com extensão) permite casar [[pasta/Nota]].
    const parts = lower.split('/');
    for (let start = 0; start < parts.length; start += 1) {
      const suffix = parts.slice(start).join('/');
      const suffixList = bySuffix.get(suffix);
      if (suffixList) suffixList.push(path);
      else bySuffix.set(suffix, [path]);
    }
  }

  return { byStem, bySuffix };
}

function pickDeterministic(candidates: string[] | undefined): string | null {
  if (!candidates || candidates.length === 0) return null;
  return [...candidates].sort(
    (a, b) => a.length - b.length || (a < b ? -1 : a > b ? 1 : 0),
  )[0]!;
}

export function resolveWikiTarget(target: string, index: WikiIndex): string | null {
  const normalized = normalizeTarget(target);
  if (!normalized) return null;
  const lower = normalized.toLowerCase();
  if (normalized.includes('/')) {
    return pickDeterministic(index.bySuffix.get(`${lower}.md`));
  }
  return pickDeterministic(index.byStem.get(lower));
}
