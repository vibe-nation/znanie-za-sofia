import { TestBed } from '@angular/core/testing';
import type { CategoryNode } from '../../services/council-votes/categories';
import { VotesCategoryTreeComponent } from './votes-category-tree.component';

const node = (index: number, label: string, count: number, children: CategoryNode[] = []): CategoryNode => ({ index, id: `n${index}`, label, count, children });

/* По предмет › Имоти и собственост › (Продажба, Наем); По район › Банкя. */
const NODES: CategoryNode[] = [
  node(0, 'По предмет', 9, [node(1, 'Имоти и собственост', 9, [node(2, 'Продажба', 4), node(3, 'Наем', 6)])]),
  node(4, 'По район', 5, [node(5, 'Банкя', 5)]),
];

describe('VotesCategoryTreeComponent', () => {
  const text = (el: Element | null) => el?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
  let emitted: (number | null)[];

  beforeEach(() => (emitted = []));

  function render(selected: number | null = null, path: string[] = [], nodes: CategoryNode[] = NODES) {
    TestBed.configureTestingModule({ imports: [VotesCategoryTreeComponent] });
    const fixture = TestBed.createComponent(VotesCategoryTreeComponent);
    fixture.componentRef.setInput('nodes', nodes);
    fixture.componentRef.setInput('selected', selected);
    fixture.componentRef.setInput('path', path);
    fixture.componentInstance.picked.subscribe((index) => emitted.push(index));
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const button = el.querySelector<HTMLButtonElement>('.vcat-button')!;
    const press = (target: HTMLElement) => {
      target.click();
      fixture.detectChanges();
    };
    const named = (selector: string, label: string) => [...el.querySelectorAll<HTMLButtonElement>(selector)].find((b) => text(b).startsWith(label))!;
    return { el, fixture, button, press, named };
  }

  it('is closed at first and says that every category is shown', () => {
    const { el, button } = render();
    expect(text(button)).toBe('всички категории ▾');
    expect(button.getAttribute('aria-expanded')).toBe('false');
    expect(el.querySelector('.vcat-panel')).toBeNull();
  });

  it('opens on a press with the five ways folded, and closes on a second', () => {
    const { el, button, press } = render();
    press(button);
    expect(button.getAttribute('aria-expanded')).toBe('true');
    expect([...el.querySelectorAll('.vcat-root')].map(text)).toEqual(['▸ По предмет', '▸ По район']);
    expect(el.querySelectorAll('.vcat-pick').length).toBe(0);
    press(button);
    expect(el.querySelector('.vcat-panel')).toBeNull();
  });

  it('unfolds a way on a press and chooses nothing by it', () => {
    const { el, button, press, named } = render();
    press(button);
    press(named('.vcat-root', '▸ По предмет'));
    expect([...el.querySelectorAll('.vcat-pick')].map(text)).toEqual(['Имоти и собственост 9']);
    expect(emitted).toEqual([]);
    expect(el.querySelector('[role="treeitem"]')?.getAttribute('aria-expanded')).toBe('true');
    // the arrow of a node unfolds what is under it, and still chooses nothing
    press(el.querySelector<HTMLButtonElement>('.vcat-fold[aria-label="Разгъни Имоти и собственост"]')!);
    expect([...el.querySelectorAll('.vcat-pick')].map(text)).toEqual(['Имоти и собственост 9', 'Продажба 4', 'Наем 6']);
    expect(emitted).toEqual([]);
  });

  it('chooses a node by its name, a branch as a whole too, and closes', () => {
    const { el, button, press, named } = render();
    press(button);
    press(named('.vcat-root', '▸ По предмет'));
    press(named('.vcat-pick', 'Имоти и собственост'));
    expect(emitted).toEqual([1]);
    expect(el.querySelector('.vcat-panel')).toBeNull();
    expect(document.activeElement).toBe(button);
  });

  it('names the chosen node on the button and opens with the way to it unfolded', () => {
    const { el, button, press } = render(2, ['По предмет', 'Имоти и собственост', 'Продажба']);
    expect(text(button)).toBe('По предмет › Имоти и собственост › Продажба ▾');
    press(button);
    const chosen = el.querySelector('.vcat-pick[aria-current="true"]');
    expect(text(chosen)).toBe('Продажба 4');
    expect(chosen?.closest('[role="treeitem"]')?.getAttribute('aria-selected')).toBe('true');
    // the other way stays folded
    expect([...el.querySelectorAll('.vcat-pick')].map(text)).toEqual(['Имоти и собственост 9', 'Продажба 4', 'Наем 6']);
  });

  it('lets go with „всички категории“', () => {
    const { el, button, press } = render(5, ['По район', 'Банкя']);
    press(button);
    press(el.querySelector<HTMLButtonElement>('.vcat-all')!);
    expect(emitted).toEqual([null]);
  });

  it('closes on Escape, giving the focus back, and on a press outside', () => {
    const { el, fixture, button, press } = render();
    press(button);
    el.querySelector('.vcat-root')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    fixture.detectChanges();
    expect(el.querySelector('.vcat-panel')).toBeNull();
    expect(document.activeElement).toBe(button);
    press(button);
    document.body.click();
    fixture.detectChanges();
    expect(el.querySelector('.vcat-panel')).toBeNull();
    expect(emitted).toEqual([]);
  });

  it('says so when no vote under the other filters has a category', () => {
    const { el, button, press } = render(null, [], []);
    press(button);
    expect(text(el.querySelector('.vcat-empty'))).toBe('Няма гласувания с категория при тези филтри.');
    expect(el.querySelector('[role="tree"]')).toBeNull();
  });
});
