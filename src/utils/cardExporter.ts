import { PaletteColor, UploadedImage } from "../types";
import { sampleImagePixels, extractPalette } from "./colorExtractor";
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

interface PositionedImage {
  img: HTMLImageElement;
  x: number;
  y: number;
  w: number;
  h: number;
}

const computeEagleLayout = (
  loadedImages: HTMLImageElement[],
  containerWidth: number,
  gap: number,
  targetRowHeight: number
): { positions: PositionedImage[]; totalHeight: number } => {
  const positions: PositionedImage[] = [];
  let currentRow: HTMLImageElement[] = [];
  let currentRowAspectSum = 0;
  let currentY = 0;

  for (let i = 0; i < loadedImages.length; i++) {
    const img = loadedImages[i];
    const aspect = img.width / img.height;
    currentRow.push(img);
    currentRowAspectSum += aspect;

    // Calculate what the row width would be if we scaled them all to targetRowHeight
    const rowWidthWithTargetHeight = currentRowAspectSum * targetRowHeight + (currentRow.length - 1) * gap;

    // If we exceed containerWidth or it's the last image
    if (rowWidthWithTargetHeight >= containerWidth || i === loadedImages.length - 1) {
      const isLastImage = i === loadedImages.length - 1;
      const shouldStretch = !isLastImage || (rowWidthWithTargetHeight >= containerWidth * 0.8);

      let rowHeight = targetRowHeight;
      if (shouldStretch) {
        rowHeight = (containerWidth - (currentRow.length - 1) * gap) / currentRowAspectSum;
      }

      let currentX = 0;
      for (const rowImg of currentRow) {
        const rAspect = rowImg.width / rowImg.height;
        const w = rowHeight * rAspect;
        const h = rowHeight;
        positions.push({
          img: rowImg,
          x: currentX,
          y: currentY,
          w,
          h
        });
        currentX += w + gap;
      }

      currentY += rowHeight + gap;
      currentRow = [];
      currentRowAspectSum = 0;
    }
  }

  const totalHeight = currentY > 0 ? currentY - gap : 0;
  return { positions, totalHeight };
};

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

export function downloadPaletteCard(
  colors: PaletteColor[],
  images: UploadedImage[],
  activeIndex: number,
  darkMode: boolean = false,
  viewMode: "slice" | "grid" | "dolls" | "pie" = "slice",
  largeReferencePalette: PaletteColor[] = []
): Promise<HTMLCanvasElement | null> {
  if (colors.length === 0) return Promise.resolve(null);

  const K = colors.length;
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  if (!ctx) return Promise.resolve(null);

  return new Promise<HTMLCanvasElement | null>((resolve) => {

  const loadAllImages = async (imgList: UploadedImage[]): Promise<HTMLImageElement[]> => {
    const promises = imgList.map((imgData) => {
      return new Promise<HTMLImageElement>((resolve, reject) => {
        const img = new Image();
        if (!imgData.url.startsWith("data:") && !imgData.url.startsWith("blob:")) {
          img.crossOrigin = "Anonymous";
        }
        img.onload = () => resolve(img);
        img.onerror = () => reject(new Error("Failed"));
        img.src = imgData.url;
      });
    });
    try {
      return await Promise.all(promises);
    } catch (e) {
      // Fallback individually
      const results: HTMLImageElement[] = [];
      for (const imgData of imgList) {
        try {
          const img = await new Promise<HTMLImageElement>((resolve, reject) => {
            const img = new Image();
            if (!imgData.url.startsWith("data:") && !imgData.url.startsWith("blob:")) {
              img.crossOrigin = "Anonymous";
            }
            img.onload = () => resolve(img);
            img.onerror = () => reject(new Error("Failed"));
            img.src = imgData.url;
          });
          results.push(img);
        } catch (err) {
          console.error("Failed to load image in exporter fallback:", imgData.url);
        }
      }
      return results;
    }
  };

  const drawAndDownload = (loadedImages: HTMLImageElement[]) => {
    const hasImages = loadedImages.length > 0;
    const rightW = hasImages ? 380 : 460; // Make it wider and more elegant if no images are present

    // Compact margins to eliminate severe blank spaces ("留白严重")
    const P_left = hasImages ? 64 : 40;
    const P_right = hasImages ? 64 : 40;
    const P_top = 40;
    const P_bottom = 40;
    const Gap = hasImages ? 56 : 0;

    let positions: PositionedImage[] = [];
    let H_collage = 0;
    let W_collage_actual = 0;

    if (hasImages) {
      if (loadedImages.length === 1) {
        // Dynamic content-adaptive dimension matching for single image!
        const img = loadedImages[0];
        const aspect = img.width / img.height;
        
        let h = 500; // Standard premium height for exported cards
        let w = h * aspect;

        // Cap width to look beautiful and not overflow or stretch ridiculously
        if (w < 320) {
          w = 320;
          h = w / aspect;
        } else if (w > 600) {
          w = 600;
          h = w / aspect;
        }

        H_collage = h;
        W_collage_actual = w;
        positions = [{ img, x: 0, y: 0, w, h }];
      } else {
        // Multi-image collage with a generous horizontal gap so dots don't overlap
        const collageW = 540;
        let targetRowHeight = 240;
        if (loadedImages.length >= 5) {
          targetRowHeight = 180;
        }

        const layout = computeEagleLayout(loadedImages, collageW, 72, targetRowHeight);
        positions = layout.positions;
        H_collage = layout.totalHeight;
        W_collage_actual = collageW;
      }
    }

    // Swatch height matches collage height exactly, or a standard 500px if no images exist
    const swatchH_view = hasImages ? H_collage : 500;
    const H_right = swatchH_view;

    // 4. Calculate final canvas overall dimensions adapting precisely
    const width = hasImages ? (P_left + W_collage_actual + Gap + rightW + P_right) : (P_left + rightW + P_right);
    const height = hasImages ? (H_collage + P_top + P_bottom) : (H_right + P_top + P_bottom);

    canvas.width = width;
    canvas.height = height;

    // Background color
    ctx.fillStyle = darkMode ? "#090909" : "#FAF9F5";
    ctx.fillRect(0, 0, width, height);

    // 5. Centered Vertical starts
    const collageYStart = P_top + (height - P_top - P_bottom - H_collage) / 2;
    const rightYStart = P_top + (height - P_top - P_bottom - H_right) / 2;
    const rightX = hasImages ? (P_left + W_collage_actual + Gap) : P_left;

    // Draw Images on left with Eagle logic and their individual surround color dots
    if (hasImages) {
      positions.forEach(pos => {
        const imgX = P_left + pos.x;
        const imgY = collageYStart + pos.y;
        const imgW = pos.w;
        const imgH = pos.h;

        // Render the image
        ctx.drawImage(pos.img, imgX, imgY, imgW, imgH);

        // EXTRA HIGH FIDELITY SURROUND COLOR DOTS FOR EACH IMAGE!
        // Extract 24 colors strictly representing this specific image, fully independent of global palette scale!
        const imgSamples = sampleImagePixels(pos.img, 0, "img");
        const imgPalette = extractPalette(imgSamples, 24);

        if (imgPalette.length > 0) {
          // Sort imgPalette by luminance to form a beautiful gradient spectrum
          const sortedPalette = [...imgPalette].sort((a, b) => {
            const lumaA = 0.299 * a.rgb.r + 0.587 * a.rgb.g + 0.114 * a.rgb.b;
            const lumaB = 0.299 * b.rgb.r + 0.587 * b.rgb.g + 0.114 * b.rgb.b;
            return lumaA - lumaB; // Lightest to darkest
          });

          const dotRadius = 14; // Beautiful larger dot size

          // We will sample 6 colors for the left, and 12 colors for the right
          const leftColors: PaletteColor[] = [];
          const rightColors: PaletteColor[] = [];
          
          // Distribute colors nicely: pick 12 for the right, and 6 for the left.
          // If we have fewer than 18 colors, we'll just loop over the ones we have to reach the desired counts.
          let colorIdx = 0;
          while (rightColors.length < 12) {
            rightColors.push(sortedPalette[colorIdx % sortedPalette.length]);
            colorIdx++;
          }
          while (leftColors.length < 6) {
            leftColors.push(sortedPalette[colorIdx % sortedPalette.length]);
            colorIdx++;
          }

          // Sort them again just in case we looped and broke the luminance gradient
          leftColors.sort((a, b) => {
            const lA = 0.299 * a.rgb.r + 0.587 * a.rgb.g + 0.114 * a.rgb.b;
            const lB = 0.299 * b.rgb.r + 0.587 * b.rgb.g + 0.114 * b.rgb.b;
            return lA - lB;
          });
          rightColors.sort((a, b) => {
            const lA = 0.299 * a.rgb.r + 0.587 * a.rgb.g + 0.114 * a.rgb.b;
            const lB = 0.299 * b.rgb.r + 0.587 * b.rgb.g + 0.114 * b.rgb.b;
            return lA - lB;
          });

          // Render left dots: single vertical column, vertically centered
          if (leftColors.length > 0) {
            const leftXDot = imgX - 28;
            const leftDotSpacing = 38; 
            const totalLeftHeight = (leftColors.length - 1) * leftDotSpacing;
            const leftYStartDot = imgY + (imgH - totalLeftHeight) / 2;

            leftColors.forEach((col, idx) => {
              const dotY = leftYStartDot + idx * leftDotSpacing;
              ctx.beginPath();
              ctx.arc(leftXDot, dotY, dotRadius, 0, 2 * Math.PI);
              ctx.fillStyle = col.hex;
              ctx.shadowColor = "rgba(0, 0, 0, 0.15)";
              ctx.shadowBlur = 8;
              ctx.shadowOffsetY = 3;
              ctx.fill();
              ctx.shadowColor = "transparent";
              ctx.shadowBlur = 0;
              ctx.shadowOffsetY = 0;

              const lumaDot = 0.299 * col.rgb.r + 0.587 * col.rgb.g + 0.114 * col.rgb.b;
              if (lumaDot > 225) {
                ctx.strokeStyle = darkMode ? "rgba(255, 255, 255, 0.15)" : "rgba(0, 0, 0, 0.08)";
                ctx.lineWidth = 1;
                ctx.stroke();
              }
            });
          }

          // Render right dots: completely distributed from top edge to bottom edge
          if (rightColors.length > 0) {
            const rightXDot = imgX + imgW + 28;
            const rightYStartDot = imgY + dotRadius;
            const rightYEndDot = imgY + imgH - dotRadius;
            const rightDotSpacing = (rightYEndDot - rightYStartDot) / Math.max(1, rightColors.length - 1);

            rightColors.forEach((col, idx) => {
              const dotY = rightYStartDot + idx * rightDotSpacing;
              ctx.beginPath();
              ctx.arc(rightXDot, dotY, dotRadius, 0, 2 * Math.PI);
              ctx.fillStyle = col.hex;
              ctx.shadowColor = "rgba(0, 0, 0, 0.15)";
              ctx.shadowBlur = 8;
              ctx.shadowOffsetY = 3;
              ctx.fill();
              ctx.shadowColor = "transparent";
              ctx.shadowBlur = 0;
              ctx.shadowOffsetY = 0;

              const lumaDot = 0.299 * col.rgb.r + 0.587 * col.rgb.g + 0.114 * col.rgb.b;
              if (lumaDot > 225) {
                ctx.strokeStyle = darkMode ? "rgba(255, 255, 255, 0.15)" : "rgba(0, 0, 0, 0.08)";
                ctx.lineWidth = 1;
                ctx.stroke();
              }
            });
          }
        }
      });
    }

    // 6. Render right panel content (now perfectly unified and textless!)
    const swatchY = rightYStart;

    // 7. Render Swatch Section (Height: swatchH_view)
    if (viewMode === "slice") {
      // Draw horizontal color bands (横条) as requested by the user, looks much cleaner!
      const stripeH = swatchH_view / K;
      for (let i = 0; i < K; i++) {
        const col = colors[i];
        ctx.fillStyle = col.hex;
        ctx.fillRect(rightX, swatchY + i * stripeH, rightW, stripeH + 0.5);
      }
      // No outlines or border stroke lines inside or around the swatches as requested!

    } else if (viewMode === "grid") {
      // Gapless grid with no dark borders, matching the live app UI perfectly!
      // To make the grid of K colors (especially 12 colors) extremely grand and elegant ("大气"),
      // we don't stretch the cells into awkward tall shapes. Instead, we use a premium 1.25 aspect ratio
      // for the color cells, and center the entire grid block vertically.
      const { cols, rows } = getGridDimensions(K);
      const blockW = rightW / cols;
      let blockH = blockW / 1.25; // 1.25 ratio: beautiful landscape blocks
      
      // If the total height exceeds swatchH_view, scale down the cell height to fit
      if (rows * blockH > swatchH_view) {
        blockH = swatchH_view / rows;
      }
      
      const gridH = rows * blockH;
      const yOffset = (swatchH_view - gridH) / 2; // Perfectly centered vertically!
      const startGridY = swatchY + yOffset;

      for (let i = 0; i < K; i++) {
        const col = colors[i];
        const rIdx = Math.floor(i / cols);
        const cIdx = i % cols;
        const bx = rightX + cIdx * blockW;
        const by = startGridY + rIdx * blockH;

        ctx.fillStyle = col.hex;
        ctx.fillRect(bx, by, blockW + 0.5, blockH + 0.5);
      }
      // No outlines or border stroke lines inside or around the swatches as requested!

    } else if (viewMode === "dolls") {
      const { rows, cols } = getDollsDimensions(K, rightW, swatchH_view);
      const totalDollWidth = cols * 12;
      const totalDollHeight = rows * 16 + (rows - 1) * 4;

      const scale = Math.min((rightW - 16) / totalDollWidth, (swatchH_view - 16) / totalDollHeight);
      const startX = rightX + (rightW - totalDollWidth * scale) / 2;
      const startY = swatchY + (swatchH_view - totalDollHeight * scale) / 2;

      for (let i = 0; i < K; i++) {
        const color = colors[i];
        const rIdx = Math.floor(i / cols);
        const cIdx = i % cols;
        const isBoy = cIdx % 2 === 0;
        const isUpsideDown = rIdx % 2 === 1;
        const matrix = isBoy ? BOY_MATRIX : GIRL_MATRIX;

        const dollX = startX + cIdx * 12 * scale;
        const dollY = startY + rIdx * (16 + 4) * scale;

        ctx.fillStyle = color.hex;
        for (let y = 0; y < 16; y++) {
          const renderY = isUpsideDown ? (15 - y) : y;
          for (let x = 0; x < 12; x++) {
            if (matrix[y][x] === 1) {
              const px = Math.round(dollX + x * scale);
              const py = Math.round(dollY + renderY * scale);
              const pw = Math.ceil((x + 1) * scale) - Math.floor(x * scale);
              const ph = Math.ceil((y + 1) * scale) - Math.floor(y * scale);
              ctx.fillRect(px, py, pw, ph);
            }
          }
        }
      }

    } else if (viewMode === "pie") {
      const sectors = computeRayPartition(colors, rightW, swatchH_view, 0.5, 0.5);

      for (const sector of sectors) {
        if (!sector.points || sector.points.length === 0) continue;
        ctx.beginPath();
        sector.points.forEach((pt, pIdx) => {
          const px = rightX + pt[0];
          const py = swatchY + pt[1];
          if (pIdx === 0) {
            ctx.moveTo(px, py);
          } else {
            ctx.lineTo(px, py);
          }
        });
        ctx.closePath();

        ctx.fillStyle = sector.color.hex;
        ctx.fill();

        // Elegant hairline ray partition divider
        ctx.strokeStyle = darkMode ? "rgba(255,255,255,0.08)" : "rgba(0,0,0,0.06)";
        ctx.lineWidth = 1;
        ctx.stroke();
      }
    }

    // 10. Trigger PNG file Download
    const dateStr = new Date().toISOString().slice(0, 10);
    try {
      const url = canvas.toDataURL("image/png");
      const link = document.createElement("a");
      link.download = `palette_${dateStr}.png`;
      link.href = url;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      resolve(canvas);
    } catch (err) {
      console.error("Failed to export card image due to security restrictions:", err);
      resolve(canvas);
    }
  };

  loadAllImages(images).then(loadedImages => {
    drawAndDownload(loadedImages);
  }).catch(err => {
    console.error("Failed to preload images for palette card export. Exporting without image:", err);
    drawAndDownload([]);
  });
  });
}
