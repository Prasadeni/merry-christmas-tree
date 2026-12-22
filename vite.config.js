import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  base: '/merry-christmas-tree/',
  devtools: {
    apply: 'serve',
  },
  plugins: [react()],
})