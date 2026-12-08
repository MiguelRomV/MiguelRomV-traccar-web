FROM node:22-alpine

WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY server.js api.js bff.js mirror.js whatsapp.js command-service.js accounts.js migrate.js migrate-cli.js notify.js billing-reminders.js billing-delivery.js mobile-app.js emergency-calls.js app-version.json ./
COPY tenant.js tenant-routes.js tenant-native.js tenant-whatsapp.js manager-scope.js manager-device-editor.js service-policy.js service-billing.js service-job.js manager-geofences.js ./
COPY device-management.js device-editor.js ./
COPY help-content.js ./
COPY map-tenancy.js device-scope.js ./
COPY geofence-notify.js notification-preferences.js ./
COPY georoute-search.js georoute-geofences.js georoute-copy.js ./
COPY georoutes.js georoute-geometry.js georoute-state.js georoute-job.js ./
COPY super-management.js master-admin.js ./
COPY audit-actions.js audit-writer.js audit-routes.js audit-verify.js audit-message.js audit-http.js ./
COPY audit-backfill.js ./
COPY migrations ./migrations

EXPOSE 8090
CMD ["node", "server.js"]
