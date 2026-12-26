/** Atualiza o título da janela (documento e janela nativa do Tauri, se houver). */
export async function setWindowTitle(title: string): Promise<void> {
  document.title = title;
  if (typeof window === 'undefined') return;
  if (!('__TAURI_INTERNALS__' in window)) return;
  try {
    const { getCurrentWindow } = await import('@tauri-apps/api/window');
    await getCurrentWindow().setTitle(title);
  } catch {
    // Sem permissão ou fora do Tauri: o título do documento já foi atualizado.
  }
}
