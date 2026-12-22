import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const file = path.join(__dirname, 'src/contracts/common.ts');
let content = fs.readFileSync(file, 'utf8');
if (!content.includes('PromiseOrValue')) {
  content += '\nexport type PromiseOrValue<T> = T | PromiseLike<T>;\n';
  fs.writeFileSync(file, content, 'utf8');
} 