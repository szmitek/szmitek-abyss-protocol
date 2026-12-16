// Local unsigned training candidate from the checked-out commit. No CI or release integration.
import { Buffer } from 'node:buffer';
import console from 'node:console';
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import process from 'node:process';

import { checkManifest, checkSigner, packageId, unsignedGradle } from './privateBuild.ts';
const root = resolve(import.meta.dirname, '../..');
const args = process.argv.slice(2);
const prepare = args[0] === '--prepare-only';
const unsigned = args[0] === '--unsigned';
const verify = args[0] === '--verify-signed';
const sdk = process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT;
const buildTools = join(sdk || '', 'build-tools', '36.0.0');
const env = { ...process.env, EXPO_NO_TELEMETRY: '1', EXPO_OFFLINE: '1', EXPO_NO_DOTENV: '1' };
for (const key of Object.keys(env)) if (key.startsWith('EXPO_PUBLIC_')) delete env[key];
env.EXPO_PUBLIC_ARC_REVIEW_DEMO = '0';

function requireCheck(ok, message) {
  if (!ok) throw Error(message);
}
function run(cwd, command, parameters) {
  execFileSync(command, parameters, { cwd, env, stdio: 'inherit' });
}
function checkTraining(bundle) {
  requireCheck(!['utf8', 'utf16le'].some(encoding => bundle.includes(Buffer.from('TEST ANALYSIS · FICTIONAL DATA', encoding))),
    'Unexpected fictional Arc Review entry');
  for (const label of ['WORKOUT SAVED ON DEVICE', 'PLAY MOTION', 'STOP PREVIEW']) {
    requireCheck(['utf8', 'utf16le'].some(encoding => bundle.includes(Buffer.from(label, encoding))),
      'Missing training label in Android bundle: ' + label);
  }
}
function checkNativeTools() {
  const missing = [];
  const javac = process.env.JAVA_HOME ? join(process.env.JAVA_HOME, 'bin', 'javac') : 'javac';
  try { execFileSync(javac, ['-version'], { stdio: 'pipe' }); } catch { missing.push('JDK with javac (use 17)'); }
  if (!sdk) missing.push('ANDROID_HOME or ANDROID_SDK_ROOT');
  for (const path of ['platforms/android-36/android.jar', 'build-tools/36.0.0/aapt',
    'build-tools/36.0.0/apksigner', 'ndk/27.1.12297006/source.properties']) {
    if (!sdk || !existsSync(join(sdk, path))) missing.push(path);
  }
  requireCheck(!missing.length, 'Missing native prerequisites: ' + missing.join(', '));
}
function verifyApk(file, approved) {
  requireCheck(sdk && existsSync(file), 'Require Android SDK and local APK');
  checkManifest(execFileSync(join(buildTools, 'aapt'), ['dump', 'badging', file], { encoding: 'utf8' }));
  const signer = join(buildTools, 'apksigner');
  if (approved !== undefined) {
    const certs = execFileSync(signer, ['verify', '--print-certs', file], { encoding: 'utf8' });
    console.log('Verified certificate SHA-256', checkSigner(certs, approved));
  } else {
    const result = spawnSync(signer, ['verify', file], { encoding: 'utf8' });
    requireCheck(result.status === 1 && /Missing META-INF\/MANIFEST\.MF/.test(result.stderr),
      'Expected an unsigned Gradle output. Stop and review the build.');
  }
  checkTraining(execFileSync('unzip', ['-p', file, 'assets/index.android.bundle'], { maxBuffer: 32 * 1024 * 1024 }));
  console.log(packageId, '0.1.1 (24) APK SHA-256', createHash('sha256').update(readFileSync(file)).digest('hex'));
}

function main() {
  requireCheck(!process.env.CI && !process.env.GITHUB_ACTIONS, 'Local execution only');
  requireCheck((prepare && args.length === 1) || (unsigned && args.length === 2)
    || (verify && args.length === 3 && /^[0-9a-f]{64}$/i.test(args[2])),
  'Usage: node tools/android/training-apk.mjs --prepare-only | --unsigned REVIEWED_SHA | --verify-signed FILE APPROVED_CERT_SHA256');
  if (verify) return verifyApk(resolve(args[1]), args[2]);
  const source = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim();
  requireCheck(prepare || args[1] === source, 'Expected the exact reviewed commit SHA');
  console.log('Building committed files only', source);
  if (!prepare) checkNativeTools();
  process.umask(0o077);
  const work = mkdtempSync(join(tmpdir(), 'abyss-apk24-'));
  console.log('Local workspace', work);
  // Copy only committed app inputs. No working-tree changes, .env, device data or native project.
  const archive = execFileSync('git', ['archive', source, '--', 'App.tsx', 'app.json', 'assets',
    'expo-env.d.ts', 'index.ts', 'metro.config.mjs', 'package.json', 'package-lock.json', 'modules', 'src', 'tsconfig.json'],
  { cwd: root, maxBuffer: 32 * 1024 * 1024 });
  execFileSync('tar', ['-xf', '-'], { cwd: work, input: archive });
  const configPath = join(work, 'app.json');
  const config = JSON.parse(readFileSync(configPath, 'utf8'));
  requireCheck(config.expo.android.package === packageId && config.expo.android.versionCode === 24
    && config.expo.android.allowBackup === false && config.expo.version === '0.1.1', 'Unexpected Android candidate');
  run(work, 'npm', ['ci', '--ignore-scripts', '--no-audit', '--no-fund', '--prefer-offline']);
  const expo = join(work, 'node_modules/.bin/expo');
  run(work, expo, ['prebuild', '--platform', 'android', '--no-install', '--template', './node_modules/expo/template.tgz']);
  const android = join(work, 'android');
  const gradle = readFileSync(join(android, 'app/build.gradle'), 'utf8');
  requireCheck(gradle.includes("applicationId '" + packageId + "'") && /^\s*versionCode 24\s*$/m.test(gradle),
    'Unexpected generated Android configuration');
  const manifest = readFileSync(join(android, 'app/src/main/AndroidManifest.xml'), 'utf8');
  requireCheck(/<application\b[^>]*\bandroid:allowBackup="false"/.test(manifest), 'Expected Android backup opt-out');
  writeFileSync(join(android, 'app/build.gradle'), unsignedGradle(gradle));
  if (prepare) {
    const output = join(work, 'probe');
    mkdirSync(output);
    const bundle = join(output, 'index.android.bundle');
    run(work, expo, ['export:embed', '--platform', 'android', '--dev', 'false', '--entry-file', 'index.ts',
      '--bytecode', '--bundle-output', bundle, '--assets-dest', output, '--max-workers', '2']);
    checkTraining(readFileSync(bundle));
    console.log('Prepared', packageId, 'versionCode 24, training labels present. No APK built.');
    return;
  }

  run(android, './gradlew', [':app:assembleRelease', '--no-daemon', '--no-scan']);
  const apk = join(android, 'app/build/outputs/apk/release/app-release-unsigned.apk');
  verifyApk(apk);
  console.log('Unsigned local input for separate offline review only', apk);
}
try { main(); } catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
