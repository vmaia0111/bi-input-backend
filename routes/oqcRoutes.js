// routes/oqcRoutes.js
const express = require("express");
const router = express.Router();
const { sql, getPool } = require("../database");

// GET /api/oqc - Listar registros de OQC
router.get("/", async (req, res) => {
  try {
    const pool = await getPool();
    const result = await pool.request().query(`
      SELECT 
        id,
        data,
        setor,
        linha,
        -- Converte o valor de 'horario' para string no formato "HH:mm:ss"
        CONVERT(varchar(8), horario, 108) AS horario,
        modelo,
        cliente,
        oqc,
        observacao
      FROM dbo.oqc
      ORDER BY data DESC, horario
    `);
    return res.status(200).json(result.recordset);
  } catch (error) {
    console.error("Erro ao buscar registros de OQC:", error);
    return res.status(500).json({
      message: "Erro ao buscar registros de OQC",
      error: error.message,
    });
  }
});

// POST /api/oqc - Criar novo registro de OQC
router.post("/", async (req, res) => {
  try {
    const { data, setor, linha, horario, modelo, cliente, oqc, observacao } = req.body;

    // Validações simples: todos os campos obrigatórios devem ser preenchidos
    if (!data || !setor || !linha || !horario || !modelo || !cliente || oqc == null) {
      return res.status(400).json({ message: "Preencha todos os campos obrigatórios." });
    }

    const pool = await getPool();
    const request = pool.request();

    request.input("data", sql.Date, data);
    request.input("setor", sql.VarChar(50), setor);
    request.input("linha", sql.VarChar(50), linha);

    // Converte a string de horário ("HH:mm:ss") para um objeto Date com data base "1970-01-01"
    const horarioDate = new Date(`1970-01-01T${horario}`);
    if (isNaN(horarioDate.getTime())) {
      return res.status(400).json({ message: "Horário inválido." });
    }
    request.input("horario", sql.Time, horarioDate);

    request.input("modelo", sql.VarChar(100), modelo);
    request.input("cliente", sql.VarChar(100), cliente);
    request.input("oqc", sql.Int, parseInt(oqc, 10));
    request.input("observacao", sql.VarChar(sql.MAX), observacao || null);

    const query = `
      INSERT INTO dbo.oqc
      (data, setor, linha, horario, modelo, cliente, oqc, observacao)
      VALUES
      (@data, @setor, @linha, @horario, @modelo, @cliente, @oqc, @observacao)
    `;

    await request.query(query);
    return res.status(201).json({ message: "Registro OQC criado com sucesso!" });
  } catch (error) {
    console.error("Erro ao criar registro de OQC:", error);
    return res.status(500).json({
      message: "Erro ao criar registro de OQC",
      error: error.message,
    });
  }
});

module.exports = router;
