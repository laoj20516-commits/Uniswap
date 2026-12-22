const hre = require('hardhat');
async function main() {
  const art = await hre.artifacts.readArtifact('NFTDescriptor');
  console.log('deployed', (art.deployedBytecode.length-2)/2);
}
main();
