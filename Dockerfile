# APP CCAF — imagem de produção (Node puro, zero dependências)
FROM node:24-alpine

ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=3000 \
    DATA_DIR=/data \
    SEED_DEMO=false

WORKDIR /app
COPY package.json ./
COPY server ./server
COPY public ./public
COPY migrations ./migrations

# /data guarda banco SQLite + uploads: monte um volume/disco permanente aqui
RUN mkdir -p /data && chown -R node:node /app /data
USER node
VOLUME ["/data"]
EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s \
  CMD wget -qO- "http://127.0.0.1:${PORT}/api/health" || exit 1

CMD ["node", "server/index.js"]
