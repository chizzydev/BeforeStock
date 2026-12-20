FROM node:24-alpine
WORKDIR /app
COPY index.html styles.css planner.js signer.js THIRD-PARTY-NOTICES.txt server.mjs ./
ENV NODE_OPTIONS="--max-old-space-size=96"
CMD ["node", "server.mjs"]
