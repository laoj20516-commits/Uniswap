import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { dirname } from 'path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const TOKENLIST_PATH = path.resolve(__dirname, '../backend/src/web/tokenlist.json');
const SCHEMA_PATH = path.resolve(__dirname, '../apps/web/public/tokenlist.schema.json');
const ERRORS_OUTPUT_PATH = path.resolve(__dirname, '../scripts/tokenlist-schema-validation-errors.json');

console.log('Validating tokenlist.json against JSON Schema...\n');

async function validateTokenList() {
  try {
    // Load dependencies
    console.log('Loading dependencies...');
    let Ajv;
    let addFormats;

    try {
      const ajvModule = await import('ajv');
      const formatsModule = await import('ajv-formats');
      Ajv = ajvModule.default || ajvModule;
      addFormats = formatsModule.default || formatsModule;
      console.log('✅ ajv and ajv-formats loaded');
    } catch (error) {
      console.error('❌ Error: ajv or ajv-formats not found');
      console.error('Please install: npm install ajv ajv-formats');
      console.error('Or use: yarn add ajv ajv-formats');
      process.exit(1);
    }

    // Load schema
    console.log('Loading schema from:', SCHEMA_PATH);
    if (!fs.existsSync(SCHEMA_PATH)) {
      throw new Error(`Schema file not found: ${SCHEMA_PATH}`);
    }
    const schemaContent = fs.readFileSync(SCHEMA_PATH, 'utf-8');
    const schema = JSON.parse(schemaContent);
    console.log('✅ Schema loaded');

    // Load tokenlist
    console.log('Loading tokenlist from:', TOKENLIST_PATH);
    if (!fs.existsSync(TOKENLIST_PATH)) {
      throw new Error(`Tokenlist file not found: ${TOKENLIST_PATH}`);
    }
    const tokenlistContent = fs.readFileSync(TOKENLIST_PATH, 'utf-8');
    const tokenlist = JSON.parse(tokenlistContent);
    console.log('✅ Tokenlist loaded');
    console.log(`   - Total tokens: ${tokenlist.tokens?.length || 0}`);

    // Create validator
    console.log('\nCreating validator...');
    const ajv = new Ajv({
      allErrors: true,
      verbose: true,
      strict: false, // Allow additional properties that might be in the tokenlist
    });

    // Add format validators (for uri, uri-reference, etc.)
    if (typeof addFormats === 'function') {
      addFormats(ajv);
      console.log('✅ Format validators added');
    }

    const validate = ajv.compile(schema);
    console.log('✅ Validator created');

    // Validate
    console.log('\nValidating tokenlist.json...');
    const isValid = validate(tokenlist);

    if (isValid) {
      console.log('\n✅ Validation passed!');
      console.log('tokenlist.json is valid according to the JSON Schema specification.');
      return { success: true, errors: [] };
    } else {
      const errors = validate.errors || [];
      console.error('\n❌ Validation failed!');
      console.error(`Found ${errors.length} error(s)\n`);

      // Categorize errors
      const errorCategories = {
        additionalProperties: [],
        format: [],
        pattern: [],
        required: [],
        type: [],
        other: []
      };

      errors.forEach((error) => {
        const message = error.message || '';
        if (message.includes('additional properties')) {
          errorCategories.additionalProperties.push(error);
        } else if (message.includes('format')) {
          errorCategories.format.push(error);
        } else if (message.includes('pattern')) {
          errorCategories.pattern.push(error);
        } else if (message.includes('required')) {
          errorCategories.required.push(error);
        } else if (message.includes('type')) {
          errorCategories.type.push(error);
        } else {
          errorCategories.other.push(error);
        }
      });

      // Display error summary
      console.log('Error Summary:');
      Object.entries(errorCategories).forEach(([category, categoryErrors]) => {
        if (categoryErrors.length > 0) {
          console.log(`  ${category}: ${categoryErrors.length} errors`);
        }
      });
      console.log('');

      // Show critical errors first
      const criticalErrors = [
        ...errorCategories.required,
        ...errorCategories.type,
      ];

      if (criticalErrors.length > 0) {
        console.log('Critical Errors (must fix):');
        criticalErrors.slice(0, 10).forEach((error, index) => {
          console.error(`\n${index + 1}. ${error.instancePath || error.schemaPath || 'root'}`);
          console.error(`   Message: ${error.message}`);
          if (error.params) {
            console.error(`   Params: ${JSON.stringify(error.params)}`);
          }
        });
        if (criticalErrors.length > 10) {
          console.error(`\n... and ${criticalErrors.length - 10} more critical errors`);
        }
        console.log('');
      }

      // Show pattern errors (address format issues)
      if (errorCategories.pattern.length > 0) {
        console.log('Pattern Errors (address format):');
        console.log(`  Found ${errorCategories.pattern.length} tokens with non-standard address formats`);
        console.log('  (These may be Solana addresses or other non-Ethereum formats)');
        const samplePatternErrors = errorCategories.pattern.slice(0, 5);
        samplePatternErrors.forEach((error, index) => {
          console.error(`\n  ${index + 1}. ${error.instancePath || 'unknown'}`);
          console.error(`     Message: ${error.message}`);
        });
        if (errorCategories.pattern.length > 5) {
          console.error(`\n  ... and ${errorCategories.pattern.length - 5} more pattern errors`);
        }
        console.log('');
      }

      // Show format errors (URI format issues)
      if (errorCategories.format.length > 0) {
        console.log('Format Errors (URI format):');
        console.log(`  Found ${errorCategories.format.length} tokens with non-standard URI formats`);
        console.log('  (These may be relative paths or IPFS URIs)');
        const sampleFormatErrors = errorCategories.format.slice(0, 5);
        sampleFormatErrors.forEach((error, index) => {
          console.error(`\n  ${index + 1}. ${error.instancePath || 'unknown'}`);
          console.error(`     Message: ${error.message}`);
        });
        if (errorCategories.format.length > 5) {
          console.error(`\n  ... and ${errorCategories.format.length - 5} more format errors`);
        }
        console.log('');
      }

      // Show additional properties (extensions)
      if (errorCategories.additionalProperties.length > 0) {
        console.log('Additional Properties (extensions):');
        console.log(`  Found ${errorCategories.additionalProperties.length} instances of extended fields`);
        console.log('  (These are project-specific extensions like market, price, etc.)');
        const uniqueProps = new Set();
        errorCategories.additionalProperties.forEach((error) => {
          if (error.params?.additionalProperty) {
            uniqueProps.add(error.params.additionalProperty);
          }
        });
        if (uniqueProps.size > 0) {
          console.log(`  Extended fields: ${Array.from(uniqueProps).join(', ')}`);
        }
        console.log('');
      }

      // Save errors to file
      const errorReport = {
        summary: {
          totalErrors: errors.length,
          categories: Object.fromEntries(
            Object.entries(errorCategories).map(([key, value]) => [key, value.length])
          ),
        },
        errors: errors,
        timestamp: new Date().toISOString(),
      };

      fs.writeFileSync(ERRORS_OUTPUT_PATH, JSON.stringify(errorReport, null, 2));
      console.log(`Full error details saved to: ${ERRORS_OUTPUT_PATH}`);

      // Determine exit code based on error severity
      const hasCriticalErrors = criticalErrors.length > 0;

      if (hasCriticalErrors) {
        console.error('\n❌ Critical errors found. Please fix them.');
        return { success: false, errors, hasCriticalErrors: true };
      } else {
        console.log('\n⚠️  Only non-critical errors found (extensions, format warnings).');
        console.log('   File is usable but may not fully conform to the standard schema.');
        return { success: false, errors, hasCriticalErrors: false };
      }
    }
  } catch (error) {
    console.error('❌ Error:', error.message);
    if (error.stack) {
      console.error('\nStack trace:');
      console.error(error.stack);
    }
    throw error;
  }
}

// Run validation
validateTokenList()
  .then((result) => {
    if (result.success) {
      process.exit(0);
    } else {
      // Exit with code 1 only if there are critical errors
      process.exit(result.hasCriticalErrors ? 1 : 0);
    }
  })
  .catch((error) => {
    console.error('❌ Fatal error:', error.message);
    process.exit(1);
  });
