'use strict';

module.exports = async function routes(app) {
  app.register(require('./anagrafiche'), { prefix: '/anagrafiche' });
  app.register(require('./documenti'), { prefix: '/documenti' });
  app.register(require('./scadenzario'), { prefix: '/scadenze' });
  app.register(require('./config'), { prefix: '/config' });
  app.register(require('./articoli'), { prefix: '/articoli' });
  app.register(require('./listini'), { prefix: '/listini' });
  app.register(require('./dashboard'), { prefix: '/dashboard' });

  app.get('/health', async () => ({ ok: true }));
};