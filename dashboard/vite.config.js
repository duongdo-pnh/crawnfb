import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Proxy /api -> backend (PORT 4000) khi dev.
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: { '/api': 'http://127.0.0.1:4010' },
  },
});
