import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, booleanAttribute, computed, input } from '@angular/core';
import { LucideBookOpen, LucideDynamicIcon, LucideFileText, LucideLandmark, LucidePlay, provideLucideIcons } from '@lucide/angular';
import { TipDirective } from '../../directives/tip.directive';
import { HumanDateDiff, HumanDatePipe } from '../../pipes/human-date.pipe';
import { SourceKind, SourceRow } from '../../services/source-row';

/** Lucide icon per source kind — see `sourceKind`. Lucide has no PDF glyph, so
 *  the template draws that kind's own file icon. */
const KIND_ICON: Record<Exclude<SourceKind, 'pdf'>, string> = {
  official: 'landmark',
  video: 'play',
  reference: 'book-open',
  document: 'file-text',
};

/** An event's sources: the lead one under „Източник“, the rest under „Други
 *  източници и контекст“. Shared by the timeline's side panel and the event page. */
@Component({
  selector: 'app-source-entries',
  imports: [LucideDynamicIcon, HumanDatePipe, HumanDateDiff, NgTemplateOutlet, TipDirective],
  templateUrl: './source-entries.component.html',
  styleUrl: './source-entries.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [provideLucideIcons(LucideBookOpen, LucideFileText, LucideLandmark, LucidePlay)],
})
export class SourceEntriesComponent {
  readonly sources = input.required<readonly SourceRow[]>();
  /** The entries alone, in the data's order: the heading is whoever shows them's. */
  readonly bare = input(false, { transform: booleanAttribute });

  readonly primarySource = computed<SourceRow | null>(() => this.sources()[0] ?? null);
  /** „Други източници и контекст“ oldest first (undated ones last), in the side
   *  panel and on the event page alike; the lead source stays where the dataset
   *  puts it. */
  readonly otherSources = computed<readonly SourceRow[]>(() =>
    [...this.sources().slice(1)].sort((a, b) => (a.date ?? '\uffff').localeCompare(b.date ?? '\uffff'))
  );

  iconFor(kind: Exclude<SourceKind, 'pdf'>): string {
    return KIND_ICON[kind];
  }
}
