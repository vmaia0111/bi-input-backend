// backend/controllers/oqcController.js
const { sql, getPool } = require("../database");

exports.verificaExistencia = async (req, res) => {
  try {
    // Espera receber "horario" no formato "HH:mm:ss"
    const { data, setor, linha, horario } = req.query;
    const pool = await getPool();
    const request = pool.request();

    request.input("data", sql.Date, data);
    request.input("setor", sql.VarChar(50), setor);
    request.input("linha", sql.VarChar(50), linha);
    
    // Converter a string de horário para um objeto Date com data base "1970-01-01"
    const horarioDate = new Date(`1970-01-01T${horario}`);
    request.input("horario", sql.Time, horarioDate);

    const query = `
      SELECT TOP 1 *
      FROM dbo.oqc
      WHERE data = @data
        AND setor = @setor
        AND linha = @linha
        AND horario = @horario
    `;
    const result = await request.query(query);

    if (result.recordset.length > 0) {
      return res.json({
        existe: true,
        dados: result.recordset[0],
      });
    } else {
      return res.json({
        existe: false,
        message: "Registro de OQC não encontrado.",
      });
    }
  } catch (error) {
    console.error("Erro ao verificar OQC:", error);
    return res.status(500).json({
      message: "Erro ao verificar OQC",
      error: error.message,
    });
  }
};

exports.updateOqc = async (req, res) => {
  try {
    const { id } = req.params;
    const { oqc } = req.body;
    const pool = await getPool();
    const request = pool.request();

    request.input("id", sql.Int, id);
    request.input("oqc", sql.Int, parseInt(oqc, 10));

    const query = `
      UPDATE dbo.oqc
      SET oqc = @oqc,
          updated_at = GETDATE()
      WHERE id = @id
    `;
    const result = await request.query(query);

    if (result.rowsAffected[0] === 0) {
      return res.status(404).json({ message: "Registro de OQC não encontrado." });
    }
    return res.json({ message: "OQC atualizado com sucesso!" });
  } catch (error) {
    console.error("Erro ao atualizar OQC:", error);
    return res.status(500).json({
      message: "Erro ao atualizar OQC",
      error: error.message,
    });
  }
};

exports.createOqc = async (req, res) => {
  try {
    const { data, setor, linha, horario, modelo, cliente, oqc, observacao } = req.body;

    // Validação dos campos obrigatórios
    if (!data || !setor || !linha || !horario || !modelo || !cliente || oqc == null) {
      return res.status(400).json({ message: "Preencha todos os campos obrigatórios." });
    }

    const pool = await getPool();
    const request = pool.request();

    request.input("data", sql.Date, data);
    request.input("setor", sql.VarChar(50), setor);
    request.input("linha", sql.VarChar(50), linha);

    // Converter a string de horário ("HH:mm:ss") para um objeto Date
    const horarioDate = new Date(`1970-01-01T${horario}`);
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
};
