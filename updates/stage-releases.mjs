import { betaOffer } from './lib/active-release.mjs';
import { copyFileSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { verifyReleaseArtifacts } from './lib/release-verification.mjs';
import { validateReleaseOffer } from './lib/update-offer.mjs';

const output = process.argv[2];
if (!['dist', 'updates/dist'].includes(output)) throw new Error('Expected a web or standalone output directory.');
const publicKey = readFileSync('.capgo_key_v2.pub');
const directory = 'updates/releases/beta';
for (const version of readdirSync(directory)) {
  const source = path.join(directory, version);
  const manifest = JSON.parse(readFileSync(path.join(source, 'manifest.json'), 'utf8'));
  if (manifest.version !== version || validateReleaseOffer(manifest, 'beta')) {
    throw new Error(`Invalid mobile release folder: ${version}`);
  }
  verifyReleaseArtifacts(manifest, readFileSync(path.join(source, 'bundle.zip')), publicKey);
  const destination = path.join(output, 'releases/beta', version);
  mkdirSync(destination, { recursive: true });
  for (const file of ['manifest.json', 'bundle.zip']) {
    copyFileSync(path.join(source, file), path.join(destination, file));
  }
}
if (output === 'updates/dist') {
  writeFileSync('updates/dist/release-offer.json', JSON.stringify(betaOffer));
}
