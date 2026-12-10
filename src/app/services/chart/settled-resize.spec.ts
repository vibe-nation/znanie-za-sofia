import { observeSettledSize } from './settled-resize';

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
const nextFrame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
/* Long against a frame, short against the test: a size held this long is
   settled even on a loaded machine. */
const QUIET_MS = 150;

describe('observeSettledSize', () => {
  let host: HTMLDivElement;
  let stop: (() => void) | null = null;

  beforeEach(() => {
    host = document.createElement('div');
    host.style.cssText = 'width:100px;height:10px;';
    document.body.appendChild(host);
  });

  afterEach(() => {
    stop?.();
    stop = null;
    host.remove();
  });

  it('calls back once after the size stops changing — not on insertion, not for every step', async () => {
    let calls = 0;
    stop = observeSettledSize(host, () => calls++, QUIET_MS);

    /* The observer's first delivery, for the insertion, is not a resize. */
    await wait(QUIET_MS * 2);
    expect(calls).toBe(0);

    /* A transition: a new size every frame. */
    for (const width of [120, 140, 160, 180]) {
      host.style.width = `${width}px`;
      await nextFrame();
    }
    expect(calls).toBe(0);

    await wait(QUIET_MS * 2);
    expect(calls).toBe(1);
    await wait(QUIET_MS * 2);
    expect(calls).toBe(1);
  });

  it('stops calling back once stopped', async () => {
    let calls = 0;
    stop = observeSettledSize(host, () => calls++, QUIET_MS);
    await wait(QUIET_MS * 2);

    stop();
    host.style.width = '300px';
    await wait(QUIET_MS * 2);
    expect(calls).toBe(0);
  });
});
