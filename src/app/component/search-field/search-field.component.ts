import { ChangeDetectionStrategy, Component, ElementRef, computed, input, model, signal, viewChild } from '@angular/core';
import { readRecentSearches, storeRecentSearches, withRecentSearch } from '../../services/recent-searches';

/* Each field's list needs an id of its own for the combobox to name. */
let nextId = 0;

/* Shorter than this is still being typed, not something searched for. */
const MIN_REMEMBERED = 2;

/**
 * The site's search field for a list that narrows as one types (the people,
 * the municipal companies): the pill of the councillors' and the timeline's
 * name searches (`.person-search-field` in styles.scss), so every search on
 * the site looks the same. Those two pick people from a list of their own and
 * stay where they are; this one only holds the words, `query`, two-way.
 *
 * With `recentKey`, the browser keeps what was searched for under that key,
 * and the field, focused while empty, offers it under „Последни търсения“, as
 * the councillors' search offers the people last picked. A query counts as
 * searched for on Enter or when the field is left, unless it found nothing
 * (`miss`), which also turns the rim red, as there.
 */
@Component({
  selector: 'app-search-field',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './search-field.component.scss',
  template: `
    <div class="person-search-field" [class.is-miss]="miss() && !!query().trim()">
      <svg class="person-search-icon" viewBox="0 0 16 16" width="19" height="19" aria-hidden="true">
        <circle cx="7" cy="7" r="4.25" fill="none" stroke="currentColor" stroke-width="1.5" />
        <path d="M10.2 10.2 L13.5 13.5" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" />
      </svg>
      <input
        #input
        type="text"
        class="person-search-input"
        autocomplete="off"
        spellcheck="false"
        [placeholder]="placeholder()"
        [attr.aria-label]="label()"
        [attr.role]="recentKey() ? 'combobox' : null"
        [attr.aria-autocomplete]="recentKey() ? 'list' : null"
        [attr.aria-controls]="recentKey() ? listId : null"
        [attr.aria-expanded]="recentKey() ? listShown() : null"
        [attr.aria-activedescendant]="listShown() && active() >= 0 ? listId + '-' + active() : null"
        [value]="query()"
        (input)="type($event)"
        (focus)="listOpen.set(true)"
        (click)="listOpen.set(true)"
        (blur)="leave()"
        (keydown)="onKeydown($event)"
      />
      @if (query()) {
        <button type="button" class="person-search-clear" aria-label="Изчисти търсенето" (click)="clear()">✕</button>
      }
    </div>
    @if (listShown()) {
      <!-- A press in the list keeps the focus in the field, so the blur that shuts the list does not come before the press lands. -->
      <ul class="search-field-list" role="listbox" aria-label="Последни търсения" [id]="listId" (mousedown)="$event.preventDefault()">
        <li class="person-suggestions-head" role="presentation">
          <span>Последни търсения</span>
          <button type="button" class="person-suggestions-head-clear" tabindex="-1" title="Забрави последните търсения" (click)="forget()">Изчисти</button>
        </li>
        @for (words of recent(); track words; let i = $index) {
          <li role="presentation">
            <button
              type="button"
              class="person-suggestion"
              role="option"
              tabindex="-1"
              [id]="listId + '-' + i"
              [attr.aria-selected]="active() === i"
              [class.is-active]="active() === i"
              (click)="pick(words)"
              (mouseenter)="active.set(i)"
            >
              <svg class="search-field-recent-icon" viewBox="0 0 16 16" width="15" height="15" aria-hidden="true">
                <circle cx="8" cy="8" r="5.75" fill="none" stroke="currentColor" stroke-width="1.4" />
                <path d="M8 4.9 V8 L10.1 9.4" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" />
              </svg>
              <span class="person-suggestion-name">{{ words }}</span>
            </button>
          </li>
        }
      </ul>
    }
  `,
})
export class SearchFieldComponent {
  /** What is typed. */
  readonly query = model('');
  readonly placeholder = input('');
  /** The field's name for a screen reader: what it searches among. */
  readonly label = input.required<string>();
  /** Where the browser keeps what was searched for; none keeps nothing and offers no list. */
  readonly recentKey = input<string | null>(null);
  /** The query found nothing: the rim turns red, and the query is not remembered. */
  readonly miss = input(false);

  protected readonly listId = `search-field-list-${nextId++}`;
  private readonly input = viewChild.required<ElementRef<HTMLInputElement>>('input');

  /** The list hangs under the field while it has focus. */
  protected readonly listOpen = signal(false);
  /** The row the arrow keys and the pointer highlight, -1 for none. */
  protected readonly active = signal(-1);

  /* Read from storage until the field changes the list, then held here. On the
     server there is no storage, which reads as nothing searched for. */
  private readonly stored = signal<readonly string[] | null>(null);
  protected readonly recent = computed(() => {
    const key = this.recentKey();
    if (!key) return [];
    return this.stored() ?? readRecentSearches(key);
  });

  /** Only over an empty field, as the councillors' search does: once typing begins, the lists below answer. */
  protected readonly listShown = computed(() => this.listOpen() && !this.query().trim() && this.recent().length > 0);

  protected type(event: Event): void {
    this.query.set((event.target as HTMLInputElement).value);
    this.listOpen.set(true);
    this.active.set(-1);
  }

  protected clear(): void {
    this.query.set('');
    this.active.set(-1);
    this.input().nativeElement.focus();
  }

  protected pick(words: string): void {
    this.query.set(words);
    this.remember(words);
    this.listOpen.set(false);
    this.active.set(-1);
  }

  /** „Изчисти“ over the recent searches: forgets them. */
  protected forget(): void {
    this.store([]);
    this.listOpen.set(false);
  }

  protected leave(): void {
    this.listOpen.set(false);
    this.active.set(-1);
    this.remember(this.query());
  }

  protected onKeydown(event: KeyboardEvent): void {
    const recent = this.listShown() ? this.recent() : [];
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      /* Over an empty field the arrows open the list again after Escape shut it. */
      const options = this.query().trim() ? [] : this.recent();
      if (!options.length) return;
      event.preventDefault();
      this.listOpen.set(true);
      const step = event.key === 'ArrowDown' ? 1 : -1;
      this.active.set((this.active() + step + options.length) % options.length);
    } else if (event.key === 'Enter') {
      const words = recent[this.active()];
      if (words) {
        event.preventDefault();
        this.pick(words);
      } else {
        this.remember(this.query());
      }
    } else if (event.key === 'Escape' && (this.listShown() || this.query())) {
      /* Escape closes the list, then empties the field; only on an empty one
         does it reach the page, whose own Escape closes its side card. */
      event.stopPropagation();
      if (this.listShown()) this.listOpen.set(false);
      else this.clear();
    }
  }

  /* A query is kept as typed, its spaces evened out; the same words in
     another case are one search, which moves to the head of the list. */
  private remember(query: string): void {
    const words = query.trim().replace(/\s+/g, ' ');
    if (!this.recentKey() || this.miss() || words.length < MIN_REMEMBERED) return;
    const same = (other: string) => other.toLocaleLowerCase('bg') === words.toLocaleLowerCase('bg');
    this.store(
      withRecentSearch(
        this.recent().filter((other) => !same(other)),
        words
      )
    );
  }

  private store(list: readonly string[]): void {
    const key = this.recentKey();
    if (!key) return;
    this.stored.set(list);
    storeRecentSearches(key, list);
  }
}
