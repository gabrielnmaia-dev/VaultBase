import { Component } from 'react';
import type { ErrorInfo, ReactNode } from 'react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

/**
 * Evita tela branca em erros de renderização. O fallback fica fora do layout para
 * continuar visível mesmo se o erro vier de um provider.
 */
export class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false, message: '' };

  static getDerivedStateFromError(error: unknown): State {
    return {
      hasError: true,
      message: error instanceof Error ? error.message : 'Erro inesperado',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    // Sem conteúdo de notas no log; só o erro técnico e o componente.
    console.error('Erro não tratado no frontend:', error, info.componentStack);
  }

  render() {
    if (!this.state.hasError) return this.props.children;
    return (
      <div className="flex min-h-screen items-center justify-center bg-bg p-6 text-fg">
        <div className="w-full max-w-md rounded-xl border border-border bg-surface p-6">
          <h1 className="text-lg font-semibold">Algo deu errado</h1>
          <p className="mt-2 text-sm text-muted">
            O frontend encontrou um erro inesperado e não conseguiu continuar.
          </p>
          {this.state.message ? (
            <pre className="mt-3 overflow-x-auto rounded-lg border border-code-border bg-code-bg p-3 font-mono text-xs text-muted">
              {this.state.message}
            </pre>
          ) : null}
          <button
            type="button"
            className="mt-4 rounded-lg bg-accent px-3 py-1.5 text-sm font-medium text-accent-fg hover:bg-accent-strong"
            onClick={() => window.location.reload()}
          >
            Recarregar
          </button>
        </div>
      </div>
    );
  }
}
