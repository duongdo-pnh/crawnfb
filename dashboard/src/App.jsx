import { useEffect, useState } from 'react';
import { Routes, Route, NavLink, Navigate } from 'react-router-dom';
import { api } from './api.js';
import Scan from './pages/Scan.jsx';
import Videos from './pages/Videos.jsx';
import Sources from './pages/Sources.jsx';
import Accounts from './pages/Accounts.jsx';
import Jobs from './pages/Jobs.jsx';

const nav = [
  ['/scan', 'Quét'],
  ['/videos', 'Videos'],
  ['/sources', 'Nguồn'],
  ['/accounts', 'Accounts'],
  ['/jobs', 'Jobs'],
];

export default function App() {
  const [online, setOnline] = useState(true);
  useEffect(() => {
    const tick = () => api.health().then(() => setOnline(true)).catch(() => setOnline(false));
    tick();
    const id = setInterval(tick, 5000);
    return () => clearInterval(id);
  }, []);

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">
          <span className="logo">▶</span> FB Content Miner
        </div>
        <nav className="nav">
          {nav.map(([to, label]) => (
            <NavLink key={to} to={to} className={({ isActive }) => (isActive ? 'active' : '')}>
              {label}
            </NavLink>
          ))}
        </nav>
        <span className="spacer" />
        <span className="live">
          <span className={`dot ${online ? '' : 'off'}`} />
          {online ? 'API online' : 'API offline'}
        </span>
      </header>
      <main>
        <Routes>
          <Route path="/" element={<Navigate to="/scan" replace />} />
          <Route path="/scan" element={<Scan />} />
          <Route path="/videos" element={<Videos />} />
          <Route path="/sources" element={<Sources />} />
          <Route path="/accounts" element={<Accounts />} />
          <Route path="/jobs" element={<Jobs />} />
        </Routes>
      </main>
    </div>
  );
}
