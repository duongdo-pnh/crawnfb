import crypto from 'node:crypto';
import { config } from '../config/index.js';

/**
 * Mã hoá cookie/fb_dtsg trước khi lưu DB. AES-256-GCM, khoá từ COOKIE_ENC_KEY (32 byte hex).
 * Định dạng lưu: base64(iv).base64(authTag).base64(ciphertext)
 */
const KEY = Buffer.from(config.COOKIE_ENC_KEY, 'hex');

export function encrypt(plaintext) {
  if (plaintext == null) return null;
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', KEY, iv);
  const enc = Buffer.concat([cipher.update(String(plaintext), 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [iv.toString('base64'), tag.toString('base64'), enc.toString('base64')].join('.');
}

export function decrypt(payload) {
  if (payload == null) return null;
  const [ivB64, tagB64, dataB64] = String(payload).split('.');
  const decipher = crypto.createDecipheriv('aes-256-gcm', KEY, Buffer.from(ivB64, 'base64'));
  decipher.setAuthTag(Buffer.from(tagB64, 'base64'));
  return Buffer.concat([decipher.update(Buffer.from(dataB64, 'base64')), decipher.final()]).toString('utf8');
}

export default { encrypt, decrypt };
