/** @type {import('next').NextConfig} */
const nextConfig = {
  // sql.js 是 CJS 原生模块，让 Next 在服务端直接 require 而非打包进 chunk
  // 避免 "Cannot set properties of undefined (setting 'exports')" 的 CJS/ESM 冲突
  // Next 14 用 experimental.serverComponentsExternalPackages（Next 15 才是 serverExternalPackages）
  experimental: {
    serverComponentsExternalPackages: ['sql.js'],
  },
};

export default nextConfig;
