import { defineConfig } from 'tsup';
import { builtinModules } from 'module';

export default defineConfig({
  entry: ['src/index.ts'],
  outDir: 'dist',
  format: ['esm', 'cjs'],
  target: 'es2020',
  splitting: false,
  sourcemap: true,
  clean: true,
  dts: false,
  minify: false,
  shims: false,
  external: [
    ...builtinModules,
    'pg', 'express', 'typeorm', 'reflect-metadata', 'apollo-server-express', 'graphql', 'ioredis', 'bcryptjs', 'axios', 'cors', 'helmet', 'morgan', 'winston', 'cookie-parser', 'compression', 'csurf', 'express-session', 'connect-redis', 'prom-client', 'ethers', 'joi', 'canvas', 'puppeteer', 'http-proxy-middleware', 'dotenv', 'ipfs-http-client'
  ],
  esbuildOptions(options) {
    options.platform = 'node';
  },
}); 