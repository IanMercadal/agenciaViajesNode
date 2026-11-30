FROM node:24-alpine

WORKDIR /app
ENV NODE_ENV=production

# Dependencias primero para aprovechar la caché de capas
COPY package*.json ./
RUN npm ci --omit=dev && npm cache clean --force

COPY . .

# Carpeta de las imágenes subidas desde el panel (volumen "subidas" en compose.yaml):
# propiedad de node, que es el usuario con el que corre la aplicación
RUN mkdir -p public/img/subidas && chown node:node public/img/subidas

USER node
EXPOSE 4000

CMD ["node", "index.js"]
