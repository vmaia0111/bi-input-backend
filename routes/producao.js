const express = require("express");
const { sql, getPool } = require("../database");
const router = express.Router();

/** ===================================================================
 *                      FUNÇÕES AUXILIARES
 * =================================================================== */
function validateAndFormatTime(time) {
  const timeRegex = /^\d{2}:\d{2}(:\d{2})?$/;
  if (!timeRegex.test(time)) {
    throw new Error(`Formato inválido de tempo: ${time}. Use hh:mm:ss ou hh:mm.`);
  }
  return time.length === 5 ? `${time}:00` : time;
}

function cleanModelString(str) {
  if (!str) return "";
  return str
    .trim()
    .replace(/^"+|"+$/g, "")
    .replace(/^\[+|\]+$/g, "")
    .replace(/"/g, "");
}

/** ===================================================================
 *  GET /falhas - lista de códigos de falha
 * =================================================================== */
router.get("/falhas", async (_, res) => {
  try {
    const pool = await getPool();
    const query = "SELECT id, codigo, descricao FROM dbo.falhas ORDER BY codigo";
    const result = await pool.request().query(query);
    res.json(result.recordset);
  } catch (error) {
    console.error("Erro ao buscar falhas:", error);
    res.status(500).json({ message: "Erro ao buscar falhas", error: error.message });
  }
});

/** ===================================================================
 *  POST / - Criar registro em dbo.producao + defeitos e paradas
 * =================================================================== */
router.post("/", async (req, res) => {
  const pool = await getPool();
  const transaction = new sql.Transaction(pool);

  try {
    const {
      data,
      setor,
      linha,
      maquina,
      modelos,
      familia,
      turno,
      semana,
      producao_real,
      qtd_perda,
      inicio,
      final,
      resp_setor,
      quantidade_defeitos,
      defeitos = [],
      paradas = []
    } = req.body;

    const formattedInicio = validateAndFormatTime(inicio);
    const formattedFinal = validateAndFormatTime(final);

    await transaction.begin();

    /* ---------- PRODUÇÃO ---------- */
    const queryInsertProducao = `
      INSERT INTO dbo.producao
      (
        data, setor, linha, maquina,
        modelos, familia, turno, semana,
        producao_real, qtd_perda, inicio, final,
        resp_setor, quantidade_defeitos
      )
      OUTPUT INSERTED.id AS newId
      VALUES
      (
        @data, @setor, @linha, @maquina,
        @modelos, @familia, @turno, @semana,
        @producao_real, @qtd_perda, @inicio, @final,
        @resp_setor, @quantidade_defeitos
      )`;

    const requestProducao = new sql.Request(transaction);
    requestProducao
      .input("data", sql.Date, data)
      .input("setor", sql.VarChar(50), setor)
      .input("linha", sql.VarChar(50), linha)
      .input("maquina", sql.VarChar(50), maquina || null)
      .input("modelos", sql.VarChar(100), modelos)
      .input("familia", sql.VarChar(250), familia)
      .input("turno", sql.VarChar(20), turno)
      .input("semana", sql.Int, semana)
      .input("producao_real", sql.Int, producao_real)
      .input("qtd_perda", sql.Int, qtd_perda)
      .input("inicio", sql.VarChar(8), formattedInicio)
      .input("final", sql.VarChar(8), formattedFinal)
      .input("resp_setor", sql.VarChar(50), resp_setor)
      .input("quantidade_defeitos", sql.Int, quantidade_defeitos);

    const resultProducao = await requestProducao.query(queryInsertProducao);
    const newId = resultProducao.recordset[0].newId;

    /* ---------- DEFEITOS ---------- */
    if (defeitos.length) {
      for (const { posto, falha, posicao_mecanica, quantidade } of defeitos) {
        await new sql.Request(transaction)
          .input("producao_id", sql.Int, newId)
          .input("posto", sql.VarChar(50), posto || null)
          .input("falha", sql.VarChar(50), falha || null)
          .input("posicao_mecanica", sql.VarChar(100), posicao_mecanica || null)
          .input("quantidade", sql.Int, quantidade || 0)
          .query(`
            INSERT INTO dbo.producao_defeitos
            (producao_id, posto, falha, posicao_mecanica, quantidade)
            VALUES (@producao_id,@posto,@falha,@posicao_mecanica,@quantidade)
          `);
      }
    }

    /* ---------- PARADAS ---------- */
    if (paradas.length) {
      for (const p of paradas) {
        const {
          t_parada,
          parada_em_seg,
          origem,
          codigo_de_parada,
          descricao_da_parada,
          observacao: observacaoParada,
          responsavel_setor_parada
        } = p;

        await new sql.Request(transaction)
          .input("producao_id", sql.Int, newId)
          .input("t_parada", sql.Int, t_parada)
          .input("parada_em_seg", sql.Int, parada_em_seg)
          .input("origem", sql.VarChar(100), origem)
          .input("codigo_de_parada", sql.VarChar(20), codigo_de_parada)
          .input("descricao_da_parada", sql.VarChar(sql.MAX), descricao_da_parada)
          .input("observacao", sql.VarChar(sql.MAX), observacaoParada || null)
          .input("responsavel_setor_parada", sql.VarChar(50), responsavel_setor_parada || null)
          .query(`
            INSERT INTO dbo.producao_paradas
            (producao_id, t_parada, parada_em_seg, origem, codigo_de_parada,
             descricao_da_parada, observacao, responsavel_setor_paradas)
            VALUES
            (@producao_id, @t_parada, @parada_em_seg, @origem,
             @codigo_de_parada, @descricao_da_parada, @observacao,
             @responsavel_setor_parada)
          `);
      }
    }

    await transaction.commit();
    res.status(201).json({ message: "Dados salvos com sucesso!", producao_id: newId });
  } catch (err) {
    console.error("Erro ao salvar dados (POST):", err);
    if (transaction._aborted === false) await transaction.rollback();
    res.status(500).json({ message: "Erro ao salvar dados", error: err.message });
  }
});

/** ===================================================================
 *  GET / - Lista todos de dbo.producao
 * =================================================================== */
router.get("/", async (_, res) => {
  try {
    const query = "SELECT * FROM dbo.producao ORDER BY id DESC";
    const result = await new sql.Request().query(query);
    res.status(200).json(result.recordset);
  } catch (error) {
    console.error("Erro ao buscar registros (GET /):", error);
    res.status(500).json({ message: "Erro ao buscar registros", error: error.message });
  }
});

/** ===================================================================
 *  GET /verifica-existencia - Verifica duplicidade (ou busca um registro)
 * =================================================================== */
router.get("/verifica-existencia", async (req, res) => {
  try {
    const { data, setor, linha, inicio, final, modelos } = req.query;

    const formattedInicio = validateAndFormatTime(inicio);
    const formattedFinal = validateAndFormatTime(final);

    const request = new sql.Request();
    request
      .input("data", sql.Date, data)
      .input("setor", sql.VarChar(50), setor)
      .input("linha", sql.VarChar(50), linha)
      .input("inicio", sql.VarChar(8), formattedInicio)
      .input("final", sql.VarChar(8), formattedFinal);

    let query = `
      SELECT TOP 1 *
      FROM dbo.producao
      WHERE data=@data AND setor=@setor AND linha=@linha
        AND inicio=@inicio AND final=@final`;

    if (modelos) {
      query += " AND modelos=@modelos";
      request.input("modelos", sql.VarChar(100), modelos);
    }

    const result = await request.query(query);
    if (result.recordset.length) {
      res.json({ existe: true, dados: result.recordset[0] });
    } else {
      res.json({ existe: false, message: "Nenhum registro encontrado." });
    }
  } catch (error) {
    console.error("Erro ao verificar existência:", error);
    res.status(500).json({ message: "Ocorreu um erro no servidor.", error: error.message });
  }
});

/** ===================================================================
 *  GET /meta-hora - Busca metas_producao
 * =================================================================== */
router.get("/meta-hora", async (req, res) => {
  try {
    const { data, setor, linha, inicio, final } = req.query;
    if (!data || !setor || !linha || !inicio || !final) {
      return res.status(400).json({ message: "Parâmetros obrigatórios ausentes." });
    }

    const formattedInicio = validateAndFormatTime(inicio);
    const formattedFinal = validateAndFormatTime(final);

    const pool = await getPool();
    const request = pool.request();
    request
      .input("data", sql.Date, data)
      .input("setor", sql.VarChar(50), setor)
      .input("linha", sql.VarChar(50), linha)
      .input("inicio", sql.VarChar, formattedInicio)
      .input("final", sql.VarChar, formattedFinal);

    const query = `
      SELECT meta_hora, modelo, cliente, turno, inicio, final
      FROM dbo.metas_producao
      WHERE data=@data AND setor=@setor AND linha=@linha
        AND inicio=@inicio AND final=@final
      ORDER BY meta_hora DESC`;

    const result = await request.query(query);
    if (!result.recordset.length) {
      return res.status(404).json({ message: "Nenhum registro encontrado." });
    }

    const cleaned = result.recordset.map((row) => ({
      meta_hora: row.meta_hora,
      modelo: cleanModelString(row.modelo),
      cliente: row.cliente,
      turno: row.turno,
      inicio: row.inicio,
      final: row.final,
    }));

    res.status(200).json(cleaned);
  } catch (error) {
    console.error("Erro no endpoint meta-hora:", error);
    res.status(500).json({ message: "Erro no endpoint meta-hora", error: error.message });
  }
});

/** ===================================================================
 *  GET /verificar - Endpoint custom
 * =================================================================== */
router.get("/verificar", async (req, res) => {
  const { setor, linha, turno, data } = req.query;
  const baseDate = new Date(data);
  const nextDay = new Date(baseDate);
  nextDay.setDate(nextDay.getDate() + 1);

  const dataStringBase = baseDate.toISOString().split("T")[0];
  const dataStringNext = nextDay.toISOString().split("T")[0];

  try {
    const pool = await getPool();
    const request = pool.request();
    request
      .input("setor", sql.VarChar(50), setor)
      .input("linha", sql.VarChar(50), linha)
      .input("turno", sql.VarChar(50), turno)
      .input("dataBase", sql.Date, dataStringBase)
      .input("dataNext", sql.Date, dataStringNext);

    let query;
    if (turno === "2º Turno") {
      query = `
        SELECT inicio, final, meta_hora, modelos, familia, descricao, data
        FROM dbo.producao
        WHERE setor=@setor AND linha=@linha AND turno=@turno
          AND ((data=@dataBase AND inicio>='17:00')
               OR (data=@dataNext AND inicio<'03:00'))
        ORDER BY data, inicio`;
    } else {
      query = `
        SELECT inicio, final, meta_hora, modelos, familia, descricao, data
        FROM dbo.producao
        WHERE setor=@setor AND linha=@linha AND turno=@turno AND data=@dataBase
        ORDER BY data, inicio`;
    }

    const result = await request.query(query);

    const grouped = result.recordset.reduce((acc, item) => {
      const fmt = (v) => {
        const d = new Date(v);
        return `${String(d.getUTCHours()).padStart(2,"0")}:${String(d.getUTCMinutes()).padStart(2,"0")}`;
      };
      const horario = `${fmt(item.inicio)} - ${fmt(item.final)}`;
      if (!acc[horario]) acc[horario] = { horario, data: item.data?.toISOString().split("T")[0], opcoes: [] };
      const modelo = cleanModelString(item.modelos || "");
      if (modelo && !acc[horario].opcoes.some((o) => o.modelo === modelo)) {
        acc[horario].opcoes.push({
          modelo,
          meta_hora: item.meta_hora,
          familia: item.familia || "",
          descricao: item.descricao || "",
        });
      }
      return acc;
    }, {});

    res.status(200).json({ data: Object.values(grouped) });
  } catch (error) {
    console.error("Erro ao buscar dados (verificar):", error);
    res.status(500).json({ message: "Erro ao buscar dados", error: error.message });
  }
});

/** ===================================================================
 *  GET /:id - Buscar registro por ID, incluindo defeitos e paradas
 * =================================================================== */
router.get("/:id", async (req, res) => {
  try {
    const { id } = req.params;
    const pool = await getPool();

    /* produção */
    const resultProducao = await pool
      .request()
      .input("id", sql.Int, id)
      .query("SELECT * FROM dbo.producao WHERE id=@id");
    if (!resultProducao.recordset.length) {
      return res.status(404).json({ message: "Registro não encontrado" });
    }
    const producao = resultProducao.recordset[0];

    /* defeitos */
    producao.defeitos = (
      await pool
        .request()
        .input("producao_id", sql.Int, id)
        .query(`
          SELECT id,posto,falha,posicao_mecanica,quantidade
          FROM dbo.producao_defeitos
          WHERE producao_id=@producao_id
          ORDER BY id`)
    ).recordset;

    /* paradas */
    producao.paradas = (
      await pool
        .request()
        .input("producao_id", sql.Int, id)
        .query(`
          SELECT id,t_parada,parada_em_seg,origem,codigo_de_parada,
                 descricao_da_parada,observacao,responsavel_setor_paradas
          FROM dbo.producao_paradas
          WHERE producao_id=@producao_id
          ORDER BY id`)
    ).recordset;

    res.json(producao);
  } catch (error) {
    console.error("Erro ao buscar registro por ID:", error);
    res.status(500).json({ message: "Erro ao buscar registro", error: error.message });
  }
});

/** ===================================================================
 *  PUT /:id - Atualizar registro em dbo.producao + defeitos + paradas
 * =================================================================== */
router.put("/:id", async (req, res) => {
  const pool = await getPool();
  const transaction = new sql.Transaction(pool);

  try {
    const { id } = req.params;
    const {
      data,
      setor,
      linha,
      maquina,
      modelos,
      familia,
      turno,
      semana,
      producao_real,
      qtd_perda,
      inicio,
      final,
      resp_setor,
      quantidade_defeitos,
      defeitos = [],
      paradas = []
    } = req.body;

    const formattedInicio = validateAndFormatTime(inicio);
    const formattedFinal = validateAndFormatTime(final);

    await transaction.begin();

    /* ---------- UPDATE produção ---------- */
    const requestUpdate = new sql.Request(transaction);
    requestUpdate
      .input("id", sql.Int, id)
      .input("data", sql.Date, data)
      .input("setor", sql.VarChar(50), setor)
      .input("linha", sql.VarChar(50), linha)
      .input("maquina", sql.VarChar(50), maquina || null)
      .input("modelos", sql.VarChar(100), modelos)
      .input("familia", sql.VarChar(250), familia)
      .input("turno", sql.VarChar(20), turno)
      .input("semana", sql.Int, semana)
      .input("producao_real", sql.Int, producao_real)
      .input("qtd_perda", sql.Int, qtd_perda)
      .input("inicio", sql.VarChar(8), formattedInicio)
      .input("final", sql.VarChar(8), formattedFinal)
      .input("resp_setor", sql.VarChar(50), resp_setor)
      .input("quantidade_defeitos", sql.Int, quantidade_defeitos);

    const result = await requestUpdate.query(`
      UPDATE dbo.producao
      SET data=@data,setor=@setor,linha=@linha,maquina=@maquina,
          modelos=@modelos,familia=@familia,turno=@turno,semana=@semana,
          producao_real=@producao_real,qtd_perda=@qtd_perda,
          inicio=@inicio,final=@final,resp_setor=@resp_setor,
          quantidade_defeitos=@quantidade_defeitos
      WHERE id=@id`);
    if (!result.rowsAffected[0]) {
      await transaction.rollback();
      return res.status(404).json({ message: "Registro não encontrado para atualização" });
    }

    /* limpa defeitos */
    await new sql.Request(transaction)
      .input("producao_id", sql.Int, id)
      .query("DELETE FROM dbo.producao_defeitos WHERE producao_id=@producao_id");

    /* recria defeitos */
    for (const { posto, falha, posicao_mecanica, quantidade } of defeitos) {
      await new sql.Request(transaction)
        .input("producao_id", sql.Int, id)
        .input("posto", sql.VarChar(50), posto || null)
        .input("falha", sql.VarChar(50), falha || null)
        .input("posicao_mecanica", sql.VarChar(100), posicao_mecanica || null)
        .input("quantidade", sql.Int, quantidade || 0)
        .query(`
          INSERT INTO dbo.producao_defeitos
          (producao_id,posto,falha,posicao_mecanica,quantidade)
          VALUES (@producao_id,@posto,@falha,@posicao_mecanica,@quantidade)
        `);
    }

    /* limpa paradas */
    await new sql.Request(transaction)
      .input("producao_id", sql.Int, id)
      .query("DELETE FROM dbo.producao_paradas WHERE producao_id=@producao_id");

    /* recria paradas */
    for (const p of paradas) {
      const {
        t_parada,
        parada_em_seg,
        origem,
        codigo_de_parada,
        descricao_da_parada,
        observacao: observacaoParada,
        responsavel_setor_parada
      } = p;

      await new sql.Request(transaction)
        .input("producao_id", sql.Int, id)
        .input("t_parada", sql.Int, t_parada)
        .input("parada_em_seg", sql.Int, parada_em_seg)
        .input("origem", sql.VarChar(100), origem)
        .input("codigo_de_parada", sql.VarChar(20), codigo_de_parada)
        .input("descricao_da_parada", sql.VarChar(sql.MAX), descricao_da_parada)
        .input("observacao", sql.VarChar(sql.MAX), observacaoParada || null)
        .input("responsavel_setor_parada", sql.VarChar(50), responsavel_setor_parada || null)
        .query(`
          INSERT INTO dbo.producao_paradas
          (producao_id,t_parada,parada_em_seg,origem,codigo_de_parada,
           descricao_da_parada,observacao,responsavel_setor_paradas)
          VALUES
          (@producao_id,@t_parada,@parada_em_seg,@origem,@codigo_de_parada,
           @descricao_da_parada,@observacao,@responsavel_setor_parada)
        `);
    }

    await transaction.commit();
    res.json({ message: "Dados atualizados com sucesso!" });
  } catch (error) {
    console.error("Erro ao atualizar dados (PUT /:id):", error);
    if (transaction._aborted === false) await transaction.rollback();
    res.status(500).json({ message: "Erro ao atualizar dados", error: error.message });
  }
});

/** ===================================================================
 *  PATCH /:id/oqc - Atualizar apenas o campo OQC
 * =================================================================== */
router.patch("/:id/oqc", async (req, res) => {
  try {
    const { id } = req.params;
    const { oqc } = req.body;

    const pool = await getPool();
    const rows = (
      await pool
        .request()
        .input("id", sql.Int, id)
        .input("oqc", sql.VarChar(50), oqc)
        .query("UPDATE dbo.producao SET oqc=@oqc WHERE id=@id")
    ).rowsAffected[0];

    if (!rows) return res.status(404).json({ message: "Registro não encontrado." });
    res.json({ message: "OQC atualizado com sucesso!" });
  } catch (error) {
    console.error("Erro ao atualizar OQC:", error);
    res.status(500).json({ message: "Erro ao atualizar OQC", error: error.message });
  }
});

/** ===================================================================
 *  GET /ranking - Ranking de produtividade
 * =================================================================== */
router.get("/ranking", async (_, res) => {
  try {
    const pool = await getPool();
    const result = await pool.request().query(`
      SELECT linha, SUM(producao_real) AS totalProducao, COUNT(*) AS registros
      FROM dbo.producao
      GROUP BY linha
      ORDER BY totalProducao DESC`);
    res.status(200).json(result.recordset);
  } catch (error) {
    console.error("Erro ao buscar ranking de produtividade:", error);
    res.status(500).json({ message: "Erro ao buscar ranking", error: error.message });
  }
});

/** ===================================================================
 *  GET /oqc-list - lista apenas campos do OQC
 * =================================================================== */
router.get("/oqc-list", async (_, res) => {
  try {
    const query = `
      SELECT id, data, setor, linha, inicio, final, oqc
      FROM dbo.producao
      ORDER BY id DESC`;
    const pool = await getPool();
    const result = await pool.request().query(query);
    res.status(200).json(result.recordset);
  } catch (error) {
    console.error("Erro ao buscar OQC:", error);
    res.status(500).json({ message: "Erro ao buscar OQC", error: error.message });
  }
});

/** ===================================================================
 *  GET /relatorio-produtividade - Relatório de Produtividade
 * =================================================================== */
router.get("/relatorio-produtividade", async (req, res) => {
  try {
    const { cliente, setor, dataIni, dataFim } = req.query;
    if (!cliente || !setor || !dataIni || !dataFim) {
      return res.status(400).json({ message: "Parâmetros obrigatórios: cliente, setor, dataIni, dataFim." });
    }

    const pool = await getPool();
    const request = pool.request();
    request
      .input("cliente", sql.VarChar(50), cliente)
      .input("setor",   sql.VarChar(50), setor)
      .input("dataIni", sql.DateTime, new Date(`${dataIni}T00:00:00`))
      .input("dataFim", sql.DateTime, new Date(`${dataFim}T23:59:59`))
      .input("detalock", sql.DateTime, new Date ($$/$$/$$) );

    const query = `
      SELECT CONVERT(VARCHAR(10), p.hora_producao, 23) AS dia_producao,
             p.modelo,
             SUM(p.quantidade) AS total_produzido,
             MIN(p.hora_producao) AS primeira_leitura,
             MAX(p.hora_producao) AS ultima_leitura,
             mp.meta_hora,
             DATEDIFF(HOUR, MIN(p.hora_producao), MAX(p.hora_producao)) AS horas_produzidas
      FROM dbo.producao p
      INNER JOIN dbo.metas_producao mp
             ON mp.modelo = p.modelo
            AND mp.cliente = p.cliente
            AND mp.setor = p.setor
      WHERE p.cliente=@cliente
        AND p.setor=@setor
        AND p.hora_producao BETWEEN @dataIni AND @dataFim
      GROUP BY CONVERT(VARCHAR(10), p.hora_producao, 23),
               p.modelo, mp.meta_hora
      ORDER BY dia_producao, p.modelo`;

    const rows = (await request.query(query)).recordset;

    const resposta = rows.map((r) => ({
      dia_producao:     r.dia_producao,
      modelo:           r.modelo,
      total_produzido:  r.total_produzido,
      meta_hora:        r.meta_hora,
      horas_produzidas: r.horas_produzidas,
      primeira_leitura: r.primeira_leitura,
      ultima_leitura:   r.ultima_leitura,
    }));

    res.status(200).json(resposta);
  } catch (error) {
    console.error("Erro no relatório de produtividade:", error);
    res.status(500).json({ message: "Erro ao gerar relatório", error: error.message });
  }
});

module.exports = router;
