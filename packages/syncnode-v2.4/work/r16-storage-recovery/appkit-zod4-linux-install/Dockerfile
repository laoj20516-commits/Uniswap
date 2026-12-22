FROM node:22-bookworm-slim@sha256:be979e5523c76fa4d5ca4ebd3099078f220aa47ec39c48ad5b5df9314debd6eb
WORKDIR /candidate
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts --no-audit --no-fund --omit=dev
RUN node -e "const r=require('node:module').createRequire('/candidate/node_modules/@reown/appkit-wallet/package.json'); if(r('zod/package.json').version!=='4.6.7')process.exit(1); console.log('AppKit resolves Zod',r('zod/package.json').version)"
