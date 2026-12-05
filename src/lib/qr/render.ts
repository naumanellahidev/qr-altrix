import { buildMatrix, EYE_ORIGINS, type QrMatrix } from './matrix';
import { getFramePreset, getLogoPreset, logoPresetDataUri } from './presets';
import { DEFAULT_DESIGN, type QrDesign, type RenderOptions } from './types';
import { cleanBrandingText } from './branding';
import { effectiveErrorCorrection, logoPlate } from './scan-safe';
import { contrastRatio } from './contrast';

/**
 * QR ALTRIX SVG renderer.
 *
 * Isomorphic by design: the same function powers the server-side export pipeline and
 * the live browser preview, so what a user sees is byte-for-byte what they download.
 * Everything is produced as plain SVG markup — no canvas, no DOM, no vendor assets.
 */

const EYE_SPAN = 7;

function esc(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function n(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(3).replace(/0+$/, '').replace(/\.$/, '');
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function sanitizeColor(value: string | null | undefined, fallback: string): string {
  if (!value) return fallback;
  const trimmed = value.trim();
  if (/^#([0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(trimmed)) return trimmed;
  if (/^(rgb|hsl)a?\([0-9.,%\s/-]+\)$/i.test(trimmed)) return trimmed;
  if (/^[a-z]{3,20}$/i.test(trimmed)) return trimmed;
  return fallback;
}

/** Only data: URIs and same-origin/relative paths are embedded, never javascript:. */
function sanitizeImageSrc(value: string | null | undefined): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (/^data:image\/(png|jpeg|jpg|webp|svg\+xml|gif);base64,[a-z0-9+/=\s]+$/i.test(trimmed)) return trimmed;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (/^\/[^\s"'<>]*$/.test(trimmed)) return trimmed;
  return null;
}

interface Corners {
  tl: boolean;
  tr: boolean;
  br: boolean;
  bl: boolean;
}

/** Rounded square path with per-corner control, used by most body shapes. */
function roundedSquare(x: number, y: number, size: number, r: number, c: Corners): string {
  const rr = Math.min(r, size / 2);
  const x2 = x + size;
  const y2 = y + size;
  const parts: string[] = [];
  parts.push(`M ${n(x + (c.tl ? rr : 0))} ${n(y)}`);
  parts.push(`H ${n(x2 - (c.tr ? rr : 0))}`);
  if (c.tr) parts.push(`A ${n(rr)} ${n(rr)} 0 0 1 ${n(x2)} ${n(y + rr)}`);
  parts.push(`V ${n(y2 - (c.br ? rr : 0))}`);
  if (c.br) parts.push(`A ${n(rr)} ${n(rr)} 0 0 1 ${n(x2 - rr)} ${n(y2)}`);
  parts.push(`H ${n(x + (c.bl ? rr : 0))}`);
  if (c.bl) parts.push(`A ${n(rr)} ${n(rr)} 0 0 1 ${n(x)} ${n(y2 - rr)}`);
  parts.push(`V ${n(y + (c.tl ? rr : 0))}`);
  if (c.tl) parts.push(`A ${n(rr)} ${n(rr)} 0 0 1 ${n(x + rr)} ${n(y)}`);
  parts.push('Z');
  return parts.join(' ');
}

/** Drawn clockwise, like roundedSquare, so overlapping shapes merge under the nonzero rule. */
function circlePath(cx: number, cy: number, r: number): string {
  return `M ${n(cx - r)} ${n(cy)} a ${n(r)} ${n(r)} 0 1 1 ${n(r * 2)} 0 a ${n(r)} ${n(r)} 0 1 1 ${n(-r * 2)} 0 Z`;
}

function diamondPath(x: number, y: number, size: number): string {
  const h = size / 2;
  return `M ${n(x + h)} ${n(y)} L ${n(x + size)} ${n(y + h)} L ${n(x + h)} ${n(y + size)} L ${n(x)} ${n(y + h)} Z`;
}

/** Body module geometry. Neighbour awareness keeps rounded styles visually connected. */
function bodyModulePath(
  matrix: QrMatrix,
  x: number,
  y: number,
  shape: QrDesign['bodyShape'],
): string {
  const on = (dx: number, dy: number) => matrix.get(x + dx, y + dy) && !matrix.isEye(x + dx, y + dy);
  const top = on(0, -1);
  const right = on(1, 0);
  const bottom = on(0, 1);
  const left = on(-1, 0);

  switch (shape) {
    case 'square':
      return roundedSquare(x, y, 1, 0, { tl: false, tr: false, br: false, bl: false });
    case 'mosaic':
      return roundedSquare(x + 0.09, y + 0.09, 0.82, 0.14, { tl: true, tr: true, br: true, bl: true });
    case 'dots':
      return circlePath(x + 0.5, y + 0.5, 0.44);
    case 'diamond':
      // Full-cell diamonds (touching at the tips): smaller ones lose too much ink to blur.
      return diamondPath(x, y, 1);
    case 'rounded':
      return roundedSquare(x, y, 1, 0.32, {
        tl: !top && !left,
        tr: !top && !right,
        br: !bottom && !right,
        bl: !bottom && !left,
      });
    case 'extra-rounded':
      return roundedSquare(x, y, 1, 0.5, {
        tl: !top && !left,
        tr: !top && !right,
        br: !bottom && !right,
        bl: !bottom && !left,
      });
    case 'classy': {
      const isolated = !top && !right && !bottom && !left;
      if (isolated) return roundedSquare(x, y, 1, 0.5, { tl: true, tr: false, br: true, bl: false });
      return roundedSquare(x, y, 1, 0.45, {
        tl: !top && !left,
        tr: false,
        br: !bottom && !right,
        bl: false,
      });
    }
    default:
      return roundedSquare(x, y, 1, 0, { tl: false, tr: false, br: false, bl: false });
  }
}

function eyeFramePath(ox: number, oy: number, shape: QrDesign['eyeFrameShape']): string {
  // Ring built as outer shape + inner hole; rendered with fill-rule="evenodd".
  const outer = (r: number, c: Corners = { tl: true, tr: true, br: true, bl: true }) =>
    roundedSquare(ox, oy, EYE_SPAN, r, c);
  const inner = (r: number, c: Corners = { tl: true, tr: true, br: true, bl: true }) =>
    roundedSquare(ox + 1, oy + 1, EYE_SPAN - 2, r, c);

  switch (shape) {
    case 'square':
      return `${outer(0, { tl: false, tr: false, br: false, bl: false })} ${inner(0, { tl: false, tr: false, br: false, bl: false })}`;
    case 'rounded':
      return `${outer(1.8)} ${inner(1.1)}`;
    case 'circle':
      return `${circlePath(ox + 3.5, oy + 3.5, 3.5)} ${circlePath(ox + 3.5, oy + 3.5, 2.5)}`;
    // Corner radii stay below ~2.6 modules: rounder rings bend the finder pattern far
    // enough that some phones stop recognising it.
    case 'leaf':
      return `${outer(2.6, { tl: true, tr: false, br: true, bl: false })} ${inner(1.6, { tl: true, tr: false, br: true, bl: false })}`;
    case 'leaf-flipped':
      return `${outer(2.6, { tl: false, tr: true, br: false, bl: true })} ${inner(1.6, { tl: false, tr: true, br: false, bl: true })}`;
    case 'shield':
      return `${outer(2.6, { tl: true, tr: true, br: false, bl: false })} ${inner(1.6, { tl: true, tr: true, br: false, bl: false })}`;
    case 'cut':
      return `${outer(2.6, { tl: false, tr: true, br: false, bl: true })} ${inner(1.7, { tl: false, tr: true, br: false, bl: true })}`;
    case 'frame-dots': {
      const dots: string[] = [];
      for (let i = 0; i < EYE_SPAN; i += 1) {
        dots.push(circlePath(ox + i + 0.5, oy + 0.5, 0.42));
        dots.push(circlePath(ox + i + 0.5, oy + EYE_SPAN - 0.5, 0.42));
      }
      for (let i = 1; i < EYE_SPAN - 1; i += 1) {
        dots.push(circlePath(ox + 0.5, oy + i + 0.5, 0.42));
        dots.push(circlePath(ox + EYE_SPAN - 0.5, oy + i + 0.5, 0.42));
      }
      return dots.join(' ');
    }
    default:
      return `${outer(0)} ${inner(0)}`;
  }
}

function eyeBallPath(ox: number, oy: number, shape: QrDesign['eyeBallShape']): string {
  const x = ox + 2;
  const y = oy + 2;
  switch (shape) {
    case 'square':
      return roundedSquare(x, y, 3, 0, { tl: false, tr: false, br: false, bl: false });
    case 'rounded':
      return roundedSquare(x, y, 3, 0.9, { tl: true, tr: true, br: true, bl: true });
    case 'circle':
      return circlePath(x + 1.5, y + 1.5, 1.5);
    case 'diamond':
      return diamondPath(x, y, 3);
    case 'leaf':
      return roundedSquare(x, y, 3, 1.5, { tl: true, tr: false, br: true, bl: false });
    case 'flower': {
      // Petals overlap a solid core, so the centre still reads as a filled 3×3 block.
      const petals = [
        circlePath(x + 1.5, y + 0.95, 0.95),
        circlePath(x + 1.5, y + 2.05, 0.95),
        circlePath(x + 0.95, y + 1.5, 0.95),
        circlePath(x + 2.05, y + 1.5, 0.95),
        roundedSquare(x + 0.45, y + 0.45, 2.1, 0.5, { tl: true, tr: true, br: true, bl: true }),
      ];
      return petals.join(' ');
    }
    case 'dot-grid': {
      // Dots sit on a solid core that runs through their centres: the edge still looks
      // dotted, but no light gap is left inside the finder, even on its diagonals.
      const dots: string[] = [roundedSquare(x + 0.5, y + 0.5, 2, 0, { tl: false, tr: false, br: false, bl: false })];
      for (let i = 0; i < 3; i += 1) {
        for (let j = 0; j < 3; j += 1) {
          dots.push(circlePath(x + i + 0.5, y + j + 0.5, 0.5));
        }
      }
      return dots.join(' ');
    }
    default:
      return roundedSquare(x, y, 3, 0, { tl: false, tr: false, br: false, bl: false });
  }
}

export interface RenderResult {
  svg: string;
  /** Logical canvas size in module units — useful for raster scaling. */
  units: { width: number; height: number };
  moduleCount: number;
}

export function renderQr(data: string, partialDesign: Partial<QrDesign>, options: RenderOptions = {}): RenderResult {
  const design: QrDesign = { ...DEFAULT_DESIGN, ...partialDesign };
  const idp = options.idPrefix ?? 'qa';
  const preset = getLogoPreset(design.logoPreset);
  const imageSrc = sanitizeImageSrc(options.logoDataUri) ?? sanitizeImageSrc(design.logoUrl);
  // A built-in logo is drawn as vector paths, not an embedded image: rasterisers draw a
  // nested SVG image at its tiny size in QR units and scale it up, which blurs it.
  const vectorLogo = imageSrc ? null : preset;
  const logoSrc = imageSrc ?? (vectorLogo ? logoPresetDataUri(vectorLogo) : null);
  // A logo hides modules, so error correction is raised to cover it whatever the design says.
  const matrix = buildMatrix(data, effectiveErrorCorrection(design, Boolean(logoSrc)));
  const quiet = clamp(Math.round(design.margin), 0, 12);
  const qrUnits = matrix.size + quiet * 2;

  const frame = options.bare ? getFramePreset('none') : getFramePreset(design.frame);
  const pad = frame.padding;
  const border = frame.border;
  const framed = frame.id !== 'none';

  const ctaRaw = (design.ctaText ?? '').trim() || (framed ? (frame.defaultCta ?? '') : '');
  const wantsLabel = framed && frame.label_ !== 'none' && ctaRaw.length > 0;
  const labelScale = frame.labelScale ?? 1;
  // Text position: 'top' = above, 'below' = below, 'bottom' (saved designs, the default) = the frame's own place.
  const naturalTop = frame.label_ === 'top' || frame.label_ === 'top-pill';
  const labelTop = wantsLabel
    ? design.ctaPosition === 'top' ? true : design.ctaPosition === 'below' ? false : naturalTop
    : false;
  // Shadow box: a solid shadow offset to the bottom right; clean card: a soft one.
  const shadowOff = framed && frame.decoration === 'offset' ? 1.4 : framed && frame.decoration === 'shadow' ? 0.9 : 0;
  // A map pin's point hangs below the frame.
  const pinDrop = framed && frame.decoration === 'pin' ? 4.5 : 0;

  const innerW = qrUnits + 2 * pad;
  const totalW = innerW + 2 * border;
  // The label is fitted to the room the frame really has (owner, 5 Dec 2026: with a small quiet zone the text grew
  // past the pill and the border): smaller type, then two lines, never wider than its band.
  const label = wantsLabel ? layoutLabel(ctaRaw, labelRoom(frame.label_, totalW, border, frame.solidLabel !== false), labelScale) : null;
  const labelBand = label ? label.band : 0;
  const totalH = totalW + labelBand;

  const qrX = border + pad + quiet;
  const qrY = border + pad + quiet + (labelTop ? labelBand : 0);

  // Colours ------------------------------------------------------------------
  let fg = sanitizeColor(design.fgColor, DEFAULT_DESIGN.fgColor);
  let bg = sanitizeColor(design.bgColor, DEFAULT_DESIGN.bgColor);
  if (design.invert) {
    const tmp = fg;
    fg = bg;
    bg = tmp;
  }
  const gradFrom = sanitizeColor(design.gradientFrom, DEFAULT_DESIGN.gradientFrom);
  const gradTo = sanitizeColor(design.gradientTo, DEFAULT_DESIGN.gradientTo);
  const frameColor = sanitizeColor(design.frameColor, DEFAULT_DESIGN.frameColor);
  const frameTextColor = sanitizeColor(design.frameTextColor, DEFAULT_DESIGN.frameTextColor);

  const defs: string[] = [];
  let bodyFill = fg;
  if (design.gradientEnabled) {
    const gid = `${idp}-grad`;
    if (design.gradientType === 'radial') {
      defs.push(
        `<radialGradient id="${gid}" cx="50%" cy="50%" r="72%"><stop offset="0%" stop-color="${gradFrom}"/><stop offset="100%" stop-color="${gradTo}"/></radialGradient>`,
      );
    } else {
      const rot = ((design.gradientRotation % 360) + 360) % 360;
      defs.push(
        `<linearGradient id="${gid}" x1="0%" y1="0%" x2="100%" y2="0%" gradientTransform="rotate(${n(rot)} 0.5 0.5)" gradientUnits="objectBoundingBox"><stop offset="0%" stop-color="${gradFrom}"/><stop offset="100%" stop-color="${gradTo}"/></linearGradient>`,
      );
    }
    bodyFill = `url(#${gid})`;
  }
  const eyeFill = design.eyeColor ? sanitizeColor(design.eyeColor, fg) : bodyFill;
  const eyeBallFill = design.eyeBallColor ? sanitizeColor(design.eyeBallColor, fg) : eyeFill;

  // Body ---------------------------------------------------------------------
  const bodyPaths: string[] = [];
  for (let y = 0; y < matrix.size; y += 1) {
    for (let x = 0; x < matrix.size; x += 1) {
      if (!matrix.get(x, y) || matrix.isEye(x, y)) continue;
      bodyPaths.push(bodyModulePath(matrix, x, y, design.bodyShape));
    }
  }

  const eyeFramePaths: string[] = [];
  const eyeBallPaths: string[] = [];
  for (const [ox, oy] of EYE_ORIGINS(matrix.size)) {
    eyeFramePaths.push(eyeFramePath(ox, oy, design.eyeFrameShape));
    eyeBallPaths.push(eyeBallPath(ox, oy, design.eyeBallShape));
  }

  const body: string[] = [];
  body.push(
    `<g transform="translate(${n(qrX)} ${n(qrY)})">`,
    // Modules and eye centres are unions of shapes: nonzero keeps overlaps filled (evenodd
    // would punch holes where petals or dots overlap and break the finder pattern). Eye
    // frames are rings — an outer shape around an inner hole — so they need evenodd.
    `<path fill="${bodyFill}" fill-rule="nonzero" d="${bodyPaths.join(' ')}"/>`,
    `<path fill="${eyeFill}" fill-rule="evenodd" d="${eyeFramePaths.join(' ')}"/>`,
    `<path fill="${eyeBallFill}" fill-rule="nonzero" d="${eyeBallPaths.join(' ')}"/>`,
    `</g>`,
  );

  // Logo ---------------------------------------------------------------------
  if (logoSrc) {
    // Oversized logos are scaled down to the largest plate phones can still read past.
    const geometry = logoPlate(design);
    const logoW = matrix.size * geometry.logo;
    const padUnits = matrix.size * geometry.padding;
    const plateW = logoW + padUnits * 2;
    const cx = qrX + matrix.size / 2;
    const cy = qrY + matrix.size / 2;
    const plateX = cx - plateW / 2;
    const plateY = cy - plateW / 2;
    const plateFill = design.transparentBg ? '#FFFFFF' : bg;

    if (design.logoShape !== 'none') {
      if (design.logoShape === 'circle') {
        body.push(
          `<path d="${circlePath(cx, cy, plateW / 2)}" fill="${plateFill}"/>`,
        );
      } else if (design.logoShape === 'ribbon') {
        body.push(
          `<path d="${roundedSquareRect(plateX - 0.6, plateY + plateW * 0.18, plateW + 1.2, plateW * 0.64, plateW * 0.12)}" fill="${plateFill}"/>`,
        );
      } else {
        const r = design.logoShape === 'rounded' ? plateW * 0.22 : 0;
        body.push(
          `<path d="${roundedSquare(plateX, plateY, plateW, r, { tl: true, tr: true, br: true, bl: true })}" fill="${plateFill}"/>`,
        );
      }
    } else if (padUnits > 0) {
      body.push(
        `<path d="${roundedSquare(plateX, plateY, plateW, plateW * 0.12, { tl: true, tr: true, br: true, bl: true })}" fill="${plateFill}"/>`,
      );
    }

    const clipId = `${idp}-logoclip`;
    const needsClip = design.logoShape === 'circle';
    if (needsClip) {
      defs.push(`<clipPath id="${clipId}"><path d="${circlePath(cx, cy, logoW / 2)}"/></clipPath>`);
    }
    const clip = needsClip ? ` clip-path="url(#${clipId})"` : '';
    if (vectorLogo) {
      // Preset paths are drawn on a 24-unit grid. The clip sits on an untransformed group so
      // its circle stays in QR units.
      body.push(
        `<g${clip}><g transform="translate(${n(cx - logoW / 2)} ${n(cy - logoW / 2)}) scale(${n(logoW / 24)})"><path d="${esc(vectorLogo.path)}" fill="${sanitizeColor(vectorLogo.color, fg)}"/></g></g>`,
      );
    } else {
      body.push(
        `<image href="${esc(logoSrc)}" x="${n(cx - logoW / 2)}" y="${n(cy - logoW / 2)}" width="${n(logoW)}" height="${n(logoW)}" preserveAspectRatio="xMidYMid meet"${clip}/>`,
      );
    }
  }

  // Frame + label ------------------------------------------------------------
  const chrome: string[] = [];
  const cardW = totalW - shadowOff;
  const cardH = totalH - shadowOff;
  if (shadowOff > 0) {
    chrome.push(
      `<path d="${roundedSquareRect(shadowOff, shadowOff, cardW, cardH, framed ? frame.radius : 0)}" fill="${frameColor}" opacity="${frame.decoration === 'offset' ? 0.9 : 0.22}"/>`,
    );
  }
  if (!design.transparentBg) {
    const r = framed ? frame.radius : 0;
    chrome.push(`<path d="${roundedSquareRect(0, 0, cardW, cardH, r)}" fill="${bg}"/>`);
    if (framed && frame.decoration === 'tint') {
      // Split panel: the card is tinted with the frame colour, the code keeps a clean background.
      chrome.push(
        `<path d="${roundedSquareRect(0, 0, cardW, cardH, r)}" fill="${frameColor}" opacity="0.14"/>`,
        `<path d="${roundedSquareRect(qrX - quiet, qrY - quiet, qrUnits, qrUnits, 1)}" fill="${bg}"/>`,
      );
    }
  }

  if (framed) {
    if (border > 0) {
      const r = frame.radius;
      const inset = border / 2;
      const strokeDash = frame.decoration === 'dashed' ? ` stroke-dasharray="${n(2.2)} ${n(1.6)}"` : '';
      if (frame.decoration === 'corners') {
        chrome.push(cornerBrackets(inset, totalW - border, labelTop ? labelBand : 0, border, frameColor, innerW));
      } else {
        chrome.push(
          `<path d="${roundedSquareRect(inset, inset, cardW - border, cardH - border, Math.max(0, r - inset))}" fill="none" stroke="${frameColor}" stroke-width="${n(border)}"${strokeDash}/>`,
        );
      }
      if (frame.decoration === 'double') {
        const inset2 = border + 1;
        chrome.push(
          `<path d="${roundedSquareRect(inset2, inset2, totalW - inset2 * 2, totalH - inset2 * 2, Math.max(0, r - inset2))}" fill="none" stroke="${frameColor}" stroke-width="${n(border * 0.6)}" opacity="0.65"/>`,
        );
      }
    }

    const bandEdge = labelTop ? border + labelBand : totalH - labelBand;
    const deco = frame.decoration;
    if (deco === 'ticket') {
      const notchFill = design.transparentBg ? '#FFFFFF' : bg;
      chrome.push(
        `<path d="${circlePath(0, bandEdge, 2.4)} ${circlePath(totalW, bandEdge, 2.4)}" fill="${notchFill}" stroke="${frameColor}" stroke-width="${n(Math.max(border, 0.4))}"/>`,
      );
    }
    if (deco === 'ticket' || deco === 'perforation') {
      if (wantsLabel) {
        chrome.push(
          `<path d="M ${n(border + 2.6)} ${n(bandEdge + (deco === 'ticket' ? (labelTop ? 1.2 : -1.2) : 0))} H ${n(totalW - border - 2.6)}" stroke="${frameColor}" stroke-width="0.35" stroke-dasharray="1.1 0.9" fill="none"/>`,
        );
      }
    }
    if (deco === 'scallop') {
      chrome.push(scallopEdge(totalW, totalH, frameColor));
    }
    if (deco === 'phone') {
      // the notch at the top, the home bar at the bottom, both on the thick bezel
      chrome.push(
        `<path d="${roundedSquareRect(totalW / 2 - 6, 0, 12, border + 0.9, 0.9)}" fill="${frameColor}"/>`,
        `<path d="${circlePath(totalW / 2 + 3.6, border * 0.55, 0.45)}" fill="${design.transparentBg ? '#FFFFFF' : bg}" opacity="0.5"/>`,
        `<path d="${roundedSquareRect(totalW / 2 - 4.5, totalH - border / 2 - 0.3, 9, 0.6, 0.3)}" fill="${design.transparentBg ? '#FFFFFF' : bg}" opacity="0.85"/>`,
      );
    }
    if (deco === 'pin') {
      chrome.push(
        `<path d="M ${n(totalW / 2 - 3.4)} ${n(totalH - 0.6)} Q ${n(totalW / 2 - 1)} ${n(totalH + 1.5)} ${n(totalW / 2)} ${n(totalH + pinDrop)} Q ${n(totalW / 2 + 1)} ${n(totalH + 1.5)} ${n(totalW / 2 + 3.4)} ${n(totalH - 0.6)} Z" fill="${frameColor}"/>`,
      );
    }
    if (deco === 'arrow' && wantsLabel) {
      const ay = labelTop ? border + labelBand : totalH - labelBand;
      const dir = labelTop ? 1 : -1;
      chrome.push(
        `<path d="M ${n(totalW / 2 - 3.2)} ${n(ay)} L ${n(totalW / 2)} ${n(ay + dir * 3)} L ${n(totalW / 2 + 3.2)} ${n(ay)} Z" fill="${frameColor}"/>`,
      );
    }
    if (deco === 'topbar') {
      const r = Math.max(0, frame.radius - border);
      chrome.push(
        labelTop
          ? `<path d="${bottomBandPath(border, totalH - border - 1.8, totalW - border * 2, 1.8, r)}" fill="${frameColor}"/>`
          : `<path d="${topBandPath(border, border, totalW - border * 2, 1.8, r)}" fill="${frameColor}"/>`,
      );
    }
    if (deco === 'inner') {
      const y0 = border + 0.9 + (labelTop ? labelBand : 0);
      chrome.push(
        `<path d="${roundedSquareRect(border + 0.9, y0, totalW - border * 2 - 1.8, innerW - 1.8, 0.4)}" fill="none" stroke="${frameColor}" stroke-width="0.3"/>`,
      );
    }
    if (deco === 'foot') {
      const r = Math.max(0, frame.radius - border);
      chrome.push(
        labelTop
          ? `<path d="${bottomBandPath(border, totalH - border - 1.4, totalW - border * 2, 1.4, r)}" fill="${frameColor}"/>`
          : `<path d="${topBandPath(border, border, totalW - border * 2, 1.4, r)}" fill="${frameColor}"/>`,
      );
    }
  }

  if (wantsLabel) {
    const bandY = labelTop ? border : totalH - labelBand - border * 0;
    const bandH = labelBand;
    const solid = frame.solidLabel !== false;
    // a plain band sits inside a thick border (phone bezel), so its text keeps clear of it
    const { lines, fontSize, width: textW } = label!;
    const lineH = fontSize * 1.18;
    // centre of the band; the first baseline sits so that all lines are centred on it
    const centerY = labelTop ? border + bandH / 2 : totalH - bandH / 2 - (solid ? 0 : border * 0.5);
    const textY = centerY - ((lines.length - 1) * lineH) / 2 + fontSize * 0.35;

    // On a coloured band the text colour is used as chosen; on a plain band too, unless it would not show on the
    // background (the default white text), then the frame colour.
    const textFill = solid
      ? frameTextColor
      : contrastRatio(frameTextColor, design.transparentBg ? '#FFFFFF' : bg) >= 2.5 ? frameTextColor : frameColor;

    if (solid) {
      if (frame.label_ === 'bottom-pill' || frame.label_ === 'top-pill' || frame.label_ === 'bubble') {
        const pw = Math.min(totalW - 4, Math.max(14, textW + PILL_PAD * 2));
        const px = (totalW - pw) / 2;
        const py = labelTop ? border + 0.8 : totalH - bandH + 0.4;
        chrome.push(
          `<path d="${roundedSquareRect(px, py, pw, bandH - 1.6, Math.min((bandH - 1.6) / 2, 3.2))}" fill="${frameColor}"/>`,
        );
        if (frame.label_ === 'bubble') {
          const tipY = labelTop ? py + bandH - 1.6 : py;
          const dir = labelTop ? 1 : -1;
          chrome.push(
            `<path d="M ${n(totalW / 2 - 1.5)} ${n(tipY)} L ${n(totalW / 2)} ${n(tipY + dir * 1.6)} L ${n(totalW / 2 + 1.5)} ${n(tipY)} Z" fill="${frameColor}"/>`,
          );
        }
      } else if (frame.label_ === 'bottom-tag') {
        const pw = Math.min(totalW - 3, Math.max(16, textW + TAG_PAD * 2 + 1.6));
        const px = (totalW - pw) / 2;
        const py = labelTop ? border + 0.8 : totalH - bandH + 0.4;
        const h = bandH - 1.6;
        chrome.push(
          `<path d="M ${n(px + 1.6)} ${n(py)} H ${n(px + pw)} V ${n(py + h)} H ${n(px + 1.6)} L ${n(px)} ${n(py + h / 2)} Z" fill="${frameColor}"/>`,
        );
      } else if (frame.label_ === 'ribbon') {
        const py = totalH - bandH;
        chrome.push(
          labelTop
            ? `<path d="M 0 1.4 L 2 0 H ${n(totalW - 2)} L ${n(totalW)} 1.4 V ${n(bandH)} H 0 Z" fill="${frameColor}"/>`
            : `<path d="M 0 ${n(py)} H ${n(totalW)} V ${n(totalH - 1.4)} L ${n(totalW - 2)} ${n(totalH)} H 2 L 0 ${n(totalH - 1.4)} Z" fill="${frameColor}"/>`,
        );
      } else {
        const r = frame.radius;
        chrome.push(
          labelTop
            ? `<path d="${topBandPath(border, border, totalW - border * 2, bandH, Math.max(0, r - border))}" fill="${frameColor}"/>`
            : `<path d="${bottomBandPath(border, totalH - bandH - border, totalW - border * 2, bandH, Math.max(0, r - border))}" fill="${frameColor}"/>`,
        );
      }
    }

    chrome.push(
      `<text x="${n(totalW / 2)}" y="${n(textY)}" text-anchor="middle" font-family="Inter, Segoe UI, Helvetica, Arial, sans-serif" font-size="${n(fontSize)}" font-weight="700" letter-spacing="${n(fontSize * 0.04)}" fill="${textFill}">${
        lines.length === 1
          ? esc(lines[0])
          : lines.map((l, i) => `<tspan x="${n(totalW / 2)}" dy="${i === 0 ? 0 : n(lineH)}">${esc(l)}</tspan>`).join('')
      }</text>`,
    );
  }

  // Credit line ------------------------------------------------------------------
  // Drawn below everything else — under the frame and its label, under a map pin's
  // point — so it is always outside the quiet zone and cannot affect scanning. The
  // font shrinks to fit narrow codes; the band grows with it.
  const brandText = cleanBrandingText(options.branding);
  let canvasH = totalH + pinDrop;
  if (brandText) {
    // One extra module of air between the quiet zone and the text, so no scanner mistakes
    // the lettering for part of the symbol.
    const below = pinDrop + 1;
    const fontSize = clamp((totalW * 0.9) / (brandText.length * 0.56), 1.15, 2.1);
    const band = fontSize * 2.2;
    const top = totalH + below;
    canvasH = top + band;
    if (!design.transparentBg) {
      const r = framed ? frame.radius : 0;
      // Overlap the main background by at least one unit: two shapes meeting edge to
      // edge leave an anti-aliased hairline between them.
      const stripTop = Math.max(0, totalH - Math.max(r, 1));
      chrome.unshift(`<path d="${roundedSquareRect(0, stripTop, totalW, canvasH - stripTop, r)}" fill="${bg}"/>`);
    }
    // The product name gets a heavier weight so it reads as a brand, not a footnote.
    const brandAt = brandText.indexOf('QR ALTRIX');
    const inner =
      brandAt >= 0
        ? `${esc(brandText.slice(0, brandAt))}<tspan font-weight="800">QR ALTRIX</tspan>${esc(brandText.slice(brandAt + 9))}`
        : esc(brandText);
    chrome.push(
      `<text x="${n(totalW / 2)}" y="${n(top + band / 2 + fontSize * 0.36)}" text-anchor="middle" font-family="Inter, Segoe UI, Helvetica, Arial, sans-serif" font-size="${n(fontSize)}" font-weight="500" letter-spacing="${n(fontSize * 0.02)}" fill="${design.transparentBg ? '#475569' : fg}" fill-opacity="0.78">${inner}</text>`,
    );
  }

  const pxWidth = options.size ?? 512;
  const pxHeight = Math.round((pxWidth * canvasH) / totalW);

  const svg = [
    `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${pxWidth}" height="${pxHeight}" viewBox="0 0 ${n(totalW)} ${n(canvasH)}" shape-rendering="geometricPrecision" role="img" aria-label="QR code">`,
    defs.length ? `<defs>${defs.join('')}</defs>` : '',
    chrome.join(''),
    body.join(''),
    `</svg>`,
  ].join('');

  return { svg, units: { width: totalW, height: canvasH }, moduleCount: matrix.size };
}

// Call-to-action layout ---------------------------------------------------------------------------------------
const PILL_PAD = 2.4;
const TAG_PAD = 2;
// Only a floor for absurd input: 40 characters always fit above it, even on the smallest code with no quiet zone.
const MIN_FONT = 1;

/** Approximate advance of bold Inter, in ems (letter-spacing 0.04 em included). Generous, so text never spills. */
export function textWidthEm(text: string): number {
  let w = 0;
  for (const ch of text) {
    if (/[iIl.,:;'!|]/.test(ch)) w += 0.32;
    else if (ch === ' ') w += 0.3;
    else if (/[mwMW]/.test(ch)) w += 0.92;
    else if (/[A-Z]/.test(ch)) w += 0.72;
    else if (/[a-z]/.test(ch)) w += 0.6;
    else if (/[0-9]/.test(ch)) w += 0.64;
    else if (ch.codePointAt(0)! > 0x2000) w += 1.15; // emoji and symbols
    else w += 0.66;
    w += 0.04;
  }
  return w;
}

/** The width a label's text may use inside its frame. */
export function labelRoom(kind: string, totalW: number, border: number, solid: boolean): number {
  if (kind === 'bottom-pill' || kind === 'top-pill' || kind === 'bubble') return totalW - 4 - PILL_PAD * 2;
  if (kind === 'bottom-tag') return totalW - 3 - 1.6 - TAG_PAD * 2;
  if (kind === 'ribbon') return totalW - 5;
  return totalW - border * 2 - (solid ? 3 : 3 + border);
}

/** Best split into two lines: the one whose longer line is shortest (words kept whole when there are spaces). */
function splitTwo(text: string): [string, string] {
  const words = text.split(/\s+/);
  if (words.length < 2) {
    const mid = Math.ceil(text.length / 2);
    return [text.slice(0, mid), text.slice(mid)];
  }
  let best: [string, string] = [text, ''];
  let bestW = Infinity;
  for (let i = 1; i < words.length; i += 1) {
    const a = words.slice(0, i).join(' ');
    const b = words.slice(i).join(' ');
    const w = Math.max(textWidthEm(a), textWidthEm(b));
    if (w < bestW) {
      bestW = w;
      best = [a, b];
    }
  }
  return best;
}

/** Font size, lines and band height for a call to action that must fit `room` units. */
export function layoutLabel(text: string, room: number, scale = 1): { lines: string[]; fontSize: number; band: number; width: number } {
  const base = (text.length > 22 ? 2.9 : text.length > 14 ? 3.3 : 3.8) * Math.min(scale, 1.3);
  const one = textWidthEm(text);
  const oneFont = Math.min(base, room / one);
  let lines = [text];
  let fontSize = oneFont;
  if (oneFont < base * 0.85) {
    const two = splitTwo(text);
    const twoFont = Math.min(base, room / Math.max(textWidthEm(two[0]), textWidthEm(two[1])));
    if (twoFont > oneFont) {
      lines = two.filter(Boolean);
      fontSize = twoFont;
    }
  }
  fontSize = Math.max(MIN_FONT, fontSize);
  const width = Math.max(...lines.map((l) => textWidthEm(l))) * fontSize;
  const band = Math.max(7.2 * scale, lines.length * fontSize * 1.18 + 3.2);
  return { lines, fontSize, band, width };
}

/** Rectangle (not necessarily square) with uniform corner radius. */
function roundedSquareRect(x: number, y: number, w: number, h: number, r: number): string {
  const rr = Math.max(0, Math.min(r, Math.min(w, h) / 2));
  if (rr === 0) {
    return `M ${n(x)} ${n(y)} H ${n(x + w)} V ${n(y + h)} H ${n(x)} Z`;
  }
  return [
    `M ${n(x + rr)} ${n(y)}`,
    `H ${n(x + w - rr)}`,
    `A ${n(rr)} ${n(rr)} 0 0 1 ${n(x + w)} ${n(y + rr)}`,
    `V ${n(y + h - rr)}`,
    `A ${n(rr)} ${n(rr)} 0 0 1 ${n(x + w - rr)} ${n(y + h)}`,
    `H ${n(x + rr)}`,
    `A ${n(rr)} ${n(rr)} 0 0 1 ${n(x)} ${n(y + h - rr)}`,
    `V ${n(y + rr)}`,
    `A ${n(rr)} ${n(rr)} 0 0 1 ${n(x + rr)} ${n(y)}`,
    'Z',
  ].join(' ');
}

function topBandPath(x: number, y: number, w: number, h: number, r: number): string {
  const rr = Math.max(0, Math.min(r, h / 2, w / 2));
  return [
    `M ${n(x)} ${n(y + h)}`,
    `V ${n(y + rr)}`,
    `A ${n(rr)} ${n(rr)} 0 0 1 ${n(x + rr)} ${n(y)}`,
    `H ${n(x + w - rr)}`,
    `A ${n(rr)} ${n(rr)} 0 0 1 ${n(x + w)} ${n(y + rr)}`,
    `V ${n(y + h)}`,
    'Z',
  ].join(' ');
}

function bottomBandPath(x: number, y: number, w: number, h: number, r: number): string {
  const rr = Math.max(0, Math.min(r, h / 2, w / 2));
  return [
    `M ${n(x)} ${n(y)}`,
    `H ${n(x + w)}`,
    `V ${n(y + h - rr)}`,
    `A ${n(rr)} ${n(rr)} 0 0 1 ${n(x + w - rr)} ${n(y + h)}`,
    `H ${n(x + rr)}`,
    `A ${n(rr)} ${n(rr)} 0 0 1 ${n(x)} ${n(y + h - rr)}`,
    'Z',
  ].join(' ');
}

function cornerBrackets(
  inset: number,
  span: number,
  topOffset: number,
  width: number,
  color: string,
  innerW: number,
): string {
  const len = Math.max(4, innerW * 0.22);
  const x1 = inset;
  const y1 = inset + topOffset;
  const x2 = inset + span;
  const y2 = y1 + span;
  const p = [
    `M ${n(x1)} ${n(y1 + len)} V ${n(y1)} H ${n(x1 + len)}`,
    `M ${n(x2 - len)} ${n(y1)} H ${n(x2)} V ${n(y1 + len)}`,
    `M ${n(x2)} ${n(y2 - len)} V ${n(y2)} H ${n(x2 - len)}`,
    `M ${n(x1 + len)} ${n(y2)} H ${n(x1)} V ${n(y2 - len)}`,
  ].join(' ');
  return `<path d="${p}" fill="none" stroke="${color}" stroke-width="${n(width * 1.6)}" stroke-linecap="round"/>`;
}

function scallopEdge(w: number, h: number, color: string): string {
  // Half-discs along all four edges, big enough to read as a scalloped card at print size.
  const r = 1.5;
  const dots: string[] = [];
  const along = (len: number, at: (c: number) => [number, number]) => {
    const count = Math.max(5, Math.round(len / (r * 2.6)));
    const step = len / count;
    for (let i = 0; i < count; i += 1) {
      const [x, y] = at(step * i + step / 2);
      dots.push(circlePath(x, y, r));
    }
  };
  along(w, (c) => [c, 0]);
  along(w, (c) => [c, h]);
  along(h, (c) => [0, c]);
  along(h, (c) => [w, c]);
  return `<path d="${dots.join(' ')}" fill="${color}"/>`;
}

/** Convenience wrapper used across the app when only the markup is needed. */
export function renderQrSvg(data: string, design: Partial<QrDesign>, options?: RenderOptions): string {
  return renderQr(data, design, options).svg;
}

/**
 * A small sample of one shape setting for the design editor's pickers — about 1 KB,
 * where a full QR code per swatch was ~22 KB and twenty-odd renders on every page load.
 * Body shapes are drawn on a fixed 7×7 pattern that shows how neighbouring modules join;
 * eye shapes on a single finder pattern. Same path builders as the real renderer, so a
 * swatch looks exactly like the result.
 */
const SWATCH_PATTERN = [
  '1101101',
  '1111001',
  '0011011',
  '1010111',
  '1110100',
  '0111101',
  '1101011',
];

export function renderShapeSwatch(
  kind: 'body' | 'eyeFrame' | 'eyeBall',
  shape: string,
  color: string,
  pixels = 44,
): string {
  const fill = sanitizeColor(color, '#334155');
  // Same fill rules as the real code: rings need evenodd, filled shapes need nonzero.
  let ring = '';
  let d: string;
  if (kind === 'body') {
    const sample: QrMatrix = {
      size: 7,
      get: (x, y) => x >= 0 && y >= 0 && x < 7 && y < 7 && SWATCH_PATTERN[y][x] === '1',
      isEye: () => false,
    };
    const paths: string[] = [];
    for (let y = 0; y < 7; y += 1) {
      for (let x = 0; x < 7; x += 1) {
        if (sample.get(x, y)) paths.push(bodyModulePath(sample, x, y, shape as QrDesign['bodyShape']));
      }
    }
    d = paths.join(' ');
  } else if (kind === 'eyeFrame') {
    ring = eyeFramePath(0, 0, shape as QrDesign['eyeFrameShape']);
    d = eyeBallPath(0, 0, DEFAULT_DESIGN.eyeBallShape);
  } else {
    ring = eyeFramePath(0, 0, DEFAULT_DESIGN.eyeFrameShape);
    d = eyeBallPath(0, 0, shape as QrDesign['eyeBallShape']);
  }
  const ringPath = ring ? `<path fill="${fill}" fill-rule="evenodd" d="${ring}"/>` : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${pixels}" height="${pixels}" viewBox="-0.75 -0.75 8.5 8.5" shape-rendering="geometricPrecision" aria-hidden="true">${ringPath}<path fill="${fill}" fill-rule="nonzero" d="${d}"/></svg>`;
}
