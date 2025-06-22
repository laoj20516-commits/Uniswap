const fg = require('fast-glob');
const fs = require('fs');

(async () => {
  const files = await fg(['apps/web/src/**/*.ts', 'apps/web/src/**/*.tsx']);
  const importRegex = /import\s+.*\s+from\s+['"]([^'"]*useConnect[^'"]*)['"]/g;
  const results = {};
  for (const file of files) {
    const content = fs.readFileSync(file, 'utf8');
    let match;
    while ((match = importRegex.exec(content))) {
      if (!results[match[1]]) results[match[1]] = [];
      results[match[1]].push(file);
    }
  }
  console.log('useConnect import paths:');
  for (const [path, files] of Object.entries(results)) {
    console.log(`  ${path}:`);
    files.forEach(f => console.log(`    - ${f}`));
  }
})();