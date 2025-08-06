# -------- Stage 1: Install prod dependencies ----------
FROM node:20-alpine AS deps
WORKDIR /app

# Copia apenas package*.json para aproveitar cache de camadas
COPY package*.json ./
RUN npm ci --omit=dev

# -------- Stage 2: Runner ----------
FROM node:20-alpine AS runner
WORKDIR /app

# Evita generar arquivos temporários plantados em contêiner
ENV NODE_ENV=production
ENV PORT=5000

# Copia node_modules vindos da fase anterior
COPY --from=deps /app/node_modules ./node_modules

# Copia o restante do código fonte
COPY . .

EXPOSE 5000
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
    CMD wget --quiet --spider http://localhost:5000/health || exit 1

CMD [ "node", "server.js" ]