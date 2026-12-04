FROM node:20-alpine
WORKDIR /app
COPY package.json ./
COPY server.js store.js crypto.js ./
RUN mkdir -p /app/data
ENV PORT=4100
ENV LICENSE_DATA_DIR=/app/data
EXPOSE 4100
CMD ["node", "server.js"]
