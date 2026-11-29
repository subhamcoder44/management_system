const crypto = require('crypto');

const WINDOW_MS = 20000; // 20-second rotating token window
const TOKEN_LENGTH = 22;

/**
 * Compute current 20-second window index strictly from server time.
 */
function getWindowIndex(serverTimeMs = Date.now()) {
  return Math.floor(serverTimeMs / WINDOW_MS);
}

/**
 * Milliseconds remaining until the next 20-second window boundary.
 */
function getWindowEndsInMs(serverTimeMs = Date.now()) {
  const remainder = serverTimeMs % WINDOW_MS;
  return WINDOW_MS - remainder;
}

/**
 * Derive a 22-char base64url HMAC-SHA256 token and 6-digit fallback code for `(sessionId, windowIndex)`.
 */
function computeTokenAndCode(secret, sessionId, windowIndex) {
  const digest = crypto
    .createHmac('sha256', String(secret))
    .update(`${sessionId}:${windowIndex}`)
    .digest();

  const token = digest.toString('base64url').slice(0, TOKEN_LENGTH);
  const codeNum = digest.readUInt32BE(0) % 1000000;
  const code = String(codeNum).padStart(6, '0');
  return { token, code };
}

/**
 * Constant-time string comparison using crypto.timingSafeEqual.
 */
function safeEqualString(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

/**
 * Verify either a 22-char token or 6-digit fallback code against the current
 * and previous 20-second windows (~40s grace) using constant-time comparison.
 */
function verifyTokenOrCode({ secret, sessionId, token, code, serverTimeMs = Date.now() }) {
  const currentWindow = getWindowIndex(serverTimeMs);
  const windows = [currentWindow, currentWindow - 1];

  const cleanToken = typeof token === 'string' ? token.trim() : '';
  const cleanCode = typeof code === 'string' ? code.trim() : '';

  if (cleanToken) {
    let valid = false;
    for (const w of windows) {
      const expected = computeTokenAndCode(secret, sessionId, w).token;
      if (safeEqualString(cleanToken, expected)) {
        valid = true;
      }
    }
    return { valid, method: valid ? 'qr' : null };
  }

  if (cleanCode) {
    if (!/^\d{6}$/.test(cleanCode)) {
      return { valid: false, method: null };
    }
    let valid = false;
    for (const w of windows) {
      const expected = computeTokenAndCode(secret, sessionId, w).code;
      if (safeEqualString(cleanCode, expected)) {
        valid = true;
      }
    }
    return { valid, method: valid ? 'code' : null };
  }

  return { valid: false, method: null };
}

module.exports = {
  WINDOW_MS,
  TOKEN_LENGTH,
  getWindowIndex,
  getWindowEndsInMs,
  computeTokenAndCode,
  safeEqualString,
  verifyTokenOrCode,
};
