import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  base: './',   // rutas relativas: la app corre en /stock/ detrás de Apache
  plugins: [react(), tailwindcss()],
  server: {
    port: 5180,
    proxy: {
      '/api': 'http://localhost:4100',
      '/img/llantas': 'http://localhost:4100',
    },
  },
})
