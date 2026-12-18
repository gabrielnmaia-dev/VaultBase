import { useMemo } from 'react';
import Markdown from 'react-markdown';
import type { Options as MarkdownOptions } from 'react-markdown';
import remarkGfm from 'remark-gfm';

import { buildWikiIndex } from '../../lib/wikilinks';
import { remarkWikilinks, UNRESOLVED_WIKILINK_PREFIX } from './remarkWikilinks';

function decodeTarget(encoded: string): string {
  try {
    return decodeURIComponent(encoded);
  } catch {
    return encoded;
  }
}

interface NoteMarkdownProps {
  body: string;
  /** Caminhos das notas da vault para resolver wikilinks (mesma regra do backend). */
  notes?: { path: string }[];
}

/**
 * Renderiza o corpo Markdown da nota. NÃO habilitamos HTML cru (nada de
 * rehype-raw): o conteúdo da vault é tratado como texto não confiável.
 */
export function NoteMarkdown({ body, notes = [] }: NoteMarkdownProps) {
  const wikiIndex = useMemo(
    () => buildWikiIndex(notes.map((note) => note.path)),
    [notes],
  );
  const remarkPlugins = useMemo<NonNullable<MarkdownOptions['remarkPlugins']>>(
    () => [remarkGfm, [remarkWikilinks, { index: wikiIndex }]],
    [wikiIndex],
  );

  return (
    <div className="markdown-body">
      <Markdown
        remarkPlugins={remarkPlugins}
        components={{
          a: ({ node: _node, href, children, className, ...props }) => {
            if (href?.startsWith(UNRESOLVED_WIKILINK_PREFIX)) {
              const target = decodeTarget(href.slice(UNRESOLVED_WIKILINK_PREFIX.length));
              return (
                <span
                  className="wikilink wikilink-unresolved"
                  title={`Nota não encontrada: ${target}`}
                >
                  {children}
                </span>
              );
            }

            const isWikiLink = Boolean(href?.startsWith('#/note/'));
            const classes = [className, isWikiLink ? 'wikilink' : '']
              .filter(Boolean)
              .join(' ');
            const isExternal = Boolean(href && /^https?:\/\//i.test(href));
            return (
              <a
                href={href}
                className={classes || undefined}
                {...(isExternal ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
                {...props}
              >
                {children}
              </a>
            );
          },
        }}
      >
        {body}
      </Markdown>
    </div>
  );
}
