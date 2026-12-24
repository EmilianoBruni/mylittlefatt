'use strict';

module.exports = {
  host: process.env.MYLF_HOST || '0.0.0.0',
  port: parseInt(process.env.MYLF_PORT || '3000', 10),
  logLevel: process.env.MYLF_LOG_LEVEL || 'info',
  db: {
    host: process.env.MYLF_DB_HOST || 'localhost',
    port: parseInt(process.env.MYLF_DB_PORT || '3306', 10),
    user: process.env.MYLF_DB_USER || 'mylittlefatt',
    password: process.env.MYLF_DB_PASS || '',
    database: process.env.MYLF_DB_NAME || 'mylittlefatt',
    connectionLimit: 10,
    charset: 'utf8mb4',
    dateStrings: true,
  },
};