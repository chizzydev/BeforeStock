FROM node:24-alpine
WORKDIR /app
COPY index.html styles.css planner.js THIRD-PARTY-NOTICES.txt server.mjs ./
USER node
CMD ["node", "server.mjs"]
