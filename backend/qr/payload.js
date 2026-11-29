const crypto = require('crypto');

const LIVE_WINDOW_MS = 30000; // 30-second live QR window
const SIG_LENGTH = 22;

function getQrSigningSecret() {
  const secret = String(process.env.QR_SIGNING_SECRET || '').trim();
  if (secret.length < 32) {
    return null;
  }
  return secret;
}

function isQrSigningConfigured() {
  return Boolean(getQrSigningSecret());
}

function getLiveWindowIndex(serverTimeMs = Date.now()) {
  return Math.floor(serverTimeMs / LIVE_WINDOW_MS);
}

function getLiveValidForMs(serverTimeMs = Date.now()) {
  return LIVE_WINDOW_MS - (serverTimeMs % LIVE_WINDOW_MS);
}

function signMessage(secret, message) {
  return crypto
    .createHmac('sha256', secret)
    .update(message)
    .digest('base64url')
    .slice(0, SIG_LENGTH);
}

function safeEqualSig(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

/**
 * Create static student ID-card payload: "SMS1.<studentId>.<qrVersion>.<sig>"
 * Never embeds name, roll number, or registration number.
 */
function buildStaticPayload(studentId, qrVersion = 1) {
  const secret = getQrSigningSecret();
  if (!secret) {
    throw new Error('QR_SIGNING_SECRET is missing or shorter than 32 characters.');
  }
  const sid = Number(studentId);
  const ver = Number(qrVersion) || 1;
  const sig = signMessage(secret, `S:${sid}:${ver}`);
  return `SMS1.${sid}.${ver}.${sig}`;
}

/**
 * Create time-windowed live student payload: "SMS2.<studentId>.<windowIndex>.<sig>"
 */
function buildLivePayload(studentId, serverTimeMs = Date.now()) {
  const secret = getQrSigningSecret();
  if (!secret) {
    throw new Error('QR_SIGNING_SECRET is missing or shorter than 32 characters.');
  }
  const sid = Number(studentId);
  const windowIndex = getLiveWindowIndex(serverTimeMs);
  const sig = signMessage(secret, `L:${sid}:${windowIndex}`);
  return {
    payload: `SMS2.${sid}.${windowIndex}.${sig}`,
    validForMs: getLiveValidForMs(serverTimeMs),
    windowIndex,
  };
}

/**
 * Parse and cryptographically verify a student QR payload (`SMS1` static or `SMS2` live).
 * Returns `{ ok: true, studentId, mode, qrVersion?, windowIndex? }`
 * or `{ ok: false, reason: 'unconfigured' | 'malformed' | 'bad_signature' | 'expired' | 'revoked' }`.
 */
function parseAndVerify(payload, options = {}) {
  const secret = getQrSigningSecret();
  if (!secret) {
    return { ok: false, reason: 'unconfigured' };
  }

  if (typeof payload !== 'string') {
    return { ok: false, reason: 'malformed' };
  }

  const parts = payload.trim().split('.');
  if (parts.length !== 4) {
    return { ok: false, reason: 'malformed' };
  }

  const [prefix, sidStr, numStr, sig] = parts;
  if (!/^\d+$/.test(sidStr) || !/^\d+$/.test(numStr) || !/^[A-Za-z0-9_-]{22}$/.test(sig)) {
    return { ok: false, reason: 'malformed' };
  }

  const studentId = parseInt(sidStr, 10);
  const numVal = parseInt(numStr, 10);
  if (!Number.isInteger(studentId) || studentId <= 0) {
    return { ok: false, reason: 'malformed' };
  }

  if (prefix === 'SMS1') {
    if (numVal < 1) {
      return { ok: false, reason: 'malformed' };
    }
    const expected = signMessage(secret, `S:${studentId}:${numVal}`);
    if (!safeEqualSig(sig, expected)) {
      return { ok: false, reason: 'bad_signature' };
    }
    if (options.expectedQrVersion !== undefined && Number(options.expectedQrVersion) !== numVal) {
      return { ok: false, reason: 'revoked' };
    }
    return { ok: true, studentId, mode: 'static', qrVersion: numVal };
  }

  if (prefix === 'SMS2') {
    const serverTimeMs = options.serverTimeMs ?? Date.now();
    const expected = signMessage(secret, `L:${studentId}:${numVal}`);
    if (!safeEqualSig(sig, expected)) {
      return { ok: false, reason: 'bad_signature' };
    }
    const currentWin = getLiveWindowIndex(serverTimeMs);
    if (numVal !== currentWin && numVal !== currentWin - 1) {
      return { ok: false, reason: 'expired' };
    }
    return { ok: true, studentId, mode: 'live', windowIndex: numVal };
  }

  return { ok: false, reason: 'malformed' };
}

module.exports = {
  LIVE_WINDOW_MS,
  SIG_LENGTH,
  getQrSigningSecret,
  isQrSigningConfigured,
  getLiveWindowIndex,
  getLiveValidForMs,
  buildStaticPayload,
  buildLivePayload,
  parseAndVerify,
};
