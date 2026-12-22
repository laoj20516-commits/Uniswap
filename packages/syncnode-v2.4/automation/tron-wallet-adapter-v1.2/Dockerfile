FROM node:22-bookworm-slim@sha256:be979e5523c76fa4d5ca4ebd3099078f220aa47ec39c48ad5b5df9314debd6eb AS build
WORKDIR /wallet
COPY package.json package-lock.json ./
RUN npm ci --no-fund --no-audit
COPY src ./src
COPY test ./test
COPY index.html manifest.webmanifest apple-touch-icon.png build.mjs appkit-zod-compat.mjs ./
RUN npm test && npm run build

FROM node:22-bookworm-slim@sha256:be979e5523c76fa4d5ca4ebd3099078f220aa47ec39c48ad5b5df9314debd6eb
WORKDIR /wallet
COPY --from=build /wallet/dist ./dist
COPY serve.mjs ./
USER node
ENV SYNCNODE_TRON_BIND=0.0.0.0
EXPOSE 8838
CMD ["node", "serve.mjs"]

