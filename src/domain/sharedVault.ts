import { parseBackup, type BackupFile } from './backup.ts';

export type SharedVault = { file: BackupFile; error: null } | { file: null; error: string };

export function reviewSharedVault(text: string): SharedVault {
  try {
    const file = parseBackup(text);
    if (file.payload.includesPhotos || file.payload.photos.length) {
      return { file: null, error: 'Export again with photos off or select a saved backup file.' };
    }
    return { file, error: null };
  } catch {
    return { file: null, error: 'Shared backup rejected. Export a valid Data Vault file without photos (24 MB maximum).' };
  }
}
