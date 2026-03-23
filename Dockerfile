FROM node:18-alpine AS builder

WORKDIR /app/frontend

COPY frontend/package.json package.json
RUN npm install

COPY frontend/ .
RUN npm run build


FROM node:18-alpine AS runner

WORKDIR /app/backend

COPY backend/package.json package.json
RUN npm install --omit=dev

COPY backend/ .

WORKDIR /app

COPY --from=builder /app/frontend/build ./frontend/build

ENV NODE_ENV=production
ENV PORT=10000

EXPOSE 10000

CMD ["node", "backend/server.js"]
