// server.js
const express = require("express");
const dotenv  = require("dotenv");
const { connectDB } = require("./database");

// ────────────────────────────────────────────────
// 1. Variáveis de ambiente
//    (.env.test quando NODE_ENV === "test", caso contrário .env)
dotenv.config({ path: process.env.NODE_ENV === "test" ? ".env.test" : ".env" });

// ────────────────────────────────────────────────
// 2. Conexão com o banco
connectDB();

// ────────────────────────────────────────────────
// 3. App Express configurado em ./app
const app = require("./app");

// ────────────────────────────────────────────────
// 4. Inicialização do servidor
const PORT = process.env.PORT || 5000; // porta configurável
app.listen(PORT, () => {
  console.log(`🚀  Servidor rodando na porta ${PORT}`);
});
