/** Placement for a floating tip pinned in viewport coordinates.
 *
 *  The tip is centred over its anchor and stands `gap` px above it; when the
 *  space above is short of `height` it hangs `gap` px underneath instead. The
 *  centre is clamped `inset` px from the viewport's sides so a tip near an edge
 *  stays on screen. The consumer draws the tip with `translate(-50%, -100%)`
 *  above and `translate(-50%, 0)` below — the global `.app-tip` shell does
 *  exactly that. Shared by the /sources portrait card and the `[appTip]`
 *  text bubble, so the two can never flip or clamp differently. */
export interface TipPlacement {
  left: number;
  top: number;
  below: boolean;
}

export interface TipPlacementOptions {
  /** Distance between the anchor and the tip, in px. */
  gap?: number;
  /** How close to the viewport's sides the tip's centre may sit, in px. */
  inset?: number;
  /** Viewport width; `window.innerWidth` unless given (tests). */
  viewportWidth?: number;
}

export function placeTip(
  anchor: DOMRect,
  height: number,
  { gap = 10, inset = 100, viewportWidth = window.innerWidth }: TipPlacementOptions = {}
): TipPlacement {
  const below = anchor.top < height;
  const centre = anchor.left + anchor.width / 2;
  return {
    left: Math.min(Math.max(centre, inset), viewportWidth - inset),
    top: below ? anchor.bottom + gap : anchor.top - gap,
    below,
  };
}
