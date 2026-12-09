import { defineConfig } from 'vite'
import react, { reactCompilerPreset } from '@vitejs/plugin-react'
import babel from '@rolldown/plugin-babel'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    babel({ presets: [reactCompilerPreset(),] })
  ],
  server: {
    proxy: {
      '/api': process.env.VITE_GATEWAY_URL ?? 'http://localhost:8001',
      '/ai': {
        target: process.env.VITE_AI_SERVICE_URL ?? 'http://localhost:8010',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/ai/, ''),
      },
    },
  },
})
