#!/usr/bin/env node
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const schemaPath = path.join(__dirname, '../dist/tokenlist.schema.json');

if (!fs.existsSync(schemaPath)) {
  console.error('❌ Missing', schemaPath);
  process.exit(1);
} else {
  console.log('✅ schema present');
}