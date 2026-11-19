import vue from '@vitejs/plugin-vue'
import { defineConfig } from 'vite'

const backendTarget = process.env.VITE_PROXY_TARGET || 'http://localhost:18002'

// https://vite.dev/config/
export default defineConfig({
  plugins: [vue()],
  server: {
    port: 18001,
    proxy: {
      '/api': backendTarget
    }
  }
})
