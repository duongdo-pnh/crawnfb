import { useEffect, useState } from 'react';
import { api } from '../api.js';

const STATUS = {
  discovered: ['b-gray', 'discovered'],
  enriched: ['b-blue', 'enriched'],
  scored: ['b-green', 'scored'],
  downloaded: ['b-violet', 'downloaded'],
  ready: ['b-blue', 'ready'],
  skipped: ['b-gray', 'skipped'],
};

const fmt = (n) => (n == null ? '—' : Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 }).format(n));

export default function Videos() {
  const [data, setData] = useState({ items: [], total: 0 });
  const [minScore, setMinScore] = useState('');
  const [status, setStatus] = useState('');

  useEffect(() => {
    const qs = new URLSearchParams({ sort: '-viralScore', limit: '100' });
    if (minScore) qs.set('minScore', minScore);
    if (status) qs.set('status', status);
    api.videos(`?${qs}`).then(setData).catch(console.error);
  }, [minScore, status]);

  const items = data.items;
  const passed = items.filter((v) => v.passed).length;
  const topScore = items.reduce((m, v) => Math.max(m, v.viralScore ?? 0), 0);

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>Videos</h1>
          <p>Post/Reel đã cào, xếp hạng theo Viral Score.</p>
        </div>
      </div>

      <div className="stats">
        <div className="stat"><div className="k">Tổng video</div><div className="v">{data.total}</div></div>
        <div className="stat"><div className="k">Đạt ngưỡng ★</div><div className="v accent">{passed}</div></div>
        <div className="stat"><div className="k">Điểm cao nhất</div><div className="v">{topScore ? topScore.toFixed(3) : '—'}</div></div>
      </div>

      <div className="toolbar">
        <input placeholder="min viralScore" value={minScore} onChange={(e) => setMinScore(e.target.value)} style={{ width: 150 }} />
        <select value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">Mọi status</option>
          {Object.keys(STATUS).map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
      </div>

      <div className="panel">
        {items.length === 0 ? (
          <EmptyVideos />
        ) : (
          <div className="table-wrap">
            <table className="tbl">
              <thead>
                <tr>
                  <th>Caption</th><th>Tác giả</th><th>Views</th><th>React</th><th>Cmt</th><th>Share</th>
                  <th>Viral Score</th><th>Topic</th><th>Status</th>
                </tr>
              </thead>
              <tbody>
                {items.map((v) => {
                  const [cls, label] = STATUS[v.status] || ['b-gray', v.status];
                  return (
                    <tr key={v.videoId}>
                      <td style={{ maxWidth: 280 }}>
                        {v.passed && <span className="star" title="Đạt ngưỡng viral">★ </span>}
                        {v.caption || <span className="hint">(không caption)</span>}
                      </td>
                      <td>{v.author?.name ?? '—'}</td>
                      <td className="num">{fmt(v.views)}</td>
                      <td className="num">{fmt(v.reactions)}</td>
                      <td className="num">{fmt(v.comments)}</td>
                      <td className="num">{fmt(v.shares)}</td>
                      <td className="score">{v.viralScore?.toFixed?.(3) ?? '—'}</td>
                      <td>{v.topic ?? '—'}</td>
                      <td><span className={`badge ${cls}`}><span className="dot" />{label}</span></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

function EmptyVideos() {
  return (
    <div className="empty">
      <div className="ico">🎬</div>
      <h3>Chưa có video nào</h3>
      <p>
        Data thật đến từ việc cào. Sang tab <b>Accounts</b> gắn 1 cookie FB, rồi tab <b>Nguồn</b> thêm page và bấm <b>Crawl</b> —
        post + lượt xem/tương tác sẽ xuất hiện ở đây, xếp theo Viral Score.
      </p>
    </div>
  );
}
