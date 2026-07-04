import { useState } from 'react';
import { api } from '../api.js';

const fmt = (n) => (n == null ? '—' : Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 }).format(n));

export default function Scan() {
  const [cookies, setCookies] = useState(() => localStorage.getItem('fcm_cookie') || '');
  const [userAgent, setUserAgent] = useState(() => localStorage.getItem('fcm_ua') || '');
  const [page, setPage] = useState('');
  const [maxPosts, setMaxPosts] = useState(20);
  const [fullComments, setFullComments] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [result, setResult] = useState(null);
  const [open, setOpen] = useState({}); // postId -> bung comment

  const run = async (e) => {
    e.preventDefault();
    setBusy(true); setErr(''); setResult(null); setOpen({});
    localStorage.setItem('fcm_cookie', cookies.trim());
    localStorage.setItem('fcm_ua', userAgent.trim());
    try {
      const r = await api.scan({ cookies: cookies.trim(), page: page.trim(), userAgent: userAgent.trim() || undefined, maxPosts: Number(maxPosts) || 20, fullComments });
      setResult(r);
      if (!r.count) setErr('Quét xong nhưng không bóc được bài — trang tải động (cần phân trang GraphQL) hoặc cookie thiếu quyền xem.');
    } catch (e2) { setErr(e2.message); }
    finally { setBusy(false); }
  };

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>Quét nhanh</h1>
          <p>Dán cookie + page → lấy bài viết, count &amp; comment chi tiết (kèm UID). Không tính điểm.</p>
        </div>
      </div>

      <form onSubmit={run} className="panel pad" style={{ marginBottom: 20 }}>
        <div className="form-grid" style={{ maxWidth: 860 }}>
          <label className="hint">Cookie Facebook (account phụ — DevTools → Application → Cookies)</label>
          <textarea className="mono" rows={3} required placeholder="c_user=...; xs=...; datr=...; fr=..."
            value={cookies} onChange={(e) => setCookies(e.target.value)} />
          <div className="row" style={{ gap: 10 }}>
            <input style={{ flex: 1 }} required placeholder="page: id, username, hoặc URL"
              value={page} onChange={(e) => setPage(e.target.value)} />
            <input type="number" min="1" max="200" title="Số bài muốn lấy"
              style={{ width: 150 }} value={maxPosts} onChange={(e) => setMaxPosts(e.target.value)} placeholder="số bài" />
            <button type="submit" className="btn primary" disabled={busy}>{busy ? 'Đang quét…' : '🔍 Quét'}</button>
          </div>
          <label className="row" style={{ gap: 8, cursor: 'pointer' }}>
            <input type="checkbox" style={{ width: 'auto' }} checked={fullComments} onChange={(e) => setFullComments(e.target.checked)} />
            <span>Lấy đủ comment + UID mỗi bài (chậm hơn — vào từng bài)</span>
          </label>
          <input placeholder="user-agent (tuỳ chọn)" value={userAgent} onChange={(e) => setUserAgent(e.target.value)} />
          <span className="hint">Quét bằng trình duyệt ngầm: ~20 bài mất ~30–60s. Bật "đủ comment" sẽ lâu hơn (mỗi bài 1 lượt).</span>
          <span className="hint warn">⚠️ Dùng account phụ. Cookie chỉ gửi tới server của bạn để gọi FB.</span>
        </div>
      </form>

      {err && <div className="panel pad" style={{ marginBottom: 20, color: 'var(--red)' }}>✗ {err}</div>}

      {result && result.count > 0 && (
        <>
          <div className="stats">
            <div className="stat"><div className="k">Bài bóc được</div><div className="v accent">{result.count}</div></div>
            <div className="stat"><div className="k">Comment bóc được</div><div className="v">{result.totalComments}</div></div>
            <div className="stat"><div className="k">Account</div><div className="v" style={{ fontSize: 15 }}>{result.account}</div></div>
          </div>

          <div className="panel">
            <div className="table-wrap">
              <table className="tbl">
                <thead>
                  <tr><th></th><th>Bài viết</th><th>Tác giả (UID)</th><th>Views</th><th>React</th><th>Cmt</th><th>Share</th><th>Link</th></tr>
                </thead>
                <tbody>
                  {result.posts.map((p) => (
                    <PostRow key={p.postId} p={p} open={!!open[p.postId]} toggle={() => setOpen((o) => ({ ...o, [p.postId]: !o[p.postId] }))} />
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {!result && !err && (
        <div className="panel empty"><div className="ico">🔍</div><h3>Sẵn sàng quét</h3><p>Dán cookie + page rồi bấm Quét. Kết quả lưu luôn vào kho (tab Videos).</p></div>
      )}
    </div>
  );
}

function PostRow({ p, open, toggle }) {
  const hasComments = p.commentList && p.commentList.length > 0;
  return (
    <>
      <tr>
        <td style={{ width: 28 }}>
          {hasComments ? <button className="btn sm" onClick={toggle} title="Xem comment">{open ? '▾' : '▸'}</button> : ''}
        </td>
        <td style={{ maxWidth: 300 }}>{p.caption || <span className="hint">(không caption)</span>}</td>
        <td><div>{p.author?.name || '—'}</div><div className="mono hint">{p.author?.uid || ''}</div></td>
        <td className="num">{fmt(p.views)}</td>
        <td className="num">{fmt(p.reactions)}</td>
        <td className="num">{fmt(p.comments)}</td>
        <td className="num">{fmt(p.shares)}</td>
        <td>{p.permalink ? <a href={p.permalink} target="_blank" rel="noreferrer">mở</a> : '—'}</td>
      </tr>
      {open && hasComments && (
        <tr>
          <td></td>
          <td colSpan={7} style={{ background: '#fafbfe' }}>
            <div style={{ display: 'grid', gap: 8, padding: '4px 0' }}>
              {p.commentList.map((c, i) => (
                <div key={c.commentId || i} style={{ display: 'flex', gap: 10, alignItems: 'baseline' }}>
                  <span className="mono hint" style={{ minWidth: 130 }}>{c.uid}</span>
                  <b style={{ minWidth: 120 }}>{c.name || '—'}</b>
                  <span>{c.text}</span>
                </div>
              ))}
            </div>
          </td>
        </tr>
      )}
    </>
  );
}
