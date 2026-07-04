/**
 * Interface chung cho MỌI crawler (Facebook hôm nay; TikTok/IG/YouTube cắm sau
 * KHÔNG sửa lõi). Pipeline chỉ gọi qua 3 hàm này.
 *
 * Mỗi platform implement class kế thừa Crawler và đăng ký vào registry.js.
 */
export class Crawler {
  /** @returns {string} tên platform, vd 'facebook' */
  get platform() {
    throw new Error('Crawler.platform chưa implement');
  }

  /**
   * DISCOVER: từ 1 source target, trả danh sách video mới (id + metric cơ bản).
   * @param {object} source  - document SourceTarget
   * @param {object} ctx      - { account, cookies, fbDtsg, agent } từ AccountPool
   * @returns {AsyncIterable<object>|Promise<object[]>} các item tối thiểu { videoId, ... }
   */
  async discover(source, ctx) {
    throw new Error(`${this.platform}.discover chưa implement`);
  }

  /**
   * ENRICH: lấy đầy đủ metadata + downloadUrl cho 1 video.
   * @returns {Promise<object>} { views, reactions, comments, shares, caption, hashtags,
   *                              publishTime, durationSec, downloadUrl, author }
   */
  async enrich(video, ctx) {
    throw new Error(`${this.platform}.enrich chưa implement`);
  }

  /**
   * DOWNLOAD: tải video về kho. Mặc định uỷ thác cho services/storage.js;
   * crawler chỉ cần trả downloadUrl ở enrich. Override nếu platform cần xử lý riêng.
   */
  async download(video, ctx) {
    throw new Error(`${this.platform}.download chưa implement`);
  }
}

export default Crawler;
