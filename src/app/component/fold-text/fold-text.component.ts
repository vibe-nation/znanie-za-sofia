import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, input, signal } from '@angular/core';
import { TipDirective } from '../../directives/tip.directive';
import type { SourcedText } from '../../models';
import { sourceRefs } from '../../services/highlights';

/* A heading and the text it folds and unfolds, its sources as numbered chips:
   what the council is, what its committees are for, whose the companies are.
   The text is folded until the heading is pressed; without a text the heading
   is only a heading. */
@Component({
  selector: 'app-fold-text',
  templateUrl: './fold-text.component.html',
  styleUrl: './fold-text.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [NgTemplateOutlet, TipDirective],
  host: { '[class.is-open]': 'open() && paragraphs().length' },
})
export class FoldTextComponent {
  readonly title = input.required<string>();
  /** The id of the text, for the button to point at: one of a kind on the page. */
  readonly name = input.required<string>();
  /** The page's own heading, or that of one of its sections. */
  readonly level = input<1 | 2>(1);
  /** A paragraph each. */
  readonly texts = input<readonly SourcedText[]>([]);

  protected readonly open = signal(false);

  protected readonly paragraphs = computed(() => this.texts().map(({ text, sources }) => ({ text, refs: sourceRefs(sources) })));
}
