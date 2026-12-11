import { TestBed } from '@angular/core/testing';

import { PartyTie } from '../../services/chart/company-parties';
import { PartyTiesComponent } from './party-ties.component';

describe('PartyTiesComponent', () => {
  const render = (ties: PartyTie[]): HTMLElement => {
    TestBed.configureTestingModule({ imports: [PartyTiesComponent] });
    const fixture = TestBed.createComponent(PartyTiesComponent);
    fixture.componentRef.setInput('ties', ties);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  };
  const text = (el: Element | null) => el?.textContent?.replace(/\s+/g, ' ').trim();

  it('prints each party with its roles, and under it the words of its own sources', () => {
    const el = render([
      {
        id: 'other',
        party: 'Сияние',
        roles: ['основател', 'водач на листа'],
        sources: [{ name: 'Статия', media: 'Капитал', link: ['https://example.org/a'], quote: 'създаде движението' }],
      },
      { id: 'gerb', party: 'ГЕРБ', roles: ['бивш член'], sources: [{ name: 'Друга', link: ['https://example.org/b'], quote: 'бил е член на ГЕРБ' }] },
    ]);
    const ties = [...el.querySelectorAll('.pt-tie')];
    expect(ties.map((tie) => text(tie.querySelector('.pt-party')))).toEqual(['Сияние', 'ГЕРБ']);
    expect([...ties[0].querySelectorAll('.pt-roles li')].map(text)).toEqual(['основател', 'водач на листа']);
    expect([...ties[1].querySelectorAll('q')].map(text)).toEqual(['бил е член на ГЕРБ']);
    expect(ties[1].querySelector<HTMLAnchorElement>('.dcb-src-title')?.href).toBe('https://example.org/b');
  });

  it('heads the sources with no „Източник“ of their own, and keeps their order', () => {
    const el = render([
      {
        id: 'bsp',
        party: 'БСП',
        roles: ['член'],
        sources: [
          { name: 'Първа', link: ['https://example.org/1'], date: '2020-01-01' },
          { name: 'Втора', link: ['https://example.org/2'], date: '2012-01-01' },
          { name: 'Трета', link: ['https://example.org/3'], date: '2015-01-01' },
        ],
      },
    ]);
    expect([...el.querySelectorAll('.dcb-section-title')].map(text)).toEqual(['Партийни връзки']);
    expect([...el.querySelectorAll('.dcb-src-title')].map(text)).toEqual(['Първа', 'Втора', 'Трета']);
  });
});
