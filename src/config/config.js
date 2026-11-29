require('dotenv/config');
const { resolveDbAppUser, resolveDbAppPassword } = require('../cfg/dbAppAuth.js');

const useAppUser = String(process.env.USE_DB_APP_USER || '').trim().toLowerCase() === 'true';

const host = (process.env.DB_HOST || process.env.HOST || '127.0.0.1').trim() || '127.0.0.1';
const port = Number(process.env.DB_PORT) || 3306;
const username = useAppUser
  ? resolveDbAppUser(process.env)
  : (process.env.DB_USER || process.env.USERDB || 'root').trim() || 'root';
const password = useAppUser
  ? resolveDbAppPassword(process.env)
  : process.env.DB_PASS ?? process.env.PASSWORD ?? null;
const database =
  (process.env.DB_NAME || process.env.DATABASE || 'shima_database').trim() || 'shima_database';

const parsePositiveInt = (val, fallback) => {
  const n = Number.parseInt(val, 10);
  return Number.isInteger(n) && n > 0 ? n : fallback;
};

const parseNonNegativeInt = (val, fallback) => {
  const n = Number.parseInt(val, 10);
  return Number.isInteger(n) && n >= 0 ? n : fallback;
};

const pool = {
  max: parsePositiveInt(process.env.DB_POOL_MAX, 15),
  min: parseNonNegativeInt(process.env.DB_POOL_MIN, 2),
  acquire: parsePositiveInt(process.env.DB_POOL_ACQUIRE_MS, 30000),
  idle: parsePositiveInt(process.env.DB_POOL_IDLE_MS, 10000),
};

module.exports = {
  development: {
    username,
    password,
    database,
    host,
    port,
    dialect: 'mysql',
    pool,
  },
  test: {
    username,
    password,
    database: (process.env.DB_NAME_TEST || database).trim() || database,
    host,
    port,
    dialect: 'mysql',
    logging: false,
    pool,
  },
  production: {
    username,
    password,
    database: (process.env.DB_NAME_PROD || database).trim() || database,
    host,
    port,
    dialect: 'mysql',
    logging: false,
    pool,
  },
};
