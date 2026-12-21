import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { createDocsPortalPlugin } from './scripts/docsBuilder.mjs'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

export default defineConfig({
  base: '/',
  plugins: [
    react(),
    createDocsPortalPlugin(process.cwd()),
  ],
  resolve: {
    alias: {
      katex: path.resolve(__dirname, 'node_modules/katex'),
    },
    dedupe: ['katex', 'react', 'react-dom'],
  },
  build: {
    chunkSizeWarningLimit: 800,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes('node_modules')) return undefined
          if (
            id.includes('/react/') ||
            id.includes('\\react\\') ||
            id.includes('/react-dom/') ||
            id.includes('\\react-dom\\') ||
            id.includes('/scheduler/') ||
            id.includes('\\scheduler\\')
          ) {
            return 'vendor-react'
          }
          if (
            id.includes('/recharts/') ||
            id.includes('\\recharts\\') ||
            id.includes('/d3-') ||
            id.includes('\\d3-')
          ) {
            return 'vendor-charts'
          }
          if (
            id.includes('/motion/') ||
            id.includes('\\motion\\') ||
            id.includes('/framer-motion/') ||
            id.includes('\\framer-motion\\')
          ) {
            return 'vendor-motion'
          }
          if (id.includes('@radix-ui')) {
            return 'vendor-radix'
          }
          if (
            id.includes('@tanstack/react-query') ||
            id.includes('react-hook-form') ||
            id.includes('zustand')
          ) {
            return 'vendor-state'
          }
          return undefined
        },
      },
    },
  },
  test: {
    environment: 'jsdom',
    globals: true,
    include: ['src/test/**/*.test.{ts,tsx}'],
    setupFiles: ['./src/test/setup.ts'],
  },
})
