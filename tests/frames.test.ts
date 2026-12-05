import { describe, expect, it } from 'vitest';
import { renderQr } from '@/lib/qr/render';
import { FRAME_PRESETS } from '@/lib/qr/presets';

const r = (design: Record<string, unknown>) => renderQr('https://qraltrix.co.uk/r/abc', design as never, { size: 200, branding: null });
const textY = (svg: string) => Number(/<text x="[^"]+" y="([^"]+)"[^>]*>SCAN<\/text>/.exec(svg)?.[1]);

describe('frames (owner, 5 Dec 2026: every frame option works)', () => {
  it('text position moves the label on every labelled frame, both ways', () => {
    for (const f of FRAME_PRESETS.filter((p) => p.label_ !== 'none')) {
      const above = r({ frame: f.id, ctaText: 'SCAN', ctaPosition: 'top' });
      const below = r({ frame: f.id, ctaText: 'SCAN', ctaPosition: 'below' });
      expect(textY(above.svg), f.id).toBeLessThan(textY(below.svg));
    }
  });

  it('saved designs keep their frame’s own place', () => {
    const top = r({ frame: 'banner-top', ctaText: 'SCAN', ctaPosition: 'bottom' });
    const bottom = r({ frame: 'banner-bottom', ctaText: 'SCAN', ctaPosition: 'bottom' });
    expect(textY(top.svg)).toBeLessThan(textY(bottom.svg));
  });

  it('frame colour and text colour are used', () => {
    const solid = r({ frame: 'banner-bottom', ctaText: 'SCAN', frameColor: '#16A34A', frameTextColor: '#FDE047' }).svg;
    expect(solid).toContain('fill="#16A34A"');
    expect(solid).toMatch(/fill="#FDE047">SCAN<\/text>/);
    // plain band: a readable text colour is used as chosen; white on white falls back to the frame colour
    expect(r({ frame: 'card', ctaText: 'SCAN', frameColor: '#16A34A', frameTextColor: '#1E3A8A' }).svg).toMatch(/fill="#1E3A8A">SCAN</);
    expect(r({ frame: 'card', ctaText: 'SCAN', frameColor: '#16A34A', frameTextColor: '#FFFFFF' }).svg).toMatch(/fill="#16A34A">SCAN</);
  });

  it('no two frames draw the same thing', () => {
    const seen = new Map<string, string>();
    for (const f of FRAME_PRESETS) {
      const svg = r({ frame: f.id, ctaText: 'SCAN' }).svg;
      expect(seen.get(svg), `${f.id} looks like ${seen.get(svg)}`).toBeUndefined();
      seen.set(svg, f.id);
    }
  });

  it('the map pin’s point fits on the image', () => {
    const plain = r({ frame: 'soft' });
    const pin = r({ frame: 'pin', ctaText: 'SCAN' });
    expect(pin.units.height - pin.units.width).toBeGreaterThan(plain.units.height - plain.units.width + 4);
  });
});

describe('call-to-action fits its frame (owner, 5 Dec 2026)', () => {
  it('a long text never gets wider than the room, at any quiet zone, and wraps to two lines', async () => {
    const { layoutLabel, labelRoom, textWidthEm } = await import('@/lib/qr/render');
    for (const margin of [0, 1, 2, 4]) {
      const totalW = 21 + margin * 2 + 2 * 2.2 + 2 * 0.8; // smallest code, pill frame
      const room = labelRoom('top-pill', totalW, 0.8, true);
      const l = layoutLabel('Let Us Know Your Thoughts! Scan this now', room);
      expect(l.lines.length).toBeLessThanOrEqual(2);
      for (const line of l.lines) expect(textWidthEm(line) * l.fontSize).toBeLessThanOrEqual(room + 0.01);
    }
  });
  it('the text does not grow when the quiet zone shrinks', async () => {
    const svg0 = r({ frame: 'pill-top', ctaText: 'Let Us Know Your Thoughts!', margin: 0 }).svg;
    const svg4 = r({ frame: 'pill-top', ctaText: 'Let Us Know Your Thoughts!', margin: 4 }).svg;
    const size = (svg: string) => Number(/font-size="([\d.]+)" font-weight="700"/.exec(svg)![1]);
    expect(size(svg0)).toBeLessThanOrEqual(size(svg4));
  });
});
