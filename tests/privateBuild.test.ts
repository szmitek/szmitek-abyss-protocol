import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import test from 'node:test';
import { checkManifest, checkSigner, packageId, unsignedGradle } from '../tools/android/privateBuild.ts';

const helper = 'tools/android/training-apk.mjs';
const approved = 'a'.repeat(64);
const cert = (digest: string) => 'Signer #1 certificate SHA-256 digest: ' + digest + '\n';

test('locked Expo template loses debug signing and fails closed on configuration changes', () => {
  const gradle = execFileSync('tar', ['-xOf', 'node_modules/expo/template.tgz', 'package/android/app/build.gradle'], { encoding: 'utf8' });
  const result = unsignedGradle(gradle);
  assert.match(result, /release \{/);
  assert.doesNotMatch(result, /signingConfig|storeFile|storePassword|keyAlias|keyPassword|\.keystore/i);
  assert.throws(() => unsignedGradle(result));
  assert.throws(() => unsignedGradle(gradle.replace('signingConfigs.debug', 'signingConfigs.release')));
  assert.throws(() => unsignedGradle(gradle + '\nsigningConfig anotherConfig\n'));
});

test('only the clean training manifest is eligible', () => {
  const badge = "package: name='app.abyssprotocol.training' versionCode='24' versionName='0.1.1' sdkVersion='24'";
  checkManifest(badge);
  for (const wrong of [badge.replace(packageId, 'app.abyssprotocol.mobile'), badge.replace('24', '23'),
    badge.replace('0.1.1', '0.1.0'), badge + '\napplication-debuggable']) {
    assert.throws(() => checkManifest(wrong));
  }
});

test('require a single independently approved release certificate even if the shared one is supplied', () => {
  assert.equal(checkSigner(cert(approved), approved.toUpperCase()), approved);
  const expo = 'fac61745dc0903786fb9ede62a962b399f7348f0bb6f899b8332667591033b9c';
  assert.throws(() => checkSigner(cert(expo), expo));
  assert.throws(() => checkSigner('Signer #1 certificate DN: CN=Android Debug\n' + cert(approved), approved));
  assert.throws(() => checkSigner(cert(approved), 'b'.repeat(64)));
  assert.throws(() => checkSigner(cert(approved) + cert(approved), approved));
  assert.throws(() => checkSigner('', approved));
});

test('local helper refuses implicit builds, old APK comparisons, stale revisions and CI', () => {
  function refused(args: string[], reason: RegExp, ci = '') {
    const result = spawnSync(process.execPath, [helper, ...args], {
      encoding: 'utf8', env: { PATH: process.env.PATH, NODE_ENV: 'test', CI: ci },
    });
    assert.equal(result.status, 1);
    assert.match(result.stderr, reason);
    assert.equal(result.stdout, '');
  }
  refused([], /Usage/);
  refused(['--compare', 'old.apk'], /Usage/);
  refused(['--unsigned', 'HEAD'], /exact reviewed/);
  refused(['--verify-signed', 'test.apk', 'unknown'], /Usage/);
  refused(['--prepare-only'], /Local execution only/, 'true');
});
