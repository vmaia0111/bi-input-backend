const express = require("express");
const router = express.Router();
const { sql, getPool } = require("../database");

// Rota para buscar todas as reclamações
router.get("/", async (req, res) => {
  try {
    const pool = getPool();
    const result = await pool.request().query("SELECT * FROM dbo.reclamacoes");
    res.json(result.recordset);
  } catch (error) {
    console.error("Erro ao buscar reclamações:", error);
    res.status(500).json({ error: "Erro ao buscar reclamações" });
  }
});

// Rota para criar uma nova reclamação
router.post("/", async (req, res) => {
  try {
    // Desestruture o turno também
    const { data_reclamacao, setor, linha, produto, cliente, reclamacao, turno } = req.body;
    const pool = getPool();

    const request = pool.request();

    // Inputs dos parâmetros, incluindo 'turno'
    request.input("data_reclamacao", sql.Date, data_reclamacao);
    request.input("setor", sql.VarChar, setor);
    request.input("linha", sql.VarChar, linha);
    request.input("produto", sql.VarChar, produto);
    request.input("cliente", sql.VarChar, cliente);
    request.input("reclamacao", sql.VarChar, reclamacao);
    request.input("turno", sql.VarChar, turno);

    // Inclua 'turno' no INSERT
    const query = `
      INSERT INTO dbo.reclamacoes (data_reclamacao, setor, linha, produto, cliente, reclamacao, turno)
      VALUES (@data_reclamacao, @setor, @linha, @produto, @cliente, @reclamacao, @turno)
    `;

    await request.query(query);

    console.log("Reclamação recebida:", req.body);
    res.status(201).json({ message: "Reclamação criada com sucesso!" });
  } catch (error) {
    console.error("Erro ao criar reclamação:", error);
    res.status(500).json({ error: "Erro ao criar reclamação" });
  }
});

// Rota para buscar produtos e clientes distintos (exemplo)
router.get("/produtos", async (req, res) => {
  try {
    const pool = getPool();
    const result = await pool.request().query(`
      SELECT DISTINCT produto, cliente 
      FROM dbo.produtos
    `);

    const dados = result.recordset;
    const produtosDistinct = [...new Set(dados.map((row) => row.produto))];
    const clientesDistinct = [...new Set(dados.map((row) => row.cliente))];

    res.json({
      produtos: produtosDistinct,
      clientes: clientesDistinct,
    });
  } catch (error) {
    console.error("Erro ao buscar produtos/clientes:", error);
    res.status(500).json({ error: "Erro ao buscar produtos/clientes" });
  }
});

module.exports = router;
