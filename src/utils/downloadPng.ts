export async function downloadPng(canvas: HTMLCanvasElement, filename: string, copyToClipboard = false) {
  const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob(
    data => data ? resolve(data) : reject(new Error("无法生成 PNG。")), "image/png"
  ));
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  try {
    link.click();
  } finally {
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }
  if (copyToClipboard && typeof ClipboardItem !== "undefined" && navigator.clipboard?.write) {
    try {
      void navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]).catch(() => {});
    } catch {
      // Browsers may restrict clipboard writes after the download has started.
    }
  }
}
