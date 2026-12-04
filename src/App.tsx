import React, { useState, useEffect, useRef, useCallback } from "react";
import { motion, AnimatePresence } from "motion/react";
import {
  UploadCloud,
  Trash2,
  Copy,
  Download,
  Check,
  Plus,
  Palette,
  Grid,
  Columns,
  Layers,
  Sun,
  Moon,
  Square,
  Circle,
  Triangle,
  PieChart,
  Aperture,
  Camera,
  Image as ImageIcon,
  Wand2,
  ChevronUp,
  ChevronDown,
  Heart,
  X
} from "lucide-react";
import { UploadedImage, PaletteColor } from "./types";
import {
  loadImage,
  sampleImagePixels,
  extractPalette,
  hexToRgb
} from "./utils/colorExtractor";
import { downloadPaletteCard, getGridDimensions, getDollsDimensions, getMobileDollsDimensions } from "./utils/cardExporter";
import { HollowPalette } from "./components/HollowPalette";
import { wikiEmbed, WikiPaletteBar } from "./components/WikiPaletteBar";
import myQrCode from "./QRcode.png";
import { computeRayPartition } from "./utils/rayPartition";

interface SampleMapItem {
  r: number;
  g: number;
  b: number;
  x: number;
  y: number;
  imageIndex: number;
  imageName: string;
}

interface ConnectionLine {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  color: string;
  nineToneCoord?: [number, number];
}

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


function getDollOutlinePath(
  matrix: number[][],
  isUpsideDown: boolean,
  offsetX: number,
  offsetY: number
): { d: string; length: number } {
  const edges: Array<{ x1: number; y1: number; x2: number; y2: number }> = [];

  for (let y = 0; y < 16; y++) {
    const renderY = isUpsideDown ? (15 - y) : y;
    for (let x = 0; x < 12; x++) {
      if (matrix[y][x] === 1) {
        const px = offsetX + x;
        const py = offsetY + renderY;

        const hasTop = isUpsideDown
          ? (y < 15 && matrix[y + 1][x] === 1)
          : (y > 0 && matrix[y - 1][x] === 1);

        const hasBottom = isUpsideDown
          ? (y > 0 && matrix[y - 1][x] === 1)
          : (y < 15 && matrix[y + 1][x] === 1);

        const hasLeft = x > 0 && matrix[y][x - 1] === 1;
        const hasRight = x < 11 && matrix[y][x + 1] === 1;

        // Clockwise directed edges around the pixel
        if (!hasTop) {
          edges.push({ x1: px, y1: py, x2: px + 1, y2: py });
        }
        if (!hasRight) {
          edges.push({ x1: px + 1, y1: py, x2: px + 1, y2: py + 1 });
        }
        if (!hasBottom) {
          edges.push({ x1: px + 1, y1: py + 1, x2: px, y2: py + 1 });
        }
        if (!hasLeft) {
          edges.push({ x1: px, y1: py + 1, x2: px, y2: py });
        }
      }
    }
  }

  // Find the uppermost-leftmost pixel to start the outer boundary
  let startPixelR = -1;
  let startPixelC = -1;
  for (let y = 0; y < 16; y++) {
    const renderY = isUpsideDown ? (15 - y) : y;
    for (let x = 0; x < 12; x++) {
      if (matrix[y][x] === 1) {
        startPixelR = y;
        startPixelC = x;
        break;
      }
    }
    if (startPixelR !== -1) break;
  }

  if (startPixelR === -1) {
    return { d: "", length: 0 };
  }

  const startPx = offsetX + startPixelC;
  const renderStartY = isUpsideDown ? (15 - startPixelR) : startPixelR;
  const startPy = offsetY + renderStartY;

  // The top edge of this uppermost-leftmost pixel starts at (startPx, startPy) and goes to (startPx + 1, startPy)
  const startEdgeIdx = edges.findIndex(
    e => Math.abs(e.x1 - startPx) < 0.01 && Math.abs(e.y1 - startPy) < 0.01 && Math.abs(e.x2 - (startPx + 1)) < 0.01 && Math.abs(e.y2 - startPy) < 0.01
  );

  if (startEdgeIdx === -1) {
    return { d: "", length: 0 };
  }

  // Trace the loop clockwise sequentially
  const remaining = [...edges];
  const currentPath: Array<{ x: number; y: number }> = [];
  
  const startEdge = remaining.splice(startEdgeIdx, 1)[0];
  currentPath.push({ x: startEdge.x1, y: startEdge.y1 });
  currentPath.push({ x: startEdge.x2, y: startEdge.y2 });

  while (remaining.length > 0) {
    const lastPt = currentPath[currentPath.length - 1];
    
    // Find the next edge starting at the current end-point
    const nextIdx = remaining.findIndex(
      e => Math.abs(e.x1 - lastPt.x) < 0.01 && Math.abs(e.y1 - lastPt.y) < 0.01
    );

    if (nextIdx !== -1) {
      const nextEdge = remaining.splice(nextIdx, 1)[0];
      currentPath.push({ x: nextEdge.x2, y: nextEdge.y2 });
    } else {
      break;
    }
  }

  let pathStr = "";
  if (currentPath.length > 0) {
    pathStr = `M ${currentPath[0].x} ${currentPath[0].y}`;
    for (let i = 1; i < currentPath.length; i++) {
      pathStr += ` L ${currentPath[i].x} ${currentPath[i].y}`;
    }
    pathStr += " Z"; // Close the path perfectly into a single loop
  }

  return { d: pathStr, length: currentPath.length };
}

const PixelHeart = ({ className }: { className?: string }) => (
  <svg viewBox="0 0 7 7" className={className} fill="currentColor">
    <rect x="1" y="1" width="2" height="1" />
    <rect x="4" y="1" width="2" height="1" />
    <rect x="0" y="2" width="7" height="2" />
    <rect x="1" y="4" width="5" height="1" />
    <rect x="2" y="5" width="3" height="1" />
    <rect x="3" y="6" width="1" height="1" />
  </svg>
);

const DollsIcon = () => (
  <svg className="w-3.5 h-3.5" viewBox="0 0 16 16" fill="currentColor">
    <circle cx="5" cy="4" r="1.3" />
    <circle cx="11" cy="4" r="1.3" />
    <path d="M 1 8 L 4 6.5 L 8 8 L 12 6.5 L 15 8" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" fill="none" />
    <path d="M 4.5 6.5 L 4.5 11 M 3.5 13 L 4.5 11 L 5.5 13" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" fill="none" />
    <path d="M 11.5 6.5 L 10 11 L 13 11 Z M 11 11 L 11 13 M 12 11 L 12 13" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" fill="none" />
  </svg>
);

const getLuma = (hex: string) => {
  const c = hex.substring(1);
  const rgb = parseInt(c, 16);
  if (isNaN(rgb)) return 128;
  const r = (rgb >> 16) & 0xff;
  const g = (rgb >>  8) & 0xff;
  const b = (rgb >>  0) & 0xff;
  return 0.299 * r + 0.587 * g + 0.114 * b;
};

const sampleArtworks = [
  { file: "ryland-irises.webp", name: "摘鸢尾花的女子" },
  { file: "song-of-the-angels.png", name: "Song of the Angels (1881)" },
  { file: "ink-cats.webp", name: "国画猫咪" },
];

export default function App() {
  const [images, setImages] = useState<UploadedImage[]>([]);
  const [samplesMap, setSamplesMap] = useState<SampleMapItem[][]>([]);
  const [palette, setPalette] = useState<PaletteColor[]>([]);
  const [scale, setScale] = useState<number>(12); // Default 12 colors
  const [activeIndex, setActiveIndex] = useState<number>(0);
  const [isExtracting, setIsExtracting] = useState<boolean>(false);
  const imageRevision = useRef(0);
  const acceptWikiImage = useCallback((image: HTMLImageElement, url: string, name: string) => {
    setImages([{id:"wiki-source", name, url, width:image.width, height:image.height}]);
    setSamplesMap([sampleImagePixels(image, 0, name)]);
    setActiveIndex(0);
    setHoveredColor(null);
    setHoveredIndex(null);
    setPinnedColor(null);
    setPinnedIndex(null);
  }, []);
  
  // Hover & selection states
  const [hoveredColor, setHoveredColor] = useState<PaletteColor | null>(null);
  const [hoveredIndex, setHoveredIndex] = useState<number | string | null>(null);
  const [pinnedColor, setPinnedColor] = useState<PaletteColor | null>(null);
  const [pinnedIndex, setPinnedIndex] = useState<number | string | null>(null);
  const [copiedIndex, setCopiedIndex] = useState<number | string | null>(null);
  const [copiedHex, setCopiedHex] = useState<string | null>(null);
  const [copiedAll, setCopiedAll] = useState<boolean>(false);
  const [isDragging, setIsDragging] = useState<boolean>(false);
  const [albumCollapsed, setAlbumCollapsed] = useState<boolean>(() => {
    if (typeof window !== "undefined" && window.innerWidth < 768) return true;
    return false;
  });
  const [viewMode, setViewMode] = useState<"slice" | "grid" | "dolls" | "pie">(() => {
    if (typeof window !== "undefined" && (window.innerWidth < 768 || (window.innerWidth < 950 && window.innerHeight < 500))) {
      return "grid";
    }
    return "slice";
  });
  const userChangedViewModeRef = useRef<boolean>(false);
  const [rayFocalRatio, setRayFocalRatio] = useState<{ x: number; y: number }>({ x: 0.5, y: 0.5 });
  const isDraggingFocalRef = useRef<boolean>(false);

  // Zoom & Pan state for mobile gestures and detail inspection
  const [zoom, setZoom] = useState<number>(1);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isGesturing, setIsGesturing] = useState<boolean>(false);
  const [imageRenderSize, setImageRenderSize] = useState<{ width: number; height: number }>({ width: 400, height: 300 });
  const gestureRef = useRef<{
    isTwoFinger: boolean;
    startDist: number;
    startZoom: number;
    startCenter: { x: number; y: number };
    startPan: { x: number; y: number };
    singleTouchStart: { x: number; y: number; time: number } | null;
    lastTouch: { x: number; y: number } | null;
    hasMoved: boolean;
    lastTapTime: number;
  }>({
    isTwoFinger: false,
    startDist: 0,
    startZoom: 1,
    startCenter: { x: 0, y: 0 },
    startPan: { x: 0, y: 0 },
    singleTouchStart: null,
    lastTouch: null,
    hasMoved: false,
    lastTapTime: 0,
  });
  const lastTouchTapTimeRef = useRef<number>(0);
  const viewportContainerRef = useRef<HTMLDivElement>(null);
  const isMouseDownRef = useRef<boolean>(false);
  const mouseDragStartRef = useRef<{ x: number; y: number; startPanX: number; startPanY: number; moved: boolean }>({
    x: 0,
    y: 0,
    startPanX: 0,
    startPanY: 0,
    moved: false,
  });
  const [isMouseDown, setIsMouseDown] = useState<boolean>(false);

  useEffect(() => {
    const el = viewportContainerRef.current;
    if (!el) return;

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      e.stopPropagation();

      const rect = el.getBoundingClientRect();
      const zoomFactor = e.deltaY < 0 ? 1.18 : 0.84;

      setZoom((prevZoom) => {
        const nextZoom = Math.min(10.0, Math.max(1.0, Number((prevZoom * zoomFactor).toFixed(2))));
        if (nextZoom <= 1.05) {
          setPan({ x: 0, y: 0 });
          return 1.0;
        }

        const cursorX = e.clientX - (rect.left + rect.width / 2);
        const cursorY = e.clientY - (rect.top + rect.height / 2);
        const scaleChange = nextZoom / prevZoom;

        setPan((prevPan) => ({
          x: cursorX - (cursorX - prevPan.x) * scaleChange,
          y: cursorY - (cursorY - prevPan.y) * scaleChange,
        }));

        return nextZoom;
      });
    };

    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, []);

  const [largeReferencePalette, setLargeReferencePalette] = useState<PaletteColor[]>([]);
  const [downloadHovered, setDownloadHovered] = useState<boolean>(false);
  const [downloadHoveredMobile, setDownloadHoveredMobile] = useState<boolean>(false);

  // Hover color over active image
  const [hoveredImagePixelColor, setHoveredImagePixelColor] = useState<string | null>(null);
  const activeImageCanvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    activeImageCanvasRef.current = null;
    setHoveredImagePixelColor(null);
    setZoom(1);
    setPan({ x: 0, y: 0 });
  }, [activeIndex, images]);
  
  // Extreme colors (darkest/lightest) states
  const [extremeColors, setExtremeColors] = useState<{ darkest: PaletteColor | null; lightest: PaletteColor | null }>({ darkest: null, lightest: null });
  
  // Pixel-perfect origin line state
  const [connectionLine, setConnectionLine] = useState<ConnectionLine | null>(null);

  // Dark skin mode configuration
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    return localStorage.getItem("spectrum-theme") === "dark";
  });

  useEffect(() => {
    localStorage.setItem("spectrum-theme", darkMode ? "dark" : "light");
  }, [darkMode]);

  // Abstract Vector configuration states
  const [showAbstract, setShowAbstract] = useState<boolean>(false);
  const [abstractDensity, setAbstractDensity] = useState<number>(32);
  const [abstractShape, setAbstractShape] = useState<"rect" | "circle" | "geometric">("rect");
  const [abstractGrid, setAbstractGrid] = useState<string[]>([]);
  const [abstractGridCols, setAbstractGridCols] = useState<number>(32);
  const [abstractGridRows, setAbstractGridRows] = useState<number>(32);
  const [isGeneratingAbstract, setIsGeneratingAbstract] = useState<boolean>(false);

  // Logo interaction & reward configuration
  const [showDonateModal, setShowDonateModal] = useState<boolean>(false);
  const [showLikeTag, setShowLikeTag] = useState<boolean>(false);
  const [hasCompletedOnce, setHasCompletedOnce] = useState<boolean>(false);
  const [logoHovered, setLogoHovered] = useState<boolean>(false);
  const [abstractHovered, setAbstractHovered] = useState<boolean>(false);

  // Auto-expand label when first completed
  useEffect(() => {
    if (images.length > 0 && palette.length > 0 && !hasCompletedOnce) {
      setHasCompletedOnce(true);
      setShowLikeTag(true);
      const timer = setTimeout(() => {
        setShowLikeTag(false);
      }, 7000); // Show for 7 seconds and retract
      return () => clearTimeout(timer);
    }
  }, [images, palette, hasCompletedOnce]);

  // Auto-expand label every 5 minutes of stay
  useEffect(() => {
    const interval = setInterval(() => {
      setShowLikeTag(true);
      setTimeout(() => {
        setShowLikeTag(false);
      }, 7000); // Show for 7 seconds and retract
    }, 300000); // 5 minutes

    return () => clearInterval(interval);
  }, []);

  // Handle escape key to close reward modal
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setShowDonateModal(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  // Mobile responsive layout detection
  const [isMobile, setIsMobile] = useState<boolean>(false);
  const [mobileAlbum, setMobileAlbum] = useState(false);
  const [isLandscape, setIsLandscape] = useState<boolean>(false);
  const [sidebarWidth, setSidebarWidth] = useState<number>(() => {
    const saved = localStorage.getItem("spectrum-sidebar-width");
    return saved ? parseInt(saved, 10) : 360;
  });
  const [isResizing, setIsResizing] = useState<boolean>(false);

  useEffect(() => {
    const checkMobile = () => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      const isLandscapeMedia = typeof window !== "undefined" && window.matchMedia && window.matchMedia("(orientation: landscape)").matches;
      const isTouch = typeof window !== "undefined" && ("ontouchstart" in window || (navigator && navigator.maxTouchPoints > 0));
      const mobile = w < 768 || (w < 1024 && h < 600) || (isTouch && (w < 1024 || h < 768));
      const landscape = mobile && (w > h || (isLandscapeMedia && h < 650));
      setIsMobile(mobile);
      setMobileAlbum(mobile && (w < 768 || window.matchMedia("(pointer: coarse)").matches));
      setIsLandscape(landscape);
      if (mobile && !userChangedViewModeRef.current) {
        setViewMode("grid");
      }
    };
    checkMobile();
    window.addEventListener("resize", checkMobile);
    window.addEventListener("orientationchange", checkMobile);
    return () => {
      window.removeEventListener("resize", checkMobile);
      window.removeEventListener("orientationchange", checkMobile);
    };
  }, []);

  useEffect(() => {
    localStorage.setItem("spectrum-sidebar-width", sidebarWidth.toString());
  }, [sidebarWidth]);

  const startResizing = useCallback((mouseDownEvent: React.MouseEvent) => {
    mouseDownEvent.preventDefault();
    setIsResizing(true);
    const startWidth = sidebarWidth;
    const startX = mouseDownEvent.clientX;

    const doDrag = (mouseMoveEvent: MouseEvent) => {
      const deltaX = startX - mouseMoveEvent.clientX;
      const newWidth = Math.max(260, Math.min(600, startWidth + deltaX));
      setSidebarWidth(newWidth);
    };

    const stopDrag = () => {
      setIsResizing(false);
      document.removeEventListener("mousemove", doDrag);
      document.removeEventListener("mouseup", stopDrag);
    };

    document.addEventListener("mousemove", doDrag);
    document.addEventListener("mouseup", stopDrag);
  }, [sidebarWidth]);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const gridContainerRef = useRef<HTMLDivElement>(null);
  const [gridDimensions, setGridDimensionsState] = useState({ width: 360, height: 240 });

  useEffect(() => {
    if (!gridContainerRef.current) return;
    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        setGridDimensionsState({
          width: entry.contentRect.width || 360,
          height: entry.contentRect.height || 500,
        });
      }
    });
    observer.observe(gridContainerRef.current);
    return () => observer.disconnect();
  }, [viewMode]);

  useEffect(() => {
    let active = true;
    const revision = imageRevision.current;
    async function loadSamples() {
      const results = await Promise.allSettled(sampleArtworks.map(async artwork => {
        const url = import.meta.env.BASE_URL + "samples/" + artwork.file;
        return { artwork, url, image: await loadImage(url) };
      }));
      if (!active || revision !== imageRevision.current) return;

      const gallery: UploadedImage[] = [];
      const samples: SampleMapItem[][] = [];
      for (const result of results) {
        if (result.status !== "fulfilled") continue;
        const { artwork, url, image } = result.value;
        samples.push(sampleImagePixels(image, gallery.length, artwork.name));
        gallery.push({ id: "sample-" + artwork.file, name: artwork.name, url, width: image.width, height: image.height });
      }
      setImages(gallery);
      setSamplesMap(samples);
      setActiveIndex(0);
    }
    void loadSamples();
    return () => { active = false; };
  }, []);

  // Each example has its own palette. Uploaded images can form a shared palette.
  const showingSamples = images.length > 0 && images.every(image => image.id.startsWith("sample-"));
  const sampleIndex = showingSamples ? activeIndex : null;
  useEffect(() => {
    const pixels = sampleIndex === null ? samplesMap.flat() : samplesMap[sampleIndex];
    setPalette(pixels?.length ? extractPalette(pixels, scale) : []);
  }, [samplesMap, scale, sampleIndex]);

  // Extract large reference palette whenever activeIndex or samplesMap changes for right-panel and card stability
  useEffect(() => {
    if (samplesMap.length === 0 || !samplesMap[activeIndex]) {
      setLargeReferencePalette([]);
      return;
    }

    const activeSamples = samplesMap[activeIndex];
    const referencePalette = extractPalette(activeSamples, 40); // extract a stable 40-color set of the active single image
    setLargeReferencePalette(referencePalette);
  }, [samplesMap, activeIndex]);

  // Generate the abstract vector grid dynamically from active image
  useEffect(() => {
    const activeImageDirect = images[activeIndex];
    if (!activeImageDirect) {
      setAbstractGrid([]);
      return;
    }

    let isCurrent = true;
    setIsGeneratingAbstract(true);

    const img = new Image();
    if (!activeImageDirect.url.startsWith("data:") && !activeImageDirect.url.startsWith("blob:")) {
      img.crossOrigin = "Anonymous";
    }
    img.src = activeImageDirect.url;
    
    img.onload = () => {
      if (!isCurrent) return;
      
      const aspect = img.width / img.height;
      let cols = abstractDensity;
      let rows = Math.round(abstractDensity / aspect);
      if (rows < 4) rows = 4;
      if (cols < 4) cols = 4;
      
      const canvas = document.createElement("canvas");
      canvas.width = cols;
      canvas.height = rows;
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        setIsGeneratingAbstract(false);
        return;
      }
      
      ctx.drawImage(img, 0, 0, cols, rows);
      try {
        const imgData = ctx.getImageData(0, 0, cols, rows);
        const data = imgData.data;
        const colors: string[] = [];
        for (let i = 0; i < data.length; i += 4) {
          const r = data[i];
          const g = data[i+1];
          const b = data[i+2];
          const a = data[i+3];
          
          const toHex = (c: number) => {
            const hex = Math.round(c).toString(16);
            return hex.length === 1 ? "0" + hex : hex;
          };
          const hex = `#${toHex(r)}${toHex(g)}${toHex(b)}`.toUpperCase();
          colors.push(hex);
        }
        
        setAbstractGrid(colors);
        setAbstractGridCols(cols);
        setAbstractGridRows(rows);
      } catch (e) {
        console.error("Failed to read image data for abstract generation:", e);
      }
      setIsGeneratingAbstract(false);
    };
    
    img.onerror = () => {
      setIsGeneratingAbstract(false);
    };

    return () => {
      isCurrent = false;
    };
  }, [images, activeIndex, abstractDensity]);

  // Extract extreme colors (darkest line drawing and lightest background) from the palette
  useEffect(() => {
    const sourcePalette = largeReferencePalette.length > 0 ? largeReferencePalette : palette;
    if (sourcePalette.length === 0) {
      setExtremeColors({ darkest: null, lightest: null });
      return;
    }

    // Find lightest color in palette (maximum luma)
    const lightestCol = sourcePalette.reduce((max, col) => {
      const luma = 0.299 * col.rgb.r + 0.587 * col.rgb.g + 0.114 * col.rgb.b;
      return luma > max.luma ? { col, luma } : max;
    }, { col: sourcePalette[0], luma: -1 }).col;

    // Compute outline scores for all palette colors to find the best primary line drawing color
    const candidates = sourcePalette.map(col => {
      const r = col.rgb.r;
      const g = col.rgb.g;
      const b = col.rgb.b;
      const luma = 0.299 * r + 0.587 * g + 0.114 * b;
      
      const max = Math.max(r, g, b) / 255;
      const min = Math.min(r, g, b) / 255;
      const chroma = max - min;
      const l = (max + min) / 2;
      const sat = chroma === 0 ? 0 : chroma / (1 - Math.abs(2 * l - 1));
      
      // Luma score: prefer darker colors (below 100)
      const lumaScore = luma < 100 ? (100 - luma) / 100 : 0;
      
      // Proportion/area score: outlines are thin, so they have small proportions (under 8%)
      const prop = col.proportion || 0.05;
      let propScore = 1.0;
      if (prop > 0.08) {
        propScore = Math.max(0, 1.0 - (prop - 0.08) * 8); // heavy penalty for large fill areas
      }
      
      // Saturation score: prefer neutral or earthy tones (brown, grey, black) for outlines
      let satScore = 1.0;
      if (sat > 0.5) {
        satScore = Math.max(0.1, 1.0 - (sat - 0.5) * 2);
      }
      
      // Overall outline likelihood score
      const score = lumaScore * 0.5 + propScore * 0.3 + satScore * 0.2;
      return { col, score };
    });

    // Sort by outline score
    const sortedByScore = [...candidates].sort((a, b) => b.score - a.score);
    const primaryLineColor = sortedByScore[0]?.col || sourcePalette[0];

    setExtremeColors({
      darkest: primaryLineColor,
      lightest: lightestCol
    });
  }, [palette, largeReferencePalette]);

  // Pixel connection line calculation engine (instant and snug)
  useEffect(() => {
    if (showAbstract) {
      setConnectionLine(null);
      return;
    }
    const activeColor = hoveredColor || pinnedColor;
    const activeIdx = hoveredColor !== null ? hoveredIndex : pinnedIndex;

    let rafId: number;

    const updateLine = () => {
      if (activeColor && activeIdx !== null) {
        const imgEl = document.getElementById("active-image-render");
        const isExtremeDark = activeIdx === "extreme-dark";
        const isExtremeLight = activeIdx === "extreme-light";
        const isExtreme = isExtremeDark || isExtremeLight;
        const isRightHetero = typeof activeIdx === "string" && activeIdx.startsWith("right-hetero-");
        const isLeftHetero = typeof activeIdx === "string" && activeIdx.startsWith("left-hetero-");

        const swatchEl = isExtreme
          ? document.getElementById(isExtremeDark ? "extreme-circle-dark" : "extreme-circle-light")
          : (isRightHetero || isLeftHetero)
            ? document.getElementById(activeIdx as string)
            : document.getElementById(`swatch-col-${activeIdx}`);

        if (imgEl && swatchEl) {
          const imgRect = imgEl.getBoundingClientRect();
          const swatchRect = swatchEl.getBoundingClientRect();
          
          // Coordinate 1: source pixel on screen
          const x1 = imgRect.left + (activeColor.x / 100) * imgRect.width;
          const y1 = imgRect.top + (activeColor.y / 100) * imgRect.height;
          
          // Coordinate 2: dynamically decide based on relative positioning
          let x2 = swatchRect.left + swatchRect.width / 2;
          let y2 = swatchRect.top + swatchRect.height / 2;

          if (!isExtreme && swatchRect.left > imgRect.right - 20) {
            x2 = swatchRect.left;
            y2 = swatchRect.top + swatchRect.height / 2;
          } else if (isExtreme) {
            x2 = swatchRect.right; // Connect line to right edge of the left circle
            y2 = swatchRect.top + swatchRect.height / 2;
          }
          
          // Direct DOM manipulation for 60fps tracking without React re-renders
          const lineEl = document.getElementById("precision-line");
          const lineBgEl = document.getElementById("precision-line-bg");
          const c1El = document.getElementById("precision-c1");
          const c2El = document.getElementById("precision-c2");
          const c3El = document.getElementById("precision-c3");
          
          if (lineEl && c1El && c2El) {
            lineEl.setAttribute("x1", x1.toString());
            lineEl.setAttribute("y1", y1.toString());
            lineEl.setAttribute("x2", x2.toString());
            lineEl.setAttribute("y2", y2.toString());
            
            if (lineBgEl) {
              lineBgEl.setAttribute("x1", x1.toString());
              lineBgEl.setAttribute("y1", y1.toString());
              lineBgEl.setAttribute("x2", x2.toString());
              lineBgEl.setAttribute("y2", y2.toString());
            }
            
            c1El.setAttribute("cx", x1.toString());
            c1El.setAttribute("cy", y1.toString());
            
            c2El.setAttribute("cx", x1.toString());
            c2El.setAttribute("cy", y1.toString());
            
            if (c3El) {
              c3El.setAttribute("cx", x2.toString());
              c3El.setAttribute("cy", y2.toString());
            }
          } else {
            // Initial render via state to mount the SVG
            setConnectionLine({ x1, y1, x2, y2, color: activeColor.hex, nineToneCoord: activeColor.nineToneCoord });
          }
        }

        rafId = requestAnimationFrame(updateLine);
      }
    };

    if (activeColor && activeIdx !== null) {
      rafId = requestAnimationFrame(updateLine);
    } else {
      setConnectionLine(null);
    }

    return () => {
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [hoveredColor, hoveredIndex, pinnedColor, pinnedIndex, activeIndex, images, viewMode, showAbstract, isMobile]);

  // Recalculate on screen resizing instantly
  useEffect(() => {
    const handleResize = () => {
      if (showAbstract) return;
      const activeColor = hoveredColor || pinnedColor;
      const activeIdx = hoveredColor !== null ? hoveredIndex : pinnedIndex;

      if (activeColor && activeIdx !== null) {
        const imgEl = document.getElementById("active-image-render");
        const isExtremeDark = activeIdx === "extreme-dark";
        const isExtremeLight = activeIdx === "extreme-light";
        const isExtreme = isExtremeDark || isExtremeLight;
        const isRightHetero = typeof activeIdx === "string" && activeIdx.startsWith("right-hetero-");
        const isLeftHetero = typeof activeIdx === "string" && activeIdx.startsWith("left-hetero-");

        const swatchEl = isExtreme
          ? document.getElementById(isExtremeDark ? "extreme-circle-dark" : "extreme-circle-light")
          : (isRightHetero || isLeftHetero)
            ? document.getElementById(activeIdx as string)
            : document.getElementById(`swatch-col-${activeIdx}`);

        if (imgEl && swatchEl) {
          const imgRect = imgEl.getBoundingClientRect();
          const swatchRect = swatchEl.getBoundingClientRect();
          
          let x2 = swatchRect.left + swatchRect.width / 2;
          let y2 = swatchRect.top + swatchRect.height / 2;

          if (!isExtreme && swatchRect.left > imgRect.right - 20) {
            x2 = swatchRect.left;
            y2 = swatchRect.top + swatchRect.height / 2;
          } else if (isExtreme) {
            x2 = swatchRect.right;
            y2 = swatchRect.top + swatchRect.height / 2;
          }

          setConnectionLine({
            x1: imgRect.left + (activeColor.x / 100) * imgRect.width,
            y1: imgRect.top + (activeColor.y / 100) * imgRect.height,
            x2,
            y2,
            color: activeColor.hex,
            nineToneCoord: activeColor.nineToneCoord
          });
        }
      }
    };
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, [hoveredColor, hoveredIndex, pinnedColor, pinnedIndex, showAbstract]);

  // Unified file processor
  const processFiles = async (files: FileList | File[]) => {
    setIsExtracting(true);
    const newImages: UploadedImage[] = [];
    const newSamplesList: SampleMapItem[][] = [];

    const imageFiles = Array.from(files).filter(file => file.type.startsWith("image/"));
    if (imageFiles.length === 0) {
      setIsExtracting(false);
      return;
    }
    imageRevision.current++;

    const baseImages = showingSamples ? [] : [...images];

    for (let i = 0; i < imageFiles.length; i++) {
      const file = imageFiles[i];
      const url = URL.createObjectURL(file);

      try {
        const img = await loadImage(url);
        const id = Math.random().toString(36).substring(2, 9);

        const imgObj: UploadedImage = {
          id,
          name: file.name,
          url,
          width: img.width,
          height: img.height,
        };
        newImages.push(imgObj);

        const targetImageIdx = baseImages.length + newImages.length - 1;
        const samples = sampleImagePixels(img, targetImageIdx, file.name);
        newSamplesList.push(samples);
      } catch (err) {
        console.error("Error reading image:", file.name, err);
      }
    }

    if (newImages.length > 0) {
      if (showingSamples) {
        setImages(newImages);
        setSamplesMap(newSamplesList);
        setActiveIndex(0);
      } else {
        const oldLength = images.length;
        setImages(prev => [...prev, ...newImages]);
        setSamplesMap(prev => [...prev, ...newSamplesList]);
        setActiveIndex(oldLength);
      }
      if (mobileAlbum) setAlbumCollapsed(true);
    }
    setIsExtracting(false);
  };

  // Clipboard paste event listener
  useEffect(() => {
    const handlePaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      const pastedFiles: File[] = [];
      for (let i = 0; i < items.length; i++) {
        if (items[i].type.indexOf("image") !== -1) {
          const file = items[i].getAsFile();
          if (file) pastedFiles.push(file);
        }
      }
      if (pastedFiles.length > 0) {
        processFiles(pastedFiles);
      }
    };
    window.addEventListener("paste", handlePaste);
    return () => window.removeEventListener("paste", handlePaste);
  }, [images, samplesMap]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      processFiles(e.target.files);
    }
    if (e.target) {
      e.target.value = "";
    }
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = () => {
    setIsDragging(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      processFiles(e.dataTransfer.files);
    }
  };

  const removeImage = (indexToRemove: number) => {
    const nextImages = images.filter((_, idx) => idx !== indexToRemove);
    const nextSamplesMap = samplesMap
      .filter((_, idx) => idx !== indexToRemove)
      .map((samples, newIdx) => {
        return samples.map(s => ({
          ...s,
          imageIndex: newIdx
        }));
      });

    setImages(nextImages);
    setSamplesMap(nextSamplesMap);
    setHoveredColor(null);
    setHoveredIndex(null);

    setActiveIndex(prev => {
      if (nextImages.length === 0) return 0;
      if (indexToRemove < prev) return prev - 1;
      return Math.min(prev, nextImages.length - 1);
    });
  };

  const clearAll = () => {
    imageRevision.current++;
    setImages([]);
    setSamplesMap([]);
    setPalette([]);
    setHoveredColor(null);
    setHoveredIndex(null);
    setPinnedColor(null);
    setPinnedIndex(null);
    setActiveIndex(0);
  };

  const copyColor = (color: PaletteColor, index: number | string) => {
    navigator.clipboard.writeText(color.hex);
    setCopiedIndex(index);
    setCopiedHex(color.hex);
    setPinnedColor(color);
    setPinnedIndex(index);
    setTimeout(() => setCopiedIndex(null), 1500);
    setTimeout(() => setCopiedHex(null), 2000);
  };

  const copyAllColors = () => {
    if (palette.length === 0) return;
    const allHexes = palette.map(c => c.hex).join(", ");
    navigator.clipboard.writeText(allHexes);
    setCopiedAll(true);
    setCopiedHex("ALL_COLORS");
    setTimeout(() => setCopiedAll(false), 2000);
    setTimeout(() => setCopiedHex(null), 2000);
  };

  const copyCanvasToClipboard = (canvas: HTMLCanvasElement) => {
    canvas.toBlob((blob) => {
      if (blob) {
        try {
          const item = new ClipboardItem({ [blob.type]: blob });
          navigator.clipboard.write([item]).then(() => {
            setCopiedHex("IMAGE_COPIED");
            setTimeout(() => setCopiedHex(null), 2000);
          }).catch(err => {
            console.error("Clipboard write error:", err);
            setCopiedHex("IMAGE_COPIED");
            setTimeout(() => setCopiedHex(null), 2000);
          });
        } catch (e) {
          console.error("ClipboardItem error:", e);
          setCopiedHex("IMAGE_COPIED");
          setTimeout(() => setCopiedHex(null), 2000);
        }
      }
    }, "image/png");
  };

  const handleDownload = () => {
    downloadPaletteCard(palette, images, activeIndex, darkMode, viewMode, largeReferencePalette)
      .then((canvas) => {
        if (canvas) {
          copyCanvasToClipboard(canvas);
        }
      })
      .catch((err) => {
        console.error("Failed to generate and copy palette card:", err);
      });
  };

  const oklchToRgb = (l: number, c: number, h: number, a: number = 1): string => {
    const hRad = (h * Math.PI) / 180;
    const a_lab = c * Math.cos(hRad);
    const b_lab = c * Math.sin(hRad);
    
    const l_lms = l + 0.3963377774 * a_lab + 0.2158037573 * b_lab;
    const m_lms = l - 0.1055613458 * a_lab - 0.0638541728 * b_lab;
    const s_lms = l - 0.0894841775 * a_lab - 1.2914855480 * b_lab;
    
    const l_lin = Math.pow(Math.max(0, l_lms), 3);
    const m_lin = Math.pow(Math.max(0, m_lms), 3);
    const s_lin = Math.pow(Math.max(0, s_lms), 3);
    
    const r_lin = +4.0767416621 * l_lin - 3.3077115913 * m_lin + 0.2309699292 * s_lin;
    const g_lin = -1.2684380046 * l_lin + 2.6097574011 * m_lin - 0.3413193965 * s_lin;
    const b_lin = -0.0041960863 * l_lin - 0.7034186147 * m_lin + 1.7076147010 * s_lin;
    
    const f = (x: number) => {
      return x <= 0.0031308 ? 12.92 * x : 1.055 * Math.pow(x, 1 / 2.4) - 0.055;
    };
    
    const r = Math.max(0, Math.min(255, Math.round(f(r_lin) * 255)));
    const g = Math.max(0, Math.min(255, Math.round(f(g_lin) * 255)));
    const b = Math.max(0, Math.min(255, Math.round(f(b_lin) * 255)));
    
    return `rgba(${r}, ${g}, ${b}, ${a})`;
  };

  const replaceOklchInCss = (cssText: string): string => {
    const oklchRegex = /oklch\s*\(\s*([0-9.-]+%?)\s+([0-9.-]+%?)\s+([0-9.-]+(?:deg)?)(?:\s*\/\s*([0-9.-]+%?))?\s*\)/gi;
    const oklchCommaRegex = /oklch\s*\(\s*([0-9.-]+%?)\s*,\s*([0-9.-]+%?)\s*,\s*([0-9.-]+(?:deg)?)(?:\s*,\s*([0-9.-]+%?))?\s*\)/gi;
    
    const replacer = (_match: string, lStr: string, cStr: string, hStr: string, aStr?: string) => {
      try {
        let l = lStr.endsWith('%') ? parseFloat(lStr) / 100 : parseFloat(lStr);
        let c = cStr.endsWith('%') ? parseFloat(cStr) / 100 : parseFloat(cStr);
        let h = parseFloat(hStr);
        let a = 1;
        if (aStr) {
          a = aStr.endsWith('%') ? parseFloat(aStr) / 100 : parseFloat(aStr);
        }
        if (isNaN(l)) l = 0.5;
        if (isNaN(c)) c = 0.1;
        if (isNaN(h)) h = 0;
        if (isNaN(a)) a = 1;
        return oklchToRgb(l, c, h, a);
      } catch (e) {
        return 'rgba(0, 0, 0, 1)';
      }
    };

    let result = cssText.replace(oklchRegex, replacer);
    result = result.replace(oklchCommaRegex, replacer);
    return result;
  };

  const handlePageScreenshot = () => {
    const element = document.getElementById("spectrum-app");
    if (!element) return;

    // 1. Extract all CSS rules from current document sheets, clean oklch
    let combinedCss = "";
    try {
      for (let i = 0; i < document.styleSheets.length; i++) {
        const sheet = document.styleSheets[i];
        try {
          const rules = sheet.cssRules || sheet.rules;
          if (rules) {
            for (let j = 0; j < rules.length; j++) {
              combinedCss += rules[j].cssText + "\n";
            }
          }
        } catch (err) {
          // If CORS prevents reading rules directly, try to read innerHTML if it's a style tag
          if (sheet.ownerNode && (sheet.ownerNode as HTMLElement).tagName === 'STYLE') {
            combinedCss += (sheet.ownerNode as HTMLStyleElement).innerHTML + "\n";
          }
        }
      }
    } catch (e) {
      console.warn("Failed to extract styleSheets", e);
    }

    const cleanedCombinedCss = replaceOklchInCss(combinedCss);

    // Save original getComputedStyle
    const originalGetComputedStyle = window.getComputedStyle;

    // Override getComputedStyle to intercept oklch color values and convert them to rgb/rgba
    window.getComputedStyle = function (elt, pseudoElt) {
      const style = originalGetComputedStyle.call(window, elt, pseudoElt);
      return new Proxy(style, {
        get(target, prop) {
          if (prop === 'getPropertyValue') {
            return function(propertyName: string) {
              const val = target.getPropertyValue(propertyName);
              if (typeof val === 'string' && val.includes('oklch')) {
                return replaceOklchInCss(val);
              }
              return val;
            };
          }
          // Use target as receiver to prevent native "Illegal invocation" errors in browser engines
          const value = Reflect.get(target, prop, target);
          if (typeof value === 'function') {
            return value.bind(target);
          }
          if (typeof value === 'string' && value.includes('oklch')) {
            return replaceOklchInCss(value);
          }
          return value;
        }
      });
    };
    
    import("html2canvas").then(({ default: html2canvas }) => {
      html2canvas(element, {
        useCORS: true,
        allowTaint: true,
        backgroundColor: darkMode ? "#090909" : "#FAF9F5",
        scale: 2,
        logging: false,
        width: element.offsetWidth,
        height: element.offsetHeight,
        scrollX: 0,
        scrollY: 0,
        onclone: (clonedDoc) => {
          // Remove all existing style and link stylesheets from cloned document
          const styles = clonedDoc.querySelectorAll('style, link[rel="stylesheet"]');
          styles.forEach(el => el.remove());

          // Create a new clean style tag containing the oklch-free combined CSS
          const cleanStyle = clonedDoc.createElement('style');
          cleanStyle.innerHTML = cleanedCombinedCss;
          clonedDoc.head.appendChild(cleanStyle);

          // Also scan all inline styles on all elements in clonedDoc and replace oklch
          const allElements = clonedDoc.querySelectorAll('*');
          allElements.forEach(el => {
            const htmlEl = el as HTMLElement;
            if (htmlEl.style) {
              const styleAttr = htmlEl.getAttribute('style');
              if (styleAttr && styleAttr.includes('oklch')) {
                htmlEl.setAttribute('style', replaceOklchInCss(styleAttr));
              }
            }
          });
        }
      }).then((canvas) => {
        // Restore original getComputedStyle
        window.getComputedStyle = originalGetComputedStyle;

        const dateStr = new Date().toISOString().slice(0, 10);
        const link = document.createElement("a");
        link.download = `screenshot_${dateStr}.png`;
        link.href = canvas.toDataURL("image/png");
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);

        // Also copy page screenshot to clipboard as image!
        copyCanvasToClipboard(canvas);
      }).catch((err) => {
        // Restore original getComputedStyle in case of error
        window.getComputedStyle = originalGetComputedStyle;
        console.error("Failed to generate page screenshot:", err);
      });
    });
  };

  const handleSwatchHover = (color: PaletteColor | null, index: number) => {
    setHoveredColor(color);
    setHoveredIndex(color ? index : null);
    if (color) {
      // release pin when cursor touches other swatch colors
      setPinnedColor(null);
      setPinnedIndex(null);
      if (color.imageIndex < images.length && color.imageIndex !== activeIndex) {
        setActiveIndex(color.imageIndex);
      }
    }
  };

  const handleExtremeHover = (color: PaletteColor | null, isDarkest: boolean) => {
    setHoveredColor(color);
    setHoveredIndex(color ? (isDarkest ? "extreme-dark" : "extreme-light") : null);
    if (color) {
      setPinnedColor(null);
      setPinnedIndex(null);
    }
  };

  const handleExtremeClick = (color: PaletteColor, isDarkest: boolean) => {
    navigator.clipboard.writeText(color.hex);
    setCopiedIndex(isDarkest ? "extreme-dark" : "extreme-light");
    setCopiedHex(color.hex);
    setPinnedColor(color);
    setPinnedIndex(isDarkest ? "extreme-dark" : "extreme-light");
    setTimeout(() => setCopiedIndex(null), 1500);
    setTimeout(() => setCopiedHex(null), 2000);
  };

  const handleImageLoadForHover = (e: React.SyntheticEvent<HTMLImageElement>) => {
    const img = e.currentTarget;
    const canvas = document.createElement("canvas");
    canvas.width = img.naturalWidth || 100;
    canvas.height = img.naturalHeight || 100;
    const ctx = canvas.getContext("2d");
    if (ctx) {
      try {
        ctx.drawImage(img, 0, 0);
        activeImageCanvasRef.current = canvas;
      } catch (err) {
        console.warn("Failed to pre-draw hover canvas:", err);
      }
    }
    const rect = img.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      setImageRenderSize({ width: rect.width, height: rect.height });
    }
  };

  // High-precision pixel sampling with letterbox margin & zoom/pan compensation
  const sampleColorAtPoint = (
    clientX: number,
    clientY: number
  ): { hex: string; r: number; g: number; b: number; normX: number; normY: number } | null => {
    const imgEl = document.getElementById("active-image-render") as HTMLImageElement;
    if (!imgEl) return null;

    const imgRect = imgEl.getBoundingClientRect();
    const naturalW = imgEl.naturalWidth;
    const naturalH = imgEl.naturalHeight;
    if (!naturalW || !naturalH) return null;

    const naturalRatio = naturalW / naturalH;
    const elementRatio = imgRect.width / imgRect.height;

    let renderW: number;
    let renderH: number;
    let offsetX: number;
    let offsetY: number;

    if (elementRatio > naturalRatio) {
      renderH = imgRect.height;
      renderW = imgRect.height * naturalRatio;
      offsetX = (imgRect.width - renderW) / 2;
      offsetY = 0;
    } else {
      renderW = imgRect.width;
      renderH = imgRect.width / naturalRatio;
      offsetX = 0;
      offsetY = (imgRect.height - renderH) / 2;
    }

    const actualLeft = imgRect.left + offsetX;
    const actualTop = imgRect.top + offsetY;

    const relX = clientX - actualLeft;
    const relY = clientY - actualTop;

    // Check if clicked/tapped inside the actual image pixels
    if (relX < 0 || relX > renderW || relY < 0 || relY > renderH) {
      return null;
    }

    const normX = Math.max(0, Math.min(1, relX / renderW));
    const normY = Math.max(0, Math.min(1, relY / renderH));

    const px = Math.min(Math.max(0, Math.floor(normX * naturalW)), naturalW - 1);
    const py = Math.min(Math.max(0, Math.floor(normY * naturalH)), naturalH - 1);

    let canvas = activeImageCanvasRef.current;
    if (!canvas) {
      canvas = document.createElement("canvas");
      canvas.width = naturalW;
      canvas.height = naturalH;
      const ctx = canvas.getContext("2d");
      if (ctx) {
        try {
          ctx.drawImage(imgEl, 0, 0);
          activeImageCanvasRef.current = canvas;
        } catch (err) {
          console.warn("Could not draw to canvas:", err);
        }
      }
    }

    if (canvas) {
      try {
        const ctx = canvas.getContext("2d");
        if (ctx) {
          const pixel = ctx.getImageData(px, py, 1, 1).data;
          const r = pixel[0];
          const g = pixel[1];
          const b = pixel[2];
          const a = pixel[3];
          if (a > 0) {
            const hex = "#" + ((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1).toUpperCase();
            return { hex, r, g, b, normX, normY };
          }
        }
      } catch (err) {
        // Fallback below
      }
    }

    // Bulletproof fallback: find nearest sampled pixel in samplesMap[activeIndex]
    const currentSamples = samplesMap[activeIndex];
    if (currentSamples && currentSamples.length > 0) {
      const targetX = normX * 100;
      const targetY = normY * 100;
      let closest = currentSamples[0];
      let minDist = Infinity;
      for (let i = 0; i < currentSamples.length; i++) {
        const s = currentSamples[i];
        const dx = s.x - targetX;
        const dy = s.y - targetY;
        const d = dx * dx + dy * dy;
        if (d < minDist) {
          minDist = d;
          closest = s;
        }
      }
      const hex = "#" + ((1 << 24) + (closest.r << 16) + (closest.g << 8) + closest.b).toString(16).slice(1).toUpperCase();
      return { hex, r: closest.r, g: closest.g, b: closest.b, normX: closest.x / 100, normY: closest.y / 100 };
    }

    return null;
  };

  // Tap or click color picker on image (only pins color, does not copy or pop indicators)
  const handleImageTapOrClick = (clientX: number, clientY: number) => {
    const result = sampleColorAtPoint(clientX, clientY);
    if (!result) return;

    const { hex, r, g, b, normX, normY } = result;

    // Subtle haptic vibration if supported
    if (typeof navigator !== "undefined" && navigator.vibrate) {
      try {
        navigator.vibrate(20);
      } catch {
        // ignore
      }
    }

    // Reflect tapped color on middle pure color bar
    setHoveredImagePixelColor(hex);

    const pickedCol: PaletteColor = {
      hex,
      rgb: { r, g, b },
      x: Math.round(normX * 1000) / 10,
      y: Math.round(normY * 1000) / 10,
      imageIndex: activeIndex,
      imageName: images[activeIndex]?.name || "",
      proportion: 0.05,
      nineToneCoord: [0, 0],
    };

    // Pin color as requested
    setPinnedColor(pickedCol);
    setPinnedIndex("image-picked");
  };

  const handleImageMouseMove = (e: React.MouseEvent<HTMLImageElement>) => {
    const res = sampleColorAtPoint(e.clientX, e.clientY);
    if (res) {
      setHoveredImagePixelColor(res.hex);
    }
  };

  const handleMouseDown = (e: React.MouseEvent) => {
    if (e.button !== 0) return;
    isMouseDownRef.current = true;
    setIsMouseDown(true);
    mouseDragStartRef.current = {
      x: e.clientX,
      y: e.clientY,
      startPanX: pan.x,
      startPanY: pan.y,
      moved: false,
    };
  };

  const handleMouseMoveViewport = (e: React.MouseEvent) => {
    if (!isMouseDownRef.current) return;
    const dx = e.clientX - mouseDragStartRef.current.x;
    const dy = e.clientY - mouseDragStartRef.current.y;
    if (Math.abs(dx) > 3 || Math.abs(dy) > 3) {
      mouseDragStartRef.current.moved = true;
    }
    if (zoom > 1.05) {
      setIsGesturing(true);
      setPan({
        x: mouseDragStartRef.current.startPanX + dx,
        y: mouseDragStartRef.current.startPanY + dy,
      });
    }
  };

  const handleMouseUpViewport = () => {
    isMouseDownRef.current = false;
    setIsMouseDown(false);
    setIsGesturing(false);
  };

  const handleImageClick = (e: React.MouseEvent<HTMLImageElement>) => {
    // Avoid double triggering if coming from a touch tap or if dragging to pan
    if (Date.now() - lastTouchTapTimeRef.current < 600) {
      return;
    }
    if (mouseDragStartRef.current.moved) {
      return;
    }
    handleImageTapOrClick(e.clientX, e.clientY);
  };

  // Touch gesture handlers for 2-finger zoom, 2-finger pan, and 1-finger tap-to-pick
  const getTouchDist = (t1: React.Touch, t2: React.Touch) => {
    return Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY);
  };

  const getTouchCenter = (t1: React.Touch, t2: React.Touch) => {
    return {
      x: (t1.clientX + t2.clientX) / 2,
      y: (t1.clientY + t2.clientY) / 2,
    };
  };

  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length === 2) {
      setIsGesturing(true);
      gestureRef.current.isTwoFinger = true;
      gestureRef.current.hasMoved = true;
      gestureRef.current.startDist = getTouchDist(e.touches[0], e.touches[1]);
      gestureRef.current.startZoom = zoom;
      gestureRef.current.startCenter = getTouchCenter(e.touches[0], e.touches[1]);
      gestureRef.current.startPan = { ...pan };
    } else if (e.touches.length === 1) {
      const t = e.touches[0];
      gestureRef.current.isTwoFinger = false;
      gestureRef.current.hasMoved = false;
      gestureRef.current.singleTouchStart = { x: t.clientX, y: t.clientY, time: Date.now() };
      gestureRef.current.lastTouch = { x: t.clientX, y: t.clientY };
      gestureRef.current.startPan = { ...pan };
    }
  };

  const handleTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length === 2 && gestureRef.current.isTwoFinger) {
      if (e.cancelable) e.preventDefault();
      const currentDist = getTouchDist(e.touches[0], e.touches[1]);
      const currentCenter = getTouchCenter(e.touches[0], e.touches[1]);

      if (gestureRef.current.startDist > 10) {
        const scaleRatio = currentDist / gestureRef.current.startDist;
        const newZoom = Math.min(Math.max(gestureRef.current.startZoom * scaleRatio, 1), 6);
        setZoom(newZoom);
      }

      const deltaX = currentCenter.x - gestureRef.current.startCenter.x;
      const deltaY = currentCenter.y - gestureRef.current.startCenter.y;
      setPan({
        x: gestureRef.current.startPan.x + deltaX,
        y: gestureRef.current.startPan.y + deltaY,
      });
    } else if (e.touches.length === 1) {
      const t = e.touches[0];
      const start = gestureRef.current.singleTouchStart;
      if (start) {
        const dist = Math.hypot(t.clientX - start.x, t.clientY - start.y);
        if (dist > 8) {
          gestureRef.current.hasMoved = true;
          // Smooth single-finger panning when zoomed in
          if (zoom > 1.05 && gestureRef.current.lastTouch) {
            if (e.cancelable) e.preventDefault();
            const dx = t.clientX - gestureRef.current.lastTouch.x;
            const dy = t.clientY - gestureRef.current.lastTouch.y;
            setPan(prev => ({ x: prev.x + dx, y: prev.y + dy }));
          }
        }
      }
      gestureRef.current.lastTouch = { x: t.clientX, y: t.clientY };
    }
  };

  const handleTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    if (gestureRef.current.isTwoFinger) {
      if (e.touches.length === 0) {
        gestureRef.current.isTwoFinger = false;
        setIsGesturing(false);
        if (zoom < 1.05) {
          setZoom(1);
          setPan({ x: 0, y: 0 });
        }
      }
    } else if (!gestureRef.current.hasMoved && gestureRef.current.singleTouchStart && e.changedTouches.length === 1) {
      const duration = Date.now() - gestureRef.current.singleTouchStart.time;
      if (duration < 450) {
        const t = e.changedTouches[0];
        const now = Date.now();
        lastTouchTapTimeRef.current = now;

        // Double-tap reset or zoom
        if (now - gestureRef.current.lastTapTime < 300) {
          if (zoom > 1.1) {
            setZoom(1);
            setPan({ x: 0, y: 0 });
          } else {
            setZoom(2.5);
          }
          gestureRef.current.lastTapTime = 0;
        } else {
          gestureRef.current.lastTapTime = now;
          handleImageTapOrClick(t.clientX, t.clientY);
        }
      }
      gestureRef.current.singleTouchStart = null;
    }
  };

  const handleImageMouseLeave = () => {
    setHoveredImagePixelColor(null);
  };

  const activeImage = images[activeIndex];
  const scales = [4, 8, 12, 16, 20, 24, 32, 40, 48, 64, 80, 96, 128, 160, 200, 256, 320, 384, 448, 512];

  const renderAbstractControls = (isVertical: boolean) => {
    if (images.length === 0) return null;
    return (
      <div 
        className="relative flex items-center justify-center cursor-pointer group select-none z-50"
        onMouseEnter={() => setAbstractHovered(true)}
        onMouseLeave={() => setAbstractHovered(false)}
      >
        <div 
          onClick={() => setShowAbstract(!showAbstract)}
          className={`${isVertical ? "w-10 h-10" : "w-8 h-8"} [perspective:1000px]`}
          title=""
        >
          <div className={`relative w-full h-full transition-transform duration-500 [transform-style:preserve-3d] ${
            abstractHovered || showAbstract ? "[transform:rotateY(180deg)]" : ""
          }`}>
            {/* Front Side: Wand2 */}
            <div className={`absolute inset-0 flex items-center justify-center [backface-visibility:hidden] transition-colors rounded-none border ${
              darkMode ? "bg-black text-white border-neutral-700" : "bg-neutral-950 text-white border-neutral-950"
            }`}>
              <Wand2 className={isVertical ? "w-5 h-5" : "w-4 h-4"} />
            </div>
            {/* Back Side: Layers */}
            <div className={`absolute inset-0 flex items-center justify-center [backface-visibility:hidden] [transform:rotateY(180deg)] transition-colors rounded-none border ${
              showAbstract 
                ? "bg-emerald-500 text-white border-emerald-500"
                : (darkMode ? "bg-black text-white border-neutral-700" : "bg-neutral-950 text-white border-neutral-950")
            }`}>
              <Layers className={isVertical ? "w-5 h-5" : "w-4 h-4"} />
            </div>
          </div>
        </div>

        <AnimatePresence>
          {abstractHovered && !showAbstract && (
            <motion.div
              initial={{ opacity: 0, x: isVertical ? -8 : 0, y: isVertical ? 0 : -6, scale: 0.92 }}
              animate={{ opacity: 1, x: 0, y: 0, scale: 1 }}
              exit={{ opacity: 0, x: isVertical ? -8 : 0, y: isVertical ? 0 : -6, scale: 0.92 }}
              transition={{ type: "spring", stiffness: 380, damping: 26 }}
              className={`absolute ${isVertical ? "left-[52px] top-1/2 -translate-y-1/2" : "top-[38px] left-1/2 -translate-x-1/2"} whitespace-nowrap z-50 pointer-events-none`}
            >
              <div className={`px-3 py-1.5 rounded-none text-xs font-bold tracking-wider shadow-xl border relative ${
                darkMode ? "bg-[#1C1C1E] border-neutral-800 text-neutral-200" : "bg-white border-neutral-200 text-neutral-800"
              }`}>
                {isVertical && (
                  <div className={`absolute -left-[5px] top-1/2 -translate-y-1/2 w-2.5 h-2.5 rotate-45 border-l border-b ${
                    darkMode ? "bg-[#1C1C1E] border-neutral-800" : "bg-white border-neutral-200"
                  }`} />
                )}
                {!isVertical && (
                  <div className={`absolute left-1/2 -translate-x-1/2 -top-[5px] w-2.5 h-2.5 rotate-45 border-l border-t ${
                    darkMode ? "bg-[#1C1C1E] border-neutral-800" : "bg-white border-neutral-200"
                  }`} />
                )}
                <span className="relative z-10 flex items-center">
                  抽象化
                </span>
              </div>
            </motion.div>
          )}

          {showAbstract && (
            <motion.div
              initial={{ opacity: 0, x: isVertical ? -8 : 0, y: isVertical ? 0 : -8, scale: 0.92 }}
              animate={{ opacity: 1, x: 0, y: 0, scale: 1 }}
              exit={{ opacity: 0, x: isVertical ? -8 : 0, y: isVertical ? 0 : -8, scale: 0.92 }}
              transition={{ type: "spring", stiffness: 380, damping: 26 }}
              className={`absolute ${isVertical ? "left-[52px] top-1/2 -translate-y-1/2" : "top-[40px] left-1/2 -translate-x-1/2"} whitespace-nowrap z-50`}
            >
              <div className={`flex flex-row items-center gap-2.5 p-2 rounded-none shadow-xl border relative ${
                darkMode ? "bg-[#1C1C1E] border-neutral-800 text-neutral-200" : "bg-white border-neutral-200 text-neutral-800"
              }`}>
                {/* Visual anchor arrow */}
                {isVertical && (
                  <div className={`absolute -left-[5px] top-1/2 -translate-y-1/2 w-2.5 h-2.5 rotate-45 border-l border-b ${
                    darkMode ? "bg-[#1C1C1E] border-neutral-800" : "bg-white border-neutral-200"
                  }`} />
                )}
                {!isVertical && (
                  <div className={`absolute left-1/2 -translate-x-1/2 -top-[5px] w-2.5 h-2.5 rotate-45 border-l border-t ${
                    darkMode ? "bg-[#1C1C1E] border-neutral-800" : "bg-white border-neutral-200"
                  }`} />
                )}

                {/* Shape Selector */}
                <div className={`relative z-10 flex items-center gap-1 p-0.5 rounded-none border ${
                  darkMode ? "bg-[#1E1E1E] border-neutral-800/60" : "bg-neutral-50 border-neutral-200"
                }`}>
                  {(["rect", "circle", "geometric"] as const).map((s) => (
                    <button
                      key={s}
                      onClick={(e) => { e.stopPropagation(); setAbstractShape(s); }}
                      title={s === "rect" ? "Square/方形" : s === "circle" ? "Circle/圆形" : "Geometric/几何色块"}
                      className={`p-1.5 transition-all rounded-none cursor-pointer flex items-center justify-center ${
                        abstractShape === s
                          ? (darkMode ? "bg-white text-neutral-950" : "bg-neutral-950 text-white")
                          : "text-neutral-500 hover:text-neutral-900 dark:hover:text-white"
                      }`}
                    >
                      {s === "rect" && <Square className="w-3.5 h-3.5" />}
                      {s === "circle" && <Circle className="w-3.5 h-3.5" />}
                      {s === "geometric" && <Triangle className="w-3.5 h-3.5" />}
                    </button>
                  ))}
                </div>

                <div className={`relative z-10 h-4 w-[1px] ${darkMode ? "bg-neutral-800/60" : "bg-neutral-200"}`} />

                {/* Density Selector */}
                <div className="relative z-10 flex items-center gap-1.5 font-mono text-[10px]">
                  <Grid className={`w-3.5 h-3.5 ${darkMode ? "text-neutral-400" : "text-neutral-500"}`} />
                  <div className={`flex items-center border rounded-none p-0.5 ${
                    darkMode ? "bg-[#1E1E1E] border-neutral-800/60 text-neutral-300" : "bg-neutral-50 border-neutral-200 text-neutral-700"
                  }`}>
                    <select
                      value={abstractDensity}
                      onChange={(e) => { e.stopPropagation(); setAbstractDensity(Number(e.target.value)); }}
                      className="text-[10px] bg-transparent border-none font-bold cursor-pointer outline-none px-1.5 py-0.5"
                    >
                      {[16, 24, 32, 48, 64, 96, 128].map((d) => (
                        <option
                          key={d}
                          value={d}
                          className={darkMode ? "bg-[#121212] text-neutral-300" : "bg-white text-neutral-800"}
                        >
                          {d}x{d}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    );
  };

  const workspace = (
    <div
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className={`${wikiEmbed ? "min-h-0 flex-1" : "h-screen"} w-screen flex ${!isMobile ? "flex-row" : "flex-col"} transition-colors duration-200 rounded-none overflow-hidden select-none ${
        darkMode ? "bg-[#090909] text-neutral-100" : "bg-[#FAF9F5] text-neutral-900"
      }`}
      id="spectrum-app"
    >
      {/* 1. RESTORED PREMIUM ROUNDED BUTTON SIDEBAR (Left on desktop, hidden on mobile) */}
      <aside className={`${!isMobile ? "flex" : "hidden"} w-24 border-r flex-col items-center py-12 justify-between h-full select-none transition-colors duration-200 ${
        darkMode ? "bg-[#121212] border-neutral-800/60" : "bg-white border-neutral-200/50"
      }`}>
        <div className="flex flex-col items-center gap-1.5">
          {renderAbstractControls(true)}
          {/* Interactive Logo Card with 3D perspective, Flippable design, and expandable support label */}
          <div 
            onClick={() => setShowDonateModal(true)}
            onMouseEnter={() => { setLogoHovered(true); setShowLikeTag(true); }}
            onMouseLeave={() => { setLogoHovered(false); setShowLikeTag(false); }}
            className="relative flex items-center justify-center cursor-pointer group select-none"
          >
            <div className="w-10 h-10 [perspective:1000px]">
              <div className={`relative w-full h-full transition-transform duration-500 [transform-style:preserve-3d] ${
                logoHovered ? "[transform:rotateY(180deg)]" : ""
              }`}>
                {/* Front Side: Palette */}
                <div className={`absolute inset-0 flex items-center justify-center [backface-visibility:hidden] transition-colors rounded-none ${
                  darkMode ? "bg-white text-neutral-950" : "bg-neutral-950 text-white"
                }`}>
                  <Palette className="w-5 h-5" />
                </div>
                {/* Back Side: Heart */}
                <div className={`absolute inset-0 flex items-center justify-center [backface-visibility:hidden] [transform:rotateY(180deg)] transition-colors rounded-none bg-red-500 text-white`}>
                  <Heart className="w-5 h-5 fill-white text-white" />
                </div>
              </div>
            </div>

            <AnimatePresence>
              {showLikeTag && (
                <motion.div
                  initial={{ opacity: 0, x: -8, scale: 0.92 }}
                  animate={{ opacity: 1, x: 0, scale: 1 }}
                  exit={{ opacity: 0, x: -8, scale: 0.92 }}
                  transition={{ type: "spring", stiffness: 380, damping: 26 }}
                  className="absolute left-[52px] top-1/2 -translate-y-1/2 whitespace-nowrap z-50 pointer-events-none"
                >
                  <div className={`px-3 py-1.5 rounded-none text-xs font-bold tracking-wider shadow-xl border relative ${
                    darkMode 
                      ? "bg-[#1C1C1E] border-neutral-800 text-neutral-200" 
                      : "bg-white border-neutral-200 text-neutral-800"
                  }`}>
                    {/* Tiny visual arrow to anchor it nicely */}
                    <div className={`absolute -left-[5px] top-1/2 -translate-y-1/2 w-2.5 h-2.5 rotate-45 border-l border-b ${
                      darkMode ? "bg-[#1C1C1E] border-neutral-800" : "bg-white border-neutral-200"
                    }`} />
                    <span className="relative z-10 flex items-center pl-1">
                      喜欢这个网页应用？<PixelHeart className="w-3 h-3 text-red-500 ml-1 inline" />
                    </span>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>

        {/* Circular Action Buttons List */}
        <div className="flex flex-col items-center gap-5">
          <button
            onClick={() => fileInputRef.current?.click()}
            className={`w-10 h-10 rounded-full border flex items-center justify-center transition-all cursor-pointer shadow-sm ${
              darkMode 
                ? "bg-[#1C1C1E] border-neutral-800 text-neutral-300 hover:bg-white hover:text-neutral-950" 
                : "bg-white border-neutral-200 text-neutral-600 hover:bg-neutral-950 hover:text-white"
            }`}
            title="Upload Image"
          >
            <Plus className="w-4.5 h-4.5" />
          </button>

          {images.length > 0 && (
            <>
              <button
                onClick={copyAllColors}
                className={`w-10 h-10 rounded-full border flex items-center justify-center transition-all cursor-pointer shadow-sm ${
                  darkMode 
                    ? "bg-[#1C1C1E] border-neutral-800 text-neutral-300 hover:bg-white hover:text-neutral-950" 
                    : "bg-white border-neutral-200 text-neutral-600 hover:bg-neutral-950 hover:text-white"
                }`}
                title="Copy All Hexes"
              >
                {copiedAll ? <Check className="w-4.5 h-4.5 text-emerald-500" /> : <Copy className="w-4.5 h-4.5" />}
              </button>

              <div 
                className="relative flex items-center justify-center w-10 h-10 z-40"
                onMouseEnter={() => setDownloadHovered(true)}
                onMouseLeave={() => setDownloadHovered(false)}
              >
                <button
                  className={`w-10 h-10 rounded-full border flex items-center justify-center transition-all cursor-pointer shadow-sm z-30 ${
                    darkMode 
                      ? "bg-[#1C1C1E] border-neutral-800 text-neutral-300 hover:bg-white hover:text-neutral-950" 
                      : "bg-white border-neutral-200 text-neutral-600 hover:bg-neutral-950 hover:text-white"
                  }`}
                  title="Download Options"
                >
                  <Download className="w-4.5 h-4.5" />
                </button>

                {/* Connected horizontal flyout with seamless hover padding bridge */}
                <div
                  style={{
                    opacity: downloadHovered ? 1 : 0,
                    transform: downloadHovered ? 'translateX(0)' : 'translateX(-8px)',
                    pointerEvents: downloadHovered ? 'auto' : 'none',
                  }}
                  className="absolute left-full top-1/2 -translate-y-1/2 pl-3 flex items-center gap-2 transition-all duration-200 z-50"
                >
                  <div className={`flex items-center gap-2 p-1 rounded-full border shadow-md ${
                    darkMode ? "bg-[#1C1C1E] border-neutral-800" : "bg-white border-neutral-200"
                  }`}>
                    {/* Option 1: Synthesized Card */}
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDownload();
                        setDownloadHovered(false);
                      }}
                      className={`w-10 h-10 rounded-full flex items-center justify-center transition-all cursor-pointer ${
                        darkMode 
                          ? "bg-neutral-850 hover:bg-white hover:text-neutral-950 text-neutral-200" 
                          : "bg-neutral-100 hover:bg-neutral-950 hover:text-white text-neutral-700"
                      }`}
                      title="Download Color Card"
                    >
                      <ImageIcon className="w-4.5 h-4.5" />
                    </button>

                    {/* Option 2: Page Screenshot */}
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        handlePageScreenshot();
                        setDownloadHovered(false);
                      }}
                      className={`w-10 h-10 rounded-full flex items-center justify-center transition-all cursor-pointer ${
                        darkMode 
                          ? "bg-neutral-850 hover:bg-white hover:text-neutral-950 text-neutral-200" 
                          : "bg-neutral-100 hover:bg-neutral-950 hover:text-white text-neutral-700"
                      }`}
                      title="Download Screenshot"
                    >
                      <Camera className="w-4.5 h-4.5" />
                    </button>
                  </div>
                </div>
              </div>

              <button
                onClick={clearAll}
                className={`w-10 h-10 rounded-full border flex items-center justify-center transition-all cursor-pointer shadow-sm ${
                  darkMode 
                    ? "bg-[#1C1C1E] border-neutral-800 text-neutral-400 hover:bg-red-600 hover:text-white hover:border-red-600" 
                    : "bg-white border-neutral-200 text-neutral-400 hover:bg-red-600 hover:text-white hover:border-red-600"
                }`}
                title="Clear All Images"
              >
                <Trash2 className="w-4.5 h-4.5" />
              </button>
            </>
          )}
        </div>

        {/* Day / Night switch button in bottom-left */}
        <button
          onClick={() => setDarkMode(!darkMode)}
          className={`w-10 h-10 rounded-full border flex items-center justify-center transition-all cursor-pointer shadow-sm ${
            darkMode 
              ? "bg-[#1C1C1E] border-neutral-800 hover:bg-white hover:text-neutral-950 text-neutral-300" 
              : "bg-white border-neutral-200 hover:bg-neutral-950 hover:text-white text-neutral-600"
          }`}
          title={darkMode ? "Switch to Light Mode" : "Switch to Dark Mode"}
        >
          {darkMode ? <Sun className="w-4.5 h-4.5" /> : <Moon className="w-4.5 h-4.5" />}
        </button>
      </aside>

      {/* MOBILE HEADER BAR */}
      <header className={`${isMobile ? "flex" : "hidden"} items-center justify-between ${isLandscape ? "py-1.5 px-3 h-10" : "p-3 h-12"} border-b select-none sticky top-0 z-50 transition-colors duration-200 ${
        darkMode ? "bg-[#121212] border-neutral-800/60" : "bg-white border-b-neutral-200/60"
      }`}>
        <div className="flex items-center gap-3">
          {/* Mobile Interactive Logo */}
          <div 
            onClick={() => setShowDonateModal(true)}
            onMouseEnter={() => setLogoHovered(true)}
            onMouseLeave={() => setLogoHovered(false)}
            className="relative flex items-center justify-center cursor-pointer group select-none"
          >
            <div className="w-8 h-8 [perspective:1000px]">
              <div className={`relative w-full h-full transition-transform duration-500 [transform-style:preserve-3d] ${
                logoHovered ? "[transform:rotateY(180deg)]" : ""
              }`}>
                {/* Front Side: Palette */}
                <div className={`absolute inset-0 flex items-center justify-center [backface-visibility:hidden] transition-colors rounded-none ${
                  darkMode ? "bg-white text-neutral-950" : "bg-neutral-950 text-white"
                }`}>
                  <Palette className="w-4 h-4" />
                </div>
                {/* Back Side: Heart */}
                <div className={`absolute inset-0 flex items-center justify-center [backface-visibility:hidden] [transform:rotateY(180deg)] transition-colors rounded-none bg-red-500 text-white`}>
                  <Heart className="w-4 h-4 fill-white text-white" />
                </div>
              </div>
            </div>
          </div>
          {renderAbstractControls(false)}
        </div>

        <div className="flex items-center gap-2">
          {/* Day / Night switch on mobile */}
          <button
            onClick={() => setDarkMode(!darkMode)}
            className={`w-8 h-8 rounded-full border flex items-center justify-center transition-colors ${
              darkMode 
                ? "bg-[#1C1C1E] border-neutral-800 text-neutral-300 hover:bg-white" 
                : "bg-white border-neutral-200 text-neutral-600 hover:bg-neutral-950 hover:text-white"
            }`}
          >
            {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>

          <button
            onClick={() => fileInputRef.current?.click()}
            className={`w-8 h-8 rounded-full border flex items-center justify-center transition-colors ${
              darkMode 
                ? "bg-[#1C1C1E] border-neutral-800 text-neutral-300" 
                : "bg-white border-neutral-200 text-neutral-600"
            }`}
          >
            <Plus className="w-4 h-4" />
          </button>
          {images.length > 0 && (
            <>
              <button
                onClick={copyAllColors}
                className={`w-8 h-8 rounded-full border flex items-center justify-center transition-colors ${
                  darkMode 
                    ? "bg-[#1C1C1E] border-neutral-800 text-neutral-300" 
                    : "bg-white border-neutral-200 text-neutral-600"
                }`}
              >
                {copiedAll ? <Check className="w-4 h-4 text-emerald-500" /> : <Copy className="w-4 h-4" />}
              </button>
              <div 
                className="relative flex items-center justify-center w-8 h-8 z-50"
                onMouseEnter={() => setDownloadHoveredMobile(true)}
                onMouseLeave={() => setDownloadHoveredMobile(false)}
                onClick={() => setDownloadHoveredMobile(!downloadHoveredMobile)}
              >
                <button
                  className={`w-8 h-8 rounded-full border flex items-center justify-center transition-colors z-20 ${
                    darkMode 
                      ? "bg-[#1C1C1E] border-neutral-800 text-neutral-300" 
                      : "bg-white border-neutral-200 text-neutral-600"
                  }`}
                >
                  <Download className="w-4 h-4" />
                </button>

                {/* Connected dropdown downwards */}
                <div
                  style={{
                    opacity: downloadHoveredMobile ? 1 : 0,
                    transform: downloadHoveredMobile ? 'translateY(0)' : 'translateY(-4px)',
                    pointerEvents: downloadHoveredMobile ? 'auto' : 'none',
                  }}
                  className="absolute right-0 top-full pt-2 flex flex-col items-center gap-1.5 transition-all duration-200 z-50"
                >
                  <div className={`flex flex-col gap-1.5 p-1 rounded-full border shadow-lg ${
                    darkMode ? "bg-[#1C1C1E] border-neutral-800" : "bg-white border-neutral-200"
                  }`}>
                    {/* Option 1: Synthesized Card */}
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDownload();
                        setDownloadHoveredMobile(false);
                      }}
                      className={`w-8 h-8 rounded-full flex items-center justify-center transition-all cursor-pointer ${
                        darkMode 
                          ? "bg-neutral-800 hover:bg-white hover:text-neutral-950 text-neutral-200" 
                          : "bg-neutral-100 hover:bg-neutral-950 hover:text-white text-neutral-700"
                      }`}
                      title="Download Color Card"
                    >
                      <ImageIcon className="w-4 h-4" />
                    </button>

                    {/* Option 2: Page Screenshot */}
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        handlePageScreenshot();
                        setDownloadHoveredMobile(false);
                      }}
                      className={`w-8 h-8 rounded-full flex items-center justify-center transition-all cursor-pointer ${
                        darkMode 
                          ? "bg-neutral-800 hover:bg-white hover:text-neutral-950 text-neutral-200" 
                          : "bg-neutral-100 hover:bg-neutral-950 hover:text-white text-neutral-700"
                      }`}
                      title="Download Screenshot"
                    >
                      <Camera className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
              <button
                onClick={clearAll}
                className={`w-8 h-8 rounded-full border flex items-center justify-center transition-colors ${
                  darkMode 
                    ? "bg-[#1C1C1E] border-neutral-800 text-neutral-400" 
                    : "bg-white border-neutral-200 text-neutral-400"
                }`}
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </>
          )}
        </div>
      </header>

      {/* Hidden Native File Input */}
      <input
        type="file"
        ref={fileInputRef}
        onChange={handleFileChange}
        accept="image/*"
        multiple
        className="hidden"
      />

      {/* MAIN VIEWPORT BODY (Side-by-side on desktop & mobile landscape, stacked on mobile portrait) */}
      <div className={`flex-1 min-h-0 w-full flex ${(!isMobile || isLandscape) ? "flex-row" : "flex-col"} overflow-hidden`}>
        {/* 2. CORE WORKSPACE AND ALBUM ROW CONTAINER */}
        <div className={`flex flex-col overflow-hidden transition-colors duration-200 ${
          (!isMobile || isLandscape) ? "flex-1 min-h-0 h-full border-r" : "flex-1 min-h-0 w-full border-b"
        } ${
          darkMode ? "bg-[#090909]/40 border-neutral-800/60" : "bg-[#FAF9F5]/40 border-neutral-200/50"
        }`}>
        
         {/* TOP VIEWPORT: ACTIVE IMAGE */}
        <div className={`flex-grow w-full h-full flex flex-col items-center justify-center p-0 relative overflow-hidden ${mobileAlbum && !albumCollapsed ? 'hidden' : 'flex'}`}>
          {/* Extreme Colors Floating Left Panel */}
          {images.length > 0 && extremeColors.darkest && extremeColors.lightest && (() => {
            const darkestHex = extremeColors.darkest.hex;
            const sourceList = largeReferencePalette.length > 0 ? largeReferencePalette : palette;
            
            // Calculate secondary line colors directly from palette using our robust outline scoring logic
            const lineDrawingColors = sourceList
              .filter(col => col.hex !== darkestHex && (col.proportion || 0) < 0.04)
              .map(col => {
                const r = col.rgb.r;
                const g = col.rgb.g;
                const b = col.rgb.b;
                const luma = 0.299 * r + 0.587 * g + 0.114 * b;
                
                const max = Math.max(r, g, b) / 255;
                const min = Math.min(r, g, b) / 255;
                const chroma = max - min;
                const l = (max + min) / 2;
                const sat = chroma === 0 ? 0 : chroma / (1 - Math.abs(2 * l - 1));
                
                const lumaScore = luma < 100 ? (100 - luma) / 100 : 0;
                const prop = col.proportion || 0.05;
                let propScore = 1.0;
                if (prop > 0.08) {
                  propScore = Math.max(0, 1.0 - (prop - 0.08) * 8);
                }
                
                let satScore = 1.0;
                if (sat > 0.5) {
                  satScore = Math.max(0.1, 1.0 - (sat - 0.5) * 2);
                }
                
                const score = lumaScore * 0.5 + propScore * 0.3 + satScore * 0.2;
                return { col, score };
              })
              .filter(item => item.score > 0.40)
              .sort((a, b) => b.score - a.score)
              .map(item => item.col)
              .slice(0, 3);

            const isLightestVeryWhite = (0.299 * extremeColors.lightest.rgb.r + 0.587 * extremeColors.lightest.rgb.g + 0.114 * extremeColors.lightest.rgb.b) > 230;

            return (
              <div className={`absolute left-2 sm:left-4 top-1/2 -translate-y-1/2 flex flex-col gap-3 sm:gap-5 z-30 select-none items-center transition-opacity duration-200 ${zoom > 1.05 ? "opacity-0 pointer-events-none" : "opacity-100"}`}>
                {/* Lightest */}
                <div className="flex flex-col items-center">
                  <div
                    id="extreme-circle-light"
                    onMouseEnter={() => handleExtremeHover(extremeColors.lightest, false)}
                    onMouseLeave={() => handleExtremeHover(null, false)}
                    onClick={() => extremeColors.lightest && handleExtremeClick(extremeColors.lightest, false)}
                    className={`w-7 h-7 sm:w-9 sm:h-9 rounded-full cursor-pointer transition-all duration-200 hover:scale-110 ${
                      (hoveredColor?.hex === extremeColors.lightest.hex || pinnedColor?.hex === extremeColors.lightest.hex)
                        ? "scale-115 ring-2 ring-black/15 shadow-xl"
                        : isLightestVeryWhite 
                          ? "shadow-[inset_0_0_0_1px_rgba(0,0,0,0.08),0_4px_12px_rgba(0,0,0,0.15)]"
                          : "shadow-[0_4px_12px_rgba(0,0,0,0.15)]"
                    }`}
                    style={{ backgroundColor: extremeColors.lightest.hex }}
                    title={extremeColors.lightest.hex}
                  />
                </div>

                {/* Darkest & Line drawing colors */}
                <div className="flex flex-col items-center gap-1.5 sm:gap-2">
                  <div
                    id="extreme-circle-dark"
                    onMouseEnter={() => handleExtremeHover(extremeColors.darkest, true)}
                    onMouseLeave={() => handleExtremeHover(null, true)}
                    onClick={() => extremeColors.darkest && handleExtremeClick(extremeColors.darkest, true)}
                    className={`w-7 h-7 sm:w-9 sm:h-9 rounded-full cursor-pointer transition-all duration-200 hover:scale-110 ${
                      (hoveredColor?.hex === extremeColors.darkest.hex || pinnedColor?.hex === extremeColors.darkest.hex)
                        ? "scale-115 ring-2 ring-black/15 shadow-xl"
                        : "shadow-[0_4px_12px_rgba(0,0,0,0.25)]"
                    }`}
                    style={{ backgroundColor: extremeColors.darkest.hex }}
                    title={extremeColors.darkest.hex}
                  />

                  {/* Other Line Drawing Colors (Nested directly underneath darkest) */}
                  {lineDrawingColors.length > 0 && (
                    <div className="flex flex-col gap-1.5 sm:gap-2 items-center mt-1">
                      {lineDrawingColors.map((col, idx) => {
                        const hoverKey = `left-hetero-${idx}`;
                        const isHovered = hoveredIndex === hoverKey;
                        const isColVeryWhite = (0.299 * col.rgb.r + 0.587 * col.rgb.g + 0.114 * col.rgb.b) > 230;
                        return (
                          <div
                            id={hoverKey}
                            key={`line-col-${idx}`}
                            onMouseEnter={() => {
                              setHoveredColor(col);
                              setHoveredIndex(hoverKey);
                              setPinnedColor(null);
                              setPinnedIndex(null);
                            }}
                            onMouseLeave={() => {
                              setHoveredColor(null);
                              setHoveredIndex(null);
                            }}
                            onClick={() => {
                              copyColor(col, hoverKey);
                              if (pinnedColor?.hex === col.hex) {
                                setPinnedColor(null);
                                setPinnedIndex(null);
                              } else {
                                setPinnedColor(col);
                                setPinnedIndex(hoverKey);
                              }
                            }}
                            className={`w-5 h-5 sm:w-6 sm:h-6 rounded-full cursor-pointer transition-all duration-200 hover:scale-115 ${
                              isHovered
                                ? "scale-115 shadow-lg ring-1 ring-black/10"
                                : isColVeryWhite
                                  ? "shadow-[inset_0_0_0_1px_rgba(0,0,0,0.06),0_2px_6px_rgba(0,0,0,0.1)] hover:shadow-md"
                                  : "shadow-[0_2px_6px_rgba(0,0,0,0.15)] hover:shadow-md"
                            }`}
                            style={{ backgroundColor: col.hex }}
                            title={col.hex}
                          />
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            );
          })()}

          {/* Symmetrical Color Analysis Floating Right Panel: Emphasizing Heterogeneity */}
          {images.length > 0 && (largeReferencePalette.length > 0 || palette.length > 0) && (() => {
            const heterogeneousColors = (() => {
              const result: PaletteColor[] = [];
              const sourceList = largeReferencePalette.length > 0 ? largeReferencePalette : palette;
              if (sourceList.length === 0) return [];

              result.push(sourceList[0]);
              
              const targetCount = Math.min(isMobile ? 7 : 12, sourceList.length);
              const remaining = [...sourceList].slice(1);
              
              while (result.length < targetCount && remaining.length > 0) {
                let bestIdx = -1;
                let maxMinDist = -1;
                
                for (let j = 0; j < remaining.length; j++) {
                  const cand = remaining[j];
                  let minDist = Infinity;
                  for (const sel of result) {
                    const rD = cand.rgb.r - sel.rgb.r;
                    const gD = cand.rgb.g - sel.rgb.g;
                    const bD = cand.rgb.b - sel.rgb.b;
                    const dist = Math.sqrt(rD * rD + gD * gD + bD * bD);
                    if (dist < minDist) {
                      minDist = dist;
                    }
                  }
                  
                  if (minDist > maxMinDist) {
                    maxMinDist = minDist;
                    bestIdx = j;
                  }
                }
                
                if (bestIdx !== -1) {
                  result.push(remaining[bestIdx]);
                  remaining.splice(bestIdx, 1);
                } else {
                  break;
                }
              }
              return result;
            })();

            return (
              <div className={`absolute right-2 sm:right-4 top-1/2 -translate-y-1/2 flex flex-col gap-1.5 sm:gap-3 z-30 select-none items-center py-2 transition-opacity duration-200 ${zoom > 1.05 ? "opacity-0 pointer-events-none" : "opacity-100"}`}>
                {heterogeneousColors.map((col, idx) => {
                  const hoverKey = `right-hetero-${idx}`;
                  const isHovered = hoveredIndex === hoverKey;
                  const isColVeryWhite = (0.299 * col.rgb.r + 0.587 * col.rgb.g + 0.114 * col.rgb.b) > 230;
                  return (
                    <div className="flex flex-col items-center" key={`hetero-col-${idx}`}>
                      <div
                        id={hoverKey}
                        onMouseEnter={() => handleSwatchHover(col, hoverKey as any)}
                        onMouseLeave={() => handleSwatchHover(null, null as any)}
                        onClick={() => copyColor(col, hoverKey as any)}
                        className={`w-5 h-5 sm:w-8 sm:h-8 rounded-full cursor-pointer transition-all duration-200 hover:scale-110 ${
                          isHovered || pinnedIndex === hoverKey
                            ? "scale-115 ring-2 ring-black/15 shadow-xl"
                            : isColVeryWhite 
                              ? "shadow-[inset_0_0_0_1px_rgba(0,0,0,0.08),0_4px_12px_rgba(0,0,0,0.15)]"
                              : "shadow-[0_4px_12px_rgba(0,0,0,0.15)]"
                        }`}
                        style={{ backgroundColor: col.hex }}
                        title={col.hex}
                      />
                    </div>
                  );
                })}
              </div>
            );
          })()}

          {images.length === 0 ? (
            /* CLEAN ICON-DRIVEN EMPTY STATE (NO TEXT) */
            <div
              onClick={() => fileInputRef.current?.click()}
              className={`w-64 h-64 flex flex-col items-center justify-center border-2 border-dashed rounded-none cursor-pointer transition-all ${
                isDragging 
                  ? (darkMode ? "border-white bg-neutral-800" : "border-neutral-950 bg-neutral-100") 
                  : (darkMode ? "border-neutral-700 hover:border-neutral-400 bg-neutral-900/20" : "border-neutral-300 hover:border-neutral-800 bg-neutral-50")
              }`}
            >
              <UploadCloud className={`w-8 h-8 transition-colors ${darkMode ? "text-neutral-500" : "text-neutral-400"}`} strokeWidth={1} />
            </div>
          ) : showAbstract ? (
            /* SIDE-BY-SIDE EQUAL SPLIT COMPARISON VIEW */
            <div className={`w-full flex-grow flex ${!isMobile ? "flex-row" : "flex-col"} items-center justify-center gap-4 p-2 h-full overflow-hidden`}>
              {/* Left Column: Original Image */}
              <div className={`${isMobile ? "hidden" : "flex"} w-full ${!isMobile ? "w-1/2" : ""} h-full flex-col items-center justify-center relative p-1.5`}>
                {images.map((imgItem, idx) => {
                  const isActive = idx === activeIndex;
                  return (
                    <img
                      key={imgItem.id}
                      id={isActive ? "active-image-render" : undefined}
                      src={imgItem.url}
                      alt=""
                      className={`max-w-full max-h-full object-contain select-none transition-opacity duration-150 ${
                        isActive ? "opacity-100 z-10 relative" : "opacity-0 pointer-events-none absolute"
                      }`}
                      referrerPolicy="no-referrer"
                      crossOrigin="anonymous"
                      onLoad={handleImageLoadForHover}
                      onMouseMove={handleImageMouseMove}
                      onMouseLeave={handleImageMouseLeave}
                    />
                  );
                })}
              </div>

              {/* Right Column: Vector Abstract SVG */}
              <div className={`w-full ${!isMobile ? "w-1/2" : ""} h-full flex flex-col items-center justify-center relative p-1.5`}>
                <div className={`w-full h-full flex items-center justify-center overflow-hidden transition-colors duration-200`}>
                  {isGeneratingAbstract ? (
                    <div className="text-[10px] text-neutral-400 font-mono animate-pulse uppercase tracking-wider">
                      ...
                    </div>
                  ) : (
                    <div className="w-full h-full p-2 flex items-center justify-center">
                      <svg 
                        viewBox={`0 0 ${abstractGridCols} ${abstractGridRows}`} 
                        className="max-w-full max-h-full object-contain select-none cursor-crosshair"
                        onMouseMove={(e) => {
                          const target = e.target as SVGElement;
                          const fill = target.getAttribute('fill');
                          if (fill) {
                            setHoveredImagePixelColor(fill);
                          }
                        }}
                        onMouseLeave={() => setHoveredImagePixelColor(null)}
                      >
                        {abstractGrid.map((color, idx) => {
                          const x = idx % abstractGridCols;
                          const y = Math.floor(idx / abstractGridCols);
                          if (abstractShape === "circle") {
                            return (
                              <circle 
                                key={idx} 
                                cx={x + 0.5} 
                                cy={y + 0.5} 
                                r={0.5} 
                                fill={color} 
                                opacity={1}
                              />
                            );
                          } else if (abstractShape === "geometric") {
                            const getVertex = (tx: number, ty: number) => {
                              if (tx === 0 || tx === abstractGridCols || ty === 0 || ty === abstractGridRows) {
                                return { px: tx, py: ty };
                              }
                              const val = Math.sin(tx * 12.9898 + ty * 78.233) * 43758.5453;
                              const hashX = val - Math.floor(val);
                              const hashY = (val * 10.0) - Math.floor(val * 10.0);
                              
                              const driftX = (hashX - 0.5) * 0.8;
                              const driftY = (hashY - 0.5) * 0.8;
                              
                              return {
                                px: tx + driftX,
                                py: ty + driftY
                              };
                            };

                            const v00 = getVertex(x, y);
                            const v10 = getVertex(x + 1, y);
                            const v11 = getVertex(x + 1, y + 1);
                            const v01 = getVertex(x, y + 1);

                            const useDiagonal00to11 = (x + y) % 2 === 0;

                            return (
                              <g key={idx}>
                                {useDiagonal00to11 ? (
                                  <>
                                    <polygon
                                      points={`${v00.px},${v00.py} ${v10.px},${v10.py} ${v11.px},${v11.py}`}
                                      fill={color}
                                      opacity={1}
                                    />
                                    <polygon
                                      points={`${v00.px},${v00.py} ${v11.px},${v11.py} ${v01.px},${v01.py}`}
                                      fill={color}
                                      opacity={1}
                                    />
                                  </>
                                ) : (
                                  <>
                                    <polygon
                                      points={`${v00.px},${v00.py} ${v10.px},${v10.py} ${v01.px},${v01.py}`}
                                      fill={color}
                                      opacity={1}
                                    />
                                    <polygon
                                      points={`${v10.px},${v10.py} ${v11.px},${v11.py} ${v01.px},${v01.py}`}
                                      fill={color}
                                      opacity={1}
                                    />
                                  </>
                                )}
                              </g>
                            );
                          } else {
                            return (
                              <rect 
                                key={idx} 
                                x={x} 
                                y={y} 
                                width={1.01} 
                                height={1.01} 
                                fill={color} 
                                opacity={1}
                              />
                            );
                          }
                        })}
                      </svg>
                    </div>
                  )}
                </div>
              </div>
            </div>
          ) : (
            /* DYNAMIC BOUNDS ACTIVE VIEWPORT - Maximized Unconstrained Immersive Workspace */
            <div 
              ref={viewportContainerRef}
              className={`relative w-full h-full p-1 sm:p-2 flex items-center justify-center overflow-hidden touch-none select-none flex-1 ${
                zoom > 1.05 ? (isMouseDown ? "cursor-grabbing" : "cursor-grab") : ""
              }`}
              onMouseDown={handleMouseDown}
              onMouseMove={handleMouseMoveViewport}
              onMouseUp={handleMouseUpViewport}
              onMouseLeave={handleMouseUpViewport}
              onTouchStart={handleTouchStart}
              onTouchMove={handleTouchMove}
              onTouchEnd={handleTouchEnd}
              onTouchCancel={handleTouchEnd}
            >
              {/* Reset zoom floating control button */}
              {zoom > 1.05 && (
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    setZoom(1);
                    setPan({ x: 0, y: 0 });
                  }}
                  className={`absolute top-2.5 right-2.5 z-40 px-2.5 py-1 rounded-full text-xs font-mono font-bold border shadow-md flex items-center gap-1.5 transition-all cursor-pointer ${
                    darkMode 
                      ? "bg-[#1C1C1E]/90 text-neutral-200 border-neutral-700 hover:text-white" 
                      : "bg-white/90 text-neutral-800 border-neutral-200 hover:text-black"
                  }`}
                  title="重置缩放"
                >
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                  <span>{zoom.toFixed(1)}x</span>
                  <span className="text-[10px] opacity-60">重置</span>
                </button>
              )}

              {/* Inner pannable & zoomable layer with unified, silky-smooth simultaneous scale + pan */}
              {(() => {
                const activeCol = hoveredColor || (pinnedIndex !== "image-picked" ? pinnedColor : null);
                const isTracing = Boolean(activeCol) && zoom === 1 && pan.x === 0 && pan.y === 0;

                let transformStyle = `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom})`;
                let transitionStyle = isGesturing ? "none" : "transform 0.15s ease-out";

                if (isTracing && activeCol) {
                  const traceScale = 2.6;
                  const normX = (activeCol.x / 100) - 0.5;
                  const normY = (activeCol.y / 100) - 0.5;
                  const imgW = imageRenderSize.width || 360;
                  const imgH = imageRenderSize.height || 260;
                  const tx = -normX * imgW * (traceScale - 1) * 0.88;
                  const ty = -normY * imgH * (traceScale - 1) * 0.88;

                  transformStyle = `translate3d(${tx.toFixed(1)}px, ${ty.toFixed(1)}px, 0) scale(${traceScale})`;
                  transitionStyle = "transform 0.4s cubic-bezier(0.25, 1, 0.5, 1)";
                }

                return (
                  <div
                    className="w-full h-full flex items-center justify-center relative select-none will-change-transform"
                    style={{
                      transform: transformStyle,
                      transformOrigin: "center center",
                      transition: transitionStyle,
                    }}
                  >
                    {images.map((imgItem, idx) => {
                      const isActive = idx === activeIndex;
                      return (
                        <img
                          key={imgItem.id}
                          id={isActive ? "active-image-render" : undefined}
                          src={imgItem.url}
                          alt=""
                          className={`max-w-full max-h-full object-contain select-none border rounded-none shadow-sm ${
                            isActive ? "opacity-100 z-10 relative cursor-crosshair" : "opacity-0 pointer-events-none absolute"
                          } ${
                            darkMode ? "border-neutral-800 bg-[#1A1917]" : "border-neutral-200 bg-white"
                          }`}
                          referrerPolicy="no-referrer"
                          crossOrigin="anonymous"
                          onLoad={handleImageLoadForHover}
                          onMouseMove={handleImageMouseMove}
                          onMouseLeave={handleImageMouseLeave}
                          onClick={handleImageClick}
                        />
                      );
                    })}
                  </div>
                );
              })()}
            </div>
          )}
        </div>

        {/* BOTTOM PORTION: COLLAPSIBLE IMAGE ALBUM */}
        {images.length > 0 && (
          <div className={`relative flex flex-col z-40 ${mobileAlbum && !albumCollapsed ? 'flex-1 min-h-0' : 'flex-shrink-0 max-h-[40%]'}`}>
            {/* Elegant toggle handle tab (strictly inside, no text) */}
            {!albumCollapsed && (
              <div className={mobileAlbum ? "absolute top-1.5 left-1/2 -translate-x-1/2 z-30" : "absolute top-0 left-1/2 -translate-x-1/2 -translate-y-1/2 z-30"}>
                <button
                  onClick={() => setAlbumCollapsed(true)}
                  className={`p-1 rounded-full border shadow-xs transition-all cursor-pointer select-none ${
                    darkMode 
                      ? "bg-[#1C1C1E] border-neutral-800 text-neutral-400 hover:text-white" 
                      : "bg-white border-neutral-200 text-neutral-500 hover:text-neutral-950"
                  }`}
                  aria-expanded={true} aria-controls="image-album" title="收起相册"
                >
                  <ChevronDown className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {albumCollapsed && (
              <div className="absolute bottom-1.5 left-1/2 -translate-x-1/2 z-30">
                <button
                  onClick={() => setAlbumCollapsed(false)}
                  className={`p-1 rounded-full border shadow-xs transition-all cursor-pointer select-none ${
                    darkMode 
                      ? "bg-[#1C1C1E] border-neutral-800 text-neutral-400 hover:text-white" 
                      : "bg-white border-neutral-200 text-neutral-500 hover:text-neutral-950"
                  }`}
                  aria-expanded={false} aria-controls="image-album" title="展开相册"
                >
                  <ChevronUp className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            <div id="image-album" hidden={albumCollapsed} className={`min-h-0 border-t select-none ${albumCollapsed ? "hidden" : mobileAlbum
              ? "flex-1 grid grid-cols-4 sm:grid-cols-5 md:grid-cols-6 gap-2 p-4 content-start overflow-y-auto"
              : "flex flex-wrap content-start gap-3 px-4 py-3 overflow-y-auto"} ${
              darkMode ? "bg-[#1A1917] border-neutral-800/60" : "bg-white border-neutral-200/50"
            }`}>
              {images.map((image, idx) => {
                const isActive = idx === activeIndex;
                return (
                  <div
                    key={image.id}
                    title={image.name}
                    onClick={() => {
                      setActiveIndex(idx);
                      setHoveredColor(null);
                      setHoveredIndex(null);
                      setPinnedColor(null);
                      setPinnedIndex(null);
                      if (mobileAlbum) setAlbumCollapsed(true);
                    }}
                    className={`relative ${mobileAlbum && !albumCollapsed ? 'aspect-square w-full h-auto' : 'h-16 w-16'} flex-shrink-0 cursor-pointer transition-all border group ${
                      isActive 
                        ? (darkMode ? "border-white ring-2 ring-white" : "border-neutral-950 ring-2 ring-neutral-950") 
                        : (darkMode ? "border-neutral-800 hover:border-neutral-600 bg-neutral-900" : "border-neutral-200 hover:border-neutral-400 bg-neutral-50")
                    }`}
                  >
                    <img
                      src={image.url}
                      alt={image.name}
                      className="w-full h-full object-cover select-none"
                      referrerPolicy="no-referrer"
                      crossOrigin="anonymous"
                    />
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        removeImage(idx);
                      }}
                      className={`absolute top-0 right-0 p-1 transition-opacity rounded-none opacity-0 group-hover:opacity-100 ${
                        darkMode ? "bg-white text-neutral-950" : "bg-neutral-950/90 text-white"
                      }`}
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                );
              })}

              <div
                onClick={() => fileInputRef.current?.click()}
                className={`${mobileAlbum && !albumCollapsed ? 'aspect-square w-full h-auto' : 'h-16 w-16'} flex-shrink-0 border border-dashed flex items-center justify-center cursor-pointer transition-colors ${
                  darkMode 
                    ? "border-neutral-800 hover:border-neutral-600 bg-neutral-900/30 text-neutral-500" 
                    : "border-neutral-300 hover:border-neutral-800 bg-neutral-50 text-neutral-400"
                }`}
              >
                <Plus className="w-5 h-5" />
              </div>
            </div>
          </div>
        )}

      </div>

      {/* DRAG-TO-RESIZE SPLITTER SPLIT PANE HANDLE (Desktop only) */}
      {!isMobile && (
        <div
          onMouseDown={startResizing}
          className={`w-1.5 hover:w-2 active:w-2 h-full cursor-col-resize flex-shrink-0 transition-all duration-150 relative z-50 flex items-center justify-center select-none ${
            isResizing
              ? (darkMode ? "bg-neutral-800" : "bg-neutral-200")
              : "bg-transparent hover:bg-neutral-200/50 dark:hover:bg-neutral-800/50"
          }`}
          title="拖拽调节色卡区宽度"
        >
          {/* Central thin line */}
          <div className={`w-[1px] h-[30%] ${
            darkMode ? "bg-neutral-800" : "bg-neutral-200"
          }`} />
          
          {/* Pill grip handle in center */}
          <div className={`absolute w-[3px] h-8 rounded-full ${
            darkMode ? "bg-neutral-700" : "bg-neutral-300"
          }`} />

          <div className={`w-[1px] h-[30%] ${
            darkMode ? "bg-neutral-800" : "bg-neutral-200"
          }`} />
        </div>
      )}

        {/* 3. RIGHT PALETTE SIDEBAR (Desktop side panel, mobile landscape right panel, mobile portrait stacked bottom section) */}
        <div 
          style={!isMobile ? { width: `${sidebarWidth}px` } : undefined}
          className={`flex flex-col select-none overflow-hidden transition-colors duration-200 ${
            !isMobile 
              ? "flex-shrink-0 border-t-0 border-l h-full" 
              : isLandscape 
                ? "w-[42%] min-w-[270px] max-w-[420px] h-full flex-shrink-0 border-l border-t-0" 
                : "w-full flex-shrink-0 h-[38vh] min-h-[220px] max-h-[340px] border-t"
          } ${
            darkMode ? "bg-[#121212] border-neutral-800/60" : "bg-white border-neutral-200"
          }`}
        >
        
        {/* A. Active Color Detail Pane (Pure, Minimalist - tap here to copy color code) */}
        {(() => {
          const activeCol = pinnedColor || hoveredColor;
          const activeHex = hoveredImagePixelColor || activeCol?.hex;
          const isDarkBar = activeHex ? getLuma(activeHex) < 155 : darkMode;
          const barTextPrimary = isDarkBar ? "text-white" : "text-neutral-950";
          const barTextSecondary = isDarkBar ? "text-white/80" : "text-neutral-900/80";
          const barTextMuted = isDarkBar ? "text-white/50" : "text-neutral-900/50";

          return (
            <div 
              style={activeHex ? { backgroundColor: activeHex } : undefined}
              onClick={(e) => {
                const target = e.target as HTMLElement;
                if (target.closest("button")) return;
                if (activeHex) {
                  if (navigator.clipboard && navigator.clipboard.writeText) {
                    navigator.clipboard.writeText(activeHex).catch(() => {});
                  }
                  if (typeof navigator !== "undefined" && navigator.vibrate) {
                    try { navigator.vibrate(30); } catch {}
                  }
                  setCopiedHex(activeHex);
                  setCopiedIndex("bar-copied");
                  setTimeout(() => setCopiedIndex(null), 1500);
                  setTimeout(() => setCopiedHex(null), 2000);
                }
              }}
              title={activeHex ? "轻触复制色号" : undefined}
              className={`px-3 py-2 sm:p-4 border-b flex items-center justify-between font-mono transition-colors duration-100 flex-shrink-0 select-none ${
                activeHex ? "cursor-pointer active:brightness-95" : ""
              } ${
                activeHex 
                  ? "" 
                  : (darkMode ? "bg-[#1C1C1E] border-neutral-800" : "bg-neutral-50 border-neutral-200")
              }`}
            >
              <div className={`flex items-center gap-1.5 text-xs ${activeHex ? barTextSecondary : "text-neutral-400"}`}>
                <HollowPalette 
                  className="w-4 h-4 transition-colors" 
                  style={{ 
                    color: activeHex 
                      ? (isDarkBar ? "#ffffff" : "#0a0a0a") 
                      : (activeCol?.hex || undefined) 
                  }}
                  color={
                    activeHex 
                      ? (isDarkBar ? "#ffffff" : "#0a0a0a") 
                      : (activeCol?.hex || undefined)
                  }
                  fillColor={
                    activeHex 
                      ? (isDarkBar ? "#ffffff" : "#0a0a0a") 
                      : (activeCol ? activeCol.hex : "none")
                  }
                />
                {!activeHex && (
                  <span className={`font-bold ${darkMode ? "text-neutral-300" : "text-neutral-800"}`}>{palette.length}</span>
                )}
              </div>

              <div className={`flex-1 flex ${(!isMobile && sidebarWidth < 270) ? "justify-start pl-6" : "justify-center"} items-center`}>
                {copiedIndex !== null ? (
                  (() => {
                    const hex = copiedIndex === "extreme-dark"
                      ? extremeColors.darkest?.hex
                      : copiedIndex === "extreme-light"
                        ? extremeColors.lightest?.hex
                        : typeof copiedIndex === "number" && palette[copiedIndex]
                          ? palette[copiedIndex].hex
                          : copiedHex || activeHex;
                    if (!hex) return <span className="text-neutral-300 tracking-widest text-xs">—</span>;
                    return (
                      <div className={`flex items-center gap-1.5 font-mono text-xs font-black animate-pulse ${activeHex ? barTextPrimary : "text-emerald-500"}`}>
                        <Check className={`w-3.5 h-3.5 stroke-[3px] ${activeHex ? (isDarkBar ? "text-emerald-400" : "text-emerald-700") : "text-emerald-500"}`} />
                        <span>{hex}</span>
                        <span className={`text-[10px] font-sans font-bold px-1.5 py-0.5 rounded-none ${
                          isDarkBar ? "bg-white/20 text-white" : "bg-black/10 text-neutral-950"
                        }`}>已复制</span>
                      </div>
                    );
                  })()
                ) : activeHex ? (
                  (() => {
                    const rgb = activeCol?.rgb || hexToRgb(activeHex);
                    const showTwoRows = !isMobile && sidebarWidth < 270;
                    return (
                      <div className={`flex ${showTwoRows ? "flex-col items-start gap-1 text-left" : "flex-row items-center gap-2"} font-mono text-xs font-bold ${barTextPrimary}`}>
                        <div className="flex items-center gap-1.5">
                          <span className="font-black select-all">{activeHex}</span>
                          {pinnedColor && (
                            <span className={`text-[9px] px-1.5 py-0.5 tracking-wider font-bold font-sans ${
                              isDarkBar ? "bg-white text-neutral-950" : "bg-neutral-950 text-white"
                            }`}>PIN</span>
                          )}
                        </div>
                        {rgb && (
                          <>
                            {!showTwoRows && <span className={barTextMuted}>|</span>}
                            <span className={`whitespace-nowrap ${barTextSecondary}`}>({rgb.r}, {rgb.g}, {rgb.b})</span>
                          </>
                        )}
                        {isMobile && (
                          <span className={`text-[9px] font-sans font-bold opacity-60 ml-1 hidden xs:inline`}>轻触复制</span>
                        )}
                      </div>
                    );
                  })()
                ) : (
                  <span className="text-neutral-300 tracking-widest text-xs">—</span>
                )}
              </div>

          {/* View layout mode controls */}
          <div className={`flex items-center border transition-all duration-300 overflow-hidden ${darkMode ? "border-neutral-800 bg-[#1C1C1E]" : "border-neutral-200 bg-white"}`}>
            {/* Slice Mode */}
            <button
              onClick={() => { userChangedViewModeRef.current = true; setViewMode("slice"); }}
              title="Vertical Slice"
              className={`flex justify-center transition-all duration-300 rounded-none overflow-hidden ${
                (hoveredImagePixelColor || hoveredColor || pinnedColor) && viewMode !== "slice" ? "w-0 opacity-0 p-0 border-none" : "w-[26px] opacity-100 p-1.5"
              } ${
                viewMode === "slice" 
                  ? (darkMode ? "bg-white text-neutral-950" : "bg-neutral-950 text-white") 
                  : (darkMode ? "text-neutral-500 hover:text-white" : "text-neutral-400 hover:text-neutral-900")
              }`}
            >
              <Columns className="w-3.5 h-3.5 rotate-90 flex-shrink-0" />
            </button>
            {/* Grid Mode */}
            <button
              onClick={() => { userChangedViewModeRef.current = true; setViewMode("grid"); }}
              title="Grid"
              className={`flex justify-center transition-all duration-300 rounded-none overflow-hidden ${
                (hoveredImagePixelColor || hoveredColor || pinnedColor) && viewMode !== "grid" ? "w-0 opacity-0 p-0 border-l-0" : `w-[26px] opacity-100 p-1.5 ${(hoveredImagePixelColor || hoveredColor || pinnedColor) ? "border-l-0" : "border-l"}`
              } ${
                darkMode ? "border-neutral-800" : "border-neutral-200"
              } ${
                viewMode === "grid" 
                  ? (darkMode ? "bg-white text-neutral-950" : "bg-neutral-950 text-white") 
                  : (darkMode ? "text-neutral-500 hover:text-white" : "text-neutral-400 hover:text-neutral-900")
              }`}
            >
              <Grid className="w-3.5 h-3.5 flex-shrink-0" />
            </button>
            {/* Dolls Mode */}
            <button
              onClick={() => { userChangedViewModeRef.current = true; setViewMode("dolls"); }}
              title="Embroidery Dolls"
              className={`flex justify-center transition-all duration-300 rounded-none overflow-hidden ${
                (hoveredImagePixelColor || hoveredColor || pinnedColor) && viewMode !== "dolls" ? "w-0 opacity-0 p-0 border-l-0" : `w-[26px] opacity-100 p-1.5 ${(hoveredImagePixelColor || hoveredColor || pinnedColor) ? "border-l-0" : "border-l"}`
              } ${
                darkMode ? "border-neutral-800" : "border-neutral-200"
              } ${
                viewMode === "dolls" 
                  ? (darkMode ? "bg-white text-neutral-950" : "bg-neutral-950 text-white") 
                  : (darkMode ? "text-neutral-500 hover:text-white" : "text-neutral-400 hover:text-neutral-900")
              }`}
            >
              <DollsIcon />
            </button>
            {/* Ray Partition Mode */}
            <button
              onClick={() => { userChangedViewModeRef.current = true; setViewMode("pie"); }}
              title="射线切分调色盘 (Ray Partition)"
              className={`flex justify-center transition-all duration-300 rounded-none overflow-hidden ${
                (hoveredImagePixelColor || hoveredColor || pinnedColor) && viewMode !== "pie" ? "w-0 opacity-0 p-0 border-l-0" : `w-[26px] opacity-100 p-1.5 ${(hoveredImagePixelColor || hoveredColor || pinnedColor) ? "border-l-0" : "border-l"}`
              } ${
                darkMode ? "border-neutral-800" : "border-neutral-200"
              } ${
                viewMode === "pie" 
                  ? (darkMode ? "bg-white text-neutral-950" : "bg-neutral-950 text-white") 
                  : (darkMode ? "text-neutral-500 hover:text-white" : "text-neutral-400 hover:text-neutral-900")
              }`}
            >
              <Aperture className="w-3.5 h-3.5 flex-shrink-0" />
            </button>
          </div>
        </div>
        );
      })()}

        {/* B. Scale density quick selector (Responsive: compact horizontal scroll on mobile, 2-row grid on desktop) */}
        <div className={`${isMobile ? "px-3 py-1.5 overflow-x-auto scrollbar-none flex items-center gap-1 flex-shrink-0" : "p-3 flex flex-col gap-1 flex-shrink-0"} border-b select-none transition-colors duration-200 ${
          darkMode ? "bg-[#121212] border-neutral-800/40" : "bg-white border-neutral-100"
        }`}>
          {isMobile ? (
            [4, 8, 12, 16, 20, 24, 32, 40, 48, 64, 80, 96, 128, 160, 200, 256, 320, 384, 448, 512].map((num) => {
              const isSelected = num === scale;
              return (
                <button
                  key={num}
                  onClick={() => setScale(num)}
                  className={`px-2 py-1 font-mono text-[9px] font-black transition-all cursor-pointer border rounded-none text-center flex-shrink-0 ${
                    isSelected 
                      ? (darkMode ? "bg-white text-neutral-950 border-white" : "bg-neutral-950 text-white border-neutral-950") 
                      : (darkMode 
                          ? "bg-[#1C1C1E] text-neutral-500 border-neutral-800/60 hover:border-neutral-600 hover:text-white" 
                          : "bg-white text-neutral-400 border-neutral-200 hover:border-neutral-400 hover:text-neutral-950")
                  }`}
                >
                  {num}
                </button>
              );
            })
          ) : (
            <>
              {/* Row 1: Low-to-Medium scales */}
              <div className="grid grid-cols-10 gap-0.5 w-full">
                {[4, 8, 12, 16, 20, 24, 32, 40, 48, 64].map((num) => {
                  const isSelected = num === scale;
                  return (
                    <button
                      key={num}
                      onClick={() => setScale(num)}
                      className={`py-1.5 font-mono text-[9px] font-black transition-all cursor-pointer border rounded-none text-center ${
                        isSelected 
                          ? (darkMode ? "bg-white text-neutral-950 border-white" : "bg-neutral-950 text-white border-neutral-950") 
                          : (darkMode 
                              ? "bg-[#1C1C1E] text-neutral-500 border-neutral-800/60 hover:border-neutral-600 hover:text-white" 
                              : "bg-white text-neutral-400 border-neutral-200 hover:border-neutral-400 hover:text-neutral-950")
                      }`}
                    >
                      {num}
                    </button>
                  );
                })}
              </div>

              {/* Row 2: Medium-to-High scales */}
              <div className="grid grid-cols-10 gap-0.5 w-full">
                {[80, 96, 128, 160, 200, 256, 320, 384, 448, 512].map((num) => {
                  const isSelected = num === scale;
                  return (
                    <button
                      key={num}
                      onClick={() => setScale(num)}
                      className={`py-1.5 font-mono text-[9px] font-black transition-all cursor-pointer border rounded-none text-center ${
                        isSelected 
                          ? (darkMode ? "bg-white text-neutral-950 border-white" : "bg-neutral-950 text-white border-neutral-950") 
                          : (darkMode 
                              ? "bg-[#1C1C1E] text-neutral-500 border-neutral-800/60 hover:border-neutral-600 hover:text-white" 
                              : "bg-white text-neutral-400 border-neutral-200 hover:border-neutral-400 hover:text-neutral-950")
                      }`}
                    >
                      {num}
                    </button>
                  );
                })}
              </div>
            </>
          )}
        </div>

        {/* C. Dynamic Swatches Render Box (Vertical accordion in Slice, dense Grid, or Embroidery Dolls/Pie Chart) */}
        <div 
          ref={gridContainerRef}
          className={`flex-1 w-full relative min-h-0 transition-all duration-200 overflow-hidden ${
            darkMode ? "bg-[#121212]" : "bg-white"
          }`}
        >
          {palette.length > 0 && (
            <div className="w-full h-full flex flex-col justify-start">
              
              {/* MODE A: SLICE BANDS (FLUID VERTICAL SPRING SQUEEZE) */}
              {viewMode === "slice" && (
                <div className={`w-full h-full ${!isMobile ? "min-h-0" : "min-h-[240px]"} flex-1 flex flex-col select-none overflow-hidden transition-colors ${
                  darkMode ? "bg-[#1C1C1E]" : "bg-neutral-50"
                }`}>
                  {palette.map((color, idx) => (
                    <motion.div
                      id={`swatch-col-${idx}`}
                      key={`${color.hex}-${idx}`}
                      onMouseEnter={() => handleSwatchHover(color, idx)}
                      onMouseLeave={() => handleSwatchHover(null, idx)}
                      onClick={() => copyColor(color, idx)}
                      className={`relative flex-grow w-full cursor-pointer border-b last:border-b-0 flex items-center justify-center ${
                        darkMode ? "border-white/5" : "border-black/5"
                      }`}
                      style={{ backgroundColor: color.hex }}
                      whileHover={{ flexGrow: 3.5 }}
                      transition={{ duration: 0.1, ease: "easeOut" }}
                    >
                      {hoveredIndex === idx && (
                        <span 
                          className={`relative z-50 text-base sm:text-lg md:text-xl lg:text-2xl select-none pointer-events-none transition-all ${
                            copiedIndex === idx
                              ? "text-emerald-500 font-bold"
                              : (color.rgb.r * 0.299 + color.rgb.g * 0.587 + color.rgb.b * 0.114 > 160
                                ? "text-neutral-950"
                                : "text-white")
                          }`}
                          style={{
                            fontFamily: "'Pixelify Sans', sans-serif",
                            fontWeight: "bold",
                            textShadow: "none",
                          }}
                        >
                          {copiedIndex === idx ? "COPIED" : color.hex}
                        </span>
                      )}
                    </motion.div>
                  ))}
                </div>
              )}

              {/* MODE B: COMPACT GRID BLOCKS with adaptive sizes fitting sidebar perfectly without scrolling */}
              {viewMode === "grid" && (() => {
                const total = palette.length;
                if (total === 0) return null;

                const W = gridDimensions.width;
                const H = gridDimensions.height;

                // Find a cols count such that the individual cell aspect ratio (cell width / cell height)
                // is as close to a comfortable landscape ratio (e.g., 1.15) as possible.
                let bestCols = 1;
                let bestRows = total;
                let minDiff = Infinity;
                const targetCellRatio = 1.15;

                for (let c = 1; c <= total; c++) {
                  const r = Math.ceil(total / c);
                  const cellW = W / c;
                  const cellH = H / r;
                  const cellRatio = cellW / cellH;
                  const diff = Math.abs(cellRatio - targetCellRatio);
                  if (diff < minDiff) {
                    minDiff = diff;
                    bestCols = c;
                    bestRows = r;
                  }
                }

                const cols = bestCols;
                const rows = bestRows;

                return (
                  <div 
                    className="w-full h-full grid select-none p-0 overflow-hidden"
                    style={{
                      gridTemplateColumns: `repeat(${cols}, 1fr)`,
                      gridTemplateRows: `repeat(${rows}, 1fr)`,
                      gap: "0"
                    }}
                  >
                    {palette.map((color, idx) => {
                      const isHovered = hoveredIndex === idx;
                      return (
                        <div
                          id={`swatch-col-${idx}`}
                          key={`${color.hex}-${idx}`}
                          onMouseEnter={() => handleSwatchHover(color, idx)}
                          onMouseLeave={() => handleSwatchHover(null, idx)}
                          onClick={() => copyColor(color, idx)}
                          className={`w-full h-full cursor-pointer transition-all flex items-center justify-center ${
                            isHovered 
                              ? (darkMode ? "scale-105 border border-white z-10 ring-2 ring-white/20" : "scale-105 border border-neutral-950/20 z-10 ring-2 ring-black/5") 
                              : ""
                          }`}
                          style={{ backgroundColor: color.hex }}
                          title={color.hex}
                        >
                          {copiedIndex === idx && (
                            <span className="text-[9px] font-mono font-bold px-1 py-0.2 rounded bg-emerald-500 text-white select-none pointer-events-none shadow-xs">
                              COPIED
                            </span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                );
              })()}

              {/* MODE C: CLASSIC EMBROIDERY FOLK DOLLS ROW WITH ZERO BORDER/MARGINS AND FULL CONTAINER COVERAGE */}
              {viewMode === "dolls" && (() => {
                const total = palette.length;
                if (total === 0) return null;

                // Dynamically compute rows and columns to keep columns per row balanced ("一排别太多")
                // On mobile portrait, prioritize fewer rows (e.g. 16 -> 8x2) to save vertical space ("节约空间")
                const isMobilePortrait = isMobile && !isLandscape;
                const effectiveW = gridDimensions.width > 0 ? gridDimensions.width : (typeof window !== "undefined" ? window.innerWidth : 360);
                const effectiveH = gridDimensions.height > 0 ? gridDimensions.height : 220;
                const { rows, cols } = getMobileDollsDimensions(
                  total,
                  isMobilePortrait,
                  effectiveW,
                  effectiveH
                );
                
                // Fine-tuned proportions to ensure no distortion and perfect hand-holding
                const dollWidth = 12;
                const dollHeight = 16;
                const gapX = 0; // Hand-in-hand: zero horizontal gap so dolls hold hands horizontally!
                const gapY = isMobilePortrait ? 2.5 : 3.5; // Compact gaps between rows to save vertical space
                const padding = 2; // Tight padding to maximize doll size and eliminate wasted empty space

                const viewWidth = cols * dollWidth + padding * 2;
                const viewHeight = rows * dollHeight + (rows - 1) * gapY + padding * 2;

                return (
                  <div className={`w-full h-full p-1.5 flex items-center justify-center select-none overflow-hidden transition-colors duration-200 ${
                    darkMode ? "bg-[#090909]/40" : "bg-[#FAF9F5]/40"
                  }`}>
                    <style dangerouslySetInnerHTML={{ __html: `
                      @keyframes doll-outline-draw {
                        0% {
                          stroke-dashoffset: var(--outline-len);
                        }
                        100% {
                          stroke-dashoffset: 0;
                        }
                      }
                      .animate-doll-outline {
                        stroke-dasharray: var(--outline-len);
                        stroke-dashoffset: var(--outline-len);
                        animation: doll-outline-draw 0.6s ease-out forwards;
                      }
                    `}} />
                    <svg
                      viewBox={`0 0 ${viewWidth} ${viewHeight}`}
                      className="w-full h-full block animate-fade-in"
                      preserveAspectRatio="xMidYMid meet"
                      style={{ 
                        imageRendering: "pixelated",
                      }}
                    >
                      {palette.map((color, originalIdx) => {
                        const rowIdx = Math.floor(originalIdx / cols);
                        const colIdx = originalIdx % cols;

                        // Alternating boy and girl
                        const isBoy = colIdx % 2 === 0;
                        const matrix = isBoy ? BOY_MATRIX : GIRL_MATRIX;

                        // Alternating upright vs upside down per row (一排正一排倒)
                        const isUpsideDown = rowIdx % 2 === 1;

                        const offsetX = padding + colIdx * (dollWidth + gapX);
                        const offsetY = padding + rowIdx * (dollHeight + gapY);

                        const isHovered = hoveredIndex === originalIdx;
                        const outline = getDollOutlinePath(matrix, isUpsideDown, offsetX, offsetY);

                        return (
                          <g
                            id={`swatch-col-${originalIdx}`}
                            key={`doll-grid-${originalIdx}`}
                            className="cursor-pointer transition-all duration-150"
                            onMouseEnter={() => handleSwatchHover(color, originalIdx)}
                            onMouseLeave={() => handleSwatchHover(null, originalIdx)}
                            onClick={() => copyColor(color, originalIdx)}
                            style={{ opacity: hoveredIndex !== null && !isHovered ? 0.45 : 1 }}
                          >
                            {/* The Doll Pixels */}
                            {matrix.map((row, y) =>
                              row.map((val, x) => {
                                if (val === 1) {
                                  const renderY = isUpsideDown ? (15 - y) : y;
                                  return (
                                    <rect
                                      key={`pixel-${originalIdx}-${y}-${x}`}
                                      x={offsetX + x}
                                      y={offsetY + renderY}
                                      width="1.05"
                                      height="1.05"
                                      fill={color.hex}
                                    />
                                  );
                                }
                                return null;
                              })
                            )}

                            {/* Hover precise silhouette outline with custom spring-bounce closed loop animation */}
                            {isHovered && (
                              <path
                                d={outline.d}
                                fill="none"
                                stroke={darkMode ? "#ffffff" : "#121212"}
                                strokeWidth="0.15"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                className="animate-doll-outline"
                                style={{
                                  "--outline-len": outline.length,
                                  pointerEvents: "none",
                                } as React.CSSProperties}
                              />
                            )}
                          </g>
                        );
                      })}
                    </svg>
                  </div>
                );
              })()}

              {/* MODE D: RAY PARTITION PANEL VIEW (整块面板 射线延伸切分) */}
              {viewMode === "pie" && (() => {
                const W = Math.max(gridDimensions.width || 360, 120);
                const H = Math.max(gridDimensions.height || 400, 120);
                const sectors = computeRayPartition(palette, W, H, rayFocalRatio.x, rayFocalRatio.y);
                const cx = W * rayFocalRatio.x;
                const cy = H * rayFocalRatio.y;

                const handlePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
                  const rect = e.currentTarget.getBoundingClientRect();
                  const px = (e.clientX - rect.left) / rect.width;
                  const py = (e.clientY - rect.top) / rect.height;
                  const dist = Math.hypot(px - rayFocalRatio.x, py - rayFocalRatio.y);
                  if (dist < 0.12 || e.shiftKey) {
                    isDraggingFocalRef.current = true;
                    e.currentTarget.setPointerCapture(e.pointerId);
                    setRayFocalRatio({
                      x: Math.max(0.02, Math.min(0.98, px)),
                      y: Math.max(0.02, Math.min(0.98, py)),
                    });
                  }
                };

                const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
                  if (!isDraggingFocalRef.current) return;
                  const rect = e.currentTarget.getBoundingClientRect();
                  const px = (e.clientX - rect.left) / rect.width;
                  const py = (e.clientY - rect.top) / rect.height;
                  setRayFocalRatio({
                    x: Math.max(0.02, Math.min(0.98, px)),
                    y: Math.max(0.02, Math.min(0.98, py)),
                  });
                };

                const handlePointerUp = (e: React.PointerEvent<SVGSVGElement>) => {
                  if (isDraggingFocalRef.current) {
                    isDraggingFocalRef.current = false;
                    try {
                      e.currentTarget.releasePointerCapture(e.pointerId);
                    } catch {}
                  }
                };

                return (
                  <div className={`w-full h-full relative select-none overflow-hidden transition-colors ${
                    darkMode ? "bg-[#121212]" : "bg-[#FAF9F5]"
                  }`}>
                    <svg
                      viewBox={`0 0 ${W} ${H}`}
                      className="w-full h-full block cursor-crosshair"
                      preserveAspectRatio="none"
                      onPointerDown={handlePointerDown}
                      onPointerMove={handlePointerMove}
                      onPointerUp={handlePointerUp}
                      onPointerCancel={handlePointerUp}
                    >
                      {sectors.map((sector) => {
                        const idx = sector.index;
                        const isHovered = hoveredIndex === idx;
                        const isColLight = getLuma(sector.color.hex) > 140;

                        return (
                          <g key={`${sector.color.hex}-${idx}`}>
                            <path
                              id={`swatch-col-${idx}`}
                              d={sector.pathString}
                              fill={sector.color.hex}
                              onMouseEnter={() => handleSwatchHover(sector.color, idx)}
                              onMouseLeave={() => handleSwatchHover(null, idx)}
                              onClick={() => copyColor(sector.color, idx)}
                              className="cursor-pointer transition-colors duration-150"
                              style={{
                                stroke: isHovered 
                                  ? (darkMode ? "#ffffff" : "#000000") 
                                  : (darkMode ? "rgba(255,255,255,0.12)" : "rgba(0,0,0,0.08)"),
                                strokeWidth: isHovered ? 2.5 : 0.8,
                                strokeLinejoin: "miter",
                              }}
                            >
                              <title>{`${sector.color.hex} (${(sector.proportion * 100).toFixed(1)}%)`}</title>
                            </path>

                            {/* Hex Label for prominent slices */}
                            {sector.proportion > 0.045 && (
                              <text
                                x={sector.midPoint[0]}
                                y={sector.midPoint[1]}
                                textAnchor="middle"
                                dominantBaseline="central"
                                fill={isColLight ? "#000000" : "#ffffff"}
                                className="font-mono font-bold text-[10px] pointer-events-none select-none"
                                style={{
                                  textShadow: isColLight 
                                    ? "0 0 3px rgba(255,255,255,0.8)" 
                                    : "0 0 4px rgba(0,0,0,0.8)",
                                  opacity: isHovered ? 1 : 0.82,
                                }}
                              >
                                {sector.color.hex}
                              </text>
                            )}
                          </g>
                        );
                      })}

                      {/* Interactive Ray Center Focal Node */}
                      <g 
                        className="cursor-move"
                        onDoubleClick={(e) => {
                          e.stopPropagation();
                          setRayFocalRatio({ x: 0.5, y: 0.5 });
                        }}
                      >
                        <circle
                          cx={cx}
                          cy={cy}
                          r={6}
                          fill={darkMode ? "#ffffff" : "#000000"}
                          stroke={darkMode ? "#1C1C1E" : "#ffffff"}
                          strokeWidth={2}
                          className="drop-shadow-md hover:scale-125 transition-transform"
                        >
                          <title>可拖拽移动射线汇聚原点 / 双击居中复位</title>
                        </circle>
                        <circle
                          cx={cx}
                          cy={cy}
                          r={2}
                          fill={darkMode ? "#000000" : "#ffffff"}
                        />
                      </g>
                    </svg>

                    {/* Reset focal point button if offset */}
                    {(Math.abs(rayFocalRatio.x - 0.5) > 0.05 || Math.abs(rayFocalRatio.y - 0.5) > 0.05) && (
                      <button
                        onClick={() => setRayFocalRatio({ x: 0.5, y: 0.5 })}
                        className={`absolute bottom-2 right-2 z-30 px-2 py-0.5 rounded-full text-[10px] font-mono border shadow-sm transition-all cursor-pointer ${
                          darkMode 
                            ? "bg-[#1C1C1E]/90 text-neutral-300 border-neutral-700 hover:text-white" 
                            : "bg-white/90 text-neutral-700 border-neutral-200 hover:text-black"
                        }`}
                        title="双击中心原点或点击复位至面板正中心"
                      >
                        焦点复位
                      </button>
                    )}
                  </div>
                );
              })()}
            </div>
          )}
        </div>
      </div>
    </div>

      {/* ================================================================ */}
      {/* 4. PRECISION PIXEL ORIGIN CONNECTION LINE OVERLAY                 */}
      {/* ================================================================ */}
      {connectionLine && (
        <svg className="fixed inset-0 w-full h-full pointer-events-none z-30 drop-shadow-md">
          {/* Background contrasting line for visibility over similar colors */}
          <line
            id="precision-line-bg"
            x1={connectionLine.x1}
            y1={connectionLine.y1}
            x2={connectionLine.x2}
            y2={connectionLine.y2}
            stroke={darkMode ? "rgba(0,0,0,0.5)" : "rgba(255,255,255,0.7)"}
            strokeWidth="3"
            strokeLinecap="square"
          />

          {/* Straight connector line of the exact color */}
          <line
            id="precision-line"
            x1={connectionLine.x1}
            y1={connectionLine.y1}
            x2={connectionLine.x2}
            y2={connectionLine.y2}
            stroke={connectionLine.color}
            strokeWidth="1.5"
            strokeLinecap="square"
          />

          {/* Micro outer target high-contrast visual pinpoint */}
          <circle
            id="precision-c1"
            cx={connectionLine.x1}
            cy={connectionLine.y1}
            r="5"
            fill="none"
            stroke={connectionLine.color}
            strokeWidth="1.2"
          />
          <circle
            id="precision-c2"
            cx={connectionLine.x1}
            cy={connectionLine.y1}
            r="1.5"
            fill={connectionLine.color}
          />
          
          {/* Clear endpoint on the color card side */}
          <circle
            id="precision-c3"
            cx={connectionLine.x2}
            cy={connectionLine.y2}
            r="3"
            fill={connectionLine.color}
            stroke={darkMode ? "#000" : "#fff"}
            strokeWidth="1.5"
          />

          {/* Nine-tone Coordinate Pill Badge */}
          {(() => {
            const coord = connectionLine.nineToneCoord || [0, 0];
            const [ds, dl] = coord;
            const isOriginal = ds === 0 && dl === 0;
            
            // Do not show anything on the connection line for the original color
            if (isOriginal) return null;
            
            const formatVal = (n: number) => n > 0 ? `+${n}` : n < 0 ? `${n}` : "0";
            const labelText = `${formatVal(ds)},${formatVal(dl)}`;
            
            // Calculate midpoint
            const midX = (connectionLine.x1 + connectionLine.x2) / 2;
            const midY = (connectionLine.y1 + connectionLine.y2) / 2;
            
            const textWidth = 38;
            const bgWidth = textWidth;
            const bgHeight = 16;
            const rx = 8; // fully rounded pill
            
            return (
              <g transform={`translate(${midX - bgWidth / 2}, ${midY - bgHeight / 2})`}>
                {/* Drop shadow or contrast outline */}
                <rect
                  x="-1"
                  y="-1"
                  width={bgWidth + 2}
                  height={bgHeight + 2}
                  rx={rx + 1}
                  fill={darkMode ? "#000000" : "#FFFFFF"}
                  className="opacity-40"
                />
                <rect
                  width={bgWidth}
                  height={bgHeight}
                  rx={rx}
                  fill={darkMode ? "#1C1C1E" : "#1A1917"}
                  stroke={darkMode ? "#444446" : "#E5E5EA"}
                  strokeWidth="1"
                />
                <text
                  x={bgWidth / 2}
                  y={bgHeight / 2 + 1}
                  dominantBaseline="middle"
                  textAnchor="middle"
                  fill="#FFFFFF"
                  className="font-mono text-[9px] font-black select-none tracking-wider"
                >
                  {labelText}
                </text>
              </g>
            );
          })()}
        </svg>
      )}

      {/* Elegant Toast notification for copy feedback */}
      <AnimatePresence>
        {copiedHex && (
          <motion.div
            initial={{ opacity: 0, y: 16, x: "-50%" }}
            animate={{ opacity: 1, y: 0, x: "-50%" }}
            exit={{ opacity: 0, y: 12, x: "-50%" }}
            transition={{ duration: 0.15, ease: "easeOut" }}
            className={`fixed bottom-8 left-1/2 z-50 flex items-center gap-2 px-4 py-2.5 rounded-full shadow-lg font-mono text-xs font-bold tracking-wider select-none border ${
              darkMode 
                ? "bg-white text-neutral-950 border-neutral-200" 
                : "bg-neutral-900 text-white border-neutral-850"
            }`}
          >
            <Check className="w-3.5 h-3.5 text-emerald-500 stroke-[3px]" />
            <span>
              {copiedHex === "IMAGE_COPIED" || copiedHex === "ALL_COLORS"
                ? "COPIED" 
                : `已复制色号: ${copiedHex}`}
            </span>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Donate Modal / 打赏二维码弹窗 */}
      <AnimatePresence>
        {showDonateModal && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
            {/* Backdrop */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setShowDonateModal(false)}
              className="absolute inset-0 bg-black/60 backdrop-blur-xs"
            />

            {/* Modal Window Wrapper */}
            <div className="relative z-10 flex flex-col items-end">
              {/* Close Button */}
              <button
                onClick={() => setShowDonateModal(false)}
                className="mb-3 w-10 h-10 flex items-center justify-center rounded-full bg-black/50 hover:bg-black/70 border border-white/10 text-white/90 hover:text-white transition-all duration-200 cursor-pointer backdrop-blur-md"
                title="Close"
              >
                <X className="w-5 h-5" />
              </button>

              <motion.div
                initial={{ opacity: 0, scale: 0.95, y: 15 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.95, y: 15 }}
                transition={{ type: "spring", duration: 0.4 }}
                className="relative w-[85vw] max-w-[420px] aspect-square rounded-none shadow-2xl overflow-hidden z-10"
              >
                {/* The entire contents is ONLY the pure image art */}
                <div className="w-full h-full bg-black flex items-center justify-center relative">
                  {/* 用户的真实打赏图片 */}
                  <img src={myQrCode} alt="Buy Me A Coffee QR Code" className="w-full h-full object-contain relative z-10" />
                </div>
              </motion.div>
            </div>
          </div>
        )}
      </AnimatePresence>

    </div>
  );
  return wikiEmbed ? <main className="flex h-dvh flex-col">
    <WikiPaletteBar images={images} palette={palette} busy={isExtracting} imageRevision={imageRevision} onSource={acceptWikiImage} />
    {workspace}
  </main> : workspace;
}
