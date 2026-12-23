FROM node:24-slim
WORKDIR /app
COPY package*.json ./
RUN npm install
COPY . .
RUN npm run build && npm prune --omit=dev
ENV DB_PATH=/data/krikbuzz.db
RUN mkdir /data
CMD ["node","server.js"]
