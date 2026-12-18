const encoder = new TextEncoder();
const ITERATIONS = 310_000;
const toHex = (value: Uint8Array) => [...value].map(byte => byte.toString(16).padStart(2, '0')).join('');
const toBuffer = (value: Uint8Array): ArrayBuffer => value.buffer.slice(value.byteOffset, value.byteOffset + value.byteLength) as ArrayBuffer;

export function validatePin(pin: string): void {
  if (!/^\d{4,12}$/.test(pin)) throw new Error('PIN должен содержать от 4 до 12 цифр.');
}

export async function derivePinHash(pin: string, saltHex: string): Promise<string> {
  validatePin(pin);
  if (!/^[0-9a-f]{32,128}$/i.test(saltHex)) throw new Error('Соль PIN имеет неверный формат.');
  const salt = Uint8Array.from(saltHex.match(/.{2}/g) ?? [], pair => parseInt(pair, 16));
  const material = await crypto.subtle.importKey('raw', toBuffer(encoder.encode(pin)), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt: toBuffer(salt), iterations: ITERATIONS, hash: 'SHA-256' }, material, 256);
  return toHex(new Uint8Array(bits));
}

export async function verifyPin(pin: string, saltHex: string, expectedHash: string): Promise<boolean> {
  let actual: string;
  try { actual = await derivePinHash(pin, saltHex); } catch { return false; }
  if (!/^[0-9a-f]{64}$/i.test(expectedHash) || actual.length !== expectedHash.length) return false;
  let mismatch = 0;
  for (let index = 0; index < actual.length; index += 1) mismatch |= actual.charCodeAt(index) ^ expectedHash.toLowerCase().charCodeAt(index);
  return mismatch === 0;
}

export function newPinSalt(): string { return toHex(crypto.getRandomValues(new Uint8Array(16))); }
