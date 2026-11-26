FROM node:22-alpine

WORKDIR /app

COPY package.json package-lock.json ./
COPY common-library/package.json common-library/package.json
COPY cache-node/package.json cache-node/package.json
COPY gateway-service/package.json gateway-service/package.json

RUN npm ci --omit=dev --workspace gateway-service

COPY common-library/src common-library/src
COPY gateway-service/src gateway-service/src

ENV NODE_ENV=production
ENV PORT=8001

EXPOSE 8001

CMD ["node", "gateway-service/src/server.js"]
