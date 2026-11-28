import vue from '@vitejs/plugin-vue'
import pintell from 'pintell/vite'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [vue(), pintell()],
})
