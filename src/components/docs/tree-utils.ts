// Pure helpers for the page tree (unit tested).

export type TreeRow = { id: string; parent_id: string | null; position: string; title: string; icon?: string | null };
export type TreeNode<T extends TreeRow = TreeRow> = T & { children: TreeNode<T>[]; depth: number };
export type FlatNode<T extends TreeRow = TreeRow> = TreeNode<T> & { hasChildren: boolean };
export type DropWhere = "before" | "after" | "inside";
export type MoveTarget = { parent_id: string | null; after_id: string | null; before_id: string | null };

const byPos = (a: TreeRow, b: TreeRow) => (a.position < b.position ? -1 : a.position > b.position ? 1 : a.id < b.id ? -1 : 1);

/** Nest rows by parent_id, sorted by rank. Pages whose parent isn't visible go to the top level. */
export function buildTree<T extends TreeRow>(rows: T[]): TreeNode<T>[] {
  const ids = new Set(rows.map((r) => r.id));
  const kids = new Map<string | null, T[]>();
  for (const r of rows) {
    const p = r.parent_id && ids.has(r.parent_id) ? r.parent_id : null;
    if (!kids.has(p)) kids.set(p, []);
    kids.get(p)!.push(r);
  }
  const make = (parent: string | null, depth: number, seen: Set<string>): TreeNode<T>[] =>
    (kids.get(parent) ?? [])
      .slice()
      .sort(byPos)
      .filter((r) => !seen.has(r.id))
      .map((r) => {
        const s = new Set(seen).add(r.id);
        return { ...r, depth, children: make(r.id, depth + 1, s) };
      });
  return make(null, 0, new Set());
}

/** Visible rows in display order. */
export function flattenTree<T extends TreeRow>(tree: TreeNode<T>[], collapsed: Set<string>): FlatNode<T>[] {
  const out: FlatNode<T>[] = [];
  const walk = (nodes: TreeNode<T>[]) => {
    for (const n of nodes) {
      out.push({ ...n, hasChildren: n.children.length > 0 });
      if (n.children.length && !collapsed.has(n.id)) walk(n.children);
    }
  };
  walk(tree);
  return out;
}

/** All ids under a node (including itself). */
export function subtreeIds<T extends TreeRow>(rows: T[], id: string): Set<string> {
  const out = new Set([id]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const r of rows) if (r.parent_id && out.has(r.parent_id) && !out.has(r.id)) {
      out.add(r.id);
      grew = true;
    }
  }
  return out;
}

/**
 * Where a dragged page lands: its new parent and the siblings it goes
 * between (the API turns them into a rank). Null when the drop is invalid.
 */
export function moveTarget<T extends TreeRow>(flat: FlatNode<T>[], activeId: string, overId: string, where: DropWhere): MoveTarget | null {
  if (activeId === overId) return null;
  const over = flat.find((n) => n.id === overId);
  if (!over) return null;
  // Not into its own subtree.
  const blocked = subtreeIds(flat, activeId);
  if (blocked.has(overId)) return null;
  if (where === "inside") return { parent_id: over.id, after_id: null, before_id: null };
  const parent = over.parent_id && flat.some((n) => n.id === over.parent_id) ? over.parent_id : null;
  const siblings = flat.filter((n) => (n.parent_id && flat.some((m) => m.id === n.parent_id) ? n.parent_id : null) === parent && n.id !== activeId);
  const i = siblings.findIndex((n) => n.id === overId);
  if (where === "before") return { parent_id: parent, after_id: siblings[i - 1]?.id ?? null, before_id: over.id };
  return { parent_id: parent, after_id: over.id, before_id: siblings[i + 1]?.id ?? null };
}
