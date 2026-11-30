import process from 'node:process'
import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_')

  if (mode === 'production') {
    const platformAdminHost = env.VITE_PLATFORM_ADMIN_HOST
    if (
      !platformAdminHost ||
      platformAdminHost.includes('://') ||
      platformAdminHost.includes('/') ||
      platformAdminHost.includes(':')
    ) {
      throw new Error('VITE_PLATFORM_ADMIN_HOST must be set to the dedicated platform hostname for production builds')
    }

    const apiBaseUrl = env.VITE_API_BASE_URL
    if (!apiBaseUrl) {
      throw new Error('VITE_API_BASE_URL must be set for production builds')
    }

    let parsedApiBaseUrl
    try {
      parsedApiBaseUrl = new URL(apiBaseUrl)
    } catch {
      throw new Error('VITE_API_BASE_URL must be an absolute HTTPS URL ending in /api/v1')
    }

    const normalizedPath = parsedApiBaseUrl.pathname.replace(/\/+$/, '')
    if (
      parsedApiBaseUrl.protocol !== 'https:' ||
      ['localhost', '127.0.0.1', '::1', '[::1]'].includes(parsedApiBaseUrl.hostname) ||
      normalizedPath !== '/api/v1' ||
      parsedApiBaseUrl.search ||
      parsedApiBaseUrl.hash ||
      parsedApiBaseUrl.username ||
      parsedApiBaseUrl.password
    ) {
      throw new Error('VITE_API_BASE_URL must be a production HTTPS API origin ending in /api/v1')
    }
  }

  return {
    plugins: [react()],

    server: {
      port: Number(env.VITE_DEV_PORT || 5173),
      strictPort: true,
      proxy: {
        '/api': {
          target: 'http://localhost:5000',
          changeOrigin: true,
          secure: false,
        },
      },
    },

    test: {
      environment: 'jsdom',
      globals: true,
      setupFiles: ['./src/tests/setup.js'],
      clearMocks: true,
    },
  }
})
