import { shareUrl } from './site';

describe('shareUrl', () => {
  it('gives the timeline at the shared address', () => {
    expect(shareUrl('/')).toBe('https://vibenation.cc/znanie-za-sofia/');
  });

  it('gives a page under it, with the trailing slash', () => {
    expect(shareUrl('/sabitie/x')).toBe('https://vibenation.cc/znanie-za-sofia/sabitie/x/');
  });
});
