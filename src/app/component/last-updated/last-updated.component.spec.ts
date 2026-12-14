import { TestBed } from '@angular/core/testing';
import moment from 'moment';
import 'moment/locale/bg';
import { LastUpdatedComponent } from './last-updated.component';
import { LAST_UPDATED } from '../../site';

describe('LastUpdatedComponent', () => {
  beforeAll(() => moment.locale('bg'));
  afterAll(() => moment.locale('en'));

  it('prints the day in Bulgarian, with the ISO day for machines', () => {
    const fixture = TestBed.createComponent(LastUpdatedComponent);
    fixture.detectChanges();
    const time: HTMLTimeElement = fixture.nativeElement.querySelector('time');
    expect(time.getAttribute('datetime')).toBe(LAST_UPDATED);
    expect(fixture.nativeElement.textContent).toContain('Последна актуализация: 10 декември 2026 г.');
  });
});
