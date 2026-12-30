FROM node:22-alpine
WORKDIR /app
COPY package.json ./
RUN npm install --omit=dev && npm cache clean --force
COPY server ./server
COPY shared ./shared
COPY public ./public
COPY legacy-rpgmaker ./legacy-rpgmaker
ENV PORT=8080 DB=/data/world.db NODE_ENV=production
VOLUME /data
EXPOSE 8080
CMD ["node", "--disable-warning=ExperimentalWarning", "server/index.js"]
