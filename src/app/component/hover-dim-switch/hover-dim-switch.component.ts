import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { HoverDim } from '../../services/hover-dim';

/* The switch of the hover's dimming: whether the bars the pointer is not on
   fade. It stands over each chart that dims, and all of them turn together. */
@Component({
  selector: 'app-hover-dim-switch',
  templateUrl: './hover-dim-switch.component.html',
  styleUrl: './hover-dim-switch.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HoverDimSwitchComponent {
  protected readonly hoverDim = inject(HoverDim);
}
