import vue from '@vitejs/plugin-vue'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [vue({ customElement: true })],
  define: { 'process.env.NODE_ENV': '"production"' },
  build: {
    lib: { entry: 'src/client/index.ts', formats: ['es'], fileName: () => 'client.js' },
    rollupOptions: { output: { chunkFileNames: '[name].js' } },
    outDir: 'dist',
    emptyOutDir: false,
    target: 'es2020',
    minify: true,
    sourcemap: true,
  },
})
