import { RGB, PaletteColor } from "../types";

interface PixelSample {
  r: number;
  g: number;
  b: number;
  x: number; // percentage 0-100
  y: number; // percentage 0-100
  imageIndex: number;
  imageName: string;
}

// Loads an HTML image element from a URL
export function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    if (!url.startsWith("data:") && !url.startsWith("blob:")) {
      img.crossOrigin = "Anonymous";
    }
    img.src = url;
    img.onload = () => resolve(img);
    img.onerror = (err) => reject(err);
  });
}

// Samples pixels from an image element
export function sampleImagePixels(
  img: HTMLImageElement,
  imageIndex: number,
  imageName: string,
  maxSamples = 3000
): PixelSample[] {
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  if (!ctx) return [];

  // Downscale image to a reasonable size for sampling
  const targetWidth = 200;
  const targetHeight = Math.round((img.height / img.width) * targetWidth);
  canvas.width = targetWidth;
  canvas.height = targetHeight;

  ctx.drawImage(img, 0, 0, targetWidth, targetHeight);

  let imageData;
  try {
    imageData = ctx.getImageData(0, 0, targetWidth, targetHeight);
  } catch (e) {
    console.error("Canvas security error, trying alternative loading", e);
    return [];
  }

  const data = imageData.data;
  const samples: PixelSample[] = [];

  // 1. Grid-based sampling for uniform coverage
  const step = Math.max(1, Math.floor((targetWidth * targetHeight) / maxSamples));

  for (let i = 0; i < data.length; i += 4 * step) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const a = data[i + 3];

    // Ignore transparent or near-transparent pixels
    if (a < 128) continue;

    const pixelIdx = i / 4;
    const px = pixelIdx % targetWidth;
    const py = Math.floor(pixelIdx / targetWidth);

    const x = (px / (targetWidth - 1)) * 100;
    const y = (py / (targetHeight - 1)) * 100;

    samples.push({
      r,
      g,
      b,
      x: parseFloat(x.toFixed(2)),
      y: parseFloat(y.toFixed(2)),
      imageIndex,
      imageName,
    });
  }

  // 2. High-contrast dark outline pixel injection to guarantee line color capture
  const edgeSamples: PixelSample[] = [];
  for (let py = 1; py < targetHeight - 1; py += 2) {
    for (let px = 1; px < targetWidth - 1; px += 2) {
      const i = (py * targetWidth + px) * 4;
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      const a = data[i + 3];

      if (a < 128) continue;

      const luma = 0.299 * r + 0.587 * g + 0.114 * b;
      if (luma > 110) continue; // must be relatively dark to be an outline candidate

      // Compute simple edge contrast
      let contrast = 0;
      let count = 0;
      const neighbors = [
        [px + 1, py],
        [px - 1, py],
        [px, py + 1],
        [px, py - 1]
      ];
      for (const [nx, ny] of neighbors) {
        const nIdx = (ny * targetWidth + nx) * 4;
        const nr = data[nIdx];
        const ng = data[nIdx + 1];
        const nb = data[nIdx + 2];
        contrast += Math.abs(r - nr) + Math.abs(g - ng) + Math.abs(b - nb);
        count++;
      }
      const edgeContrast = count > 0 ? contrast / count : 0;

      // High edge contrast indicates boundary line/detail
      if (edgeContrast > 28) {
        const x = (px / (targetWidth - 1)) * 100;
        const y = (py / (targetHeight - 1)) * 100;
        edgeSamples.push({
          r,
          g,
          b,
          x: parseFloat(x.toFixed(2)),
          y: parseFloat(y.toFixed(2)),
          imageIndex,
          imageName,
        });
      }
    }
  }

  // Inject up to 200 edge samples to give the line-drawing color solid clustering weight
  const injectedCount = Math.min(200, edgeSamples.length);
  for (let idx = 0; idx < injectedCount; idx++) {
    const rIdx = Math.floor((idx * 7919) % edgeSamples.length);
    samples.push(edgeSamples[rIdx]);
  }

  return samples;
}

// Weighted Euclidean color distance (approximates human visual perception)
function colorDistance(c1: { r: number; g: number; b: number }, c2: { r: number; g: number; b: number }): number {
  const rMean = (c1.r + c2.r) / 2;
  const rDiff = c1.r - c2.r;
  const gDiff = c1.g - c2.g;
  const bDiff = c1.b - c2.b;
  // Perceptually weighted approximation formula
  const weightR = 2 + rMean / 256;
  const weightG = 4;
  const weightB = 2 + (255 - rMean) / 256;
  return Math.sqrt(weightR * rDiff * rDiff + weightG * gDiff * gDiff + weightB * bDiff * bDiff);
}

// Convert RGB to Hex string
export function rgbToHex({ r, g, b }: RGB): string {
  const toHex = (c: number) => {
    const hex = Math.round(c).toString(16);
    return hex.length === 1 ? "0" + hex : hex;
  };
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`.toUpperCase();
}

// Convert Hex string to RGB
export function hexToRgb(hex: string): RGB {
  const shorthandRegex = /^#?([a-f\d])([a-f\d])([a-f\d])$/i;
  const fullHex = hex.replace(shorthandRegex, (_, r, g, b) => r + r + g + g + b + b);
  const result = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(fullHex);
  return result
    ? {
        r: parseInt(result[1], 16),
        g: parseInt(result[2], 16),
        b: parseInt(result[3], 16),
      }
    : { r: 0, g: 0, b: 0 };
}

// RGB to HSL for sorting
function rgbToHsl({ r, g, b }: RGB): { h: number; s: number; l: number } {
  const rNorm = r / 255;
  const gNorm = g / 255;
  const bNorm = b / 255;
  const max = Math.max(rNorm, gNorm, bNorm);
  const min = Math.min(rNorm, gNorm, bNorm);
  let h = 0;
  let s = 0;
  const l = (max + min) / 2;

  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case rNorm:
        h = (gNorm - bNorm) / d + (gNorm < bNorm ? 6 : 0);
        break;
      case gNorm:
        h = (bNorm - rNorm) / d + 2;
        break;
      case bNorm:
        h = (rNorm - gNorm) / d + 4;
        break;
    }
    h /= 6;
  }

  return { h: h * 360, s, l };
}

// Convert HSL back to RGB
export function hslToRgb({ h, s, l }: { h: number; s: number; l: number }): RGB {
  h = Math.max(0, Math.min(360, h));
  s = Math.max(0, Math.min(1, s));
  l = Math.max(0, Math.min(1, l));

  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  let rNorm = 0, gNorm = 0, bNorm = 0;

  if (0 <= h && h < 60) {
    rNorm = c; gNorm = x; bNorm = 0;
  } else if (60 <= h && h < 120) {
    rNorm = x; gNorm = c; bNorm = 0;
  } else if (120 <= h && h < 180) {
    rNorm = 0; gNorm = c; bNorm = x;
  } else if (180 <= h && h < 240) {
    rNorm = 0; gNorm = x; bNorm = c;
  } else if (240 <= h && h < 300) {
    rNorm = x; gNorm = 0; bNorm = c;
  } else if (300 <= h && h <= 360) {
    rNorm = c; gNorm = 0; bNorm = x;
  }

  return {
    r: Math.round((rNorm + m) * 255),
    g: Math.round((gNorm + m) * 255),
    b: Math.round((bNorm + m) * 255),
  };
}

// Sort palette colors by hue and brightness for standard color layouts
export function sortPalette(colors: PaletteColor[]): PaletteColor[] {
  return [...colors].sort((a, b) => {
    const hslA = rgbToHsl(a.rgb);
    const hslB = rgbToHsl(b.rgb);

    // Group near-neutrals (low saturation or extreme light/dark) separately
    const isNeutralA = hslA.s < 0.15 || hslA.l < 0.15 || hslA.l > 0.85;
    const isNeutralB = hslB.s < 0.15 || hslB.l < 0.15 || hslB.l > 0.85;

    if (isNeutralA && !isNeutralB) return 1; // place neutrals at the end
    if (!isNeutralA && isNeutralB) return -1;

    if (isNeutralA && isNeutralB) {
      // Sort neutrals by brightness
      return hslA.l - hslB.l;
    }

    // Sort vivid colors by hue
    return hslA.h - hslB.h;
  });
}

// K-Means clustering implementation with area proportion weight and perceptual de-duplication
export function extractPalette(samples: PixelSample[], k: number): PaletteColor[] {
  if (samples.length === 0) return [];
  
  // Extract a larger pool of candidate clusters to select from (minimum of k*2.5 or 20)
  const candidateK = Math.min(Math.max(Math.round(k * 2.5), 20), samples.length);

  // 1. Initial Centroids Selection using Farthest Point Sampling (Greedy K-Means++)
  const centroids: PixelSample[] = [];
  
  // First centroid: closest to average color
  let sumR = 0, sumG = 0, sumB = 0;
  samples.forEach(s => { sumR += s.r; sumG += s.g; sumB += s.b; });
  const avgColor = { r: sumR / samples.length, g: sumG / samples.length, b: sumB / samples.length };
  
  let firstIdx = 0;
  let minAvgDist = Infinity;
  for (let i = 0; i < samples.length; i++) {
    const dist = colorDistance(samples[i], avgColor);
    if (dist < minAvgDist) {
      minAvgDist = dist;
      firstIdx = i;
    }
  }
  centroids.push(samples[firstIdx]);

  // Select remaining candidateK-1 centroids
  for (let c = 1; c < candidateK; c++) {
    let farthestSample: PixelSample | null = null;
    let maxDist = -Infinity;

    for (let i = 0; i < samples.length; i += 2) {
      const sample = samples[i];
      let minDistToCentroids = Infinity;
      for (let j = 0; j < centroids.length; j++) {
        const dist = colorDistance(sample, centroids[j]);
        if (dist < minDistToCentroids) {
          minDistToCentroids = dist;
        }
      }

      if (minDistToCentroids > maxDist) {
        maxDist = minDistToCentroids;
        farthestSample = sample;
      }
    }

    if (farthestSample) {
      centroids.push(farthestSample);
    } else {
      centroids.push(samples[Math.floor(Math.random() * samples.length)]);
    }
  }

  // Define cluster types
  interface Cluster {
    r: number;
    g: number;
    b: number;
    assignedSamples: PixelSample[];
  }

  const clusters: Cluster[] = centroids.map(c => ({
    r: c.r,
    g: c.g,
    b: c.b,
    assignedSamples: []
  }));

  // 2. K-Means Iteration (6 iterations for fast & stable convergence)
  const maxIterations = 6;
  for (let iter = 0; iter < maxIterations; iter++) {
    clusters.forEach(c => { c.assignedSamples = []; });

    // Assign samples to nearest cluster
    for (let sIdx = 0; sIdx < samples.length; sIdx++) {
      const sample = samples[sIdx];
      let nearestClusterIdx = 0;
      let minDist = Infinity;

      for (let cIdx = 0; cIdx < clusters.length; cIdx++) {
        const dist = colorDistance(sample, clusters[cIdx]);
        if (dist < minDist) {
          minDist = dist;
          nearestClusterIdx = cIdx;
        }
      }
      clusters[nearestClusterIdx].assignedSamples.push(sample);
    }

    // Update clusters
    for (let cIdx = 0; cIdx < clusters.length; cIdx++) {
      const cluster = clusters[cIdx];
      if (cluster.assignedSamples.length === 0) {
        const randSample = samples[Math.floor(Math.random() * samples.length)];
        cluster.r = randSample.r;
        cluster.g = randSample.g;
        cluster.b = randSample.b;
      } else {
        let sumR = 0, sumG = 0, sumB = 0;
        cluster.assignedSamples.forEach(s => {
          sumR += s.r;
          sumG += s.g;
          sumB += s.b;
        });
        cluster.r = sumR / cluster.assignedSamples.length;
        cluster.g = sumG / cluster.assignedSamples.length;
        cluster.b = sumB / cluster.assignedSamples.length;
      }
    }
  }

  // 3. Map centroids to real coordinates and track area/pixel weight
  interface WeightedColor extends PaletteColor {
    weight: number;
  }

  const candidateColors: WeightedColor[] = [];
  clusters.forEach(cluster => {
    const pool = cluster.assignedSamples.length > 0 ? cluster.assignedSamples : samples;
    let closestSample = pool[0];
    let minDiff = Infinity;
    
    for (let i = 0; i < pool.length; i++) {
      const s = pool[i];
      const diff = colorDistance(s, cluster);
      if (diff < minDiff) {
        minDiff = diff;
        closestSample = s;
      }
    }

    candidateColors.push({
      hex: rgbToHex({ r: closestSample.r, g: closestSample.g, b: closestSample.b }),
      rgb: { r: closestSample.r, g: closestSample.g, b: closestSample.b },
      x: closestSample.x,
      y: closestSample.y,
      imageIndex: closestSample.imageIndex,
      imageName: closestSample.imageName,
      weight: cluster.assignedSamples.length
    });
  });

  // Sort candidate colors by their area weight (proportion in image) in descending order
  candidateColors.sort((a, b) => b.weight - a.weight);

  // 4. Perceptually select the top 'k' most distinct and representative colors (Greedy MMR Selection)
  const selectedColors: WeightedColor[] = [];
  if (candidateColors.length > 0) {
    // Dynamic deduplication threshold based on requested scale 'k'
    // For small k (e.g. 4), we want high distinctiveness (threshold = 22).
    // For large k (e.g. 80, 256), we want to preserve distinct actual colors, so threshold is low (e.g. 6 or 4).
    const distanceThreshold = Math.max(4, 25 - Math.sqrt(k) * 2.5);

    const uniqueCandidates: WeightedColor[] = [];
    for (const cand of candidateColors) {
      const isTooClose = uniqueCandidates.some(u => colorDistance(cand.rgb, u.rgb) < distanceThreshold);
      if (!isTooClose) {
        uniqueCandidates.push(cand);
      }
    }

    // Fallback: If we have fewer unique candidates than k, but we have more candidate colors,
    // let's fill uniqueCandidates with other candidate colors to avoid generating fake variations
    // if the image actually has more colors!
    if (uniqueCandidates.length < k && candidateColors.length > uniqueCandidates.length) {
      for (const cand of candidateColors) {
        if (uniqueCandidates.length >= k) break;
        const exists = uniqueCandidates.some(u => u.hex === cand.hex);
        if (!exists) {
          uniqueCandidates.push(cand);
        }
      }
    }

    if (uniqueCandidates.length > 0) {
      // Start with the most dominant unique color
      selectedColors.push(uniqueCandidates[0]);
      
      const remaining = uniqueCandidates.slice(1);
      const maxWeight = uniqueCandidates[0].weight || 1;
      
      while (selectedColors.length < k && remaining.length > 0) {
        let bestScore = -Infinity;
        let bestIdx = -1;
        
        for (let i = 0; i < remaining.length; i++) {
          const cand = remaining[i];
          
          // Find the minimum distance from this candidate to any already selected colors
          let minDist = Infinity;
          for (const sel of selectedColors) {
            const dist = colorDistance(cand.rgb, sel.rgb);
            if (dist < minDist) {
              minDist = dist;
            }
          }
          
          // Heavy penalty if the color is visually too close to any selected color to guarantee heterogeneity
          let adjustedMinDist = minDist;
          if (minDist < 30) {
            adjustedMinDist = minDist * 0.01; // extremely heavy penalty
          } else if (minDist < 50) {
            adjustedMinDist = minDist * 0.25; // moderate penalty to push away similar tones
          }
          
          // Normalize weight to [0, 1]
          const normWeight = cand.weight / maxWeight;
          
          // Normalize distance to [0, 1] (perceptual distance capped at 180 for greater dynamics)
          const normDist = Math.min(adjustedMinDist / 180, 1.0);
          
          // Score function: 0.15 * representative weight + 0.85 * color heterogeneity/distance
          // This highly prioritizes distinctiveness over pixel count dominance to give a wide variety of colors!
          const score = 0.15 * normWeight + 0.85 * normDist;
          
          if (score > bestScore) {
            bestScore = score;
            bestIdx = i;
          }
        }
        
        if (bestIdx !== -1) {
          selectedColors.push(remaining[bestIdx]);
          remaining.splice(bestIdx, 1);
        } else {
          break;
        }
      }
    }
  }

  const finalColors = selectedColors.map(({ hex, rgb, x, y, imageIndex, imageName, weight }) => ({
    hex, rgb, x, y, imageIndex, imageName,
    proportion: weight / samples.length,
    nineToneCoord: [0, 0] as [number, number]
  }));

  // If unique colors found is less than k, generate variations using a structured 3x3 nine-tone grid (明度与饱和度九调子)
  if (finalColors.length < k && finalColors.length > 0) {
    const baseHsls = finalColors.map(c => rgbToHsl(c.rgb));
    const expanded: PaletteColor[] = [];

    const stepsPerColor = Math.floor(k / baseHsls.length);
    const remainder = k % baseHsls.length;

    // Ordered 3x3 grid coordinates: [ds (saturation), dl (luminance)]
    const nineToneGrid: [number, number][] = [
      [0, 0],   // original
      [0, 1],   // brighter
      [0, -1],  // darker
      [1, 0],   // more saturated
      [-1, 0],  // less saturated
      [1, 1],   // brighter & more saturated
      [-1, 1],  // brighter & less saturated
      [1, -1],  // darker & more saturated
      [-1, -1]  // darker & less saturated
    ];

    for (let i = 0; i < baseHsls.length; i++) {
      const baseHsl = baseHsls[i];
      const orig = finalColors[i];
      const S = stepsPerColor + (i < remainder ? 1 : 0);

      if (S === 1) {
        expanded.push({
          ...orig,
          nineToneCoord: [0, 0]
        });
      } else {
        for (let j = 0; j < S; j++) {
          // Determine 3x3 grid coordinate indices
          const gridIdx = j % 9;
          const factor = Math.ceil((j + 1) / 9);
          const ds = nineToneGrid[gridIdx][0] * factor;
          const dl = nineToneGrid[gridIdx][1] * factor;

          const sStep = 0.16; // saturation step
          const lStep = 0.14; // luminance/lightness step

          let targetS = baseHsl.s + ds * sStep;
          let targetL = baseHsl.l + dl * lStep;

          targetS = Math.max(0.05, Math.min(0.95, targetS));
          targetL = Math.max(0.08, Math.min(0.92, targetL));

          const rgb = hslToRgb({ h: baseHsl.h, s: targetS, l: targetL });
          expanded.push({
            hex: rgbToHex(rgb),
            rgb,
            x: orig.x,
            y: orig.y,
            imageIndex: orig.imageIndex,
            imageName: orig.imageName,
            proportion: (orig.proportion || 0.1) / S,
            nineToneCoord: [ds, dl]
          });
        }
      }
    }
    return sortPalette(expanded);
  }

  return sortPalette(finalColors.slice(0, k));
}
