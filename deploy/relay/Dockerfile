FROM node:22-alpine
WORKDIR /app
COPY package.json ./
RUN npm install --omit=dev --no-audit --no-fund
COPY relay.mjs ./
USER node
EXPOSE 8080
CMD ["node", "relay.mjs"]
