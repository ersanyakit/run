import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';
import {worldRegionApi} from './server/worldRegionCatalog.ts';

export default defineConfig(() => {
  let outputDir: string;
  return {
    plugins: [
      react(),
      tailwindcss(),
      worldRegionApi(),
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        configResolved(config) {
          outputDir = path.resolve(config.root, config.build.outDir);
        },
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = outputDir;
          const srcAssets = path.resolve(__dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
    ],
    // Pre-bundle pre-installed React hook libraries at boot so lazy discovery
    // with HMR disabled cannot split React across mismatched .vite/deps hashes.
    optimizeDeps: {
      include: ['react', 'react-dom', 'react-dom/client', 'lucide-react',
        'three', 'three/addons/loaders/GLTFLoader.js', 'three/addons/loaders/KTX2Loader.js',
        'three/addons/libs/meshopt_decoder.module.js', 'three/addons/utils/SkeletonUtils.js'],
    },
    resolve: {
      dedupe: ['react', 'react-dom'],
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      proxy: {
        '/s/': 'http://127.0.0.1:8080',
        '/api': 'http://127.0.0.1:8080',
        '/socket.io': { target: 'http://127.0.0.1:8080', ws: true },
      },
    },
  };
});
