import { betaOffer } from '../updates/lib/active-release.mjs';
import { serveUpdate } from '../updates/lib/serve-update.mjs';

export default function handler(req, res) {
  return serveUpdate(req, res, betaOffer);
}
