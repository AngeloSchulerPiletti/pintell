import react from '@vitejs/plugin-react'
import pintell from 'pintell/vite'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [react(), pintell()],
})
