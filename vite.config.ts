import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// leorek.github.io is a user page: served from the root
export default defineConfig({ base: '/', plugins: [react()] })
