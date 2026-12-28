'use strict';
const mysql = require('mysql2/promise');
const config = require('./config');
const { dbUp } = require('./metrics');

let pool;

function getPool() {
  if (!pool) {
    pool = mysql.createPool({
      ...config.db,
      waitForConnections: true,
      connectionLimit: 10,
      dateStrings: true, // keep DATETIME as clinic-local strings
      multipleStatements: false,
    });
  }
  return pool;
}

async function query(sql, params) {
  const [rows] = await getPool().execute(sql, params);
  return rows;
}

async function waitForDb({ retries = 30, delayMs = 2000, log = console } = {}) {
  for (let i = 1; i <= retries; i += 1) {
    try {
      await query('SELECT 1');
      dbUp.set(1);
      return;
    } catch (err) {
      dbUp.set(0);
      log.warn(`database not ready (attempt ${i}/${retries}): ${err.code || err.message}`);
      await new Promise((r) => setTimeout(r, delayMs));
    }
  }
  throw new Error('database unavailable');
}

async function ping() {
  try {
    await query('SELECT 1');
    dbUp.set(1);
    return true;
  } catch {
    dbUp.set(0);
    return false;
  }
}

async function close() {
  if (pool) await pool.end();
  pool = undefined;
}

module.exports = { getPool, query, waitForDb, ping, close };
