import { defineConfig } from 'astro/config';

export default defineConfig({
  site: 'https://afshinhaghighat.github.io',
  base: '/seo-migration-lab',
  outDir: './dist',
  trailingSlash: 'ignore',
  vite: {
    server: { fs: { allow: ['..'] } },
  },
});
