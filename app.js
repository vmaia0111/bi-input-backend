// app.js (ou server.js)

const express = require("express");
const cors = require("cors");
const dotenv = require("dotenv");
const path = require("path");

// Carrega as variáveis de ambiente
dotenv.config();

// Dispara a importação automática de produtos (e agenda o cron)
// Ajuste aqui para apontar ao arquivo correto dentro de routes/
require("./routes/importProdutos");

const app = express();

// Middlewares Globais
app.use(cors());
app.use(express.json());

// Servindo a pasta "uploads" como estática
app.use(
  "/uploads",
  express.static(path.join(__dirname, "../uploads"))
);

// ========== Importação das Rotas ==========

// Rotas existentes
const producaoRoutes = require("./routes/producao");
const metasRoutes = require("./routes/metas");
const codigosParadaRoutes = require("./routes/codigosParada");
const planoDeVooRoutes = require("./routes/planoDeVoo");
const authRoutes = require("./routes/auth");
const dadosProducaoRoutes = require("./routes/dadosProducao");
const produtosRoutes = require("./routes/produtos");
const planoDeVooTesteRoutes = require("./routes/planoDeVooTeste");

// Rotas novas (v2)
const producaoV2Routes = require("./routes/producaoV2");

// Outras rotas
const absenteismoRoutes = require("./routes/absenteismo");
const linhasProducaoRoutes = require("./routes/linhas");
const percentualRoutes = require("./routes/percentual");
const produtividadeRoutes = require("./routes/produtividade");
const reclamacoesRoutes = require("./routes/reclamacoes");
const oqcRoutes = require("./routes/oqcRoutes");
const fabricasRoutes = require("./routes/fabricas"); // <-- NOVO: Importação da rota de fábricas

// Rota de Teste para E-mail
const testEmailRoutes = require("./routes/testEmail");

// ========== Rotas v1 (produção) ==========
app.use("/api/producao", producaoRoutes);
app.use("/api/metas", metasRoutes);
app.use("/api/codigos-parada", codigosParadaRoutes);
app.use("/api/plano-de-voo", planoDeVooRoutes);
app.use("/auth", authRoutes);
app.use("/api/dados-producao", dadosProducaoRoutes);
app.use("/api/produtos", produtosRoutes);
app.use("/api/linhas", linhasProducaoRoutes);
app.use("/api/fabricas", fabricasRoutes); // <-- NOVO: Registro da rota de fábricas
app.use("/api/plano-de-voo-teste", planoDeVooTesteRoutes);

// ========== Rotas v2 ==========
app.use("/api/v2/producao", producaoV2Routes);

// ========== Outras Rotas ==========
app.use("/api/absenteismo", absenteismoRoutes);
app.use("/api/percentual", percentualRoutes);
app.use("/api/produtividade", produtividadeRoutes);
app.use("/api/reclamacoes", reclamacoesRoutes);
app.use("/api/oqc", oqcRoutes);

// Rota de Teste de E-mail (para validar o envio)
app.use("/api", testEmailRoutes);

// Middleware para Rotas Não Encontradas
app.use((req, res) => {
  res.status(404).json({ message: "Rota não encontrada!" });
});

// Middleware de Tratamento de Erros (Centralizado)
const errorHandler = require("./middlewares/errorHandler");
app.use(errorHandler);

module.exports = app;
