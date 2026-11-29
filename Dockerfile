FROM node:24-alpine

WORKDIR /app
ENV NODE_ENV=production

# Dependencias primero para aprovechar la caché de capas
COPY package*.json ./
RUN npm ci --omit=dev && npm cache clean --force

COPY . .

USER node
EXPOSE 4000

CMD ["node", "index.js"]
