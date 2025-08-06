const express = require("express");
const { sql, getPool } = require("../database");

const router = express.Router();

/* ---------- Helpers de hora ---------- */
const TIME_RGX = /^([01]\d|2[0-3]):([0-5]\d):([0-5]\d)$/;
const isValidTime = (t) => TIME_RGX.test(t);
const fixTime = (t) => (t && t.trim().length === 5 ? t.trim() + ":00" : t || "");
const toDate = (t) => {
  const [h, m, s] = t.split(":").map(Number);
  return new Date(Date.UTC(1970, 0, 1, h, m, s || 0));
};

/* =================================================
 *  POST / ─ Cadastrar linha
 * =================================================*/
router.post("/", async (req, res) => {
  try {
    const {
      nome, qtdPessoas, responsavel,
      turno, tipoLider, setor, fabrica,
      horarios = []            // array de horários recorrentes
    } = req.body;

    if (!nome || qtdPessoas === undefined || !fabrica)
      return res.status(400).json({ message: "Campos obrigatórios: nome, qtdPessoas, fabrica." });

    const pool = getPool();
    const tx = new sql.Transaction(pool);
    await tx.begin();

    /* 1) cria linha */
    const { recordset } = await tx.request()
      .input("nome",        sql.VarChar(50), nome)
      .input("qtdPessoas",  sql.Int,         qtdPessoas)
      .input("responsavel", sql.VarChar(50), responsavel || "")
      .input("turno",       sql.VarChar(50), turno || "")
      .input("tipoLider",   sql.VarChar(50), tipoLider || "")
      .input("setor",       sql.VarChar(50), setor || "")
      .input("fabrica",     sql.VarChar(10), fabrica)
      .query(`
        INSERT INTO dbo.linhas_producao
          (nome, qtdPessoas, responsavel, turno, tipoLider, setor, fabrica)
        OUTPUT inserted.id
        VALUES (@nome, @qtdPessoas, @responsavel,
                @turno, @tipoLider, @setor, @fabrica)
      `);
    const linhaId = recordset[0].id;

    /* 2) horários recorrentes */
    for (const { tipo, hora_inicial, hora_final } of horarios) {
      const hi = fixTime(hora_inicial);
      const hf = fixTime(hora_final);
      if (!tipo || !isValidTime(hi) || !isValidTime(hf))
        throw new Error("Horário recorrente inválido.");

      await tx.request()
        .input("linhaId",     sql.Int, linhaId)
        .input("tipo",        sql.VarChar(20), tipo)
        .input("hora_inicial",sql.Time,        toDate(hi))
        .input("hora_final",  sql.Time,        toDate(hf))
        .query(`
          INSERT INTO dbo.horario_recorrente
            (linha_id, tipo, hora_inicial, hora_final)
          VALUES (@linhaId, @tipo, @hora_inicial, @hora_final)
        `);
    }

    await tx.commit();
    return res.status(201).json({ message: "Linha cadastrada!", linhaId });
  } catch (e) {
    console.error(e);
    await (e.tx?.rollback?.());
    res.status(500).json({ message: "Erro ao cadastrar.", error: e.message });
  }
});

/* =================================================
 *  GET / ─ Listar linhas
 * =================================================*/
router.get("/", async (_, res) => {
  try {
    const rs = await getPool().request().query(`
      SELECT
        lp.id   AS linhaId, lp.nome, lp.qtdPessoas, lp.responsavel,
        lp.turno, lp.tipoLider, lp.setor, lp.fabrica,
        hr.id   AS horarioId, hr.tipo,
        CONVERT(VARCHAR(8), hr.hora_inicial, 108) AS hora_inicial,
        CONVERT(VARCHAR(8), hr.hora_final, 108)   AS hora_final
      FROM dbo.linhas_producao lp
      LEFT JOIN dbo.horario_recorrente hr ON lp.id = hr.linha_id
      ORDER BY lp.nome
    `);

    const linhas = {};
    rs.recordset.forEach(r => {
      if (!linhas[r.linhaId]) {
        linhas[r.linhaId] = {
          id: r.linhaId,
          nome: r.nome,
          qtdPessoas: r.qtdPessoas,
          responsavel: r.responsavel,
          turno: r.turno,
          tipoLider: r.tipoLider,
          setor: r.setor,
          fabrica: r.fabrica,
          horarios: []
        };
      }
      if (r.horarioId) {
        linhas[r.linhaId].horarios.push({
          id: r.horarioId,
          tipo: r.tipo,
          hora_inicial: r.hora_inicial,
          hora_final:   r.hora_final
        });
      }
    });

    res.status(200).json(Object.values(linhas));
  } catch (e) {
    console.error(e);
    res.status(500).json({ message: "Erro ao listar.", error: e.message });
  }
});

/* =================================================
 *  PUT /:id ─ Atualizar linha + horários
 * =================================================*/
router.put("/:id", async (req, res) => {
  try {
    const { id } = req.params;
    const {
      nome, qtdPessoas, responsavel,
      turno, tipoLider, setor, fabrica,
      horarios = []
    } = req.body;

    if (!nome || qtdPessoas === undefined || !fabrica)
      return res.status(400).json({ message: "Campos obrigatórios faltando." });

    const pool = getPool();
    const tx = new sql.Transaction(pool);
    await tx.begin();

    /* 1) update da linha */
    const upd = await tx.request()
      .input("id",          sql.Int,         id)
      .input("nome",        sql.VarChar(50), nome)
      .input("qtdPessoas",  sql.Int,         qtdPessoas)
      .input("responsavel", sql.VarChar(50), responsavel || "")
      .input("turno",       sql.VarChar(50), turno || "")
      .input("tipoLider",   sql.VarChar(50), tipoLider || "")
      .input("setor",       sql.VarChar(50), setor || "")
      .input("fabrica",     sql.VarChar(10), fabrica)
      .query(`
        UPDATE dbo.linhas_producao
           SET nome        = @nome,
               qtdPessoas  = @qtdPessoas,
               responsavel = @responsavel,
               turno       = @turno,
               tipoLider   = @tipoLider,
               setor       = @setor,
               fabrica     = @fabrica
         WHERE id = @id
      `);
    if (!upd.rowsAffected[0]) throw new Error("Linha não encontrada.");

    /* 2) recria horários */
    await tx.request().input("linhaId", sql.Int, id)
      .query("DELETE FROM dbo.horario_recorrente WHERE linha_id = @linhaId");

    for (const { tipo, hora_inicial, hora_final } of horarios) {
      const hi = fixTime(hora_inicial);
      const hf = fixTime(hora_final);
      if (!tipo || !isValidTime(hi) || !isValidTime(hf))
        throw new Error("Horário recorrente inválido.");

      await tx.request()
        .input("linhaId",      sql.Int, id)
        .input("tipo",         sql.VarChar(20), tipo)
        .input("hora_inicial", sql.Time,        toDate(hi))
        .input("hora_final",   sql.Time,        toDate(hf))
        .query(`
          INSERT INTO dbo.horario_recorrente
            (linha_id, tipo, hora_inicial, hora_final)
          VALUES (@linhaId, @tipo, @hora_inicial, @hora_final)
        `);
    }

    await tx.commit();
    res.status(200).json({ message: "Linha atualizada!" });
  } catch (e) {
    console.error(e);
    await (e.tx?.rollback?.());
    res.status(500).json({ message: "Erro ao atualizar.", error: e.message });
  }
});

/* =================================================
 *  DELETE /:id ─ Excluir linha
 * =================================================*/
router.delete("/:id", async (req, res) => {
  try {
    const { id } = req.params;
    const r = await getPool().request()
      .input("id", sql.Int, id)
      .query("DELETE FROM dbo.linhas_producao WHERE id = @id");

    r.rowsAffected[0]
      ? res.status(200).json({ message: "Linha excluída!" })
      : res.status(404).json({ message: "Linha não encontrada." });
  } catch (e) {
    console.error(e);
    res.status(500).json({ message: "Erro ao excluir.", error: e.message });
  }
});

module.exports = router;
