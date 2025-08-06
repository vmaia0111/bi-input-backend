// routes/roteiros.js
const express = require("express");
const { sql, getPool } = require("../database"); // Ajuste conforme seu 'database.js'
const router = express.Router();

/**
 * POST /api/roteiros-por-produto
 * Exemplo de payload:
 * {
 *   "produtoId": 123,
 *   "etapas": [
 *     { "linhaId": 10, "capacidade": 120, "setupTime": 5, "ordem": 1 },
 *     { "linhaId": 7, "capacidade": 80,  "setupTime": 3, "ordem": 2 }
 *   ]
 * }
 */
router.post("/", async (req, res) => {
  let transaction;
  try {
    const { produtoId, etapas } = req.body;

    if (!produtoId) {
      return res.status(400).json({ message: "produtoId é obrigatório." });
    }
    if (!Array.isArray(etapas) || etapas.length === 0) {
      return res.status(400).json({ message: "É necessário informar ao menos uma etapa." });
    }

    // Inicia transação
    const pool = await getPool();
    transaction = new sql.Transaction(pool);
    await transaction.begin();

    // 1) Insere um novo registro em roteiros_produto
    const requestRoteiro = new sql.Request(transaction);
    requestRoteiro.input("produtoId", sql.Int, produtoId);
    const resultRoteiro = await requestRoteiro.query(`
      INSERT INTO dbo.roteiros_produto (produto_id, data_criacao)
      OUTPUT INSERTED.id AS roteiroId
      VALUES (@produtoId, GETDATE())
    `);
    const roteiroId = resultRoteiro.recordset[0].roteiroId;

    // 2) Insere cada etapa em roteiros_produto_etapas
    for (const etapa of etapas) {
      const { linhaId, capacidade, setupTime, ordem } = etapa;
      if (!linhaId) {
        throw new Error("Cada etapa precisa de 'linhaId'.");
      }

      const reqEtapa = new sql.Request(transaction);
      reqEtapa.input("roteiroId", sql.Int, roteiroId);
      reqEtapa.input("linhaId", sql.Int, linhaId);
      reqEtapa.input("capacidade", sql.Int, capacidade || 0);
      reqEtapa.input("setupTime", sql.Int, setupTime || 0);
      reqEtapa.input("ordem", sql.Int, ordem || 1);

      await reqEtapa.query(`
        INSERT INTO dbo.roteiros_produto_etapas
          (roteiro_id, linha_id, capacidade, setup_time, ordem)
        VALUES
          (@roteiroId, @linhaId, @capacidade, @setupTime, @ordem)
      `);
    }

    // Conclui a transação
    await transaction.commit();

    return res.status(201).json({
      message: "Roteiro salvo com sucesso!",
      roteiroId
    });
  } catch (error) {
    console.error("Erro ao salvar roteiro:", error);
    if (transaction && !transaction._aborted) {
      await transaction.rollback();
    }
    return res.status(500).json({
      message: "Erro ao salvar roteiro.",
      error: error.message
    });
  }
});

/**
 * GET /api/roteiros-por-produto/:produtoId
 * Retorna o roteiro atual (ou todos) de um produto específico.
 */
router.get("/:produtoId", async (req, res) => {
  try {
    const { produtoId } = req.params;
    if (!produtoId) {
      return res.status(400).json({ message: "produtoId é obrigatório." });
    }

    const pool = await getPool();
    const request = pool.request();
    request.input("produtoId", sql.Int, produtoId);

    // 1) Buscar o registro mais recente em roteiros_produto (caso haja mais de um, se for o caso)
    //    ou todos, conforme sua regra. Aqui, como exemplo, pegamos o mais recente:
    const resultRoteiro = await request.query(`
      SELECT TOP 1 id, produto_id, data_criacao, data_atualizacao
      FROM dbo.roteiros_produto
      WHERE produto_id = @produtoId
      ORDER BY id DESC
    `);

    if (resultRoteiro.recordset.length === 0) {
      return res.status(404).json({ message: "Nenhum roteiro encontrado para este produto." });
    }
    const roteiro = resultRoteiro.recordset[0];

    // 2) Buscar as etapas associadas
    const reqEtapas = pool.request();
    reqEtapas.input("roteiroId", sql.Int, roteiro.id);
    const resultEtapas = await reqEtapas.query(`
      SELECT
        id,
        linha_id AS linhaId,
        capacidade,
        setup_time AS setupTime,
        ordem
      FROM dbo.roteiros_produto_etapas
      WHERE roteiro_id = @roteiroId
      ORDER BY ordem
    `);

    roteiro.etapas = resultEtapas.recordset;

    return res.json(roteiro);
  } catch (error) {
    console.error("Erro ao buscar roteiro:", error);
    return res.status(500).json({
      message: "Erro ao buscar roteiro.",
      error: error.message
    });
  }
});

module.exports = router;
