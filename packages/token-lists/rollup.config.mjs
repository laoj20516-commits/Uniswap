import resolve from '@rollup/plugin-node-resolve';
import commonjs from '@rollup/plugin-commonjs';
import json from '@rollup/plugin-json';
import terser from '@rollup/plugin-terser';
import typescript from '@rollup/plugin-typescript';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/** 每次构建（含 watch）后把 schema 复制到 dist，并写入 .d.ts，避免 dist/index.d.ts 引用缺失 */
function copySchemaPlugin() {
  return {
    name: 'copy-schema',
    writeBundle() {
      const distDir = path.join(__dirname, 'dist');
      if (!fs.existsSync(distDir)) fs.mkdirSync(distDir, { recursive: true });
      const srcPath = path.join(__dirname, 'src/tokenlist.schema.json');
      const destPath = path.join(distDir, 'tokenlist.schema.json');
      fs.copyFileSync(srcPath, destPath);
      const dtsPath = path.join(distDir, 'tokenlist.schema.json.d.ts');
      fs.writeFileSync(
        dtsPath,
        'declare const schema: Record<string, unknown>;\nexport default schema;\n',
        'utf8'
      );
    },
  };
}

/** @type {import('rollup').RollupOptions} */
export default {
  input: 'src/index.ts',
  output: [
    {
      file: 'dist/index.js',
      format: 'cjs',
      sourcemap: true,
    },
    {
      file: 'dist/index.mjs',
      format: 'es',
      sourcemap: true,
    },
  ],
  plugins: [
    resolve(),
    commonjs(),
    json(),
    typescript({
      tsconfig: './tsconfig.build.json',
      declaration: true,
      declarationDir: './dist',
    }),
    copySchemaPlugin(),
    terser({
      ecma: 2020,
      compress: true,
      output: { comments: false },
    }),
  ],
  external: ['ajv', 'ajv-formats'],
};
