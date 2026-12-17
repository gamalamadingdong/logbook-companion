import { evaluateUpdateOffer } from './update-offer.mjs';

function readBody(req) {
  if (typeof req.body === 'string') return JSON.parse(req.body || '{}');
  return req.body ?? {};
}

export function serveUpdate(req, res, offer) {
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST') return res.status(405).json({ message: 'method_not_allowed' });
  try {
    return res.status(200).json(evaluateUpdateOffer(readBody(req), offer, 'beta'));
  } catch {
    return res.status(400).json({ message: 'malformed_request' });
  }
}
