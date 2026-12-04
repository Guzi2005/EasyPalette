import { useEffect, useId, useRef, useState } from "react";
import { Camera, Check, Copy, Download, Image as ImageIcon, Plus, Share2, Trash2 } from "lucide-react";
import "./toolbar.css";

type ToolbarProps = {
  vertical: boolean;
  darkMode: boolean;
  hasImages: boolean;
  copiedAll: boolean;
  onUpload: () => void;
  onCopy: () => void;
  onClear: () => void;
  onDownload: () => void;
  onScreenshot: () => void;
  onShare: () => void;
};

export function ToolbarActions({
  vertical, darkMode, hasImages, copiedAll,
  onUpload, onCopy, onClear, onDownload, onScreenshot, onShare,
}: ToolbarProps) {
  const [open, setOpen] = useState<"closed" | "hover" | "pinned">("closed");
  const disclosure = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const panelId = useId();
  const expanded = open !== "closed" && hasImages;

  useEffect(() => {
    if (!expanded) return;
    function outside(event: PointerEvent) {
      if (!disclosure.current?.contains(event.target as Node)) setOpen("closed");
    }
    function escape(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      if (disclosure.current?.contains(document.activeElement)) trigger.current?.focus();
      setOpen("closed");
    }
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [expanded]);

  function select(action: () => void) {
    setOpen("closed");
    trigger.current?.focus({ preventScroll: true });
    action();
  }

  return (
    <div className="gleaner-actions" role="group" aria-label="图片操作" data-vertical={vertical} data-dark={darkMode}>
      <button type="button" title="添加图片" aria-label="添加图片" onClick={onUpload}><Plus /></button>
      {hasImages && <>
        <button type="button" title="复制所有色值" aria-label="复制所有色值" onClick={onCopy}>
          {copiedAll ? <Check className="text-emerald-500" /> : <Copy />}
        </button>
        <div
          ref={disclosure}
          className="gleaner-download"
          onPointerEnter={event => {
            if (event.pointerType === "mouse") setOpen(state => state === "closed" ? "hover" : state);
          }}
          onPointerLeave={event => {
            if (event.pointerType === "mouse") setOpen(state => state === "hover" ? "closed" : state);
          }}
          onBlur={event => {
            if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOpen("closed");
          }}
        >
          <button type="button" title="下载" aria-label="下载" aria-expanded={expanded} aria-controls={panelId} ref={trigger}
            onClick={() => setOpen(state => state === "pinned" ? "closed" : "pinned")}>
            <Download />
          </button>
          {expanded && (
            <div className="gleaner-download-position" data-export-exclude="">
              <div id={panelId} role="group" aria-label="下载选项" className="gleaner-download-options">
                <button type="button" title="下载色卡" aria-label="下载色卡" onClick={() => select(onDownload)}><ImageIcon /></button>
                <button type="button" title="下载截图" aria-label="下载截图" onClick={() => select(onScreenshot)}><Camera /></button>
              </div>
            </div>
          )}
        </div>
      </>}
      <button type="button" title="分享" aria-label="分享" onClick={onShare}><Share2 /></button>
      {hasImages && <button type="button" title="清空图片" aria-label="清空图片" onClick={onClear} className="gleaner-clear"><Trash2 /></button>}
    </div>
  );
}
