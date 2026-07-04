import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  parseGraphqlObjects,
  compactNumberToInt,
  metricFromDict,
  iterJsonDicts,
  extractConnectionPageInfo,
} from '../src/crawlers/facebook/parser/extract.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// ── Unit: toolkit thuần (không phụ thuộc config/env) ──
test('compactNumberToInt: số/chuỗi/hậu tố K-M-triệu', () => {
  assert.equal(compactNumberToInt(12345), 12345);
  assert.equal(compactNumberToInt('1,2K'), 1200);
  assert.equal(compactNumberToInt('3 triệu'), 3_000_000);
  assert.equal(compactNumberToInt('2.5M'), 2_500_000);
  assert.equal(compactNumberToInt(null), null);
});

test('parseGraphqlObjects: tách multi-object + bỏ for(;;);', () => {
  const txt = 'for (;;);{"a":1}\n{"b":2}\nrác\n{"c":3}';
  const objs = parseGraphqlObjects(txt);
  assert.deepEqual(objs, [{ a: 1 }, { b: 2 }, { c: 3 }]);
});

test('metricFromDict: lấy max qua key lồng nhau', () => {
  const obj = { feedback: { reaction_count: { count: 1500 }, comment_count: 42 } };
  assert.equal(metricFromDict(obj, ['reaction_count']), 1500);
  assert.equal(metricFromDict(obj, ['comment_count']), 42);
});

test('iterJsonDicts: duyệt sâu', () => {
  const seen = [...iterJsonDicts({ a: { b: 1 }, c: [{ d: 2 }] })];
  assert.equal(seen.length, 3); // root, {b}, {d}
});

// ── Integration: chạy parseFeed lên fixture tổng hợp, không chứa dữ liệu thật ──
test('parseFeed: trích post_id + cursor từ fixture tổng hợp', async (t) => {
  const dump = path.resolve(__dirname, 'fixtures/feed-sample.txt');
  if (!fs.existsSync(dump)) return t.skip('không có fixture — bỏ qua');

  // parseFeed import logger -> cần env tối thiểu. Đặt trước khi import.
  process.env.MONGO_URI ||= 'mongodb://localhost/test';
  process.env.REDIS_URL ||= 'redis://localhost:6379';
  process.env.COOKIE_ENC_KEY ||= '0'.repeat(64);
  const { parseFeed } = await import('../src/crawlers/facebook/parser/index.js');

  const text = fs.readFileSync(dump, 'utf8');
  const { items, endCursor } = parseFeed(text);

  assert.ok(items.length > 0, 'phải trích được ít nhất 1 item');
  assert.ok(items.every((i) => i.videoId), 'mọi item có videoId');
  console.log(`  → parseFeed: ${items.length} item, endCursor=${endCursor ? endCursor.slice(0, 16) + '…' : 'null'}`);
  const withMetric = items.filter((i) => i.reactions || i.comments || i.shares || i.views);
  console.log(`  → ${withMetric.length}/${items.length} item có metric`);
});

test('extractConnectionPageInfo: lấy end_cursor', () => {
  const txt = '{"x":{"edges":[1,2],"page_info":{"end_cursor":"ABC123","has_next_page":true}}}';
  const { endCursor, hasNext } = extractConnectionPageInfo(txt);
  assert.equal(endCursor, 'ABC123');
  assert.equal(hasNext, true);
});
