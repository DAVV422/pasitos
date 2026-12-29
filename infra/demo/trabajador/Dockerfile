# El build del trabajador (dist/apps/trabajador, con su package.json y su lockfile podados).
FROM node:24-slim
WORKDIR /app
COPY app/ ./
# El lockfile podado de Nx sale incompleto: se instala con npm desde el package.json (versiones fijas).
# npm no lee los pnpm.overrides del repositorio: aquí se repiten los de las librerías que usa el trabajador
# (avisos de seguridad de axios, parse5 y domutils). Si cambian en el package.json raíz, cambian aquí.
RUN rm -f pnpm-lock.yaml pnpm-workspace.yaml \
  && npm pkg set --json overrides='{"axios":"^1.21.0","domutils":"^4.1.0","parse5":"^8.1.1"}' \
  && npm install --omit=dev --no-audit --no-fund
USER node
CMD ["node", "main.js"]
