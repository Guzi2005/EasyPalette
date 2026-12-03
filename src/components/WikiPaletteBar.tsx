import {useEffect, useState, type RefObject} from "react";
import type {PaletteColor, UploadedImage} from "../types";
import {loadImage} from "../utils/colorExtractor";

export const wikiEmbed = window.parent !== window && new URLSearchParams(location.search).get("embed") === "1";

function wikiImage(value: unknown): string | null {
  if (typeof value !== "string") return null;
  if (/^data:image\/(?:png|jpeg|gif|webp|avif);base64,[A-Za-z0-9+/]+={0,2}$/.test(value)) return value;
  if (!/^\/(?:assets|media)\//.test(value)) return null;
  try {
    const parts = value.slice(1).split("/").map(decodeURIComponent);
    if (parts.some(part => !part || part === "." || part === ".." || /[%/\\?#\u0000-\u001f]/.test(part))) return null;
    return /\.(?:png|jpe?g|gif|webp|avif)$/i.test(parts.at(-1)!) ? value : null;
  } catch {
    return null;
  }
}

type Props = {
  images: UploadedImage[];
  palette: PaletteColor[];
  busy: boolean;
  imageRevision: RefObject<number>;
  onSource: (image: HTMLImageElement, url: string, name: string) => void;
};

export function WikiPaletteBar({images, palette, busy, imageRevision, onSource}: Props) {
  const [name, setName] = useState("图片配色");
  const [status, setStatus] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let active = true;
    let request = 0;
    async function receive(event: MessageEvent) {
      if (event.source !== window.parent || event.origin !== location.origin) return;
      const message = event.data;
      if (message?.type === "ww-swatches-result") {
        if (typeof message.message === "string") setStatus(message.message);
        return;
      }
      if (message?.type !== "ww-swatches-image") return;
      const id = ++request;
      const url = wikiImage(message.url);
      if (!url) {
        setLoading(false);
        setStatus("无法读取此图片路径。");
        return;
      }
      const revision = ++imageRevision.current;
      const title = String(message.name || "图片配色").trim().slice(0, 100) || "图片配色";
      setStatus("正在读取参考图…");
      setLoading(true);
      try {
        const image = await loadImage(url);
        if (!active || request !== id || imageRevision.current !== revision) return;
        onSource(image, url, title);
        setName(title);
        setStatus("");
      } catch {
        if (active && request === id && imageRevision.current === revision) setStatus("参考图读取失败，可重新上传图片。");
      } finally {
        if (active && request === id) {
          setLoading(false);
          if (imageRevision.current !== revision) setStatus("");
        }
      }
    }
    window.addEventListener("message", receive);
    window.parent.postMessage({type:"ww-swatches-ready"}, location.origin);
    return () => {
      active = false;
      window.removeEventListener("message", receive);
    };
  }, [imageRevision, onSource]);

  function submit(type: "ww-swatches-save" | "ww-swatches-edit") {
    const colors = [...new Set(palette.map(color => color.hex.toUpperCase()))];
    if (!name.trim() || !colors.length || colors.length > 512 || colors.some(color => !/^#[0-9A-F]{6}$/.test(color))) {
      setStatus("请输入名称，并选择 1–512 种颜色。");
      return;
    }
    const source = images.length === 1 && images[0].id === "wiki-source" ? images[0].url : "";
    window.parent.postMessage({
      type, name:name.trim(), payload:{schema:"ww-color-set", version:1, colors},
      sourceImage:source.startsWith("/") ? source : null
    }, location.origin);
  }

  const disabled = loading || busy || !palette.length || !name.trim();
  return <header className="flex flex-wrap items-center gap-2 border-b border-neutral-300 bg-stone-50 px-3 py-2 text-sm text-neutral-900">
    <label className="flex items-center gap-2">色卡名称
      <input className="w-36 border border-neutral-400 bg-white px-2 py-1" value={name} maxLength={100} onChange={event => setName(event.target.value)} />
    </label>
    <button type="button" className="border border-neutral-500 px-2 py-1 disabled:opacity-40" disabled={disabled} onClick={() => submit("ww-swatches-edit")}>编辑颜色</button>
    <button type="button" className="bg-neutral-900 px-2 py-1 text-white disabled:opacity-40" disabled={disabled} onClick={() => submit("ww-swatches-save")}>存入素材柜</button>
    <span role="status">{status}</span>
  </header>;
}
