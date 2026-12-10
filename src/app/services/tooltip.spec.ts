import { placeTip } from './tooltip';

function rect(left: number, top: number, width: number, height: number): DOMRect {
  return { left, top, width, height, right: left + width, bottom: top + height, x: left, y: top, toJSON: () => ({}) } as DOMRect;
}

describe('placeTip', () => {
  it('stands the tip centred above the anchor when there is room', () => {
    expect(placeTip(rect(400, 500, 80, 20), 300, { viewportWidth: 1000 })).toEqual({ left: 440, top: 490, below: false });
  });

  it('hangs it underneath when the space above is short', () => {
    expect(placeTip(rect(400, 120, 80, 20), 300, { viewportWidth: 1000 })).toEqual({ left: 440, top: 150, below: true });
  });

  it('keeps the centre inset from both viewport edges', () => {
    expect(placeTip(rect(10, 500, 20, 20), 300, { viewportWidth: 1000 }).left).toBe(100);
    expect(placeTip(rect(980, 500, 20, 20), 300, { viewportWidth: 1000 }).left).toBe(900);
    expect(placeTip(rect(980, 500, 20, 20), 300, { viewportWidth: 1000, inset: 40 }).left).toBe(960);
  });

  it('honours a custom gap', () => {
    expect(placeTip(rect(0, 500, 20, 20), 300, { viewportWidth: 1000, gap: 4 }).top).toBe(496);
  });
});
