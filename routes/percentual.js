// routes/percentual.js
const express = require("express");
const router = express.Router();
const { getPool, sql } = require("../database");

// Rota: GET /api/percentual?ano=2025&mes=1
router.get("/", async (req, res) => {
  try {
    // Pegamos "ano" e "mes" via query string
    const { ano, mes } = req.query;

    // Convertemos para inteiro, definindo defaults se não vier
    const anoInt = parseInt(ano) || 2025;
    const mesInt = parseInt(mes) || 1;

    // Exemplo de query que soma a produção e compara com a meta
    // Ajuste para refletir seus campos e tabelas reais
    const query = `
      SELECT
          p.linha,
          YEAR(p.data) AS ano,
          MONTH(p.data) AS mes,
          SUM(p.producao_real) AS producao_total,
          m.total_meta_hora AS meta_mes,
          CASE 
            WHEN m.total_meta_hora = 0 THEN 0
            ELSE ROUND((SUM(p.producao_real)*1.0 / m.total_meta_hora)*100, 2)
          END AS perc_meta
      FROM dbo.producao p
      JOIN dbo.metas_producao m 
        ON p.linha = m.linha
        -- Se houver outras colunas para relacionar (p.setor = m.setor, etc.), adicione aqui
      WHERE YEAR(p.data) = @ano
        AND MONTH(p.data) = @mes
      GROUP BY 
        p.linha, YEAR(p.data), MONTH(p.data), m.total_meta_hora
    `;

    // Obtem o pool de conexões
    const pool = getPool();

    // Executa a query, passando parâmetros para evitar injeção de SQL
    const result = await pool
      .request()
      .input("ano", sql.Int, anoInt)
      .input("mes", sql.Int, mesInt)
      .query(query);

    // Retorna o recordset em JSON
    return res.json(result.recordset);
  } catch (error) {
    console.error("Erro ao buscar percentual:", error);
    return res.status(500).json({ error: "Erro ao buscar dados" });
  }
});

module.exports = router;
