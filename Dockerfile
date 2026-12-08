FROM node:22-slim
WORKDIR /app
COPY package.json ./
COPY . .
ENV PORT=3000 IA_DB=/data/ia.sqlite
EXPOSE 3000
CMD ["node", "server.js"]
