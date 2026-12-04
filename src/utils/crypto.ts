/**
 * Computes a SHA-256 hex digest of (sessionId + ":" + 4-digit code)
 * so plaintext check-in codes are never exposed to student Firestore reads.
 */
export async function hashCheckInCode(sessionId: string, code: string): Promise<string> {
  const normalized = `${sessionId}:${code.trim()}`;
  const encoder = new TextEncoder();
  const data = encoder.encode(normalized);
  const hashBuffer = await window.crypto.subtle.digest('SHA-256', data);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
}

export function generateFourDigitCode(): string {
  const array = new Uint32Array(1);
  window.crypto.getRandomValues(array);
  const num = 1000 + (array[0] % 9000);
  return String(num);
}
