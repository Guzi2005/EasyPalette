// Utility for computing ray-partitioned polygonal sectors of a rectangular panel

export interface RaySector {
  color: any;
  index: number;
  proportion: number;
  startAngle: number;
  endAngle: number;
  points: [number, number][];
  pathString: string;
  midPoint: [number, number];
  rayEnd1: [number, number];
  rayEnd2: [number, number];
}

export function computeRayPartition(
  colors: { proportion?: number; hex: string; [key: string]: any }[],
  W: number,
  H: number,
  focalRatioX: number = 0.5,
  focalRatioY: number = 0.5
): RaySector[] {
  if (!colors || colors.length === 0 || W <= 0 || H <= 0) return [];

  const cx = Math.max(1, Math.min(W - 1, W * focalRatioX));
  const cy = Math.max(1, Math.min(H - 1, H * focalRatioY));
  const P = 2 * (W + H);

  // 4 corners of rectangle along perimeter (clockwise from 0,0)
  const corners = [
    { s: W, x: W, y: 0 },              // Top-Right
    { s: W + H, x: W, y: H },          // Bottom-Right
    { s: 2 * W + H, x: 0, y: H },      // Bottom-Left
    { s: 2 * W + 2 * H, x: 0, y: 0 }   // Top-Left (wrap)
  ];

  function getRayIntersection(angle: number): { x: number; y: number; s: number; t: number } {
    const dx = Math.cos(angle);
    const dy = Math.sin(angle);
    let minT = Infinity;
    let hitX = cx;
    let hitY = cy;

    if (dx > 1e-7) {
      const t = (W - cx) / dx;
      if (t > 0 && t < minT) {
        const y = cy + t * dy;
        if (y >= -1e-4 && y <= H + 1e-4) {
          minT = t;
          hitX = W;
          hitY = Math.max(0, Math.min(H, y));
        }
      }
    } else if (dx < -1e-7) {
      const t = -cx / dx;
      if (t > 0 && t < minT) {
        const y = cy + t * dy;
        if (y >= -1e-4 && y <= H + 1e-4) {
          minT = t;
          hitX = 0;
          hitY = Math.max(0, Math.min(H, y));
        }
      }
    }

    if (dy > 1e-7) {
      const t = (H - cy) / dy;
      if (t > 0 && t < minT) {
        const x = cx + t * dx;
        if (x >= -1e-4 && x <= W + 1e-4) {
          minT = t;
          hitX = Math.max(0, Math.min(W, x));
          hitY = H;
        }
      }
    } else if (dy < -1e-7) {
      const t = -cy / dy;
      if (t > 0 && t < minT) {
        const x = cx + t * dx;
        if (x >= -1e-4 && x <= W + 1e-4) {
          minT = t;
          hitX = Math.max(0, Math.min(W, x));
          hitY = 0;
        }
      }
    }

    // Parametric perimeter position s
    let s = 0;
    if (Math.abs(hitY - 0) < 1e-4) {
      s = hitX;
    } else if (Math.abs(hitX - W) < 1e-4) {
      s = W + hitY;
    } else if (Math.abs(hitY - H) < 1e-4) {
      s = W + H + (W - hitX);
    } else {
      s = 2 * W + H + (H - hitY);
    }

    return { x: hitX, y: hitY, s, t: minT };
  }

  const totalProportion = colors.reduce((acc, col) => acc + (col.proportion || 0), 0) || 1;
  let currentAngle = -Math.PI / 2; // start from top (-90 degrees)

  const sectors: RaySector[] = [];

  for (let i = 0; i < colors.length; i++) {
    const col = colors[i];
    const prop = (col.proportion || 0) / totalProportion;
    const sweepAngle = prop * 2 * Math.PI;
    const startAngle = currentAngle;
    const endAngle = currentAngle + sweepAngle;
    currentAngle = endAngle;

    if (sweepAngle >= 2 * Math.PI - 1e-4) {
      // Single color fills whole box
      const pts: [number, number][] = [
        [0, 0],
        [W, 0],
        [W, H],
        [0, H]
      ];
      sectors.push({
        color: col,
        index: i,
        proportion: prop,
        startAngle,
        endAngle,
        points: pts,
        pathString: `M 0 0 L ${W} 0 L ${W} ${H} L 0 ${H} Z`,
        midPoint: [cx, cy],
        rayEnd1: [cx, 0],
        rayEnd2: [cx, 0]
      });
      continue;
    }

    const ray1 = getRayIntersection(startAngle);
    const ray2 = getRayIntersection(endAngle);

    const s1 = ray1.s;
    const s2 = ray2.s;
    let arcLen = (s2 - s1 + P) % P;
    if (arcLen === 0 && sweepAngle > 0.001) {
      arcLen = P;
    }

    // Gather corners traversed clockwise from s1 to s2
    const intermediateCorners: { dist: number; x: number; y: number }[] = [];
    for (const c of corners) {
      const dist = (c.s - s1 + P) % P;
      if (dist > 0.05 && dist < arcLen - 0.05) {
        intermediateCorners.push({ dist, x: c.x, y: c.y });
      }
      // Also test s = 0 for Top-Left
      if (c.s === 2 * W + 2 * H) {
        const dist0 = (0 - s1 + P) % P;
        if (dist0 > 0.05 && dist0 < arcLen - 0.05) {
          if (!intermediateCorners.some(k => k.x === 0 && k.y === 0)) {
            intermediateCorners.push({ dist: dist0, x: 0, y: 0 });
          }
        }
      }
    }

    intermediateCorners.sort((a, b) => a.dist - b.dist);

    const points: [number, number][] = [
      [cx, cy],
      [ray1.x, ray1.y],
      ...intermediateCorners.map(c => [c.x, c.y] as [number, number]),
      [ray2.x, ray2.y]
    ];

    const pathString = points
      .map((p, pIdx) => (pIdx === 0 ? "M " : "L ") + p[0].toFixed(2) + " " + p[1].toFixed(2))
      .join(" ") + " Z";

    const midAngle = (startAngle + endAngle) / 2;
    const midRay = getRayIntersection(midAngle);
    const midPoint: [number, number] = [
      cx + (midRay.x - cx) * 0.55,
      cy + (midRay.y - cy) * 0.55
    ];

    sectors.push({
      color: col,
      index: i,
      proportion: prop,
      startAngle,
      endAngle,
      points,
      pathString,
      midPoint,
      rayEnd1: [ray1.x, ray1.y],
      rayEnd2: [ray2.x, ray2.y]
    });
  }

  return sectors;
}
