import path from 'node:path';

// BASE_PATH: "/mar-aberto" no GitHub Pages (site de projeto). PREVIEW: caminhos relativos para a prévia no claude.ai.
const basePath = process.env.BASE_PATH || '';

/** @type {import('next').NextConfig} */
const nextConfig = {
  output: 'export',
  trailingSlash: true,
  images: { unoptimized: true },
  basePath,
  assetPrefix: process.env.PREVIEW ? '.' : basePath || undefined,
  webpack(config) {
    config.resolve.alias['@'] = path.resolve(process.cwd(), 'src');
    return config;
  },
};
export default nextConfig;
