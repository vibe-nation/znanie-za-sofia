import { watchWheel, zoomKey } from './ctrl-wheel';

describe('the wheel over a chart', () => {
  let box: HTMLElement;
  let canvas: HTMLElement;
  let stop: () => void;
  let reached: number;
  let hints: string[];

  const turn = (el: HTMLElement, init: WheelEventInit = {}) =>
    el.dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaY: 120, ...init }));

  beforeEach(() => {
    box = document.createElement('div');
    box.innerHTML = '<div><canvas></canvas></div>';
    canvas = box.querySelector('canvas')!;
    reached = 0;
    hints = [];
    /* Where the chart itself listens, inside its box. */
    box.firstElementChild!.addEventListener('wheel', () => reached++);
    stop = watchWheel(box, { zoomed: () => hints.push('zoomed'), locked: () => hints.push('locked') });
  });
  afterEach(() => stop());

  it('never reaches the chart without Ctrl, and is not stopped from scrolling the page', () => {
    const scrolls = turn(canvas);
    expect(scrolls).toBeTrue();
    expect(reached).toBe(0);
    expect(hints).toEqual(['locked']);
  });

  it('reaches it with Ctrl, or with the Command key of a Mac', () => {
    turn(canvas, { ctrlKey: true });
    turn(canvas, { metaKey: true });
    expect(reached).toBe(2);
    expect(hints).toEqual(['zoomed', 'zoomed']);
  });

  it('says nothing of a wheel turned sideways', () => {
    turn(canvas, { deltaX: 120, deltaY: 0 });
    expect(hints).toEqual([]);
    expect(reached).toBe(0);
  });

  it('is the chart’s again once nobody watches it', () => {
    stop();
    turn(canvas);
    expect(reached).toBe(1);
    expect(hints).toEqual([]);
  });

  it('names the key of the reader’s keyboard', () => {
    expect(zoomKey('Linux x86_64')).toBe('Ctrl');
    expect(zoomKey('Win32')).toBe('Ctrl');
    expect(zoomKey('MacIntel')).toBe('⌘');
  });
});
