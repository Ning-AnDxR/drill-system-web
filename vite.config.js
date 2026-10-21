import vue from '@vitejs/plugin-vue'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [vue()],
  server: {
    port: 18001,
    proxy: {
      '/api': 'http://localhost:18002'
    }
  }
})
