import { Injectable, signal } from '@angular/core';

/* Whether a hover on a bar of the councillors', the committees' and the
   companies' charts dims the rest: one setting for all three, two of them on
   one page, kept in the browser across visits.
   It dims until it is turned off; whatever the browser refuses (storage
   switched off, a value something else wrote) reads as never turned off. */

export const HOVER_DIM_STORAGE_KEY = 'znanie-za-sofia.hoverDim';

const OFF = 'off';
const ON = 'on';

export function readHoverDim(key = HOVER_DIM_STORAGE_KEY): boolean {
  try {
    return localStorage.getItem(key) !== OFF;
  } catch {
    return true;
  }
}

export function storeHoverDim(dims: boolean, key = HOVER_DIM_STORAGE_KEY): void {
  try {
    localStorage.setItem(key, dims ? ON : OFF);
  } catch {
    /* Not kept: the switch still holds until the page is left. */
  }
}

@Injectable({ providedIn: 'root' })
export class HoverDim {
  private readonly dims = signal(readHoverDim());
  readonly on = this.dims.asReadonly();

  toggle(): void {
    this.dims.update((dims) => !dims);
    storeHoverDim(this.dims());
  }
}
