import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// בנייה של גרסת האתר: קובץ JS אחד וקובץ CSS אחד בשמות קבועים (העמוד /frame-app באתר מפנה אליהם),
// בלי תיקיית ההדגמה. אין בבנייה הזאת שום נתוני לקוחות.
export default defineConfig({
  plugins: [react()],
  base: '/frame/',
  publicDir: false,
  build: {
    outDir: 'dist-host',
    emptyOutDir: true,
    chunkSizeWarningLimit: 4000,
    rollupOptions: {
      output: {
        inlineDynamicImports: true,
        entryFileNames: 'assets/frame.js',
        assetFileNames: (info) => (info.name && info.name.endsWith('.css') ? 'assets/frame.css' : 'assets/[name]-[hash][extname]'),
      },
    },
  },
});
