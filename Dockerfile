ARG NODE_IMAGE=node:20-alpine
FROM ${NODE_IMAGE}

WORKDIR /app

COPY package*.json ./
RUN npm ci --omit=dev

COPY server.js ./server.js
COPY public ./public

RUN mkdir -p "музыка" "медиа"

EXPOSE 3000

CMD ["node", "server.js"]
