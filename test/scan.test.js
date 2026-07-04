import { test } from 'node:test';
import assert from 'node:assert/strict';

process.env.MONGO_URI ||= 'mongodb://localhost/test';
process.env.REDIS_URL ||= 'redis://localhost:6379';
process.env.COOKIE_ENC_KEY ||= '0'.repeat(64);

test('normalizePageUrl: id / username / URL', async () => {
  const { normalizePageUrl } = await import('../src/services/scan.js');
  assert.equal(normalizePageUrl('100xViralReels'), 'https://www.facebook.com/100xViralReels');
  assert.equal(normalizePageUrl('123456'), 'https://www.facebook.com/123456');
  assert.equal(normalizePageUrl('https://www.facebook.com/abc/'), 'https://www.facebook.com/abc/');
  assert.throws(() => normalizePageUrl(''), /thiếu page/);
});

// HTML www mẫu (PII giả) — 1 story + feedback (count) + 1 comment có UID.
const SAMPLE = `<html><body>
<script type="application/json">${JSON.stringify({
  data: {
    node: {
      __typename: 'Story',
      post_id: '123',
      permalink_url: 'https://www.facebook.com/123',
      actors: [{ id: '999', name: 'Page X', url: 'https://fb.com/999' }],
      message: { text: 'Xin chào #test' },
      feedback: {
        reaction_count: { count: 1500 },
        comments: { total_count: 7 },
        share_count: { count: 12 },
      },
      comments_box: {
        comments: { edges: [{ node: { id: 'c1', body: { text: 'hay quá' }, author: { id: '555', name: 'User A', url: 'u' }, created_time: 1700000000 } }] },
      },
    },
  },
})}</script>
</body></html>`;

test('extractPostsFromHtml: bóc count + comment(UID) từ HTML www', async () => {
  const { extractPostsFromHtml } = await import('../src/crawlers/facebook/parser/page.js');
  const posts = extractPostsFromHtml(SAMPLE);

  assert.equal(posts.length, 1);
  const p = posts[0];
  assert.equal(p.postId, '123');
  assert.equal(p.reactions, 1500);
  assert.equal(p.comments, 7);
  assert.equal(p.shares, 12);
  assert.equal(p.author.uid, '999');
  assert.equal(p.author.name, 'Page X');
  assert.match(p.caption, /Xin chào/);
  assert.deepEqual(p.hashtags, ['test']);

  assert.equal(p.commentList.length, 1);
  assert.equal(p.commentList[0].uid, '555');
  assert.equal(p.commentList[0].name, 'User A');
  assert.equal(p.commentList[0].text, 'hay quá');
  console.log(`  → bóc 1 post: react=${p.reactions} cmt=${p.comments} share=${p.shares}; comment uid=${p.commentList[0].uid}`);
});
