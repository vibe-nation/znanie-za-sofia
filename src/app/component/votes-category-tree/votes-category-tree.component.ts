import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, ElementRef, computed, inject, input, output, signal, viewChild } from '@angular/core';
import type { CategoryNode } from '../../services/council-votes/categories';

/**
 * The list's filter by category: a button that names what is chosen and, when
 * pressed, a tree to choose from. The tree has five roots, the five ways the
 * agenda points are sorted (by subject, by kind of decision, by who submitted
 * the report, by district, by company); a root only folds and unfolds, as
 * choosing a whole way of sorting would choose nearly every vote, and every
 * node under it is a choice. A node with nodes under it is chosen as a whole
 * by its name and unfolded by the arrow before it.
 *
 * The counts beside the names are the page's: how many votes the list would
 * show with that node chosen (`categoryTree`). The component keeps only what
 * is unfolded and whether the tree is open.
 */
@Component({
  selector: 'app-votes-category-tree',
  imports: [NgTemplateOutlet],
  templateUrl: './votes-category-tree.component.html',
  styleUrl: './votes-category-tree.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '(document:click)': 'pressedOutside($event)',
    '(keydown.escape)': 'escape($event)',
  },
})
export class VotesCategoryTreeComponent {
  /** The roots, each with its nodes and their counts. */
  readonly nodes = input.required<readonly CategoryNode[]>();
  /** The node chosen now (an index of the file's categories), or `null`. */
  readonly selected = input<number | null>(null);
  /** The labels from the root down to the chosen node; empty with none chosen. */
  readonly path = input<readonly string[]>([]);

  /** A choice: the node's index, or `null` for „всички категории“. */
  readonly picked = output<number | null>();

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly button = viewChild.required<ElementRef<HTMLButtonElement>>('button');

  protected readonly open = signal(false);
  /** The nodes whose children are shown, by index. */
  protected readonly unfolded = signal<ReadonlySet<number>>(new Set());

  /** What the button says is chosen: the path without its root's „По …“ where the rest says enough would hide the tree it is of, so all of it. */
  protected readonly chosen = computed(() => this.path().join(' › '));

  protected toggle(): void {
    if (this.open()) {
      this.open.set(false);
      return;
    }
    /* The way to the chosen node is unfolded, on top of what the reader left unfolded. */
    const selected = this.selected();
    const way = selected === null ? [] : wayTo(this.nodes(), selected);
    this.unfolded.update((set) => new Set([...set, ...way]));
    this.open.set(true);
  }

  protected fold(index: number): void {
    this.unfolded.update((set) => {
      const next = new Set(set);
      if (!next.delete(index)) next.add(index);
      return next;
    });
  }

  protected pick(index: number | null): void {
    this.open.set(false);
    this.picked.emit(index);
    this.button().nativeElement.focus();
  }

  protected pressedOutside(event: Event): void {
    if (this.open() && !this.host.nativeElement.contains(event.target as Node)) this.open.set(false);
  }

  /** Escape closes the tree alone: the page's own Escape (the vote's card) is not for this press. */
  protected escape(event: Event): void {
    if (!this.open()) return;
    event.stopPropagation();
    this.open.set(false);
    this.button().nativeElement.focus();
  }
}

/** The indices of the nodes above `index`, the root first; empty where the tree does not hold it. */
function wayTo(nodes: readonly CategoryNode[], index: number): number[] {
  for (const node of nodes) {
    if (node.index === index) return [];
    const below = node.children.some((c) => c.index === index) ? [] : wayToUnder(node, index);
    if (below) return [node.index, ...below];
  }
  return [];
}

function wayToUnder(node: CategoryNode, index: number): number[] | null {
  for (const child of node.children) {
    if (child.index === index) return [];
    const below = wayToUnder(child, index);
    if (below) return [child.index, ...below];
  }
  return null;
}
