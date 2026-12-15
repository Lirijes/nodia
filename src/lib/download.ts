/**
 * Sparar en Blob som fil via en tillfällig länk. Används för nedladdningar som kräver
 * Authorization-header (en vanlig <a href> kan inte skicka med access token).
 */
export function saveBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  link.rel = "noopener";
  document.body.append(link);
  link.click();
  link.remove();
  // Ge webbläsaren tid att starta nedladdningen innan URL:en släpps.
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
