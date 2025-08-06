const express = require("express");
const { sql, getPool } = require("../database");

const router = express.Router();

/**
 * POST /api/produtos
 * Cria um novo produto com as quantidades previstas por hora para cada setor.
 */
router.post("/", async (req, res) => {
  try {
    // 1. RECEBER OS NOVOS CAMPOS DO FRONTEND
    const {
      filial,
      cliente,
      produto,
      descricao,
      qtd_prevista_hora_smd, // <- MUDOU
      qtd_prevista_hora_im,  // <- MUDOU
      qtd_prevista_hora_pa,  // <- MUDOU
    } = req.body;

    // 2. ATUALIZAR A VALIDAÇÃO DOS CAMPOS
    if (
      !filial ||
      !cliente ||
      !produto ||
      !descricao ||
      qtd_prevista_hora_smd === undefined ||
      qtd_prevista_hora_im === undefined ||
      qtd_prevista_hora_pa === undefined
    ) {
      return res.status(400).json({
        message:
          "Todos os campos, incluindo as quantidades previstas por hora para SMD, IM e PA, são obrigatórios.",
      });
    }

    // Validação para garantir que os valores são numéricos e não negativos
    const smdNum = parseFloat(qtd_prevista_hora_smd);
    const imNum = parseFloat(qtd_prevista_hora_im);
    const paNum = parseFloat(qtd_prevista_hora_pa);

    if (
      isNaN(smdNum) || smdNum < 0 ||
      isNaN(imNum) || imNum < 0 ||
      isNaN(paNum) || paNum < 0
    ) {
      return res.status(400).json({
        message: "As quantidades previstas por hora devem ser números válidos e não negativos.",
      });
    }

    const pool = getPool();
    const request = pool.request();
    
    // 3. ATUALIZAR OS PARÂMETROS DA QUERY
    request.input("filial", sql.VarChar(10), filial);
    request.input("cliente", sql.VarChar(255), cliente);
    request.input("produto", sql.VarChar(50), produto);
    request.input("descricao", sql.VarChar(255), descricao);
    request.input("qtd_prevista_hora_smd", sql.Decimal(10, 2), smdNum); // <- MUDOU
    request.input("qtd_prevista_hora_im", sql.Decimal(10, 2), imNum);  // <- MUDOU
    request.input("qtd_prevista_hora_pa", sql.Decimal(10, 2), paNum);  // <- MUDOU

    // 4. ATUALIZAR A QUERY INSERT
    const query = `
      INSERT INTO dbo.produtos 
      (
        filial, cliente, produto, descricao, 
        qtd_prevista_hora_smd, qtd_prevista_hora_im, qtd_prevista_hora_pa
      )
      VALUES 
      (
        @filial, @cliente, @produto, @descricao,
        @qtd_prevista_hora_smd, @qtd_prevista_hora_im, @qtd_prevista_hora_pa
      )
    `;
    await request.query(query);

    return res.status(201).json({ message: "Produto cadastrado com sucesso!" });
  } catch (error) {
    console.error("Erro ao cadastrar produto:", error);
    return res
      .status(500)
      .json({ message: "Erro ao cadastrar produto.", error: error.message });
  }
});

/**
 * GET /api/produtos
 * Lista todos os produtos, buscando as novas colunas de quantidade prevista.
 */
router.get("/", async (req, res) => {
  try {
    const pool = getPool();
    // 1. ATUALIZAR A QUERY SELECT
    const result = await pool.request().query(`
      SELECT 
        id, filial, cliente, produto, descricao, 
        qtd_prevista_hora_smd, qtd_prevista_hora_im, qtd_prevista_hora_pa
      FROM dbo.produtos
      ORDER BY id
    `);

    return res.status(200).json(result.recordset);
  } catch (error) {
    console.error("Erro ao listar produtos:", error);
    return res
      .status(500)
      .json({ message: "Erro ao listar produtos.", error: error.message });
  }
});

/**
 * PUT /api/produtos/:id
 * Atualiza um produto com as novas quantidades previstas.
 */
router.put("/:id", async (req, res) => {
  try {
    const { id } = req.params;
    // 1. RECEBER OS NOVOS CAMPOS DO FRONTEND
    const {
      filial,
      cliente,
      produto,
      descricao,
      qtd_prevista_hora_smd, // <- MUDOU
      qtd_prevista_hora_im,  // <- MUDOU
      qtd_prevista_hora_pa,  // <- MUDOU
    } = req.body;

    // 2. ATUALIZAR A VALIDAÇÃO
    if (
        !filial ||
        !cliente ||
        !produto ||
        !descricao ||
        qtd_prevista_hora_smd === undefined ||
        qtd_prevista_hora_im === undefined ||
        qtd_prevista_hora_pa === undefined
    ) {
      return res.status(400).json({ message: "Todos os campos são obrigatórios." });
    }

    const smdNum = parseFloat(qtd_prevista_hora_smd);
    const imNum = parseFloat(qtd_prevista_hora_im);
    const paNum = parseFloat(qtd_prevista_hora_pa);

    if (
        isNaN(smdNum) || smdNum < 0 ||
        isNaN(imNum) || imNum < 0 ||
        isNaN(paNum) || paNum < 0
    ) {
      return res.status(400).json({ message: "As quantidades previstas devem ser números válidos." });
    }
    
    const pool = getPool();
    const request = pool.request();
    
    // 3. ATUALIZAR OS PARÂMETROS DA QUERY
    request.input("id", sql.Int, id);
    request.input("filial", sql.VarChar(10), filial);
    request.input("cliente", sql.VarChar(255), cliente);
    request.input("produto", sql.VarChar(50), produto);
    request.input("descricao", sql.VarChar(255), descricao);
    request.input("qtd_prevista_hora_smd", sql.Decimal(10, 2), smdNum); // <- MUDOU
    request.input("qtd_prevista_hora_im", sql.Decimal(10, 2), imNum);  // <- MUDOU
    request.input("qtd_prevista_hora_pa", sql.Decimal(10, 2), paNum);  // <- MUDOU

    // 4. ATUALIZAR A QUERY UPDATE
    const query = `
      UPDATE dbo.produtos
      SET 
        filial = @filial,
        cliente = @cliente,
        produto = @produto,
        descricao = @descricao,
        qtd_prevista_hora_smd = @qtd_prevista_hora_smd,
        qtd_prevista_hora_im = @qtd_prevista_hora_im,
        qtd_prevista_hora_pa = @qtd_prevista_hora_pa
      WHERE 
        id = @id
    `;
    const result = await request.query(query);

    if (result.rowsAffected[0] === 0) {
      return res.status(404).json({ message: "Produto não encontrado." });
    }

    return res.status(200).json({ message: "Produto atualizado com sucesso!" });
  } catch (error) {
    console.error("Erro ao atualizar produto:", error);
    return res
      .status(500)
      .json({ message: "Erro ao atualizar produto.", error: error.message });
  }
});

/**
 * DELETE /api/produtos/:id
 * (NENHUMA ALTERAÇÃO NECESSÁRIA AQUI)
 */
router.delete("/:id", async (req, res) => {
  try {
    const { id } = req.params;
    const pool = getPool();
    const request = pool.request();
    request.input("id", sql.Int, id);

    const query = `
      DELETE FROM dbo.produtos
      WHERE id = @id
    `;
    const result = await request.query(query);

    if (result.rowsAffected[0] === 0) {
      return res.status(404).json({ message: "Produto não encontrado." });
    }

    return res.status(200).json({ message: "Produto excluído com sucesso!" });
  } catch (error) {
    console.error("Erro ao excluir produto:", error);
    return res
      .status(500)
      .json({ message: "Erro ao excluir produto.", error: error.message });
  }
});

module.exports = router;