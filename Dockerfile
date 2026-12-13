# One container = the whole platform (UI + API + agent runtime).
# Designed to run on the bank's own infrastructure; secrets come only from runtime env.

FROM oven/bun:1-alpine AS deps
WORKDIR /app
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile --ignore-scripts

FROM node:22-alpine AS builder
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY --from=deps /usr/local/bin/bun /usr/local/bin/bun
COPY . .
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1
# heavy-worker.mjs: the Architecture facts worker (eval suite, benchmarks) as one Node file,
# so that ~30 s of CPU runs off the main thread instead of freezing every request.
RUN npm run build && bun run build:worker

FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=8080 HOSTNAME=0.0.0.0
RUN addgroup -S app && adduser -S app -G app
COPY --from=builder --chown=app:app /app/.next/standalone ./
COPY --from=builder --chown=app:app /app/.next/static ./.next/static
COPY --from=builder --chown=app:app /app/public ./public
COPY --from=builder --chown=app:app /app/heavy-worker.mjs ./heavy-worker.mjs
# Per-bank configuration: mount a different folder here to onboard a new bank.
COPY --from=builder --chown=app:app /app/banks ./banks
COPY --from=builder --chown=app:app /app/studio-materials ./studio-materials
USER app
EXPOSE 8080
CMD ["node", "server.js"]
