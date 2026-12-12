// File: ogs-client/depot/vite.config.js
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import path from 'path'
import { fileURLToPath } from 'url'
import { createRequire } from 'module'

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// The package version is the one version the whole app reports.
const pkg = createRequire(import.meta.url)('./package.json');

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  // The Tauri crate and the rust/ port crates build into target folders;
  // watching those build files fails on Windows with EBUSY.
  server: {
    watch: {
      ignored: ["**/src-tauri/**", "**/rust/**/target/**", "**/node_modules/**"],
    },
  },
})
