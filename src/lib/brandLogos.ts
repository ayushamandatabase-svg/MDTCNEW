/**
 * Crisp, print-sharp brand logo PNG data URL generator using Canvas.
 * Works 100% offline, embeds cleanly into jsPDF without CORS or font issues,
 * and ensures exact brand spelling across both preview and A4 PDF output.
 */

export interface DealerBrandLogos {
  jaquar: string;
  orientTiles: string;
  varmora: string;
  hindware: string;
}

let cachedLogos: DealerBrandLogos | null = null;

function createCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, w, h);
  return [canvas, ctx];
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function buildJaquarLogo(): string {
  const pair = createCanvas(600, 180);
  if (!pair) return '';
  const [canvas, ctx] = pair;

  // Stylized geometric arc/swoosh emblem above-right in deep navy & gold/crimson accent
  ctx.strokeStyle = '#B89352';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(64, 122);
  ctx.lineTo(536, 122);
  ctx.stroke();

  // Small crimson accent diamond
  ctx.fillStyle = '#B91C1C';
  ctx.beginPath();
  ctx.moveTo(300, 111);
  ctx.lineTo(311, 122);
  ctx.lineTo(300, 133);
  ctx.lineTo(289, 122);
  ctx.closePath();
  ctx.fill();

  // Main Wordmark: Jaquar
  ctx.fillStyle = '#0F1B2D';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.font = 'bold 92px Georgia, "Times New Roman", serif';
  ctx.fillText('Jaquar', 300, 98);

  // Subtitle
  ctx.fillStyle = '#526071';
  ctx.font = '600 18px "Helvetica Neue", Arial, sans-serif';
  ctx.fillText('COMPLETE BATHROOM SOLUTIONS', 300, 158);

  return canvas.toDataURL('image/png');
}

function buildOrientTilesLogo(): string {
  const pair = createCanvas(600, 180);
  if (!pair) return '';
  const [canvas, ctx] = pair;

  // 2x2 architectural tile emblem on left
  const ex = 48;
  const ey = 46;
  const s = 38;
  const g = 8;

  ctx.fillStyle = '#D9531E';
  drawRoundedRect(ctx, ex, ey, s, s, 6);
  ctx.fill();

  ctx.fillStyle = '#0E4C92';
  drawRoundedRect(ctx, ex + s + g, ey, s, s, 6);
  ctx.fill();

  ctx.fillStyle = '#0E4C92';
  drawRoundedRect(ctx, ex, ey + s + g, s, s, 6);
  ctx.fill();

  ctx.fillStyle = '#F2994A';
  drawRoundedRect(ctx, ex + s + g, ey + s + g, s, s, 6);
  ctx.fill();

  // Wordmark: ORIENT TILES
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#0F1B2D';
  ctx.font = '800 56px "Helvetica Neue", Arial, sans-serif';
  ctx.fillText('ORIENT', 156, 88);

  ctx.fillStyle = '#D9531E';
  ctx.font = '700 44px "Helvetica Neue", Arial, sans-serif';
  ctx.fillText('TILES', 392, 88);

  // Underline + subline
  ctx.fillStyle = '#0E4C92';
  ctx.fillRect(156, 102, 376, 4);

  ctx.fillStyle = '#526071';
  ctx.font = '600 18px "Helvetica Neue", Arial, sans-serif';
  ctx.fillText('FLOOR  ·  WALL  ·  VITRIFIED', 156, 134);

  return canvas.toDataURL('image/png');
}

function buildVarmoraLogo(): string {
  const pair = createCanvas(600, 180);
  if (!pair) return '';
  const [canvas, ctx] = pair;

  // Minimalist geometric V chevron emblem
  ctx.fillStyle = '#991B1B';
  ctx.beginPath();
  ctx.moveTo(46, 48);
  ctx.lineTo(74, 48);
  ctx.lineTo(98, 108);
  ctx.lineTo(122, 48);
  ctx.lineTo(150, 48);
  ctx.lineTo(110, 136);
  ctx.lineTo(86, 136);
  ctx.closePath();
  ctx.fill();

  // Gold diagonal slash
  ctx.fillStyle = '#B89352';
  ctx.beginPath();
  ctx.moveTo(86, 48);
  ctx.lineTo(110, 48);
  ctx.lineTo(98, 78);
  ctx.closePath();
  ctx.fill();

  // Wordmark: VARMORA
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#1F2937';
  ctx.font = '800 58px "Helvetica Neue", Arial, sans-serif';
  ctx.fillText('VARMORA', 174, 92);

  // Accent bar + subtitle
  ctx.fillStyle = '#991B1B';
  ctx.fillRect(174, 106, 356, 4);

  ctx.fillStyle = '#526071';
  ctx.font = '600 18px "Helvetica Neue", Arial, sans-serif';
  ctx.fillText('TILES & GRANITO  ·  DESIGN STUDIO', 174, 136);

  return canvas.toDataURL('image/png');
}

function buildHindwareLogo(): string {
  const pair = createCanvas(600, 180);
  if (!pair) return '';
  const [canvas, ctx] = pair;

  // Clean royal blue circle/droplet emblem on left
  ctx.fillStyle = '#0B5394';
  drawRoundedRect(ctx, 48, 46, 86, 86, 43);
  ctx.fill();

  // Subtle white stylized "H" arch inside emblem
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(72, 66, 12, 46);
  ctx.fillRect(98, 66, 12, 46);
  ctx.fillRect(72, 84, 38, 10);

  // Wordmark: hindware
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#0B5394';
  ctx.font = '700 66px Georgia, "Times New Roman", serif';
  ctx.fillText('hindware', 156, 98);

  // Teal accent bar + subtitle
  ctx.fillStyle = '#0E7490';
  ctx.fillRect(156, 111, 372, 4);

  ctx.fillStyle = '#526071';
  ctx.font = '600 18px "Helvetica Neue", Arial, sans-serif';
  ctx.fillText('SANITARYWARE & BATH FITTINGS', 156, 140);

  return canvas.toDataURL('image/png');
}

export function getDealerBrandLogos(): DealerBrandLogos {
  if (cachedLogos) return cachedLogos;
  const logos: DealerBrandLogos = {
    jaquar: buildJaquarLogo(),
    orientTiles: buildOrientTilesLogo(),
    varmora: buildVarmoraLogo(),
    hindware: buildHindwareLogo(),
  };
  if (logos.jaquar) {
    cachedLogos = logos;
  }
  return logos;
}

export function getDefaultJaquarLogo(): string {
  return getDealerBrandLogos().jaquar;
}
