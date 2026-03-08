import { Config } from '../src/utils/config.js';

console.log('🔍 Validating configuration...\n');

try {
  // 验证配置
  Config.validate();

  console.log('\n✅ Configuration validation passed!');
  console.log('\n📋 Configuration Summary:');
  console.log(`   Environment: ${Config.nodeEnv}`);
  console.log(`   Server Port: ${Config.port}`);
  console.log(`   Domain: ${Config.domain}`);
  console.log(`   API Key Status: ${Config.apiKey ? '✅ Available' : '❌ Not configured'}`);
  console.log(`   Cache: ${Config.cacheEnabled ? '✅ Enabled' : '❌ Disabled'}`);
  console.log(`   GraphQL Endpoint: ${Config.graphqlEndpoint}`);

  // 功能开关状态
  const features = Config.features;
  console.log('\n🔧 Feature Flags:');
  console.log(`   Mock Trading: ${features.mockTrading ? '✅ Enabled' : '❌ Disabled'}`);
  console.log(`   Compression: ${features.enableCompression ? '✅ Enabled' : '❌ Disabled'}`);
  console.log(`   Rate Limiting: ${features.enableRateLimit ? '✅ Enabled' : '❌ Disabled'}`);

  console.log('\n🎉 System is ready to start!');

} catch (error) {
  console.error('\n❌ Configuration validation failed:', error.message);
  console.log('\n💡 Please check your environment variables and try again.');
  process.exit(1);
}
 