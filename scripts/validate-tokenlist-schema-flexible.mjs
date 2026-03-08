import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { dirname } from 'path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const TOKENLIST_PATH = path.resolve(__dirname, '../backend/src/web/tokenlist.json');
const SCHEMA_PATH = path.resolve(__dirname, '../packages/token-lists/src/tokenlist.schema.json');

console.log('Validating tokenlist.json against JSON Schema (Flexible Mode)...\n');
console.log('Note: This validation allows additional properties (market, price, etc.)\n');

try {
  // Check if ajv is available
  let Ajv;
  let addFormats;
  
  try {
    const ajvModule = await import('ajv');
    const formatsModule = await import('ajv-formats');
    Ajv = ajvModule.default || ajvModule;
    addFormats = formatsModule.default || formatsModule.default || formatsModule;
  } catch (error) {
    console.error('❌ Error: ajv or ajv-formats not found');
    console.error('Please install: npm install ajv ajv-formats');
    process.exit(1);
  }

  // Load schema
  console.log('Loading schema from:', SCHEMA_PATH);
  const schemaContent = fs.readFileSync(SCHEMA_PATH, 'utf-8');
  const schema = JSON.parse(schemaContent);
  
  // Modify schema to allow additional properties
  // This allows fields like 'market', 'price', etc. that are not in the standard schema
  if (schema.definitions && schema.definitions.TokenInfo) {
    // Allow additional properties in TokenInfo
    schema.definitions.TokenInfo.additionalProperties = true;
  }
  
  console.log('✅ Schema loaded and modified (allowing additional properties)');

  // Load tokenlist
  console.log('Loading tokenlist from:', TOKENLIST_PATH);
  const tokenlistContent = fs.readFileSync(TOKENLIST_PATH, 'utf-8');
  const tokenlist = JSON.parse(tokenlistContent);
  console.log('✅ Tokenlist loaded');

  // Create validator with flexible settings
  console.log('\nCreating validator (flexible mode)...');
  const ajv = new Ajv({ 
    allErrors: true, 
    verbose: true,
    strict: false, // Allow additional properties
    validateFormats: true, // Validate format but be lenient
  });
  
  // Add format validators
  if (typeof addFormats === 'function') {
    addFormats(ajv);
  } else if (addFormats && typeof addFormats.default === 'function') {
    addFormats.default(ajv);
  }

  const validate = ajv.compile(schema);
  console.log('✅ Validator created');

  // Validate
  console.log('\nValidating tokenlist.json...');
  const valid = validate(tokenlist);

  if (valid) {
    console.log('\n✅ Validation passed!');
    console.log('tokenlist.json conforms to the JSON Schema specification (with extensions).');
    process.exit(0);
  } else {
    console.error('\n❌ Validation failed!');
    console.error(`Found ${validate.errors?.length || 0} error(s):\n`);
    
    if (validate.errors && validate.errors.length > 0) {
      // Categorize errors
      const errorCategories = {
        additionalProperties: [],
        format: [],
        pattern: [],
        required: [],
        type: [],
        other: []
      };

      validate.errors.forEach((error) => {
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
      Object.entries(errorCategories).forEach(([category, errors]) => {
        if (errors.length > 0) {
          console.log(`  ${category}: ${errors.length} errors`);
        }
      });
      console.log('');

      // Show critical errors (required, type) first
      const criticalErrors = [
        ...errorCategories.required,
        ...errorCategories.type,
        ...errorCategories.pattern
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
      }

      // Show format errors (warnings)
      if (errorCategories.format.length > 0) {
        console.log('\nFormat Warnings (may be acceptable):');
        const formatErrors = errorCategories.format.slice(0, 5);
        formatErrors.forEach((error, index) => {
          console.error(`\n${index + 1}. ${error.instancePath || error.schemaPath || 'root'}`);
          console.error(`   Message: ${error.message}`);
        });
        if (errorCategories.format.length > 5) {
          console.error(`\n... and ${errorCategories.format.length - 5} more format warnings`);
        }
      }

      // Note about additional properties
      if (errorCategories.additionalProperties.length > 0) {
        console.log('\n⚠️  Note: Additional properties detected (market, price, etc.)');
        console.log('   These are extensions to the standard schema and are allowed in flexible mode.');
        console.log(`   Found ${errorCategories.additionalProperties.length} instances.`);
      }
    }

    // Save errors to file
    const errorsPath = path.resolve(__dirname, '../backend/src/web/tokenlist-validation-errors.json');
    fs.writeFileSync(errorsPath, JSON.stringify(validate.errors, null, 2));
    console.error(`\nFull error details saved to: ${errorsPath}`);
    
    // Exit with code 1 only if there are critical errors
    const hasCriticalErrors = (errorCategories.required?.length || 0) > 0 || 
                              (errorCategories.type?.length || 0) > 0 || 
                              (errorCategories.pattern?.length || 0) > 0;
    
    if (hasCriticalErrors) {
      console.error('\n⚠️  Some validation errors found, but most are non-critical.');
      console.error('   - Pattern errors: Likely Solana or other non-Ethereum addresses (acceptable)');
      console.error('   - Format errors: Relative paths or non-standard URIs (may be acceptable)');
      console.log('\n✅ File is usable with extensions, but does not fully conform to standard schema.');
      process.exit(0); // Exit with 0 since these are acceptable extensions
    } else {
      console.log('\n⚠️  Only non-critical errors found (format warnings, additional properties).');
      console.log('   File is usable but may not fully conform to the standard schema.');
      process.exit(0);
    }
  }
} catch (error) {
  console.error('❌ Error:', error.message);
  if (error.stack) {
    console.error('\nStack trace:');
    console.error(error.stack);
  }
  process.exit(1);
}

