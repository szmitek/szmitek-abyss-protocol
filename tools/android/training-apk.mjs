// Offline training candidate from the checked-out commit. No CI or release integration.
import { Buffer } from 'node:buffer';
import console from 'node:console';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import process from 'node:process';

const packageId = 'app.abyssprotocol.mobile';
const root = resolve(import.meta.dirname, '../..');
const args = process.argv.slice(2);
const prepare = args[0] === '--prepare-only';
const reference = args[0] === '--compare' && args[1] ? resolve(args[1]) : null;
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
function verifyApk(file, version) {
  const badging = execFileSync(join(buildTools, 'aapt'), ['dump', 'badging', file], { encoding: 'utf8' });
  const match = /^package: name='([^']+)' versionCode='(\d+)'/m.exec(badging);
  requireCheck(match && match[1] === packageId && Number(match[2]) === version, 'Wrong application ID or version code');
  requireCheck(!/^application-debuggable/m.test(badging), 'Refusing a debuggable application');
  const certs = execFileSync(join(buildTools, 'apksigner'), ['verify', '--print-certs', file], { encoding: 'utf8' });
  const signatures = [...certs.matchAll(/^Signer #\d+ certificate SHA-256 digest: ([0-9a-f]{64})\s*$/gim)];
  requireCheck(signatures.length === 1, 'Expected one verified signing certificate');
  const digest = signatures[0][1].toLowerCase();
  console.log(packageId, 'versionCode', version, 'verified certificate SHA-256', digest);
  return digest;
}

function main() {
  requireCheck(!process.env.CI && !process.env.GITHUB_ACTIONS, 'Local execution only');
  requireCheck(!args.length || (prepare && args.length === 1) || (reference && args.length === 2),
    'Usage: node tools/android/training-apk.mjs [--prepare-only | --compare /path/to/APK23.apk]');
  const source = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim();
  console.log('Building committed files only', source);
  if (!prepare) checkNativeTools();
  const baseline = reference && verifyApk(reference, 23);
  process.umask(0o077);
  const work = mkdtempSync(join(tmpdir(), 'abyss-apk24-'));
  console.log('Local workspace', work);
  // Copy only committed app inputs. No working-tree changes, .env, device data or native project.
  const archive = execFileSync('git', ['archive', source, '--', 'App.tsx', 'app.json', 'assets',
    'expo-env.d.ts', 'index.ts', 'metro.config.mjs', 'package.json', 'package-lock.json', 'src', 'tsconfig.json'],
  { cwd: root, maxBuffer: 32 * 1024 * 1024 });
  execFileSync('tar', ['-xf', '-'], { cwd: work, input: archive });
  const configPath = join(work, 'app.json');
  const config = JSON.parse(readFileSync(configPath, 'utf8'));
  requireCheck(config.expo.android.package === packageId && config.expo.android.versionCode === 23,
    'Unexpected Android baseline');
  config.expo.android.versionCode = 24;
  writeFileSync(configPath, JSON.stringify(config, null, 2) + '\n');
  run(work, 'npm', ['ci', '--ignore-scripts', '--no-audit', '--no-fund', '--prefer-offline']);
  const expo = join(work, 'node_modules/.bin/expo');
  run(work, expo, ['prebuild', '--platform', 'android', '--no-install', '--template', './node_modules/expo/template.tgz']);
  const android = join(work, 'android');
  const gradle = readFileSync(join(android, 'app/build.gradle'), 'utf8');
  requireCheck(gradle.includes("applicationId '" + packageId + "'") && /^\s*versionCode 24\s*$/m.test(gradle),
    'Unexpected generated Android configuration');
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

  run(android, './gradlew', ['assembleRelease', '--no-daemon', '--no-scan']);
  const apk = join(android, 'app/build/outputs/apk/release/app-release.apk');
  const digest = verifyApk(apk, 24);
  checkTraining(execFileSync('unzip', ['-p', apk, 'assets/index.android.bundle'], { maxBuffer: 32 * 1024 * 1024 }));
  console.log('APK SHA-256', createHash('sha256').update(readFileSync(apk)).digest('hex'));
  if (baseline) requireCheck(baseline === digest, 'Signing certificate mismatch. Do not install over APK23.');
  console.log(baseline ? 'Certificate matches supplied APK23. In-place upgrade untested.'
    : 'APK23 signing certificate not compared. Upgrade compatibility unknown.');
  console.log('Local test candidate only', apk);
}
try { main(); } catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
