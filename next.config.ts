import type { NextConfig } from 'next';
import path from 'node:path';

const nextConfig: NextConfig = {
  output: 'standalone',
  // Kunci root tracing ke folder proyek. Tanpa ini Next bisa menebak root lebih tinggi (lockfile lain,
  // folder android/), lalu server.js pindah ke .next/standalone/<subfolder>/ dan pack gagal.
  outputFileTracingRoot: path.resolve(process.cwd()),
  poweredByHeader: false,
  reactStrictMode: true,
  compress: true,
  productionBrowserSourceMaps: false,
  experimental: {
    optimizePackageImports: ['lucide-react'],
  },
};

export default nextConfig;
