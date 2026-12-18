import type { Link, Parent, Root, RootContent, Text } from 'mdast';

import { noteHashPath } from '../../api/paths';
import {
  parseWikiLink,
  resolveWikiTarget,
  wikiLinkDisplay,
  type WikiIndex,
} from '../../lib/wikilinks';

export const UNRESOLVED_WIKILINK_PREFIX = '#wikilink-unresolved:';

// Embeds ![[...]] são ignorados (lookbehind) para espelhar o parser do backend.
const WIKILINK_RE = /(?<!!)\[\[([^[\]\n]+?)\]\]/g;

// Dentro desses nós não procuramos wikilinks: code fences, crases inline, HTML
// e labels de links/imagens não devem gerar links aninhados.
const SKIP_NODE_TYPES = new Set([
  'code',
  'inlineCode',
  'html',
  'link',
  'linkReference',
  'image',
  'imageReference',
  'definition',
  'yaml',
]);

function transformText(node: Text, index: WikiIndex): RootContent[] {
  const value = node.value;
  const result: RootContent[] = [];
  let lastIndex = 0;
  WIKILINK_RE.lastIndex = 0;

  let match: RegExpExecArray | null;
  while ((match = WIKILINK_RE.exec(value)) !== null) {
    const parsed = parseWikiLink(match[1]!);
    if (!parsed) continue;

    const start = match.index;
    if (start > lastIndex) {
      result.push({ type: 'text', value: value.slice(lastIndex, start) });
    }

    const targetPath = resolveWikiTarget(parsed.target, index);
    const url = targetPath
      ? noteHashPath(targetPath)
      : `${UNRESOLVED_WIKILINK_PREFIX}${encodeURIComponent(parsed.target)}`;
    const link: Link = {
      type: 'link',
      url,
      children: [{ type: 'text', value: wikiLinkDisplay(parsed) }],
    };
    result.push(link);
    lastIndex = start + match[0].length;
  }

  if (lastIndex < value.length) {
    result.push({ type: 'text', value: value.slice(lastIndex) });
  }
  return result.length > 0 ? result : [node];
}

function transformParent(parent: Parent, index: WikiIndex) {
  const nextChildren: RootContent[] = [];
  for (const child of parent.children) {
    if (child.type === 'text') {
      nextChildren.push(...transformText(child, index));
      continue;
    }
    if (!SKIP_NODE_TYPES.has(child.type) && 'children' in child) {
      transformParent(child as Parent, index);
    }
    nextChildren.push(child);
  }
  parent.children = nextChildren;
}

export interface RemarkWikilinksOptions {
  index: WikiIndex;
}

/** Plugin remark que transforma [[wikilinks]] em links internos ou não resolvidos. */
export function remarkWikilinks(options: RemarkWikilinksOptions) {
  return (tree: Root) => {
    transformParent(tree, options.index);
  };
}
