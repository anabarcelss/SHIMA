require('dotenv/config');

const host = (process.env.DB_HOST || process.env.HOST || '127.0.0.1').trim() || '127.0.0.1';
const port = Number(process.env.DB_PORT) || 3306;
const username = (process.env.DB_USER || process.env.USERDB || 'root').trim() || 'root';
const password = process.env.DB_PASS ?? process.env.PASSWORD ?? null;
const database =
  (process.env.DB_NAME || process.env.DATABASE || 'shima_database').trim() || 'shima_database';

module.exports = {
  development: {
    username,
    password,
    database,
    host,
    port,
    dialect: 'mysql',
  },
  test: {
    username,
    password,
    database: (process.env.DB_NAME_TEST || database).trim() || database,
    host,
    port,
    dialect: 'mysql',
    logging: false,
  },
  production: {
    username,
    password,
    database: (process.env.DB_NAME_PROD || database).trim() || database,
    host,
    port,
    dialect: 'mysql',
    logging: false,
  },
};
