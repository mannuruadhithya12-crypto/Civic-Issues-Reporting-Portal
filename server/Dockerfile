# Reproducible Express API Production Container (M12.7)
FROM node:24-alpine

ENV NODE_ENV=production \
    PORT=5000

WORKDIR /app

RUN mkdir -p /app/uploads /app/data/backups && chown -R node:node /app

COPY server/package*.json ./
RUN npm ci --omit=dev && npm cache clean --force

COPY server/ .
# Never bake secrets, raw test suites, or temp databases into image
RUN rm -rf .env data/temp_mongo_db test-*.js && chown -R node:node /app

USER node
EXPOSE 5000

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:5000/api/health/live').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "index.js"]
