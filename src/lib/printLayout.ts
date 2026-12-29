import { SCHEMA_LIMITS, type PrintSettings } from '../types/legal';

export const DEFAULT_PRINT_SETTINGS: PrintSettings = {
  logoDataUrl: '',
  showLogo: true,
  watermarkEnabled: true,
  watermarkMode: 'texto',
  watermarkText: '',
  watermarkOpacity: 12,
  showPageNumbers: true,
  showPrintPath: true,
  printPathTemplate: 'JurisControle / {modulo} / {referencia}',
  printHeaderText: '',
};

export function getEffectivePrintSettings(
  saved?: Partial<PrintSettings> | null,
): PrintSettings {
  if (!saved) return { ...DEFAULT_PRINT_SETTINGS };
  const logoDataUrl =
    typeof saved.logoDataUrl === 'string' &&
    saved.logoDataUrl.length <= SCHEMA_LIMITS.MAX_PRINT_LOGO_DATA_URL &&
    SCHEMA_LIMITS.LOGO_DATA_URL_PATTERN.test(saved.logoDataUrl)
      ? saved.logoDataUrl
      : '';
  const watermarkOpacity = Number.isFinite(saved.watermarkOpacity)
    ? Math.max(
        SCHEMA_LIMITS.MIN_WATERMARK_OPACITY,
        Math.min(SCHEMA_LIMITS.MAX_WATERMARK_OPACITY, Math.round(Number(saved.watermarkOpacity))),
      )
    : DEFAULT_PRINT_SETTINGS.watermarkOpacity;

  return {
    logoDataUrl,
    showLogo: typeof saved.showLogo === 'boolean' ? saved.showLogo : true,
    watermarkEnabled:
      typeof saved.watermarkEnabled === 'boolean'
        ? saved.watermarkEnabled
        : DEFAULT_PRINT_SETTINGS.watermarkEnabled,
    watermarkMode: saved.watermarkMode === 'logo' ? 'logo' : 'texto',
    watermarkText: (saved.watermarkText || '').trim().slice(0, SCHEMA_LIMITS.MAX_WATERMARK_TEXT),
    watermarkOpacity,
    showPageNumbers:
      typeof saved.showPageNumbers === 'boolean' ? saved.showPageNumbers : true,
    showPrintPath: typeof saved.showPrintPath === 'boolean' ? saved.showPrintPath : true,
    printPathTemplate: (saved.printPathTemplate || DEFAULT_PRINT_SETTINGS.printPathTemplate)
      .trim()
      .slice(0, SCHEMA_LIMITS.MAX_PRINT_PATH_TEMPLATE),
    printHeaderText: (saved.printHeaderText || '')
      .trim()
      .slice(0, SCHEMA_LIMITS.MAX_PRINT_HEADER_TEXT),
  };
}

export function sanitizePrintSettings(input: Partial<PrintSettings>): PrintSettings {
  return getEffectivePrintSettings(input);
}

export function resolvePrintPath(
  template: string,
  context: { moduleLabel: string; reference?: string; dateBr?: string },
): string {
  const base = (template || DEFAULT_PRINT_SETTINGS.printPathTemplate).trim();
  const dateStr = context.dateBr || new Date().toLocaleDateString('pt-BR');
  const ref = (context.reference || 'Geral').trim();
  return base
    .replace(/\{modulo\}/gi, context.moduleLabel)
    .replace(/\{referencia\}/gi, ref)
    .replace(/\{data\}/gi, dateStr)
    .replace(/\s+/g, ' ')
    .trim();
}

export function buildDynamicPrintCss(settings: PrintSettings): string {
  const bottomRightContent = settings.showPageNumbers
    ? `"Página " counter(page) " de " counter(pages)`
    : 'none';
  return `
@media print {
  @page {
    size: A4;
    margin: 22mm 14mm 18mm 14mm;
    @bottom-right {
      content: ${bottomRightContent};
      font-family: "DM Sans", system-ui, sans-serif;
      font-size: 8pt;
      color: #475569;
      opacity: 0.7;
    }
  }
}
`.trim();
}

/**
 * Redimensiona e comprime o logo enviado no cliente para PNG/JPEG/WebP base64 compacto
 * (< ~90 KB) evitando SVG e mantendo nitidez na impressão e nos arquivos Word (.docx).
 */
export async function compressLogoFileToDataUrl(file: File): Promise<string> {
  const allowed = ['image/png', 'image/jpeg', 'image/jpg', 'image/webp'];
  if (!allowed.includes((file.type || '').toLowerCase())) {
    throw new Error('Envie a logo em formato PNG, JPG ou WebP.');
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Não foi possível ler a imagem selecionada.'));
      el.src = objectUrl;
    });

    const maxW = 340;
    const maxH = 120;
    let width = img.naturalWidth || maxW;
    let height = img.naturalHeight || maxH;
    const ratio = Math.min(maxW / width, maxH / height, 1);
    width = Math.max(1, Math.round(width * ratio));
    height = Math.max(1, Math.round(height * ratio));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Não foi possível processar a imagem neste navegador.');
    ctx.drawImage(img, 0, 0, width, height);

    const pngUrl = canvas.toDataURL('image/png');
    if (
      pngUrl.length <= SCHEMA_LIMITS.MAX_PRINT_LOGO_DATA_URL &&
      SCHEMA_LIMITS.LOGO_DATA_URL_PATTERN.test(pngUrl)
    ) {
      return pngUrl;
    }

    const webpUrl = canvas.toDataURL('image/webp', 0.85);
    if (
      webpUrl.length <= SCHEMA_LIMITS.MAX_PRINT_LOGO_DATA_URL &&
      SCHEMA_LIMITS.LOGO_DATA_URL_PATTERN.test(webpUrl)
    ) {
      return webpUrl;
    }

    const jpegUrl = canvas.toDataURL('image/jpeg', 0.8);
    if (
      jpegUrl.length <= SCHEMA_LIMITS.MAX_PRINT_LOGO_DATA_URL &&
      SCHEMA_LIMITS.LOGO_DATA_URL_PATTERN.test(jpegUrl)
    ) {
      return jpegUrl;
    }

    throw new Error('Imagem muito pesada mesmo após compressão. Use um logo mais simples.');
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export function dataUrlToUint8Array(dataUrl: string): Uint8Array | null {
  try {
    const match = /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
    if (!match) return null;
    const binary = atob(match[2]);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  } catch {
    return null;
  }
}

export function getLogoImageType(dataUrl: string): 'png' | 'jpg' {
  if (dataUrl.startsWith('data:image/jpeg')) return 'jpg';
  return 'png';
}
