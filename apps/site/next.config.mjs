import { createMDX } from 'fumadocs-mdx/next';

const withMDX = createMDX();

/** @type {import('next').NextConfig} */
const config = {
  // Nginx automatically serves index.html for /. Mirror that in next dev.
  ...(process.env.NODE_ENV === 'development'
    ? { rewrites: async () => [{ source: '/', destination: '/index.html' }] }
    : { output: 'export' }),
  reactStrictMode: true,
};

export default withMDX(config);
