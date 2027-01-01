import QRCode from 'qrcode';

/** A QR code as SVG: black modules on a white square of `side`, `quiet` modules of margin. */
export function qrPath(url: string, x: number, y: number, side: number, quiet = 2): string {
  const qr = QRCode.create(url, { errorCorrectionLevel: 'M' });
  const n = qr.modules.size;
  const cell = side / (n + quiet * 2);
  let d = '';
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (qr.modules.get(r, c)) d += `M${(x + (c + quiet) * cell).toFixed(2)} ${(y + (r + quiet) * cell).toFixed(2)}h${cell.toFixed(2)}v${cell.toFixed(2)}h-${cell.toFixed(2)}z`;
    }
  }
  return `<rect x="${x}" y="${y}" width="${side}" height="${side}" fill="#ffffff"/><path d="${d}" fill="#000000"/>`;
}
