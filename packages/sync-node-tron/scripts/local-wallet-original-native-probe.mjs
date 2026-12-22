// Read-only native API probe. Does not open authentication UI, enumerate credentials, or read wallet data.
import { createWindowsOriginalPasskeyTransport } from './local-wallet-original-native.mjs';
try {
  if(process.argv.length!==2)throw Error('No arguments supported');
  console.log(JSON.stringify(await createWindowsOriginalPasskeyTransport().probe()));
}catch{console.error('原生 WebAuthn 能力探测失败；未访问凭据或钱包');process.exitCode=1;}
