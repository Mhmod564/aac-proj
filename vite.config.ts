import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

const backend = process.env.API_PROXY_TARGET ?? 'http://127.0.0.1:3000'

export default defineConfig({
  devtools: { apply: 'serve' },
  plugins: [react()],
  server: {
    proxy: { '/health': backend, '/api': backend },
  },
})
