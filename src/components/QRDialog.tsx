import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import coffeeImage from "../QRcode.png";
import shareImage from "../site-qr.png";

export function QRDialog({ kind, onClose }: { kind: "coffee" | "share"; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [attempt, setAttempt] = useState(0);
  const [failed, setFailed] = useState(false);
  const share = kind === "share";
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);

  const title = share ? "分享" : "Buy Me a Coffee";
  const src = share ? shareImage : coffeeImage;
  const closeButton = <button type="button" className="qr-close" aria-label="关闭" onClick={onClose} autoFocus><X size={18}/></button>;
  return <dialog ref={ref} className="gleaner-qr-dialog" aria-label={title} data-export-exclude
    onCancel={event => { event.preventDefault(); onClose(); }}
    onClick={event => { if (event.target === ref.current) onClose(); }}>
    <section>
      {!share && <header><strong>{title}</strong>{closeButton}</header>}
      {failed ? <div role="status" className="qr-retry">图片加载失败
        <button onClick={() => { setAttempt(value => value + 1); setFailed(false); }}>重新加载</button>
      </div> : <img src={attempt && !src.startsWith("data:") ? src + "?retry=" + attempt : src}
        alt={share ? "拾色者独立站二维码" : "Buy Me A Coffee QR Code"} onError={() => setFailed(true)} />}
      {share && <footer><a href="https://gleaner.art.fluorescentmice.fun/">gleaner.art.fluorescentmice.fun</a>{closeButton}</footer>}
    </section>
  </dialog>;
}
