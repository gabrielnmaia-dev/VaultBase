import { describe, expect, it } from 'vitest';

import { baseName, buildFileTree, collectFolderPaths } from './file-tree';

describe('file-tree', () => {
  it('monta pastas antes de notas, ordenadas em pt-BR', () => {
    const tree = buildFileTree([
      { path: 'Zebra.md', title: 'Zebra' },
      { path: 'Árvore/Nota.md', title: 'Nota' },
      { path: 'Bolo/Receita.md', title: 'Receita' },
      { path: 'alpha.md', title: 'Alpha' },
      { path: 'Árvore/Outra.md', title: 'Outra' },
    ]);

    expect(tree.map((node) => (node.kind === 'folder' ? `dir:${node.name}` : node.title))).toEqual([
      'dir:Árvore',
      'dir:Bolo',
      'Alpha',
      'Zebra',
    ]);
    const arvore = tree[0];
    expect(arvore?.kind).toBe('folder');
    if (arvore?.kind === 'folder') {
      expect(arvore.children.map((child) => (child.kind === 'note' ? child.title : ''))).toEqual([
        'Nota',
        'Outra',
      ]);
    }
  });

  it('cria pastas aninhadas e ignora segmentos vazios', () => {
    const tree = buildFileTree([
      { path: 'a/b/c/Nota.md', title: 'Nota' },
    ]);
    expect(collectFolderPaths(tree)).toEqual(['a', 'a/b', 'a/b/c']);
  });

  it('deriva nome legível do caminho quando não há título', () => {
    const tree = buildFileTree([{ path: 'pasta/Minha Nota.md', title: '' }]);
    const folder = tree[0];
    expect(folder?.kind).toBe('folder');
    if (folder?.kind === 'folder') {
      expect(folder.children[0]).toMatchObject({ title: 'Minha Nota' });
    }
    expect(baseName('pasta/sub/Arquivo.md')).toBe('Arquivo');
  });
});
