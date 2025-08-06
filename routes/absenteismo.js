const express = require("express");
const { sql } = require("../database");
const router = express.Router();

// Rota POST que você já tem, para inserir absenteísmo
router.post("/", async (req, res) => {
  const { data, setor, turno, registros } = req.body;

  if (!data || !setor || !turno || !Array.isArray(registros) || registros.length === 0) {
    return res.status(400).json({
      message: "Data, setor, turno e registros são obrigatórios."
    });
  }

  const transaction = new sql.Transaction();
  try {
    await transaction.begin();

    for (const registro of registros) {
      const { linha, falta } = registro;
      if (!linha || falta == null) {
        await transaction.rollback();
        return res.status(400).json({
          message: "Campos 'linha' e 'falta' são obrigatórios em cada registro."
        });
      }

      const insertRequest = new sql.Request(transaction);
      insertRequest.input("data", sql.Date, data);
      insertRequest.input("linha", sql.VarChar(50), linha);
      insertRequest.input("turno", sql.VarChar(20), turno);
      insertRequest.input("setor", sql.VarChar(50), setor);
      insertRequest.input("falta", sql.Int, falta);

      await insertRequest.query(`
        INSERT INTO dbo.absenteismo (data, linha, turno, setor, falta)
        VALUES (@data, @linha, @turno, @setor, @falta);
      `);
    }

    await transaction.commit();
    res.status(201).json({ message: "Registros adicionados com sucesso." });
  } catch (error) {
    await transaction.rollback();
    console.error("Erro ao inserir dados:", error);
    res.status(500).json({ message: "Erro ao inserir dados.", error: error.message });
  }
});

// Rota GET antiga, que exige data, setor e turno
router.get("/", async (req, res) => {
  const { data, setor, turno } = req.query;

  if (!data || !setor || !turno) {
    return res.status(400).json({
      message: "Parâmetros 'data', 'setor' e 'turno' são obrigatórios na query."
    });
  }

  try {
    const pool = await sql.connect();
    const request = pool.request();
    request.input("data", sql.Date, data);
    request.input("setor", sql.VarChar(50), setor);
    request.input("turno", sql.VarChar(20), turno);

    const result = await request.query(`
      SELECT id, data, linha, setor, turno, falta
      FROM dbo.absenteismo
      WHERE data = @data
        AND setor = @setor
        AND turno = @turno
      ORDER BY linha;
    `);

    res.json(result.recordset);
  } catch (error) {
    console.error("Erro ao buscar dados de absenteísmo:", error);
    res.status(500).json({ message: "Erro ao buscar dados no banco.", error: error.message });
  }
});

// NOVA ROTA GET: /api/absenteismo/interval?start=YYYY-MM-DD&end=YYYY-MM-DD
// Traz TUDO que estiver no intervalo, independente de setor/turno
router.get("/interval", async (req, res) => {
  const { start, end } = req.query;

  if (!start || !end) {
    return res.status(400).json({
      message: "Parâmetros 'start' e 'end' são obrigatórios."
    });
  }

  try {
    const pool = await sql.connect();
    const request = pool.request();
    request.input("start", sql.Date, start);
    request.input("end", sql.Date, end);

    // Retorna todas as faltas no período
    const result = await request.query(`
      SELECT data, linha, falta
      FROM dbo.absenteismo
      WHERE data >= @start
        AND data <= @end
      ORDER BY linha, data
    `);

    // Se não houver nenhum registro, será um array vazio []
    res.json(result.recordset);
  } catch (error) {
    console.error("Erro ao buscar absenteismo por intervalo:", error);
    res.status(500).json({ message: "Erro ao buscar absenteismo no banco.", error: error.message });
  }
});

module.exports = router;
