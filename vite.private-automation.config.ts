import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { resolve } from 'node:path';

// Only a synthetic origin/key enters this private bundle. No actual DB credentials or
// env namespace may be compiled into JavaScript, even during CI.
export default defineConfig({
  base: '/',
  envPrefix: [],
  plugins: [react()],
  define: {
    'import.meta.env.VITE_SUPABASE_URL': JSON.stringify('https://rvm-private-data.invalid'),
    'import.meta.env.VITE_SUPABASE_ANON_KEY': JSON.stringify('local-virtual-client'),
    'import.meta.env.VITE_WHATSAPP_PROVIDER': JSON.stringify('edge-function'),
  },
  build: {
    outDir: 'dist-private-automation',
    sourcemap: false,
    rollupOptions: { input: resolve(__dirname, 'private-automation.html') },
  },
});
