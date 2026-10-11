FROM node:20-alpine

WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY server.js api.js bff.js mirror.js whatsapp.js command-service.js accounts.js migrate.js migrate-cli.js notify.js billing-reminders.js billing-delivery.js ./
COPY migrations ./migrations

EXPOSE 8090
CMD ["node", "server.js"]
