import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { releaseOffer as fallbackOffer } from './_generated-offer.mjs';
import { serveUpdate } from '../lib/serve-update.mjs';

function loadReleaseOffer() {
  try {
    return JSON.parse(readFileSync(fileURLToPath(new URL('../dist/release-offer.json', import.meta.url)), 'utf8'));
  } catch {
    return fallbackOffer;
  }
}

export default function handler(req, res) {
  return serveUpdate(req, res, loadReleaseOffer());
}
