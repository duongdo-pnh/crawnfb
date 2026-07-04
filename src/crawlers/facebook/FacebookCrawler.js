import { Crawler } from '../Crawler.js';
import { logger } from '../../config/logger.js';
import * as graphApi from './graphApi.js';
import * as internalGql from './internalGql.js';

const log = logger.child({ mod: 'fb-crawler' });

/**
 * Crawler Facebook. Định tuyến giữa 2 nguồn:
 *   - Nguồn A (graphApi.js): chỉ page MÌNH quản lý (hợp lệ, ổn định).
 *   - Nguồn B (internalGql.js): cào Reels viral của page/creator KHÁC qua phiên đăng nhập.
 *
 * Quy ước chọn nguồn: nếu account có pageAccessToken cho source -> Nguồn A; ngược lại Nguồn B.
 * (Giai đoạn 1 mặc định Nguồn B cho type=page của người khác.)
 */
export class FacebookCrawler extends Crawler {
  get platform() {
    return 'facebook';
  }

  async discover(source, ctx) {
    const useGraphApi = Boolean(ctx?.pageAccessToken);
    log.info({ source: source.value, source_kind: useGraphApi ? 'A/graphApi' : 'B/internalGql' }, 'discover');
    return useGraphApi ? graphApi.discover(source, ctx) : internalGql.discover(source, ctx);
  }

  async enrich(video, ctx) {
    return ctx?.pageAccessToken ? graphApi.enrich(video, ctx) : internalGql.enrich(video, ctx);
  }

  // download() dùng mặc định services/storage.js (worker gọi), không override ở đây.
}

export default FacebookCrawler;
