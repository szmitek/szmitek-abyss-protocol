// Public metadata only. No signer, keystore path or password inputs.
export const packageId = 'app.abyssprotocol.training';
const sharedCertificate = 'fac61745dc0903786fb9ede62a962b399f7348f0bb6f899b8332667591033b9c';

export function unsignedGradle(source: string) {
  // Expo's locked Android template explicitly selects its debug key for release.
  // Remove the store declaration and both selections before invoking Gradle.
  const stores = /^ {4}signingConfigs \{\n {8}debug \{\n(?: {12}[^\n]*\n)+ {8}\}\n {4}\}\n/gm;
  const selections = /^ {12}signingConfig signingConfigs\.debug\n/gm;
  if (source.match(stores)?.length !== 1 || source.match(selections)?.length !== 2) {
    throw Error('Unexpected signing template');
  }
  const result = source.replace(stores, '').replace(selections, '');
  if (/signingConfig|storeFile|storePassword|keyAlias|keyPassword|\.keystore/i.test(result)) {
    throw Error('Unexpected signing configuration');
  }
  return result;
}

export function checkManifest(badging: string) {
  const match = /^package: name='([^']+)' versionCode='(\d+)' versionName='([^']+)'/m.exec(badging);
  if (!match || match[1] !== packageId || match[2] !== '24' || match[3] !== '0.1.1'
      || /^application-debuggable/m.test(badging)) throw Error('Unexpected application or debug build');
}

// Parse only the stdout of a successful apksigner verify --print-certs.
export function checkSigner(certs: string, approved: string) {
  const signatures = [...certs.matchAll(/^Signer #\d+ certificate SHA-256 digest: ([0-9a-f]{64})\s*$/gim)];
  const digest = signatures[0]?.[1]?.toLowerCase();
  if (signatures.length !== 1 || !digest || digest === sharedCertificate || /Android Debug/i.test(certs)
      || digest !== approved.toLowerCase()) throw Error('Expected exactly one approved private release signer');
  return digest;
}
