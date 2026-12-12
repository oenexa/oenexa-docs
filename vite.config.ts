import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { createDocsPortalPlugin } from './scripts/docsBuilder.mjs'

export default defineConfig({
  base: './',
  plugins: [
    react(),
    createDocsPortalPlugin(process.cwd()),
  ],
  build: {
    chunkSizeWarningLimit: 800,
    rollupOptions: {
      output: {
        manualChunks: {
          react: ['react', 'react-dom'],
          markdown: ['marked', 'dompurify', 'highlight.js/lib/core'],
          katex: ['katex'],
        },
      },
    },
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/test/setup.ts'],
  },
})
