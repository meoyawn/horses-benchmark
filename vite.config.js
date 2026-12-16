import { resolve } from 'node:path';
import { defineConfig } from 'vite';

export default defineConfig({
  appType: 'mpa',
  base: './',
  experimental: {
    renderBuiltUrl(filename, { hostType, type }) {
      if (hostType === 'html' && type === 'asset' && filename.startsWith('assets/social-')) {
        return `https://horses.adelnz.com/${filename}`;
      }
    },
  },
  build: {
    rolldownOptions: {
      input: {
        catalog: resolve(import.meta.dirname, 'index.html'),
        '52fablemax': resolve(import.meta.dirname, '52fablemax/index.html'),
        '55opusmax': resolve(import.meta.dirname, '55opusmax/index.html'),
        '55opusmedium': resolve(import.meta.dirname, '55opusmedium/index.html'),
        '61solmax': resolve(import.meta.dirname, '61solmax/index.html'),
        '62solmax': resolve(import.meta.dirname, '62solmax/index.html'),
        '62astramax': resolve(import.meta.dirname, '62astramax/index.html'),
        '4neonxhigh': resolve(import.meta.dirname, '4neonxhigh/index.html'),
        '4carbonhigh': resolve(import.meta.dirname, '4carbonhigh/index.html'),
        '52mythosmax': resolve(import.meta.dirname, '52mythosmax/index.html'),
        '63astramax': resolve(import.meta.dirname, '63astramax/index.html'),
        'deepseekv41flash1214max': resolve(import.meta.dirname, 'deepseekv41flash1214max/index.html'),
      },
    },
  },
});
