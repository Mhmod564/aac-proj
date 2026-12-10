import tailwind from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { createLogger, defineConfig } from 'vite'

const backend = process.env.API_PROXY_TARGET ?? 'http://127.0.0.1:3000'

// Vite's default proxy failure includes the request URL, including vocabulary searches.
const logger = createLogger()
const logError = logger.error.bind(logger)
logger.error = (message, options) => {
  if (message.includes('http proxy error:')) logError('Backend proxy request failed.')
  else logError(message, options)
}

export default defineConfig({
  customLogger: logger,
  devtools: false,
  plugins: [react(), tailwind()],
  server: {
    proxy: { '/health': backend, '/api': backend },
  },
})
