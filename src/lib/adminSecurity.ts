import type { AdminSecurityConfig } from '../types/udoso';

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function generateSaltHex(byteLen = 12): string {
  const arr = new Uint8Array(byteLen);
  crypto.getRandomValues(arr);
  return toHex(arr);
}

export async function hashDeletePassword(
  password: string,
  existingSalt?: string,
): Promise<{ salt: string; hash: string }> {
  const salt = existingSalt || generateSaltHex(12);
  const encoder = new TextEncoder();
  const data = encoder.encode(`${salt}::udoso-cnms-admin-delete::${password}`);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return {
    salt,
    hash: toHex(new Uint8Array(digest)),
  };
}

export async function verifyDeletePassword(
  password: string,
  config: AdminSecurityConfig,
): Promise<boolean> {
  if (!password || !config.deletePinSalt || !config.deletePinHash) {
    return false;
  }
  const { hash } = await hashDeletePassword(password, config.deletePinSalt);
  if (hash.length !== config.deletePinHash.length) return false;
  let diff = 0;
  for (let i = 0; i < hash.length; i += 1) {
    diff |= hash.charCodeAt(i) ^ config.deletePinHash.charCodeAt(i);
  }
  return diff === 0;
}
