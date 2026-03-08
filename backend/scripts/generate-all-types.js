/**
 * Auto-generate All Type Definitions
 *
 * This script automatically generates all type definition files in server/src/types/
 * by calling individual type generation scripts.
 *
 * Usage:
 *   yarn generate:all-types
 *
 * This will:
 *   1. Generate connectrpc.ts from ConnectRPC service definitions
 *   2. Generate tradingApi.ts from Trading API schema
 *   3. Validate all generated files
 */

import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const TYPES_DIR = path.join(__dirname, '../src/types');
const SCRIPTS_DIR = path.join(__dirname);

// Scripts to run in order
const SCRIPTS = [
  {
    name: 'GraphQL Types',
    script: 'sync-graphql-types.js',
    outputFile: 'graphql.ts',
    description: 'Generates GraphQL type definitions from types-and-hooks.ts',
  },
  {
    name: 'ConnectRPC Types',
    script: 'sync-connectrpc-types.js',
    outputFile: 'connectrpc.ts',
    description: 'Generates ConnectRPC type definitions from @uniswap/client-* packages',
  },
  {
    name: 'Trading API Types',
    script: 'sync-trading-api-types.js',
    outputFile: 'tradingApi.ts',
    description: 'Generates Trading API type definitions from generated models',
  },
];

/**
 * Run a script and return a promise
 */
function runScript(scriptPath) {
  return new Promise((resolve, reject) => {
    console.log(`\n🔄 Running: ${path.basename(scriptPath)}`);
    const child = spawn('node', [scriptPath], {
      cwd: SCRIPTS_DIR,
      stdio: 'inherit',
      shell: true,
    });

    child.on('close', (code) => {
      if (code === 0) {
        resolve();
      } else {
        reject(new Error(`Script exited with code ${code}`));
      }
    });

    child.on('error', (error) => {
      reject(error);
    });
  });
}

/**
 * Check if a file exists and is not empty
 */
function validateFile(filePath, fileName) {
  if (!fs.existsSync(filePath)) {
    console.error(`❌ ${fileName} not found: ${filePath}`);
    return false;
  }

  const content = fs.readFileSync(filePath, 'utf-8');
  if (content.trim().length === 0) {
    console.error(`❌ ${fileName} is empty`);
    return false;
  }

  // Check if file has valid TypeScript exports
  if (!content.includes('export')) {
    console.warn(`⚠️  ${fileName} has no exports`);
  }

  return true;
}

/**
 * Generate all type files
 */
async function generateAllTypes() {
  console.log('🚀 Starting type generation for server/src/types/\n');
  console.log('='.repeat(60));

  const results = {
    success: [],
    failed: [],
  };

  // Run each script
  for (const scriptInfo of SCRIPTS) {
    try {
      console.log(`\n📋 ${scriptInfo.name}`);
      console.log(`   ${scriptInfo.description}`);
      console.log(`   Script: ${scriptInfo.script}`);
      console.log(`   Output: ${scriptInfo.outputFile}`);

      const scriptPath = path.join(SCRIPTS_DIR, scriptInfo.script);
      if (!fs.existsSync(scriptPath)) {
        throw new Error(`Script not found: ${scriptPath}`);
      }

      await runScript(scriptPath);

      // Validate output file
      const outputPath = path.join(TYPES_DIR, scriptInfo.outputFile);
      if (validateFile(outputPath, scriptInfo.outputFile)) {
        console.log(`✅ ${scriptInfo.name} generated successfully`);
        results.success.push(scriptInfo);
      } else {
        throw new Error(`Validation failed for ${scriptInfo.outputFile}`);
      }
    } catch (error) {
      console.error(`\n❌ Failed to generate ${scriptInfo.name}:`, error.message);
      results.failed.push({ ...scriptInfo, error: error.message });
    }
  }

  // Summary
  console.log('\n' + '='.repeat(60));
  console.log('\n📊 Generation Summary:\n');

  if (results.success.length > 0) {
    console.log('✅ Successfully generated:');
    results.success.forEach((scriptInfo) => {
      console.log(`   - ${scriptInfo.name} → ${scriptInfo.outputFile}`);
    });
  }

  if (results.failed.length > 0) {
    console.log('\n❌ Failed to generate:');
    results.failed.forEach((scriptInfo) => {
      console.log(`   - ${scriptInfo.name} → ${scriptInfo.error}`);
    });
  }

  // Check for other type files in the directory
  console.log('\n📁 Other type files in server/src/types/:');
  const allFiles = fs.readdirSync(TYPES_DIR);
  const typeFiles = allFiles.filter(
    (file) => file.endsWith('.ts') || file.endsWith('.d.ts')
  );
  typeFiles.forEach((file) => {
    const isGenerated = SCRIPTS.some((s) => s.outputFile === file);
    const status = isGenerated ? '✅ (generated)' : '📝 (manual)';
    console.log(`   ${status} ${file}`);
  });

  // Final status
  if (results.failed.length === 0) {
    console.log('\n✨ All type files generated successfully!\n');
    return 0;
  } else {
    console.log('\n⚠️  Some type files failed to generate. Please check the errors above.\n');
    return 1;
  }
}

// Run the generator
try {
  // Ensure types directory exists
  if (!fs.existsSync(TYPES_DIR)) {
    fs.mkdirSync(TYPES_DIR, { recursive: true });
  }

  const exitCode = await generateAllTypes();
  process.exit(exitCode);
} catch (error) {
  console.error('❌ Error generating types:', error);
  process.exit(1);
}

