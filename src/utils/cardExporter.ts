import { downloadPng } from "./downloadPng";
import { PaletteColor, UploadedImage } from "../types";
import { loadImage } from "./colorExtractor";
import { computeRayPartition } from "./rayPartition";

// Hand-holding embroidery dolls pixel matrices (12x16 grid)
const BOY_MATRIX = [
  [0,0,0,0,1,1,1,1,0,0,0,0],
  [0,0,0,1,1,1,1,1,1,0,0,0],
  [0,0,0,0,1,1,1,1,0,0,0,0],
  [0,0,0,0,0,1,1,0,0,0,0,0],
  [0,0,0,1,1,1,1,1,1,0,0,0],
  [0,0,1,1,1,1,1,1,1,1,0,0],
  [1,1,1,0,1,1,1,1,0,1,1,1], // Hand connector
  [1,0,0,0,1,1,1,1,0,0,0,1], // Hand connector
  [0,0,0,0,1,1,1,1,0,0,0,0],
  [0,0,0,0,1,1,1,1,0,0,0,0],
  [0,0,0,1,1,0,0,1,1,0,0,0],
  [0,0,1,1,0,0,0,0,1,1,0,0],
  [0,0,1,1,0,0,0,0,1,1,0,0],
  [0,1,1,0,0,0,0,0,0,1,1,0],
  [0,1,1,0,0,0,0,0,0,1,1,0],
  [1,1,1,0,0,0,0,0,0,1,1,1]
];

const GIRL_MATRIX = [
  [0,0,0,0,0,1,1,0,0,0,0,0],
  [0,0,0,0,1,1,1,1,0,0,0,0],
  [0,0,0,0,0,1,1,0,0,0,0,0],
  [0,0,0,1,1,1,1,1,1,0,0,0],
  [0,0,1,1,1,1,1,1,1,1,0,0],
  [0,1,1,1,1,1,1,1,1,1,1,0],
  [1,1,1,0,1,1,1,1,0,1,1,1], // Hand connector
  [1,0,0,0,1,1,1,1,0,0,0,1], // Hand connector
  [0,0,0,1,1,1,1,1,1,0,0,0],
  [0,0,1,1,1,1,1,1,1,1,0,0],
  [0,0,1,1,1,1,1,1,1,1,0],
  [0,1,1,1,0,0,0,0,1,1,1,0],
  [0,1,1,1,1,1,1,1,1,1,1,0],
  [0,0,0,1,1,0,0,1,1,0,0,0],
  [0,0,0,1,1,0,0,1,1,0,0,0],
  [0,0,1,1,1,0,0,1,1,1,0,0]
];

export function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  if (w < 2 * r) r = w / 2;
  if (h < 2 * r) r = h / 2;
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export const getGridDimensions = (total: number) => {
  const targetRatio = 1.4; // Ideal columns/rows ratio
  const exactFactors: {cols: number, rows: number}[] = [];
  
  for (let c = 1; c <= total; c++) {
    if (total % c === 0) {
      exactFactors.push({ cols: c, rows: total / c });
    }
  }

  if (exactFactors.length > 0) {
    let bestFactor = exactFactors[0];
    let minDiff = Infinity;
    for (const f of exactFactors) {
      const ratio = f.cols / f.rows;
      const diff = Math.abs(ratio - targetRatio);
      if (diff < minDiff) {
        minDiff = diff;
        bestFactor = f;
      }
    }
    const bestRatio = bestFactor.cols / bestFactor.rows;
    if (bestRatio >= 0.35 && bestRatio <= 2.8) {
      return { cols: bestFactor.cols, rows: bestFactor.rows };
    }
  }

  // Otherwise, find the best layout that covers total items
  let bestCols = 1;
  let bestRows = total;
  let minDiff = Infinity;
  for (let c = 1; c <= total; c++) {
    const r = Math.ceil(total / c);
    const ratio = c / r;
    const diff = Math.abs(ratio - targetRatio);
    if (diff < minDiff) {
      minDiff = diff;
      bestCols = c;
      bestRows = r;
    }
  }
  return { cols: bestCols, rows: bestRows };
};

export function getDollsDimensions(
  K: number,
  targetWidth: number = 300,
  targetHeight: number = 240
): { rows: number; cols: number } {
  if (K <= 0) return { rows: 1, cols: 1 };

  let bestCols = 1;
  let bestRows = K;
  let maxScale = 0;

  for (let c = 1; c <= K; c++) {
    const r = Math.ceil(K / c);
    
    // Constraints to prevent extreme ratios (e.g. 1 column of 40 dolls, or 40 columns of 1 doll, which looks bad)
    const ratio = c / r;
    if (K >= 4) {
      if (ratio < 0.25 || ratio > 4.0) continue;
    }

    // We prefer exact factorization where c * r == K
    const isExact = (c * r === K);
    const w_total = c * 12;
    const h_total = r * 20 - 4;
    const scaleX = targetWidth / w_total;
    const scaleY = targetHeight / h_total;
    let scale = Math.min(scaleX, scaleY);

    // Give a slight preference (15% bonus) to exact factorizations to ensure clean grids
    if (isExact) {
      scale *= 1.15;
    }

    if (scale > maxScale) {
      maxScale = scale;
      bestCols = c;
      bestRows = r;
    }
  }

  return { cols: bestCols, rows: bestRows };
}

// Optimized mobile dolls layout rule: maximizes doll size & fit without empty space or distortion
export function getMobileDollsDimensions(
  K: number,
  isMobilePortrait: boolean,
  targetWidth: number = 360,
  targetHeight: number = 200
): { rows: number; cols: number } {
  if (K <= 0) return { rows: 1, cols: 1 };

  if (isMobilePortrait) {
    // High-precision symmetry presets for standard scales:
    if (K <= 6) return { cols: K, rows: 1 };
    if (K === 8) return { cols: 4, rows: 2 };
    if (K === 10) return { cols: 5, rows: 2 };
    if (K === 12) return { cols: 6, rows: 2 };
    if (K === 16) return { cols: 8, rows: 2 };
    if (K === 20) return { cols: 10, rows: 2 };
    if (K === 24) return { cols: 8, rows: 3 };
    if (K === 32) return { cols: 8, rows: 4 };
    if (K === 40) return { cols: 10, rows: 4 };
    if (K === 48) return { cols: 12, rows: 4 };
    if (K === 64) return { cols: 16, rows: 4 };
    if (K === 80) return { cols: 16, rows: 5 };
    if (K === 96) return { cols: 16, rows: 6 };
    if (K === 128) return { cols: 16, rows: 8 };
    if (K === 160) return { cols: 20, rows: 8 };
    if (K === 200) return { cols: 20, rows: 10 };

    // General dynamic search for any arbitrary K:
    const containerRatio = targetHeight > 0 ? targetWidth / targetHeight : 2.0;
    let bestCols = Math.min(K, 8);
    let bestRows = Math.ceil(K / bestCols);
    let bestScore = -Infinity;

    const minC = Math.min(K, 4);
    const maxC = Math.min(K, 24);

    for (let c = minC; c <= maxC; c++) {
      const r = Math.ceil(K / c);
      const w_total = c * 12 + 4;
      const h_total = r * 16 + (r - 1) * 2.5 + 4;
      const dollRatio = w_total / h_total;

      const scaleX = targetWidth / w_total;
      const scaleY = targetHeight / h_total;
      const fitScale = Math.min(scaleX, scaleY);

      // Exact factorization bonus
      const exactBonus = (c * r === K) ? 1.25 : 1.0;
      // Ratio match penalty
      const ratioMismatch = Math.abs(Math.log(dollRatio / containerRatio));
      // Moderate row penalty (prefer 2-6 rows)
      let rowFactor = 1.0;
      if (r === 1 && K > 6) rowFactor = 0.5;
      if (r > 8) rowFactor = 0.85;

      const score = fitScale * exactBonus * rowFactor / (1 + ratioMismatch * 0.4);

      if (score > bestScore) {
        bestScore = score;
        bestCols = c;
        bestRows = r;
      }
    }
    return { cols: bestCols, rows: bestRows };
  }

  return getDollsDimensions(K, targetWidth, targetHeight);
}

export function getAdaptiveSwatchHeight(mode: string, K: number, rightW: number): number {
  if (mode === "slice") {
    return 150;
  }
  if (mode === "grid") {
    const { cols, rows } = getGridDimensions(K);
    const gapSize = 6;
    const blockW = (rightW - (cols - 1) * gapSize) / cols;
    const idealBlockH = Math.min(80, Math.max(36, blockW * 0.75));
    const neededH = rows * idealBlockH + (rows - 1) * gapSize + 16;
    return Math.min(220, Math.max(120, neededH));
  }
  if (mode === "dolls") {
    const { rows, cols } = getDollsDimensions(K);
    const totalDollWidth = cols * 12;
    const totalDollHeight = rows * 16 + (rows - 1) * 4;
    const scale = Math.min((rightW - 24) / totalDollWidth, 10); // Max scale 10
    const neededH = totalDollHeight * scale + 24;
    return Math.min(240, Math.max(140, neededH));
  }
  if (mode === "pie") {
    return 180;
  }
  return 160;
}

type ViewMode = "slice" | "grid" | "dolls" | "pie";

interface CardOptions {
  copyToClipboard?: boolean;
  rayFocalRatio?: { x: number; y: number };
  abstractSvg?: string;
  pinnedColor?: string;
  mobilePortrait?: boolean;
  viewport?: { width: number; height: number };
}

const viewNames: Record<ViewMode, string> = {
  slice: "条带", grid: "网格", dolls: "绣偶", pie: "射线"
};

// The live grid chooses the column count closest to a 1.15 cell aspect ratio.
export function getViewGridDimensions(total: number, width: number, height: number) {
  let cols = 1;
  let bestDifference = Infinity;
  for (let count = 1; count <= total; count++) {
    const rows = Math.ceil(total / count);
    const difference = Math.abs(width / count / (height / rows) - 1.15);
    if (difference < bestDifference) {
      cols = count;
      bestDifference = difference;
    }
  }
  return { cols, rows: Math.ceil(total / cols) };
}

function drawSwatches(ctx: CanvasRenderingContext2D, colors: PaletteColor[], mode: ViewMode,
  width: number, height: number, options: CardOptions) {
  const size = options.viewport;
  const viewport = size && size.width > 0 && size.height > 0 ? size : { width, height };
  if (mode === "pie") {
    const focus = options.rayFocalRatio ?? { x: 0.5, y: 0.5 };
    const sectors = computeRayPartition(colors, viewport.width, viewport.height, focus.x, focus.y);
    const scaleX = width / viewport.width, scaleY = height / viewport.height;
    for (const sector of sectors) {
      ctx.beginPath();
      for (const [i, [x, y]] of sector.points.entries()) {
        if (i === 0) ctx.moveTo(x * scaleX, y * scaleY);
        else ctx.lineTo(x * scaleX, y * scaleY);
      }
      ctx.closePath();
      ctx.fillStyle = sector.color.hex;
      ctx.fill();
    }
    ctx.font = "bold 11px monospace";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    for (const sector of sectors) {
      if (sector.proportion <= 0.045) continue;
      const rgb = Number.parseInt(sector.color.hex.slice(1), 16);
      const light = (rgb >> 16) * 0.299 + ((rgb >> 8) & 255) * 0.587 + (rgb & 255) * 0.114 > 140;
      ctx.fillStyle = light ? "#181818" : "#ffffff";
      ctx.fillText(sector.color.hex, sector.midPoint[0] * scaleX, sector.midPoint[1] * scaleY);
    }
    return;
  }
  if (mode === "dolls") {
    const { rows, cols } = getMobileDollsDimensions(colors.length, !!options.mobilePortrait, viewport.width, viewport.height);
    const rowGap = options.mobilePortrait ? 2.5 : 3.5;
    const tileWidth = cols * 12, tileHeight = rows * (16 + rowGap) - rowGap;
    const scale = Math.min(width / (tileWidth + 4), height / (tileHeight + 4));
    ctx.translate((width - tileWidth * scale) / 2, (height - tileHeight * scale) / 2);
    ctx.scale(scale, scale);
    colors.forEach((color, i) => {
      const col = i % cols, row = Math.floor(i / cols);
      const matrix = col % 2 ? GIRL_MATRIX : BOY_MATRIX;
      ctx.fillStyle = color.hex;
      matrix.forEach((pixels, y) => pixels.forEach((pixel, x) => {
        if (pixel) ctx.fillRect(col * 12 + x, row * (16 + rowGap) + (row % 2 ? 15 - y : y), 1.05, 1.05);
      }));
    });
    return;
  }
  const { cols, rows } = mode === "grid"
    ? getViewGridDimensions(colors.length, viewport.width, viewport.height)
    : { cols: 1, rows: colors.length };
  colors.forEach((color, i) => {
    const col = i % cols, row = Math.floor(i / cols);
    const x = Math.round(col * width / cols), y = Math.round(row * height / rows);
    ctx.fillStyle = color.hex;
    ctx.fillRect(x, y, Math.round((col + 1) * width / cols) - x, Math.round((row + 1) * height / rows) - y);
  });
}

async function loadAbstract(svg: string, source: UploadedImage) {
  const root = new DOMParser().parseFromString(svg, "image/svg+xml").documentElement;
  if (root.localName !== "svg") throw new Error("抽象图尚未就绪，请再试一次。");
  root.setAttribute("width", String(source.width));
  root.setAttribute("height", String(source.height));
  const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(root)], { type: "image/svg+xml" }));
  try {
    return await loadImage(url);
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function downloadPaletteCard(
  colors: PaletteColor[], images: UploadedImage[], activeIndex: number, darkMode = false,
  viewMode: ViewMode = "slice", largeReferencePalette: PaletteColor[] = [], options: CardOptions = {}
): Promise<HTMLCanvasElement | null> {
  if (!colors.length) return null;
  const active = images[activeIndex] ?? images[0];
  const others = images.filter(image => image !== active && !image.id.startsWith("sample-"));
  const main = active && await (options.abstractSvg ? loadAbstract(options.abstractSvg, active) : loadImage(active.url));

  const margin = 36, gap = 28;
  const sourceWidth = main ? Math.max(130, Math.min(780, Math.round(680 * main.width / main.height))) : 0;
  const sourceHeight = main ? Math.max(160, Math.min(800, Math.round(sourceWidth * main.height / main.width))) : 480;
  const panelWidth = 460;
  const width = margin * 2 + (main ? sourceWidth + gap : 0) + panelWidth;
  const availableWidth = width - margin * 2;
  // Keep contact sheets for large batches within mobile canvas limits.
  const thumbSize = Math.min(96, Math.floor(Math.sqrt(availableWidth * 1000 / Math.max(1, others.length))));
  const columns = Math.max(1, Math.floor(availableWidth / (thumbSize + 4)));
  const contactHeight = Math.ceil(others.length / columns) * (thumbSize + 4);
  const height = margin * 2 + sourceHeight + (others.length ? contactHeight + gap : 0) + (options.pinnedColor ? 42 : 0);
  const canvas = document.createElement("canvas");
  const resolution = Math.min(2, 4096 / Math.max(width, height));
  canvas.width = Math.round(width * resolution);
  canvas.height = Math.round(height * resolution);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("此浏览器无法建立色卡画布。");
  ctx.scale(resolution, resolution);
  ctx.fillStyle = darkMode ? "#090909" : "#FAF9F5";
  ctx.fillRect(0, 0, width, height);

  if (main) {
    const ratio = Math.min(sourceWidth / main.width, sourceHeight / main.height);
    const w = main.width * ratio, h = main.height * ratio;
    ctx.drawImage(main, margin + (sourceWidth - w) / 2, margin + (sourceHeight - h) / 2, w, h);
    // Use the same reference colors as the preview, with dots spaced for short images.
    const dotCount = Math.min(12, largeReferencePalette.length, Math.floor(h / 22));
    for (let i = 0; i < dotCount; i++) {
      const index = Math.round(i * (largeReferencePalette.length - 1) / Math.max(1, dotCount - 1));
      ctx.fillStyle = largeReferencePalette[index].hex;
      ctx.beginPath();
      ctx.arc(margin + sourceWidth + gap / 2, margin + (sourceHeight - h) / 2 + (i + 0.5) * h / dotCount, 6, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.save();
  ctx.translate(main ? margin + sourceWidth + gap : margin, margin);
  drawSwatches(ctx, colors, viewMode, panelWidth, sourceHeight, options);
  ctx.restore();

  for (let i = 0; i < others.length; i++) {
    const img = await loadImage(others[i].url);
    const ratio = Math.min(thumbSize / img.width, thumbSize / img.height);
    const w = img.width * ratio, h = img.height * ratio;
    const x = margin + (i % columns) * (thumbSize + 4);
    const y = margin + sourceHeight + gap + Math.floor(i / columns) * (thumbSize + 4);
    ctx.drawImage(img, x + (thumbSize - w) / 2, y + (thumbSize - h) / 2, w, h);
  }

  if (options.pinnedColor) {
    const y = height - margin - 16;
    ctx.fillStyle = options.pinnedColor;
    ctx.fillRect(margin, y, 20, 20);
    ctx.fillStyle = darkMode ? "#ffffff" : "#222222";
    ctx.font = "16px monospace";
    ctx.textBaseline = "middle";
    ctx.fillText(options.pinnedColor.toUpperCase(), margin + 30, y + 10);
  }

  const base = (active?.name ?? "拾色者").replace(/\.[a-z0-9]{1,5}$/i, "").replace(/[\\/:*?"<>|\u0000-\u001f]/g, "_").slice(0, 75);
  const filename = `${base}-${options.abstractSvg ? "抽象-" : ""}${viewNames[viewMode]}-${colors.length}色.png`;
  await downloadPng(canvas, filename, options.copyToClipboard);
  return canvas;
}
