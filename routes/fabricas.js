const express = require("express");
const { sql, getPool } = require("../database"); // Ajuste o caminho se necessário

const router = express.Router();

// [POST] Cadastrar uma nova fábrica
router.post("/", async (req, res) => {
  try {
    const { nome, cidade, endereco } = req.body;
    if (!nome) {
      return res.status(400).json({ message: "O campo 'nome' é obrigatório." });
    }

    const pool = getPool();
    const result = await pool.request()
      .input("nome", sql.VarChar(100), nome)
      .input("cidade", sql.VarChar(100), cidade)
      .input("endereco", sql.VarChar(255), endereco)
      .query(`
        INSERT INTO dbo.fabricas (nome, cidade, endereco)
        OUTPUT inserted.id
        VALUES (@nome, @cidade, @endereco)
      `);

    res.status(201).json({
      message: "Fábrica cadastrada com sucesso!",
      fabricaId: result.recordset[0].id
    });
  } catch (error) {
    console.error("Erro ao cadastrar fábrica:", error);
    res.status(500).json({ message: "Erro interno ao cadastrar fábrica.", error: error.message });
  }
});

// [GET] Listar todas as fábricas
router.get("/", async (req, res) => {
  try {
    const pool = getPool();
    const result = await pool.request().query("SELECT id, nome, cidade, endereco FROM dbo.fabricas ORDER BY nome");
    res.status(200).json(result.recordset);
  } catch (error) {
    console.error("Erro ao listar fábricas:", error);
    res.status(500).json({ message: "Erro interno ao listar fábricas.", error: error.message });
  }
});

// [GET] Obter uma fábrica por ID
router.get("/:id", async (req, res) => {
    try {
        const { id } = req.params;
        const pool = getPool();
        const result = await pool.request()
            .input("id", sql.Int, id)
            .query("SELECT id, nome, cidade, endereco FROM dbo.fabricas WHERE id = @id");

        if (result.recordset.length === 0) {
            return res.status(404).json({ message: "Fábrica não encontrada." });
        }
        res.status(200).json(result.recordset[0]);
    } catch (error) {
        console.error("Erro ao buscar fábrica:", error);
        res.status(500).json({ message: "Erro interno ao buscar fábrica.", error: error.message });
    }
});


// [PUT] Atualizar uma fábrica
router.put("/:id", async (req, res) => {
  try {
    const { id } = req.params;
    const { nome, cidade, endereco } = req.body;
    if (!nome) {
      return res.status(400).json({ message: "O campo 'nome' é obrigatório." });
    }

    const pool = getPool();
    const result = await pool.request()
      .input("id", sql.Int, id)
      .input("nome", sql.VarChar(100), nome)
      .input("cidade", sql.VarChar(100), cidade)
      .input("endereco", sql.VarChar(255), endereco)
      .query(`
        UPDATE dbo.fabricas
        SET nome = @nome, cidade = @cidade, endereco = @endereco
        WHERE id = @id
      `);

    if (result.rowsAffected[0] === 0) {
      return res.status(404).json({ message: "Fábrica não encontrada." });
    }
    res.status(200).json({ message: "Fábrica atualizada com sucesso!" });
  } catch (error) {
    console.error("Erro ao atualizar fábrica:", error);
    res.status(500).json({ message: "Erro interno ao atualizar fábrica.", error: error.message });
  }
});

// [DELETE] Excluir uma fábrica
router.delete("/:id", async (req, res) => {
  try {
    const { id } = req.params;
    const pool = getPool();
    const result = await pool.request()
      .input("id", sql.Int, id)
      .query("DELETE FROM dbo.fabricas WHERE id = @id");

    if (result.rowsAffected[0] === 0) {
      return res.status(404).json({ message: "Fábrica não encontrada." });
    }
    res.status(200).json({ message: "Fábrica excluída com sucesso!" });
  } catch (error) {
    // Se houver linhas de produção ainda associadas e a restrição não for ON DELETE SET NULL, pode dar erro.
    console.error("Erro ao excluir fábrica:", error);
    res.status(500).json({ message: "Erro interno ao excluir fábrica.", error: error.message });
  }
});

module.exports = router;