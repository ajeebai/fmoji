import { defineConfig } from 'vite'
import { wardrobeAssets } from './scripts/wardrobe-assets.mjs'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react(), wardrobeAssets()],
  worker: { format: 'es' },
  server: {
    port: 5173,
    host: true,
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          three: ['three'],
          r3f: ['@react-three/fiber', '@react-three/drei'],
        },
      },
    },
  },
})
