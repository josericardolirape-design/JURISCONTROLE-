export async function computeFileSha256(blob: Blob): Promise<string> {
  if (
    typeof crypto === 'undefined' ||
    !crypto.subtle ||
    typeof crypto.subtle.digest !== 'function'
  ) {
    return '';
  }
  const buffer = await blob.arrayBuffer();
  const digest = await crypto.subtle.digest('SHA-256', buffer);
  const bytes = new Uint8Array(digest);
  let hex = '';
  for (let i = 0; i < bytes.length; i += 1) {
    hex += bytes[i].toString(16).padStart(2, '0');
  }
  return hex;
}

export interface DuplicateCandidate {
  id: string;
  fileName?: string;
  sizeBytes?: number;
  contentHash?: string;
}

export function getNormalizedNameSizeKey(fileName?: string, sizeBytes?: number): string {
  const cleanName = (fileName || '').trim().toLowerCase();
  if (!cleanName || !Number.isFinite(sizeBytes) || (sizeBytes ?? 0) <= 0) return '';
  return `${cleanName}|${Math.round(sizeBytes || 0)}`;
}

export function getAuditDuplicateKey(item: DuplicateCandidate): string {
  const hash = (item.contentHash || '').trim().toLowerCase();
  if (/^[a-f0-9]{64}$/.test(hash)) {
    return `sha256:${hash}`;
  }
  const metaKey = getNormalizedNameSizeKey(item.fileName, item.sizeBytes);
  return metaKey ? `meta:${metaKey}` : '';
}

export function findDuplicateMatch<T extends DuplicateCandidate>(
  existing: T[],
  incoming: { contentHash?: string; fileName: string; sizeBytes: number },
): { item: T; reason: 'hash' | 'nome_tamanho' } | null {
  const incomingHash = (incoming.contentHash || '').trim().toLowerCase();
  if (/^[a-f0-9]{64}$/.test(incomingHash)) {
    const hashHit = existing.find(
      (item) => (item.contentHash || '').trim().toLowerCase() === incomingHash,
    );
    if (hashHit) {
      return { item: hashHit, reason: 'hash' };
    }
  }

  const incomingMeta = getNormalizedNameSizeKey(incoming.fileName, incoming.sizeBytes);
  if (incomingMeta) {
    const metaHit = existing.find(
      (item) => getNormalizedNameSizeKey(item.fileName, item.sizeBytes) === incomingMeta,
    );
    if (metaHit) {
      return { item: metaHit, reason: 'nome_tamanho' };
    }
  }

  return null;
}

export function collectDuplicateKeys(items: DuplicateCandidate[]): Set<string> {
  const counts = new Map<string, number>();
  const hashCounts = new Map<string, number>();
  const metaCounts = new Map<string, number>();

  for (const item of items) {
    const hash = (item.contentHash || '').trim().toLowerCase();
    if (/^[a-f0-9]{64}$/.test(hash)) {
      hashCounts.set(hash, (hashCounts.get(hash) ?? 0) + 1);
    }
    const meta = getNormalizedNameSizeKey(item.fileName, item.sizeBytes);
    if (meta) {
      metaCounts.set(meta, (metaCounts.get(meta) ?? 0) + 1);
    }
  }

  for (const item of items) {
    const hash = (item.contentHash || '').trim().toLowerCase();
    const meta = getNormalizedNameSizeKey(item.fileName, item.sizeBytes);
    const isHashDup = /^[a-f0-9]{64}$/.test(hash) && (hashCounts.get(hash) ?? 0) > 1;
    const isMetaDup = Boolean(meta) && (metaCounts.get(meta) ?? 0) > 1;
    if (isHashDup) {
      counts.set(`sha256:${hash}`, hashCounts.get(hash) ?? 2);
    } else if (isMetaDup) {
      counts.set(`meta:${meta}`, metaCounts.get(meta) ?? 2);
    }
  }

  return new Set(counts.keys());
}

export function getItemDuplicateReason(
  item: DuplicateCandidate,
  duplicateKeys: Set<string>,
): 'hash' | 'nome_tamanho' | null {
  const hash = (item.contentHash || '').trim().toLowerCase();
  if (/^[a-f0-9]{64}$/.test(hash) && duplicateKeys.has(`sha256:${hash}`)) {
    return 'hash';
  }
  const meta = getNormalizedNameSizeKey(item.fileName, item.sizeBytes);
  if (meta && duplicateKeys.has(`meta:${meta}`)) {
    return 'nome_tamanho';
  }
  return null;
}

