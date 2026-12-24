'use strict';

const mysql = require('mysql2/promise');
const config = require('./config');

const pool = mysql.createPool(config.db);

async function query(sql, params) {
  if (params === undefined || params === null) {
    const [rows] = await pool.query(sql);
    return rows;
  }
  const [rows] = await pool.execute(sql, params);
  return rows;
}

async function insert(sql, params) {
  const [res] = await pool.execute(sql, params);
  return res.insertId;
}

async function execute(sql, params) {
  const [res] = await pool.execute(sql, params);
  return res;
}

async function withTransaction(fn) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const result = await fn(conn);
    await conn.commit();
    return result;
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

async function init() {
  const conn = await pool.getConnection();
  try {
    await conn.ping();
  } finally {
    conn.release();
  }
}

module.exports = { pool, query, insert, execute, withTransaction, init };