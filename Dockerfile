# The whole of Qbit in one image, for hosts that run a single service (see render.yaml).
# docker-compose.yml does not use this file.
FROM node:26.15.1-alpine AS client
WORKDIR /app
ENV NG_CLI_ANALYTICS=false
COPY client/package.json client/package-lock.json client/.npmrc ./
RUN npm ci
COPY client ./
RUN npm run build -- --configuration production

FROM node:26.15.1-alpine AS server
WORKDIR /app
COPY server/package.json server/package-lock.json server/.npmrc ./
RUN npm ci
COPY server/tsconfig.json server/tsconfig.build.json ./
COPY server/src ./src
RUN npm run build && npm prune --omit=dev

FROM node:26.15.1-alpine
WORKDIR /app
ENV NODE_ENV=production RUN_WORKERS=true CLIENT_DIR=/app/client
COPY --from=server /app/node_modules ./node_modules
COPY --from=server /app/dist ./dist
COPY --from=client /app/dist/client/browser ./client
COPY server/package.json ./
USER node
EXPOSE 10000
CMD ["node", "dist/index.js"]
