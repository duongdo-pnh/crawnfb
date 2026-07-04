import { useEffect, useState } from 'react';
import { api } from '../api.js';

const EMPTY = { type: 'page', value: '', topic: '', surface: 'reels' };

export default function Sources() {
  const [items, setItems] = useState([]);
  const [form, setForm] = useState(EMPTY);
  const [msg, setMsg] = useState('');

  const load = () => api.sources().then(setItems).catch(console.error);
  useEffect(() => { load(); }, []);

  const create = async (e) => {
    e.preventDefault();
    try {
      await api.createSource(form);
      setForm(EMPTY);
      load();
    } catch (err) { setMsg('✗ ' + err.message); }
  };

  const crawl = async (id) => {
    setMsg('');
    try { await api.crawlSource(id); setMsg('✓ Đã đẩy job discover vào queue — xem tab Jobs.'); }
    catch (err) { setMsg('✗ ' + err.message); }
  };

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>Nguồn theo dõi</h1>
          <p>Page / hashtag / keyword để cào. Bấm Crawl để đẩy job.</p>
        </div>
      </div>

      <div className="panel pad" style={{ marginBottom: 20 }}>
        <div className="pipeline">
          <span className="step">discover</span><span className="arr">→</span>
          <span className="step">dedup</span><span className="arr">→</span>
          <span className="step">enrich (đếm count)</span><span className="arr">→</span>
          <span className="step">score</span><span className="arr">→</span>
          <span className="step">rank</span>
        </div>
        <p className="hint" style={{ marginTop: 10, marginBottom: 0 }}>
          Mỗi khâu là 1 queue BullMQ. Worker dùng cookie + <code>doc_id</code> của account để gọi GraphQL nội bộ FB,
          phân trang lấy video mới (bỏ qua video đã có), trích lượt xem/tương tác, tính Viral Score rồi xếp hạng.
        </p>
      </div>

      <form onSubmit={create} className="toolbar">
        <select value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })}>
          <option value="page">page</option><option value="hashtag">hashtag</option><option value="keyword">keyword</option>
        </select>
        <input placeholder="page id / hashtag / keyword" value={form.value} onChange={(e) => setForm({ ...form, value: e.target.value })} required style={{ minWidth: 240 }} />
        <input placeholder="topic" value={form.topic} onChange={(e) => setForm({ ...form, topic: e.target.value })} />
        <select value={form.surface} onChange={(e) => setForm({ ...form, surface: e.target.value })}>
          <option value="reels">reels</option><option value="videos">videos</option><option value="feed">feed</option>
        </select>
        <button type="submit" className="btn primary">+ Thêm nguồn</button>
        {msg && <span className="hint">{msg}</span>}
      </form>

      <div className="panel">
        {items.length === 0 ? (
          <div className="empty"><div className="ico">📡</div><h3>Chưa có nguồn</h3><p>Thêm 1 page/creator ở trên rồi bấm Crawl.</p></div>
        ) : (
          <div className="table-wrap">
            <table className="tbl">
              <thead><tr><th>Loại</th><th>Giá trị</th><th>Topic</th><th>Surface</th><th>Bật</th><th>Cào gần nhất</th><th></th></tr></thead>
              <tbody>
                {items.map((s) => (
                  <tr key={s._id}>
                    <td><span className="badge b-blue">{s.type}</span></td>
                    <td className="mono">{s.value}</td>
                    <td>{s.topic ?? '—'}</td>
                    <td>{s.surface}</td>
                    <td>{s.enabled ? <span className="badge b-green"><span className="dot" />on</span> : <span className="badge b-gray">off</span>}</td>
                    <td className="hint">{s.lastCrawledAt?.slice?.(0, 16)?.replace('T', ' ') ?? '—'}</td>
                    <td><button className="btn sm primary" onClick={() => crawl(s._id)}>Crawl</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
