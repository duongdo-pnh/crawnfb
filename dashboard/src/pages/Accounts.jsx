import { useEffect, useState } from 'react';
import { api } from '../api.js';

const HEALTH = { ok: ['b-green', 'ok'], cooldown: ['b-amber', 'cooldown'], blocked: ['b-red', 'blocked'] };
const EMPTY = { label: '', cookies: '', userAgent: '', proxyUrl: '' };

export default function Accounts() {
  const [items, setItems] = useState([]);
  const [form, setForm] = useState(EMPTY);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');

  const load = () => api.accounts().then(setItems).catch(console.error);
  useEffect(() => { load(); }, []);

  const toggle = async (a) => {
    if (a.health === 'blocked') await api.resumeAccount(a._id);
    else await api.pauseAccount(a._id);
    load();
  };

  const add = async (e) => {
    e.preventDefault();
    setBusy(true); setMsg('');
    try {
      await api.addAccount({
        label: form.label || 'acc',
        cookies: form.cookies.trim(),
        userAgent: form.userAgent.trim() || undefined,
        proxy: form.proxyUrl.trim() ? { url: form.proxyUrl.trim() } : undefined,
      });
      setForm(EMPTY); setMsg('✓ Đã thêm account (cookie mã hoá AES-256-GCM khi lưu).'); load();
    } catch (err) { setMsg('✗ ' + err.message); }
    finally { setBusy(false); }
  };

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>Accounts cào</h1>
          <p>Phiên FB dùng để cào. 1 account = 1 proxy cố định.</p>
        </div>
      </div>

      <form onSubmit={add} className="panel pad" style={{ marginBottom: 20 }}>
        <strong>+ Gắn account FB</strong>
        <p className="hint warn" style={{ margin: '6px 0 14px' }}>
          ⚠️ Dùng account phụ/nuôi — cào có rủi ro checkpoint. Cookie được mã hoá khi lưu, không trả lại qua API.
        </p>
        <div className="form-grid">
          <input placeholder="label (vd: acc-01)" value={form.label} onChange={(e) => setForm({ ...form, label: e.target.value })} />
          <textarea
            placeholder="cookie:  c_user=...; xs=...; datr=...; fr=...   (DevTools → Application → Cookies)"
            value={form.cookies} onChange={(e) => setForm({ ...form, cookies: e.target.value })}
            rows={3} required className="mono"
          />
          <input placeholder="user-agent (nên khớp trình duyệt lấy cookie)" value={form.userAgent} onChange={(e) => setForm({ ...form, userAgent: e.target.value })} />
          <input placeholder="proxy (tuỳ chọn): http://user:pass@host:port" value={form.proxyUrl} onChange={(e) => setForm({ ...form, proxyUrl: e.target.value })} />
          <div className="row">
            <button type="submit" className="btn primary" disabled={busy}>{busy ? 'Đang lưu…' : 'Thêm account'}</button>
            {msg && <span className="hint">{msg}</span>}
          </div>
        </div>
      </form>

      <div className="panel">
        {items.length === 0 ? (
          <div className="empty"><div className="ico">🔑</div><h3>Chưa có account</h3><p>Gắn 1 cookie FB ở trên để bắt đầu cào được data thật.</p></div>
        ) : (
          <div className="table-wrap">
            <table className="tbl">
              <thead><tr><th>Label</th><th>Proxy</th><th>Health</th><th>Quota</th><th>Dùng gần nhất</th><th>Lỗi</th><th></th></tr></thead>
              <tbody>
                {items.map((a) => {
                  const [cls, label] = HEALTH[a.health] || ['b-gray', a.health];
                  return (
                    <tr key={a._id}>
                      <td><b>{a.label}</b></td>
                      <td>{(a.proxy?.label || a.proxy?.url) ? <span className="badge b-blue">✓</span> : <span className="hint">—</span>}</td>
                      <td><span className={`badge ${cls}`}><span className="dot" />{label}</span></td>
                      <td className="num">{a.usedToday} / {a.dailyQuota ?? '∞'}</td>
                      <td className="hint">{a.lastUsedAt?.slice?.(0, 16)?.replace('T', ' ') ?? '—'}</td>
                      <td className="hint" style={{ color: 'var(--red)' }}>{a.lastError ?? ''}</td>
                      <td><button className="btn sm" onClick={() => toggle(a)}>{a.health === 'blocked' ? 'Resume' : 'Pause'}</button></td>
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
