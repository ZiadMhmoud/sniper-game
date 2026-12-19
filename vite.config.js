import { defineConfig } from 'vite';

export default defineConfig({
  base: './',                                     // the build works from any folder
  server: {
    port: 5317, strictPort: true,
    // Vite's own list, plus the server's data file: with --host the whole folder is reachable from the network
    fs: { deny: ['.env', '.env.*', '*.{crt,pem,key,p12,pfx,cer,der}', '.npmrc', '.yarnrc.yml', '**/.git/**', 'data.json'] },
  },
  optimizeDeps: { entries: ['index.html', 'menu.html'] },   // ignore the reference projects in this folder
  build: { rollupOptions: { input: { game: 'index.html', menu: 'menu.html' } } },
});
