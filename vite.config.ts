import { defineConfig } from 'vite';

// 与 README / docker-compose 约定一致：开发与预览均监听 127.0.0.1:8058
export default defineConfig({
  server: { host: '127.0.0.1', port: 8058, strictPort: false },
  preview: { host: '127.0.0.1', port: 8058, strictPort: false },
});
