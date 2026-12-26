import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv } from 'vite';

// In local development the frontend talks to the API through the same-origin
// `/api` path, which Vite proxies to the Express server. In production,
// VITE_API_BASE_URL points at the deployed API origin instead.
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const proxyTarget = env.VITE_DEV_API_PROXY || 'http://localhost:4000';
  const proxy = { '/api': { target: proxyTarget, changeOrigin: true } };

  return {
    plugins: [react()],
    server: { port: 5173, strictPort: true, proxy },
    preview: { port: 4173, strictPort: true, proxy },
    build: {
      target: 'es2022',
      sourcemap: false,
    },
  };
});
