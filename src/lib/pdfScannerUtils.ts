export type ScanFilterMode = 'original' | 'documento' | 'pb';

export interface ScannedPage {
  id: string;
  rawDataUrl: string;
  rotation: number; // 0, 90, 180, 270
  filter: ScanFilterMode;
  processedDataUrl: string;
  width: number;
  height: number;
}

export function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Falha ao ler a imagem selecionada.'));
    reader.readAsDataURL(file);
  });
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Não foi possível processar a imagem.'));
    img.src = src;
  });
}

export async function renderProcessedScan(
  rawDataUrl: string,
  rotation: number,
  filter: ScanFilterMode,
  maxDimension = 1650,
): Promise<{ dataUrl: string; width: number; height: number }> {
  const img = await loadImage(rawDataUrl);
  const rotated = rotation % 180 !== 0;

  let srcW = img.naturalWidth || img.width;
  let srcH = img.naturalHeight || img.height;

  const largest = Math.max(srcW, srcH);
  const scale = largest > maxDimension ? maxDimension / largest : 1;
  srcW = Math.max(1, Math.round(srcW * scale));
  srcH = Math.max(1, Math.round(srcH * scale));

  const canvas = document.createElement('canvas');
  canvas.width = rotated ? srcH : srcW;
  canvas.height = rotated ? srcW : srcH;

  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Navegador não suporta processamento de imagem.');

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.save();
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.rotate((rotation * Math.PI) / 180);
  ctx.drawImage(img, -srcW / 2, -srcH / 2, srcW, srcH);
  ctx.restore();

  if (filter !== 'original') {
    const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const data = imageData.data;

    for (let i = 0; i < data.length; i += 4) {
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];

      if (filter === 'documento') {
        // Realça nitidez de texto e clareia fundo de papel fotografado
        const lum = 0.299 * r + 0.587 * g + 0.114 * b;
        const boosted = Math.max(0, Math.min(255, (lum - 128) * 1.48 + 148));
        data[i] = boosted;
        data[i + 1] = boosted;
        data[i + 2] = boosted;
      } else {
        // Preto e branco nítido de documento
        const lum = 0.299 * r + 0.587 * g + 0.114 * b;
        const bw = lum > 152 ? 255 : Math.max(0, lum * 0.55);
        data[i] = bw;
        data[i + 1] = bw;
        data[i + 2] = bw;
      }
    }
    ctx.putImageData(imageData, 0, 0);
  }

  return {
    dataUrl: canvas.toDataURL('image/jpeg', 0.84),
    width: canvas.width,
    height: canvas.height,
  };
}

function dataUrlToBytes(dataUrl: string): Uint8Array {
  const base64 = dataUrl.split(',')[1] || '';
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

/**
 * Gera um arquivo PDF-1.4 A4 real (multi-página) a partir de imagens JPEG digitalizadas,
 * sem depender de bibliotecas externas pesadas.
 */
export function buildPdfFromJpegPages(
  pages: Array<{ dataUrl: string; width: number; height: number }>,
): Blob {
  const encoder = new TextEncoder();
  const chunks: Uint8Array[] = [];
  const offsets: number[] = [0];
  let byteLength = 0;

  const pushStr = (s: string) => {
    const b = encoder.encode(s);
    chunks.push(b);
    byteLength += b.length;
  };

  const pushBytes = (b: Uint8Array) => {
    chunks.push(b);
    byteLength += b.length;
  };

  const startObj = (id: number) => {
    offsets[id] = byteLength;
    pushStr(`${id} 0 obj\n`);
  };

  const endObj = () => {
    pushStr('\nendobj\n');
  };

  pushStr('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');

  // 1: Catalog, 2: Pages
  // For each page i (0..n-1): imgObj = 3 + i*3, contentObj = 4 + i*3, pageObj = 5 + i*3
  const pageIds: number[] = pages.map((_, i) => 5 + i * 3);

  startObj(1);
  pushStr('<< /Type /Catalog /Pages 2 0 R >>');
  endObj();

  startObj(2);
  pushStr(`<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pages.length} >>`);
  endObj();

  // Dimensões A4 em pontos (72 dpi)
  const A4_W = 595.28;
  const A4_H = 841.89;
  const MARGIN = 24;

  pages.forEach((page, i) => {
    const imgId = 3 + i * 3;
    const contentId = 4 + i * 3;
    const pageId = 5 + i * 3;
    const jpegBytes = dataUrlToBytes(page.dataUrl);

    const isLandscape = page.width > page.height;
    const pageW = isLandscape ? A4_H : A4_W;
    const pageH = isLandscape ? A4_W : A4_H;

    const maxDrawW = pageW - MARGIN * 2;
    const maxDrawH = pageH - MARGIN * 2;
    const ratio = Math.min(maxDrawW / page.width, maxDrawH / page.height);
    const drawW = page.width * ratio;
    const drawH = page.height * ratio;
    const drawX = (pageW - drawW) / 2;
    const drawY = (pageH - drawH) / 2;

    startObj(imgId);
    pushStr(
      `<< /Type /XObject /Subtype /Image /Width ${page.width} /Height ${page.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpegBytes.length} >>\nstream\n`,
    );
    pushBytes(jpegBytes);
    pushStr('\nendstream');
    endObj();

    const stream = `q\n${drawW.toFixed(2)} 0 0 ${drawH.toFixed(2)} ${drawX.toFixed(2)} ${drawY.toFixed(2)} cm\n/Im0 Do\nQ`;
    const streamBytes = encoder.encode(stream);
    startObj(contentId);
    pushStr(`<< /Length ${streamBytes.length} >>\nstream\n`);
    pushBytes(streamBytes);
    pushStr('\nendstream');
    endObj();

    startObj(pageId);
    pushStr(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageW.toFixed(2)} ${pageH.toFixed(2)}] /Resources << /XObject << /Im0 ${imgId} 0 R >> >> /Contents ${contentId} 0 R >>`,
    );
    endObj();
  });

  const totalObjs = 2 + pages.length * 3 + 1;
  const xrefPos = byteLength;
  pushStr(`xref\n0 ${totalObjs}\n`);
  pushStr('0000000000 65535 f \n');
  for (let i = 1; i < totalObjs; i++) {
    const pos = String(offsets[i] || 0).padStart(10, '0');
    pushStr(`${pos} 00000 n \n`);
  }

  pushStr(`trailer\n<< /Size ${totalObjs} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF`);

  const blobParts = chunks.map((part) => new Uint8Array(part));
  return new Blob(blobParts, { type: 'application/pdf' });
}

export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
