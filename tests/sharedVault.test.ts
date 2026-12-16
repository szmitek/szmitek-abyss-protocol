import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { backupChecksum, createBackup, MAX_BACKUP_BYTES } from '../src/domain/backup.ts';
import { reviewSharedVault } from '../src/domain/sharedVault.ts';
import { syntheticSnapshot } from '../tools/weekly-review-benchmark/fixtures.ts';

const exportFile = () => createBackup(syntheticSnapshot(), false, async () => assert.fail('Unexpected photo read'));

test('shared Vault data uses the portable backup format without restoring or mutating a profile', async () => {
  const file = await exportFile();
  const before = JSON.stringify(file);
  const preview = reviewSharedVault(before);
  assert.equal(preview.error, null);
  assert.deepEqual(preview.file, file);
  assert.equal(JSON.stringify(file), before);
});

test('damaged, oversized or unexpected inputs have no selection and never echo payload text', async () => {
  const file = await exportFile();
  const original = JSON.stringify(file);
  for (const text of ['', 'private-marker', '{"__proto__":{}}', original.slice(0, -1),
    original.replace('synthetic-player', 'private-marker'), ' '.repeat(MAX_BACKUP_BYTES + 1)]) {
    const review = reviewSharedVault(text);
    assert.equal(review.file, null);
    assert(review.error && !review.error.includes('private-marker'));
  }
  // Even a correctly checksummed payload must pass the existing snapshot validator.
  file.payload.snapshot.profile!.xp = -1;
  file.checksum = backupChecksum(JSON.stringify(file.payload));
  assert.equal(reviewSharedVault(JSON.stringify(file)).file, null);
});

test('a photo-enabled export stays on the manual picker path', async () => {
  const file = await createBackup(syntheticSnapshot(), true, async () => assert.fail('No photo fixture'));
  const preview = reviewSharedVault(JSON.stringify(file));
  assert.equal(preview.file, null);
  assert.match(preview.error!, /photos off/);
});

test('Android share target only advertises one JSON file and matches the Vault byte limit', () => {
  const root = 'modules/abyss-vault/android/src/main/';
  const manifest = readFileSync(root + 'AndroidManifest.xml', 'utf8');
  assert.deepEqual([...manifest.matchAll(/android:name="android.intent.action.([^"]+)"/g)].map(m => m[1]), ['SEND']);
  assert.deepEqual([...manifest.matchAll(/android:mimeType="([^"]+)"/g)].map(m => m[1]), ['application/json']);
  assert.doesNotMatch(manifest, /uses-permission|<provider|<service/);
  const native = readFileSync(root + 'java/app/abyssprotocol/vault/VaultInboxModule.kt', 'utf8');
  const mb = Number(native.match(/MAX_BACKUP_BYTES = (\d+) \* 1024 \* 1024/)?.[1]);
  assert.equal(mb * 1024 * 1024, MAX_BACKUP_BYTES);
});
