# fb-content-miner

Ứng dụng thu thập nội dung Facebook Page/Reels, chuẩn hoá chỉ số tương tác, tính điểm ưu tiên nội dung và hiển thị trên dashboard quản trị.

Project gồm 2 phần:

- Backend API + worker queue: Node.js, Express, MongoDB, Redis/BullMQ.
- Dashboard: React + Vite.

Repository không chứa cookie, token, dữ liệu crawl thật, file build hoặc `node_modules`.

## Tính năng chính

- Quản lý nguồn crawl: Page URL, Page ID hoặc username.
- Quản lý account crawl: cookie được mã hoá trước khi lưu DB.
- Thu thập metadata nội dung: post/reel ID, caption, permalink, author, thời gian đăng.
- Thu thập chỉ số: view, reaction, comment, share khi Facebook trả dữ liệu.
- Tính `viralScore` để xếp hạng nội dung.
- Pipeline tách bước: discover, enrich, score, download tuỳ chọn.
- Dashboard để thao tác nguồn, account, job và danh sách nội dung.

## Kiến trúc

```text
source_targets
  -> discover.worker
  -> raw_videos / raw_posts
  -> enrich.worker
  -> video_metrics
  -> score.worker
  -> dashboard

download.worker chỉ chạy khi ENABLE_DOWNLOAD=true
```

Các module chính:

| Nhóm | Đường dẫn |
|---|---|
| API routes | `src/routes/` |
| Worker queue | `src/workers/`, `src/queues/` |
| Facebook crawler | `src/crawlers/facebook/` |
| Parser GraphQL/HTML | `src/crawlers/facebook/parser/` |
| Session/account health | `src/session/` |
| Data model | `src/models/` |
| Dashboard | `dashboard/` |

## Cài đặt

Yêu cầu:

- Node.js >= 20
- MongoDB
- Redis

```bash
npm install
cd dashboard
npm install
```

Tạo file cấu hình:

```bash
cp .env.example .env
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Copy giá trị sinh ra vào `COOKIE_ENC_KEY` trong `.env`.

## Chạy local

Chạy backend:

```bash
npm run api
```

Chạy worker:

```bash
npm run worker
```

Chạy dashboard:

```bash
cd dashboard
npm run dev
```

Mặc định:

- API: `http://127.0.0.1:4000`
- Dashboard: `http://127.0.0.1:5173`

## Cấu hình

Các biến chính trong `.env`:

| Biến | Ý nghĩa |
|---|---|
| `MONGO_URI` | MongoDB connection string |
| `REDIS_URL` | Redis connection string |
| `COOKIE_ENC_KEY` | Khoá AES-256-GCM để mã hoá cookie |
| `ACCOUNT_DAILY_QUOTA` | Giới hạn request mỗi account mỗi ngày |
| `REQUEST_JITTER_MIN_MS` / `REQUEST_JITTER_MAX_MS` | Delay ngẫu nhiên giữa các request |
| `CRAWL_MAX_PAGES` | Số trang feed tối đa mỗi lượt discover |
| `CRAWL_STOP_ON_KNOWN_ID` | Dừng khi gặp nội dung đã biết |
| `ENABLE_DOWNLOAD` | Bật/tắt tải video |
| `STORAGE_DRIVER` | `local` hoặc `s3` |

## Onboard account

Cookie không được hardcode trong source. Thêm account qua API hoặc dashboard.

Ví dụ API:

```bash
curl -X POST http://127.0.0.1:4000/api/accounts \
  -H 'content-type: application/json' \
  -d '{
    "label": "account-01",
    "cookies": "c_user=...; xs=...; datr=...; fr=...",
    "userAgent": "Mozilla/5.0 ...",
    "dailyQuota": 300
  }'
```

Nếu dùng proxy:

```json
{
  "proxy": {
    "url": "http://user:pass@host:port",
    "label": "proxy-01"
  }
}
```

## Thêm nguồn crawl

Qua dashboard:

```text
Dashboard -> Nguồn -> Thêm nguồn -> Crawl
```

Hoặc dùng API route trong `src/routes/sources.routes.js`.

## Test

```bash
npm test
```

Bộ test dùng fixture tổng hợp, không chứa dữ liệu Facebook thật.

## Lưu ý vận hành

- Chỉ crawl dữ liệu/tài khoản/nguồn mà bạn có quyền xử lý.
- Cookie cần được lấy từ phiên đăng nhập hợp lệ và nên dùng cùng môi trường IP/proxy khi crawl.
- Khi gặp checkpoint/login/captcha, account sẽ được đánh dấu tạm dừng để tránh retry liên tục.
- Facebook có thể thay đổi schema GraphQL/HTML; parser được thiết kế để bỏ qua schema lạ và log cảnh báo thay vì làm sập pipeline.
- Không bật tải video nếu chưa cần lưu file media; mặc định hệ thống chỉ thu thập metadata và chỉ số.
