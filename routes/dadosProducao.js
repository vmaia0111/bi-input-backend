const express = require("express");
const router = express.Router();
const sql = require("mssql"); // Certifique-se de que você configurou o banco corretamente no arquivo database.js

// Rota para buscar dados da tabela "producao"
router.get("/", async (req, res) => {
  try {
    const pool = await sql.connect(); // Conexão com o banco de dados
    const result = await pool.request().query("SELECT * FROM dbo.producao"); // Query para buscar todos os dados
    res.json(result.recordset); // Retorna os dados no formato JSON
  } catch (error) {
    console.error("Erro ao buscar dados da tabela produção:", error);
    res.status(500).json({ message: "Erro ao buscar dados da tabela produção." });
  }
});

module.exports = router;
