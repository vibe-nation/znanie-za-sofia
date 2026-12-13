/* The tree of categories of the council's votes, as pure functions over the
   decoded votes (`model.ts`): what the reader chooses from in the list's
   dropdown „Категория“.

   The categories are labels of the agenda points, set by rules over the
   point's subject and over the heading of its report in the protocol
   (`categories.py` of the `sos-votes` skill). They sort the list and nothing
   else: no number of the page is counted by them, and a point no rule knows
   is in none. */

import type { Vote, Votes } from './model';

/** A node of the tree as the dropdown draws it. */
export interface CategoryNode {
  /** Index into `Votes.categories`: what a choice is kept by. */
  index: number;
  /** The node's name in the address. */
  id: string;
  label: string;
  /** How many of the votes asked about are in the node or under it. */
  count: number;
  children: CategoryNode[];
}

/**
 * The tree with, beside each node, how many of `rows` are in it: the roots,
 * in the file's order. A vote under two children of a node counts once in the
 * node (`Vote.tags` holds each ancestor once). A node none of `rows` is in is
 * left out, so the tree lists only what a choice would find, except `keep`
 * (the node chosen now) and its ancestors: the reader has to see what is
 * chosen, with its 0, to let go of it.
 */
export function categoryTree(votes: Votes, rows: readonly Vote[], keep: number | null): CategoryNode[] {
  const { categories } = votes;
  const counts = new Array<number>(categories.length).fill(0);
  for (const vote of rows) for (const tag of vote.tags) counts[tag]++;
  const kept = new Set<number>();
  for (let at = keep ?? undefined; at !== undefined && categories[at]; at = categories[at].parent) kept.add(at);

  const roots: CategoryNode[] = [];
  const nodes = new Map<number, CategoryNode>();
  /* Pre-order: a parent is made before its children ask for it. */
  categories.forEach((category, index) => {
    if (counts[index] === 0 && !kept.has(index)) return;
    const node: CategoryNode = { index, id: category.id, label: category.label, count: counts[index], children: [] };
    nodes.set(index, node);
    if (category.parent === undefined) roots.push(node);
    else nodes.get(category.parent)?.children.push(node);
  });
  return roots;
}

/** The labels from the root down to the node: „По предмет“, „Имоти и собственост“, „Продажба“. Empty for no node. */
export function categoryPath(votes: Votes, index: number | null): string[] {
  const path: string[] = [];
  for (let at = index ?? undefined; at !== undefined && votes.categories[at]; at = votes.categories[at].parent) path.unshift(votes.categories[at].label);
  return path;
}
