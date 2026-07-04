import { ProxyAgent } from 'undici';
import { logger } from '../config/logger.js';

const log = logger.child({ mod: 'proxy' });

/**
 * Mỗi account gắn 1 proxy cố định (1 account = 1 IP). Trả undici dispatcher để
 * truyền vào mọi request của account đó (graphql + download), giữ nhất quán IP.
 *
 * QUAN TRỌNG: cookie nên được "sinh ra" trên cùng IP sẽ dùng để cào. Nếu onboard
 * cookie từ IP khác (vd qua extension ở máy nhà) rồi cào qua proxy -> FB thấy IP
 * nhảy -> checkpoint. Xem README mục "An toàn account".
 */
export function agentForAccount(account) {
  const url = account?.proxy?.url;
  if (!url) {
    log.warn({ account: account?.label }, 'account KHÔNG có proxy — chỉ chấp nhận ở P0/local');
    return undefined; // dùng kết nối trực tiếp
  }
  return new ProxyAgent(url);
}

export default { agentForAccount };
