/**
 * Conexão SQL Server (singleton) usando variáveis de ambiente
 * Requer: dotenv-safe (carrega e valida .env na inicialização)
 *
 * Variáveis obrigatórias:
 *   DB_USER, DB_PASS, DB_HOST, DB_NAME
 * Opcionais:
 *   DB_PORT         (padrão 1433)
 *   DB_ENCRYPT      (true | false — padrão true em produção, false em dev)
 *   DB_TRUST_CERT   (true | false — padrão true em dev)
 */

require("dotenv-safe").config();

const sql = require("mssql");

// ----- Config --------------------------------------------------------------
const isProd   = process.env.NODE_ENV === "production";
const dbConfig = {
  user:     process.env.DB_USER,
  password: process.env.DB_PASS,
  server:   process.env.DB_HOST,
  port:     Number(process.env.DB_PORT) || 1433,
  database: process.env.DB_NAME,
  options: {
    encrypt:        process.env.DB_ENCRYPT
                      ? process.env.DB_ENCRYPT === "true"
                      : isProd,            // SSL em prod por padrão
    trustServerCertificate: process.env.DB_TRUST_CERT
                      ? process.env.DB_TRUST_CERT === "true"
                      : !isProd            // confia no cert. apenas em dev
  },
  pool: {
    max: 10,
    min: 0,
    idleTimeoutMillis: 30_000
  }
};

// ----- Singleton -----------------------------------------------------------
let poolPromise; // mesma instância para todo o app

async function connectDB() {
  if (!poolPromise) {
    poolPromise = sql.connect(dbConfig)
      .then((pool) => {
        console.log("[DB] ✅ Conectado ao SQL Server");
        return pool;
      })
      .catch((err) => {
        console.error("[DB] ❌ Falha na conexão:", err);
        poolPromise = undefined;           // permite nova tentativa
        throw err;
      });
  }
  return poolPromise;
}

function getPool() {
  if (!poolPromise) {
    throw new Error("Pool ainda não inicializado. Chame connectDB() primeiro.");
  }
  return poolPromise;
}

module.exports = { sql, connectDB, getPool };
