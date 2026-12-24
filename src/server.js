'use strict';

const path = require('node:path');
const Fastify = require('fastify');
const staticPlugin = require('@fastify/static');

const config = require('./config');
const db = require('./db');
const routes = require('./routes');

async function main() {
  const app = Fastify({ logger: { level: config.logLevel } });

  await app.register(require('@fastify/cors'));
  await app.register(staticPlugin, { root: path.join(__dirname, '..', 'public') });

  await db.init();

  await app.register(routes, { prefix: '/api' });

  // fallback SPA: ogni route non-API serve index.html
  app.setNotFoundHandler((req, reply) => {
    if (req.url.startsWith('/api/')) {
      return reply.code(404).send({ error: 'Endpoint non trovato' });
    }
    return reply.type('text/html').sendFile('index.html');
  });

  try {
    await app.listen({ port: config.port, host: config.host });
    app.log.info(`MyLittleFatt in ascolto su http://${config.host}:${config.port}`);
  } catch (err) {
    app.log.error(err);
    process.exit(1);
  }
}

main();