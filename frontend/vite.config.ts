import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// O front chama sempre /api; o proxy remove o prefixo antes de encaminhar para o
// backend local. Assim não precisamos de CORS no FastAPI.
export default defineConfig(({ command }) => ({
  plugins: [react(), tailwindcss()],
  define: {
    // Não usamos import.meta.env: o Vite só expõe VITE_* por padrão. Em build
    // de produção o valor fica vazio para nunca desviar para o Docker.
    __VAULTBASE_DEV_API__: JSON.stringify(
      command === 'serve' ? (process.env.VAULTBASE_DEV_API ?? '') : '',
    ),
    __APP_VERSION__: JSON.stringify(process.env.npm_package_version ?? '0.0.0'),
  },
  server: {
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:8000',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api/, ''),
      },
    },
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    css: false,
    include: ['src/**/*.{test,spec}.?(c|m)[jt]s?(x)'],
    exclude: ['**/e2e/**', '**/playwright.config.ts'],
  },
}));
