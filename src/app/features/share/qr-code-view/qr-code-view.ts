import { Component, input, resource } from '@angular/core';

/** A QR code as an SVG path, one unit per module. */
interface QrCode {
  readonly size: number;
  readonly path: string;
}

/** Shows a text as a QR code. */
@Component({
  selector: 'app-qr-code-view',
  template: `
    @if (code.value(); as code) {
      <svg
        role="img"
        shape-rendering="crispEdges"
        [attr.viewBox]="'0 0 ' + code.size + ' ' + code.size"
        [attr.aria-label]="label()"
      >
        <path [attr.d]="code.path" />
      </svg>
    }
  `,
  styles: `
    /* Always dark on white: many scanners can't read inverted codes. */
    :host {
      display: block;
      aspect-ratio: 1;
      overflow: hidden;
      border-radius: var(--radius-small);
      background: #ffffff;
    }
    svg {
      display: block;
      width: 100%;
      height: 100%;
      fill: #000000;
    }
  `,
})
export class QrCodeView {
  readonly text = input<string>();
  readonly label = input.required<string>();

  protected readonly code = resource({
    params: () => this.text(),
    loader: ({ params }) => createQrCode(params),
  });
}

async function createQrCode(text: string): Promise<QrCode> {
  const { default: encodeQR } = await import('qr');
  // Shown on a screen, so nothing is dirty or torn: low correction keeps the modules large.
  const modules = encodeQR(text, 'raw', { ecc: 'low', border: 4 });
  const path = modules
    .flatMap((row, y) => row.map((dark, x) => (dark ? `M${x} ${y}h1v1h-1z` : '')))
    .join('');
  return { size: modules.length, path };
}
