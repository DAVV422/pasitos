# El build del API (dist/apps/api, con su package.json y su lockfile podados) + las migraciones.
FROM node:24-slim
# La imagen slim no trae fuentes: sin ellas, sharp dibuja el texto de los SVG (el QR de registro en
# PNG) como cuadraditos. DejaVu cubre los acentos y la ñ.
RUN apt-get update \
  && apt-get install -y --no-install-recommends fontconfig fonts-dejavu-core \
  && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY app/ ./
# El lockfile podado de Nx sale incompleto: se instala con npm desde el package.json (versiones fijas).
RUN rm -f pnpm-lock.yaml pnpm-workspace.yaml && npm install --omit=dev --no-audit --no-fund
USER node
CMD ["node", "main.js"]
