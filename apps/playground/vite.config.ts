import { createServer, defineConfig, type Plugin, type ViteDevServer } from 'vite';
import { authorModel } from './author-model';
import { fileURLToPath } from 'node:url';

function rentalPreview(): Plugin {
  let dev: ViteDevServer | undefined;
  return {
    name: 'rental-preview-html',
    configureServer(server) { dev = server; },
    transformIndexHtml: {
      order: 'pre',
      async handler(html) {
        if (!html.includes('<!--rental-preview-->')) return html;
        // For static distribution run the same server component once, without a listening port.
        const server = dev ?? await createServer({
          root: fileURLToPath(new URL('.', import.meta.url)), configFile: false,
          optimizeDeps: { noDiscovery: true, include: [] },
          server: { middlewareMode: true, hmr: false, watch: null }, appType: 'custom',
        });
        try {
          const { render } = await server.ssrLoadModule('/src/hydration-server.tsx');
          return html.replace('<!--rental-preview-->', () => render());
        } finally { if (!dev) await server.close(); }
      },
    },
  };
}

export default defineConfig({
  plugins: [rentalPreview(), authorModel()],
  build: {
    target: 'es2022',
    rollupOptions: { input: { playground: 'index.html', compiler: 'compiler.html', catalog: 'catalog.html', react: 'react.html', hydration: 'hydration.html', shop: 'shop.html', antdModal: 'antd-modal.html', author: 'author.html' } },
  },
});
