import Markdown from 'react-markdown';
import remarkGfm from 'remark-gfm';

/**
 * Renderiza o corpo Markdown da nota. NÃO habilitamos HTML cru (nada de
 * rehype-raw): o conteúdo da vault é tratado como texto não confiável.
 */
export function NoteMarkdown({ body }: { body: string }) {
  return (
    <div className="markdown-body">
      <Markdown
        remarkPlugins={[remarkGfm]}
        components={{
          a: ({ node: _node, href, children, ...props }) => {
            const isExternal = Boolean(href && /^https?:\/\//i.test(href));
            return (
              <a
                href={href}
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
