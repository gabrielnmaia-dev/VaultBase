export interface TreeNote {
  kind: 'note';
  path: string;
  title: string;
}

export interface TreeFolder {
  kind: 'folder';
  path: string;
  name: string;
  children: TreeNode[];
}

export type TreeNode = TreeFolder | TreeNote;

function compareNodes(a: TreeNode, b: TreeNode): number {
  if (a.kind !== b.kind) return a.kind === 'folder' ? -1 : 1;
  const left = a.kind === 'folder' ? a.name : a.title;
  const right = b.kind === 'folder' ? b.name : b.title;
  return left.localeCompare(right, 'pt-BR', { sensitivity: 'base' });
}

function sortTree(nodes: TreeNode[]): TreeNode[] {
  nodes.sort(compareNodes);
  for (const node of nodes) {
    if (node.kind === 'folder') sortTree(node.children);
  }
  return nodes;
}

/**
 * Monta a árvore de pastas/notas a partir dos caminhos de `/notes`.
 * Pastas vazias não aparecem (o backend ainda não lista pastas; ver gaps).
 */
export function buildFileTree(notes: { path: string; title: string }[]): TreeNode[] {
  const root: TreeNode[] = [];
  const folders = new Map<string, TreeFolder>();

  for (const note of notes) {
    const segments = note.path.split('/').filter(Boolean);
    const fileName = segments.pop();
    if (!fileName) continue;

    let parentChildren = root;
    let folderPath = '';
    for (const segment of segments) {
      folderPath = folderPath ? `${folderPath}/${segment}` : segment;
      let folder = folders.get(folderPath);
      if (!folder) {
        folder = { kind: 'folder', path: folderPath, name: segment, children: [] };
        folders.set(folderPath, folder);
        parentChildren.push(folder);
      }
      parentChildren = folder.children;
    }

    parentChildren.push({
      kind: 'note',
      path: note.path,
      title: note.title || fileName.replace(/\.md$/i, ''),
    });
  }

  return sortTree(root);
}

export function collectFolderPaths(nodes: TreeNode[]): string[] {
  const paths: string[] = [];
  for (const node of nodes) {
    if (node.kind === 'folder') {
      paths.push(node.path);
      paths.push(...collectFolderPaths(node.children));
    }
  }
  return paths;
}

/** Camadas (para exibição/indentação) e nome legível de caminhos livres. */
export function baseName(path: string): string {
  const last = path.split('/').filter(Boolean).pop() ?? path;
  return last.replace(/\.md$/i, '');
}

export function notePathSegments(path: string): { folders: string[]; name: string } {
  const segments = path.split('/').filter(Boolean);
  const name = segments.pop() ?? path;
  return { folders: segments, name };
}
