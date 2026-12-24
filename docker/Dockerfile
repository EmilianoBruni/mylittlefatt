# MyLittleFatt — Fastify + MariaDB (DB esterno)
# Immagine base: ebruni/pnpm
FROM ebruni/pnpm

# Metadata
LABEL org.opencontainers.image.title="MyLittleFatt" \
      org.opencontainers.image.description="Gestionale fatture italiano — Fastify + MariaDB, UI SPA vanilla JS" \
      org.opencontainers.image.authors="Emiliano Bruni" \
      org.opencontainers.image.source="https://github.com/EmilianoBruni/mylittlefatt" \
      org.opencontainers.image.licenses="MIT" \
      org.opencontainers.image.vendor="Emiliano Bruni"

WORKDIR /app

# Dipendenze: sfruttiamo la cache layer copiando solo i manifest.
COPY package.json pnpm-lock.yaml* package-lock.json* ./
RUN if [ -f pnpm-lock.yaml ]; then pnpm install --frozen-lockfile; \
    else pnpm install; fi

# Codice sorgente (solo ciò che serve a runtime)
COPY src ./src
COPY public ./public

# Variabili d'ambiente di default (sovrascrivibili in compose / -e)
ENV MYLF_HOST=0.0.0.0 \
    MYLF_PORT=3000

EXPOSE 3000

# healthcheck semplice sull'API (niente curl nell'immagine: lo fa node)
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+process.env.MYLF_PORT+'/api/documenti/anni').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

USER node

CMD ["pnpm", "start"]