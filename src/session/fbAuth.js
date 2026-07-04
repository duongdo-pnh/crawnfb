import { request } from 'undici';
import { logger } from '../config/logger.js';
import { detectCheckpoint } from './health.js';

const log = logger.child({ mod: 'fb-auth' });

/**
 * Refresh fb_dtsg + lấy c_user từ phiên cookie.
 * Chạy server-side: GET homepage qua proxy của account rồi regex token.
 * fb_dtsg rotate theo thời gian -> gọi khi account.fbDtsg trống hoặc request bị từ chối CSRF.
 */
export async function refreshFbDtsg({ cookies, agent, userAgent }) {
  const cUser = cookieValue(cookies, 'c_user');
  if (!cUser) {
    throw Object.assign(new Error('cookie thiếu c_user'), { code: 'NO_C_USER' });
  }

  const res = await request('https://www.facebook.com/', {
    method: 'GET',
    dispatcher: agent,
    headers: {
      cookie: cookies,
      'user-agent': userAgent || 'Mozilla/5.0',
      'accept-language': 'vi-VN,vi;q=0.9,en;q=0.8',
    },
    maxRedirections: 0,
  });

  const finalUrl = res.headers.location || '';
  if (res.statusCode >= 300 && res.statusCode < 400 && detectCheckpoint({ finalUrl })) {
    throw Object.assign(new Error('cookie hết hạn / checkpoint khi refresh fb_dtsg'), { code: 'CHECKPOINT', finalUrl });
  }

  const content = await res.body.text();
  if (detectCheckpoint({ body: content })) {
    throw Object.assign(new Error('checkpoint trong homepage'), { code: 'CHECKPOINT' });
  }

  let fbDtsg = null;
  for (const pat of [
    /"DTSGInitData",\[\],\{"token":"(.*?)"\}/,
    /"dtsg"\s*:\s*\{\s*"token"\s*:\s*"(.*?)"/,
    /name="fb_dtsg"\s+value="(.*?)"/,
    /"token"\s*:\s*"([A-Za-z0-9_\-:]+)"/,
  ]) {
    const m = content.match(pat);
    if (m) {
      fbDtsg = m[1];
      break;
    }
  }

  if (!fbDtsg) {
    log.warn({ cUser }, 'không tìm thấy fb_dtsg trong homepage (schema đổi?)');
  } else {
    log.info({ cUser }, 'fb_dtsg refreshed');
  }
  return { fbDtsg, cUser };
}

/** Lấy giá trị 1 cookie từ chuỗi "k=v; k2=v2". */
export function cookieValue(cookieStr, name) {
  for (const part of String(cookieStr || '').split(';')) {
    const [k, ...rest] = part.trim().split('=');
    if (k === name) return rest.join('=');
  }
  return null;
}

export default { refreshFbDtsg, cookieValue };
