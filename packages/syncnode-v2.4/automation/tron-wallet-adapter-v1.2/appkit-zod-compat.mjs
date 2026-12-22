import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {dirname} from 'node:path';

export const schemaFile = /(?:^|[\\/])@reown[\\/]appkit-wallet[\\/]dist[\\/]esm[\\/]src[\\/]W3mFrameSchema\.js$/;

export function adaptSchema(source) {
  const digest = createHash('sha256').update(source).digest('hex');
  if (digest !== '11e8d0910a5079c954bc94241a6f2a87e6198d7f21d44f05dd235fc8733e8b1c') {
    throw new Error('AppKit Wallet schema changed. Review the Zod compatibility patch.');
  }
  return source.replace(/(method: z\.literal\('wallet_(?:revokePermissions|getAssets)'\),\n    params: z\.any\(\))/g, '$1.optional()');
}

export const appKitZodCompatibility = {
  name: 'appkit-zod-compatibility',
  setup(build) {
    let adapted = false;
    build.onLoad({filter: /W3mFrameSchema\.js$/}, async ({path}) => {
      if (!schemaFile.test(path)) return;
      const require = createRequire(path);
      if (require('zod/package.json').version !== '4.6.7') {
        throw new Error('AppKit Wallet requires the validated Zod 4.6.7 installation.');
      }
      const contents = adaptSchema(await readFile(path, 'utf8'));
      adapted = true;
      return {contents, loader: 'js', resolveDir: dirname(path)};
    });
    build.onEnd(result => {
      if (!adapted && result.errors.length === 0) {
        return {errors: [{text: 'Expected AppKit Wallet schema was absent from the bundle.'}]};
      }
    });
  },
};
