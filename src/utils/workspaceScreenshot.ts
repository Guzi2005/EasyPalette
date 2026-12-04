import { domToCanvas } from "modern-screenshot";

export async function captureWorkspace(element: HTMLElement): Promise<HTMLCanvasElement> {
  await document.fonts.ready;
  const bounds = element.getBoundingClientRect();
  const width = Math.round(bounds.width);
  const height = Math.round(bounds.height);
  const viewport = window.visualViewport;
  const viewportX = viewport?.offsetLeft ?? 0;
  const viewportY = viewport?.offsetTop ?? 0;
  const left = Math.max(0, viewportX - bounds.left);
  const top = Math.max(0, viewportY - bounds.top);
  const right = Math.min(width, viewportX + (viewport?.width ?? window.innerWidth) - bounds.left);
  const bottom = Math.min(height, viewportY + (viewport?.height ?? window.innerHeight) - bounds.top);
  if (right <= left || bottom <= top) throw new Error("工作区尚未显示。");

  // These drawings encode their geometry and paint in SVG attributes. Copy their
  // paths together so a 512-colour doll sheet doesn't require 50,000 style reads.
  const vectors = new Map(Array.from(
    element.querySelectorAll<SVGSVGElement>("svg[data-export-vector]"),
    svg => [svg.dataset.exportVector, svg] as const,
  ));
  const scale = Math.min(2, 4096 / Math.max(width, height), Math.sqrt(12_000_000 / (width * height)));
  const canvas = await domToCanvas(element, {
    width, height, scale,
    features: { restoreScrollPosition: true },
    filter(node) {
      if (node.parentElement?.hasAttribute("data-export-vector")) return false;
      if (!(node instanceof Element)) return true;
      if (node.hasAttribute("data-export-exclude") || node.hasAttribute("hidden")) return false;
      return getComputedStyle(node).display !== "none";
    },
    onCloneEachNode(clone) {
      if (!(clone instanceof SVGSVGElement)) return;
      const vector = vectors.get(clone.dataset.exportVector);
      if (vector) clone.append(...Array.from(vector.childNodes, child => child.cloneNode(true)));
    },
  });
  if (left === 0 && top === 0 && right === width && bottom === height) return canvas;

  // Embedded editors or pinch zoom can leave part of the workspace off screen.
  const sx = canvas.width / width, sy = canvas.height / height;
  const visible = document.createElement("canvas");
  visible.width = Math.max(1, Math.round((right - left) * sx));
  visible.height = Math.max(1, Math.round((bottom - top) * sy));
  const context = visible.getContext("2d");
  if (!context) throw new Error("无法创建截图画布。");
  context.drawImage(canvas, left * sx, top * sy, (right - left) * sx, (bottom - top) * sy,
    0, 0, visible.width, visible.height);
  return visible;
}
