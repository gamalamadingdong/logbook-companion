import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { validateReleaseOffer } from './update-offer.mjs';

const directory = fileURLToPath(new URL('../', import.meta.url));
const { beta } = JSON.parse(readFileSync(directory + 'active-release.json', 'utf8'));

function activeOffer() {
  if (beta === null) return { enabled: false, channel: 'beta' };
  if (!/^[0-9]+\.[0-9]+\.[0-9]+(?:-[a-zA-Z0-9.-]+)?$/.test(beta)) throw new Error('Invalid beta version');
  const manifest = JSON.parse(readFileSync(directory + `releases/beta/${beta}/manifest.json`, 'utf8'));
  if (manifest.version !== beta || validateReleaseOffer(manifest, 'beta')) throw new Error('Invalid beta offer');
  return manifest;
}

export const betaOffer = activeOffer();
