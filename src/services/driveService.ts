import { clearDriveAccessToken, getDriveAccessToken } from '../lib/firebase';

export const DEFAULT_DRIVE_FOLDER_NAME = 'JurisControle - Digitalizações';

export interface DriveFileItem {
  id: string;
  name: string;
  mimeType: string;
  size?: string;
  createdTime?: string;
  webViewLink?: string;
}

function getAuthHeader(): { Authorization: string } {
  const token = getDriveAccessToken();
  if (!token) {
    throw new Error('DRIVE_AUTH_REQUIRED');
  }
  return { Authorization: `Bearer ${token}` };
}

async function handleDriveResponse(res: Response): Promise<Response> {
  if (res.status === 401) {
    clearDriveAccessToken();
    throw new Error('DRIVE_AUTH_REQUIRED');
  }
  if (!res.ok) {
    const txt = await res.text().catch(() => '');
    throw new Error(txt || `Erro no Google Drive (HTTP ${res.status}).`);
  }
  return res;
}

export async function findOrCreateScansFolder(customFolderId?: string): Promise<string> {
  const trimmedCustom = customFolderId?.trim();
  if (trimmedCustom && /^[a-zA-Z0-9_\-]+$/.test(trimmedCustom)) {
    return trimmedCustom;
  }

  const headers = getAuthHeader();
  const q = encodeURIComponent(
    `mimeType = 'application/vnd.google-apps.folder' and name = '${DEFAULT_DRIVE_FOLDER_NAME}' and trashed = false`,
  );
  const searchRes = await handleDriveResponse(
    await fetch(`https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name)&pageSize=5`, {
      headers,
    }),
  );
  const searchJson = (await searchRes.json()) as { files?: Array<{ id: string; name: string }> };
  if (searchJson.files && searchJson.files.length > 0) {
    return searchJson.files[0].id;
  }

  const createRes = await handleDriveResponse(
    await fetch('https://www.googleapis.com/drive/v3/files?fields=id,name', {
      method: 'POST',
      headers: {
        ...headers,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        name: DEFAULT_DRIVE_FOLDER_NAME,
        mimeType: 'application/vnd.google-apps.folder',
      }),
    }),
  );
  const created = (await createRes.json()) as { id: string };
  return created.id;
}

function escapeDriveQuery(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

function buildClientFolderName(clientName: string, clientCpf: string): string {
  const cleanName = clientName
    .replace(/[\\/:*?"<>|]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 70);
  const cpfDigits = (clientCpf || '').replace(/\D/g, '');
  const base = cleanName || 'Cliente';
  return cpfDigits.length === 11 ? `${base} - ${cpfDigits}` : base;
}

export async function findOrCreateClientFolder(
  clientName: string,
  clientCpf: string,
  rootCustomFolderId?: string,
): Promise<string> {
  const rootFolderId = await findOrCreateScansFolder(rootCustomFolderId);
  const folderName = buildClientFolderName(clientName, clientCpf);
  const headers = getAuthHeader();

  const q = encodeURIComponent(
    `'${rootFolderId}' in parents and mimeType = 'application/vnd.google-apps.folder' and name = '${escapeDriveQuery(folderName)}' and trashed = false`,
  );
  const searchRes = await handleDriveResponse(
    await fetch(`https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name)&pageSize=5`, {
      headers,
    }),
  );
  const searchJson = (await searchRes.json()) as { files?: Array<{ id: string; name: string }> };
  if (searchJson.files && searchJson.files.length > 0) {
    return searchJson.files[0].id;
  }

  const createRes = await handleDriveResponse(
    await fetch('https://www.googleapis.com/drive/v3/files?fields=id,name', {
      method: 'POST',
      headers: {
        ...headers,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        name: folderName,
        mimeType: 'application/vnd.google-apps.folder',
        parents: [rootFolderId],
      }),
    }),
  );
  const created = (await createRes.json()) as { id: string };
  return created.id;
}

export async function uploadFileToDrive(params: {
  blob: Blob;
  filename: string;
  mimeType: string;
  customFolderId?: string;
  clientFolder?: { name: string; cpf: string };
}): Promise<DriveFileItem> {
  const MAX_DRIVE_UPLOAD_BYTES = 25 * 1024 * 1024;
  if (params.blob.size > MAX_DRIVE_UPLOAD_BYTES) {
    throw new Error('Arquivo muito grande para envio ao Google Drive (limite 25 MB).');
  }
  const folderId = params.clientFolder
    ? await findOrCreateClientFolder(
        params.clientFolder.name,
        params.clientFolder.cpf,
        params.customFolderId,
      )
    : await findOrCreateScansFolder(params.customFolderId);
  const headers = getAuthHeader();

  const metadata = {
    name: params.filename,
    mimeType: params.mimeType,
    parents: [folderId],
  };

  const formData = new FormData();
  formData.append(
    'metadata',
    new Blob([JSON.stringify(metadata)], { type: 'application/json' }),
  );
  formData.append('file', params.blob, params.filename);

  const res = await handleDriveResponse(
    await fetch(
      'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,mimeType,size,createdTime,webViewLink',
      {
        method: 'POST',
        headers,
        body: formData,
      },
    ),
  );
  return (await res.json()) as DriveFileItem;
}

export async function listDriveScans(customFolderId?: string): Promise<DriveFileItem[]> {
  const headers = getAuthHeader();
  const folderFilter =
    customFolderId && /^[a-zA-Z0-9_\-]+$/.test(customFolderId.trim())
      ? `'${customFolderId.trim()}' in parents and `
      : '';
  const q = encodeURIComponent(
    `${folderFilter}mimeType != 'application/vnd.google-apps.folder' and trashed = false`,
  );
  const res = await handleDriveResponse(
    await fetch(
      `https://www.googleapis.com/drive/v3/files?q=${q}&orderBy=createdTime desc&pageSize=25&fields=files(id,name,mimeType,size,createdTime,webViewLink)`,
      { headers },
    ),
  );
  const data = (await res.json()) as { files?: DriveFileItem[] };
  return data.files ?? [];
}

export async function deleteDriveFile(fileId: string): Promise<void> {
  const headers = getAuthHeader();
  await handleDriveResponse(
    await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}`, {
      method: 'DELETE',
      headers,
    }),
  );
}

export async function downloadDriveFileBlob(fileId: string): Promise<Blob> {
  const headers = getAuthHeader();
  const res = await handleDriveResponse(
    await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`, {
      headers,
    }),
  );
  return await res.blob();
}

export function extractDriveFolderId(input: string): string {
  const trimmed = input.trim();
  const match = trimmed.match(/folders\/([a-zA-Z0-9_\-]+)/);
  if (match) return match[1];
  return trimmed;
}

export function formatBytes(rawSize?: string): string {
  const bytes = Number(rawSize || 0);
  if (!Number.isFinite(bytes) || bytes <= 0) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
