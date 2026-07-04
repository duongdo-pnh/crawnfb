# REFERENCE

Ghi chú kỹ thuật cho phần Facebook crawler. Tài liệu này mô tả cách parser và session layer đang hoạt động để team bảo trì khi Facebook đổi schema.

## Parser đã có

| Khả năng | File |
|---|---|
| Tách response GraphQL nhiều object, bao gồm prefix `for(;;);` | `src/crawlers/facebook/parser/extract.js` |
| Duyệt cây JSON và lấy text entity | `src/crawlers/facebook/parser/extract.js` |
| Parse số rút gọn như `1.2K`, `3 triệu`, `2.5M` | `src/crawlers/facebook/parser/extract.js` |
| Trích view/reaction/comment/share | `src/crawlers/facebook/parser/extract.js` |
| Trích cursor phân trang | `src/crawlers/facebook/parser/extract.js` |
| Parse feed thành danh sách post/reel | `src/crawlers/facebook/parser/index.js` |
| Parse HTML server-render thành post/comment | `src/crawlers/facebook/parser/page.js` |
| Refresh `fb_dtsg` từ cookie hợp lệ | `src/session/fbAuth.js` |
| Quét `doc_id` từ HTML/JS bundle | `src/crawlers/facebook/parser/docIds.js` |
| Phân trang feed qua cursor | `src/crawlers/facebook/internalGql.js` |
| Phát hiện checkpoint/login/captcha | `src/session/health.js` |

## GraphQL metadata

Facebook thay đổi `doc_id` và shape `variables` theo thời gian. Không nên hardcode dài hạn.

Cách lấy metadata bền hơn:

1. Mở một phiên Facebook hợp lệ bằng account crawl.
2. Quan sát request POST tới `https://www.facebook.com/api/graphql/`.
3. Lưu các trường:
   - `doc_id`
   - `fb_api_req_friendly_name`
   - `variables`
   - cursor/page_info nếu có
4. Chọn request feed/comment/reaction dựa trên friendly name và response shape.

Shape metadata nội bộ nên lưu:

```json
{
  "friendlyName": "ProfileCometTimelineFeedRefetchQuery",
  "docId": "00000000000000000",
  "variables": {},
  "lastCursor": null,
  "updatedAt": "2026-01-01T00:00:00.000Z"
}
```

## Phân trang

Request GraphQL dùng `application/x-www-form-urlencoded`:

```text
av=<c_user>
__user=<c_user>
__a=1
fb_dtsg=<token>
fb_api_req_friendly_name=<friendlyName>
doc_id=<docId>
variables=<JSON string>
```

Cursor trang sau lấy từ:

- `page_info.end_cursor`
- `page_info.cursor`
- `end_cursor`
- `cursor`
- `after`

Dừng khi:

- không còn cursor mới,
- `has_next_page=false`,
- nhiều trang liên tiếp không sinh item mới,
- vượt giới hạn `maxPages`.

## Token/session

`fb_dtsg` được refresh từ homepage bằng cookie account. Các regex đang hỗ trợ:

```text
"DTSGInitData",[],{"token":"..."}
"dtsg":{"token":"..."}
name="fb_dtsg" value="..."
"token":"..."
```

Nếu không tìm thấy `fb_dtsg`, account vẫn được giữ nhưng request GraphQL có thể thất bại. Khi gặp login/checkpoint/captcha, account cần pause để người vận hành xử lý.

## Fallback HTML

Khi GraphQL thay đổi hoặc bị thiếu dữ liệu, parser có thể đọc HTML server-render:

- Post ID: `post_id`
- Author: `actors`, `owner`, `owning_profile`, `author`
- Caption: `message.text`
- Counts: `reaction_count`, `comments.total_count`, `share_count`, `video_view_count`
- Comment detail: `body.text`, `author.id`, `author.name`, `created_time`

Fallback HTML thường chậm hơn GraphQL nhưng hữu ích để tăng độ bền khi schema đổi.

## Account safety

- Mỗi account nên có quota/ngày và jitter giữa request.
- Nên giữ IP/proxy ổn định cho cùng một account.
- Không retry dồn dập khi gặp checkpoint/login/captcha.
- Parser phải log schema drift và bỏ qua node lạ thay vì làm sập worker.
