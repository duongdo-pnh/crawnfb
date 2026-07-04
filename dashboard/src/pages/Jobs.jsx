import { useEffect, useState } from 'react';
import { api } from '../api.js';

const JOB_STATUS = { running: 'b-amber', done: 'b-green', error: 'b-red' };

export default function Jobs() {
  const [counts, setCounts] = useState({});
  const [jobs, setJobs] = useState([]);

  useEffect(() => {
    const tick = () => {
      api.queueCounts().then(setCounts).catch(console.error);
      api.jobs().then(setJobs).catch(console.error);
    };
    tick();
    const id = setInterval(tick, 3000);
    return () => clearInterval(id);
  }, []);

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>Jobs &amp; Queues</h1>
          <p>Pipeline BullMQ — tự refresh mỗi 3 giây.</p>
        </div>
      </div>

      <div className="stats">
        {Object.entries(counts).map(([name, c]) => (
          <div className="stat" key={name}>
            <div className="k">{name}</div>
            <div className="v">{c.active + c.waiting}</div>
            <div className="hint" style={{ marginTop: 6 }}>
              active {c.active} · wait {c.waiting} · <span style={{ color: 'var(--green)' }}>done {c.completed}</span>
              {c.failed > 0 && <> · <span style={{ color: 'var(--red)' }}>fail {c.failed}</span></>}
            </div>
          </div>
        ))}
      </div>

      <div className="panel">
        {jobs.length === 0 ? (
          <div className="empty"><div className="ico">🗂️</div><h3>Chưa có job</h3><p>Bấm Crawl ở tab Nguồn để tạo job đầu tiên.</p></div>
        ) : (
          <div className="table-wrap">
            <table className="tbl">
              <thead><tr><th>Kind</th><th>Video / Target</th><th>Status</th><th>Lỗi</th><th>Bắt đầu</th></tr></thead>
              <tbody>
                {jobs.map((j) => (
                  <tr key={j._id}>
                    <td><span className="badge b-blue">{j.kind}</span></td>
                    <td className="mono">{j.videoId ?? j.targetId ?? '—'}</td>
                    <td><span className={`badge ${JOB_STATUS[j.status] || 'b-gray'}`}><span className="dot" />{j.status}</span></td>
                    <td className="hint" style={{ color: 'var(--red)' }}>{j.error ?? ''}</td>
                    <td className="hint">{j.startedAt?.slice?.(0, 19)?.replace('T', ' ')}</td>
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
