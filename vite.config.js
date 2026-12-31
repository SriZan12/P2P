import {defineConfig} from 'vite'
import react from '@vitejs/plugin-react'
// The report builder runs in the browser. The scaffold's remote API is not used.
export default defineConfig({
  plugins: [react()],
  envDir: false,
  base: './',
  server: { host: '127.0.0.1' },
  preview: { host: '127.0.0.1' },
})
