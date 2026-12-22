FROM node:22-bookworm-slim@sha256:be979e5523c76fa4d5ca4ebd3099078f220aa47ec39c48ad5b5df9314debd6eb
WORKDIR /app
COPY --chown=node:node *.mjs index.html style.css package.json ./
USER node
ENV LAB_CONTAINER=1
EXPOSE 8799
HEALTHCHECK --interval=5s --timeout=5s CMD ["node", "-e", "fetch('http://127.0.0.1:8799/health').then(r=>{if(!r.ok)process.exit(1)}).catch(()=>process.exit(1))"]
CMD ["node","--permission","--allow-fs-read=/app","start.mjs"]

