export type LegalFileKind = 'pdf' | 'word' | 'excel' | 'image' | 'other';

export const ACERVO_ACCEPT_ATTR =
  'application/pdf,.pdf,.doc,.docx,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document,.xls,.xlsx,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

export const LIBRARY_ACCEPT_ATTR =
  'application/pdf,image/*,.doc,.docx,.xls,.xlsx,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

export function detectLegalFileKind(fileName = '', mimeType = ''): LegalFileKind {
  const mime = (mimeType || '').split(';')[0].trim().toLowerCase();
  const name = (fileName || '').trim().toLowerCase();

  if (mime === 'application/pdf' || name.endsWith('.pdf')) {
    return 'pdf';
  }
  if (
    mime === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
    mime === 'application/msword' ||
    name.endsWith('.docx') ||
    name.endsWith('.doc')
  ) {
    return 'word';
  }
  if (
    mime === 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' ||
    mime === 'application/vnd.ms-excel' ||
    name.endsWith('.xlsx') ||
    name.endsWith('.xls')
  ) {
    return 'excel';
  }
  if (mime.startsWith('image/') || /\.(jpe?g|png|webp|gif)$/i.test(name)) {
    return 'image';
  }
  return 'other';
}

export function getCanonicalMimeType(fileName = '', mimeType = ''): string {
  const rawMime = (mimeType || '').split(';')[0].trim().toLowerCase();
  const name = (fileName || '').trim().toLowerCase();

  if (rawMime === 'application/pdf' || name.endsWith('.pdf')) return 'application/pdf';
  if (
    rawMime === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
    name.endsWith('.docx')
  ) {
    return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  }
  if (rawMime === 'application/msword' || name.endsWith('.doc')) {
    return 'application/msword';
  }
  if (
    rawMime === 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' ||
    name.endsWith('.xlsx')
  ) {
    return 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  }
  if (rawMime === 'application/vnd.ms-excel' || name.endsWith('.xls')) {
    return 'application/vnd.ms-excel';
  }
  return rawMime.slice(0, 80) || 'application/octet-stream';
}

export function getFileFormatLabel(fileName = '', mimeType = ''): string {
  const kind = detectLegalFileKind(fileName, mimeType);
  if (kind === 'pdf') return 'PDF';
  if (kind === 'word') return 'Word';
  if (kind === 'excel') return 'Excel';
  if (kind === 'image') return 'Imagem';
  return 'Arquivo';
}

export function isAcervoSupportedFile(fileName = '', mimeType = ''): boolean {
  const kind = detectLegalFileKind(fileName, mimeType);
  return kind === 'pdf' || kind === 'word' || kind === 'excel';
}
