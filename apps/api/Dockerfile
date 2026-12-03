# Kamath Food Express API. Build from the repo root:
#   docker build -f apps/api/Dockerfile -t kfe-api .
# Runs the same on Railway, Fly.io or any VPS with Docker.

FROM node:24-slim AS build
RUN npm install -g pnpm@11.7.0
WORKDIR /repo
COPY . .
RUN pnpm install --frozen-lockfile
# Builds @kfe/shared and @kfe/db (incl. prisma generate) first, then the API.
RUN pnpm turbo run build --filter=@kfe/api...
# Copies the API with only its production dependencies into /out.
RUN pnpm --filter @kfe/api deploy --prod --legacy /out

FROM node:24-slim
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build /out/package.json ./
COPY --from=build /out/node_modules ./node_modules
COPY --from=build /out/dist ./dist
USER node
EXPOSE 4000
CMD ["node", "dist/main.js"]
