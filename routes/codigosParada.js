const express = require("express");
const { sql } = require("../database");

const router = express.Router();

// Endpoint para buscar os códigos de parada (incluindo setor_resp)
router.get("/", async (req, res) => {
  try {
    const request = new sql.Request();
    
    const result = await request.query(`
      SELECT id, codigo, descricao_codigo, origem, setor_resp
      FROM dbo.codigos_parada
    `);
    
    res.status(200).json(result.recordset); // Retorna os dados no formato JSON
  } catch (error) {
    console.error("Erro ao buscar códigos de parada:", error);
    res.status(500).json({ error: "Erro ao buscar códigos de parada" });
  }
});

module.exports = router;
