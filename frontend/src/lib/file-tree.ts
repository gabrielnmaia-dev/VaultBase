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

export type SortOrder = 'asc' | 'desc';

function sortTree(nodes: TreeNode[], order: SortOrder): TreeNode[] {
  nodes.sort((a, b) => (order === 'asc' ? 1 : -1) * compareNodes(a, b));
  for (const node of nodes) {
    if (node.kind === 'folder') sortTree(node.children, order);
  }
  return nodes;
}

/**
 * Monta a árvore de pastas/notas a partir dos caminhos de `/notes`.
 * Pastas vazias não aparecem (o backend ainda não lista pastas; ver gaps).
 */
export function buildFileTree(
  notes: { path: string; title: string }[],
  order: SortOrder = 'asc',
  extraFolders: string[] = [],
): TreeNode[] {
  const root: TreeNode[] = [];
  const folders = new Map<string, TreeFolder>();

  const ensureFolder = (folderPath: string): TreeFolder => {
    const existing = folders.get(folderPath);
    if (existing) return existing;
    const segments = folderPath.split('/').filter(Boolean);
    const name = segments[segments.length - 1] ?? folderPath;
    const parentPath = segments.slice(0, -1).join('/');
    const folder: TreeFolder = { kind: 'folder', path: folderPath, name, children: [] };
    folders.set(folderPath, folder);
    if (parentPath) ensureFolder(parentPath).children.push(folder);
    else root.push(folder);
    return folder;
  };

  for (const folderPath of extraFolders) {
    const cleaned = folderPath.replace(/^\/+|\/+$/g, '');
    if (cleaned) ensureFolder(cleaned);
  }

  for (const note of notes) {
    const segments = note.path.split('/').filter(Boolean);
    const fileName = segments.pop();
    if (!fileName) continue;

    let parent: TreeFolder | null = null;
    let folderPath = '';
    for (const segment of segments) {
      folderPath = folderPath ? `${folderPath}/${segment}` : segment;
      parent = ensureFolder(folderPath);
    }
    const noteNode: TreeNote = {
      kind: 'note',
      path: note.path,
      title: note.title || fileName.replace(/\.md$/i, ''),
    };
    if (parent) parent.children.push(noteNode);
    else root.push(noteNode);
  }

  return sortTree(root, order);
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
