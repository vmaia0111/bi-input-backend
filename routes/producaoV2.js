

const express = require("express");
const router = express.Router();
const { sql, getPool } = require("../database");


router.post("/", async (req, res) => {
  let transaction;
  try {
    const pool = getPool();
    transaction = new sql.Transaction(pool);

    
    const {
      data,
      setor,
      linha,
      maquina,
      familia,
      turno,
      semana,
      producao_real,
      qtd_perda,
      inicio,
      final,
      t_parada,
      parada_em_seg,
      origem,
      codigo_de_parada,
      descricao_da_parada,
      resp_setor,
      oqc,
      quantidade_defeitos,
      modelos = [],
    } = req.body;

    if (!data || !setor || !linha || !turno || !inicio || !final) {
      return res.status(400).json({
        message: "Campos obrigatórios ausentes (data, setor, linha, turno, inicio, final).",
      });
    }

    await transaction.begin();

   
    const insertProducaoRequest = new sql.Request(transaction);
    insertProducaoRequest
      .input("data", sql.Date, data)
      .input("setor", sql.VarChar(50), setor)
      .input("linha", sql.VarChar(50), linha)
      .input("maquina", sql.VarChar(50), maquina || null)
      .input("familia", sql.VarChar(250), familia || null)
      .input("turno", sql.VarChar(20), turno)
      .input("semana", sql.Int, semana || null)
      .input("producao_real", sql.Decimal(10, 2), producao_real || 0)
      .input("qtd_perda", sql.Decimal(10, 2), qtd_perda || 0)
      .input("inicio", sql.VarChar(8), inicio)
      .input("final", sql.VarChar(8), final)
      .input("t_parada", sql.Int, t_parada || 0)
      .input("parada_em_seg", sql.Int, parada_em_seg || 0)
      .input("origem", sql.VarChar(100), origem || null)
      .input("codigo_de_parada", sql.VarChar(20), codigo_de_parada || null)
      .input("descricao_da_parada", sql.VarChar(255), descricao_da_parada || null)
      .input("resp_setor", sql.VarChar(50), resp_setor || null)
      .input("oqc", sql.VarChar(50), oqc || null)
      .input("quantidade_defeitos", sql.Int, quantidade_defeitos || 0);

    const insertProducaoQuery = `
      INSERT INTO dbo.producao_v2 (
        data, setor, linha, maquina, familia,
        turno, semana, producao_real, qtd_perda, inicio,
        final, t_parada, parada_em_seg, origem, codigo_de_parada,
        descricao_da_parada, resp_setor, oqc, quantidade_defeitos
      )
      OUTPUT INSERTED.id
      VALUES (
        @data, @setor, @linha, @maquina, @familia,
        @turno, @semana, @producao_real, @qtd_perda, @inicio,
        @final, @t_parada, @parada_em_seg, @origem, @codigo_de_parada,
        @descricao_da_parada, @resp_setor, @oqc, @quantidade_defeitos
      )
    `;

    const producaoResult = await insertProducaoRequest.query(insertProducaoQuery);
    const producaoId = producaoResult.recordset[0].id;

    // ========== 2) Inserir múltiplos modelos em producao_modelos_v2 ==========
    for (const m of modelos) {
      const {
        modelo,
        familia_modelo,
        producao_real_modelo,
        descricao,
      } = m;

      const insertModeloRequest = new sql.Request(transaction);
      insertModeloRequest
        .input("producao_id", sql.Int, producaoId)
        .input("modelo", sql.VarChar(100), modelo || null)
        .input("familia_modelo", sql.VarChar(250), familia_modelo || null)
        .input("producao_real_modelo", sql.Decimal(10, 2), producao_real_modelo || 0)
        .input("descricao", sql.VarChar(255), descricao || null);

      const insertModeloQuery = `
        INSERT INTO dbo.producao_modelos_v2 (
          producao_id, modelo, familia_modelo, producao_real_modelo, descricao
        )
        VALUES (
          @producao_id, @modelo, @familia_modelo, @producao_real_modelo, @descricao
        )
      `;
      await insertModeloRequest.query(insertModeloQuery);
    }

    await transaction.commit();
    return res
      .status(201)
      .json({ message: "Produção V2 criada com sucesso!" });
  } catch (error) {
    console.error("Erro ao criar produção V2:", error);
    if (transaction) {
      await transaction.rollback();
    }
    return res
      .status(500)
      .json({ message: "Erro ao criar produção V2.", error: error.message });
  }
});

/**
 * GET /api/v2/producao
 * Lista todos os registros em dbo.producao_v2 e carrega seus modelos de producao_modelos_v2
 * Filtros opcionais: ?data=YYYY-MM-DD&setor=...&linha=...
 */
router.get("/", async (req, res) => {
  try {
    const pool = getPool();
    const request = pool.request();

    const { data, setor, linha } = req.query;

    let query = "SELECT * FROM dbo.producao_v2 WHERE 1=1";
    if (data) {
      query += " AND data = @data";
      request.input("data", sql.Date, data);
    }
    if (setor) {
      query += " AND setor = @setor";
      request.input("setor", sql.VarChar(50), setor);
    }
    if (linha) {
      query += " AND linha = @linha";
      request.input("linha", sql.VarChar(50), linha);
    }

    query += " ORDER BY id DESC";

    const producaoResult = await request.query(query);
    const producaoList = producaoResult.recordset;

    // Para cada registro de producao_v2, busca seus modelos
    const output = [];
    for (const prod of producaoList) {
      const modelosReq = pool.request();
      modelosReq.input("producao_id", sql.Int, prod.id);

      const modelosResult = await modelosReq.query(`
        SELECT * FROM dbo.producao_modelos_v2
        WHERE producao_id = @producao_id
        ORDER BY id
      `);

      output.push({
        ...prod,
        modelos: modelosResult.recordset,
      });
    }

    return res.status(200).json(output);
  } catch (error) {
    console.error("Erro ao buscar producao V2:", error);
    return res
      .status(500)
      .json({ message: "Erro ao buscar produção V2.", error: error.message });
  }
});

/**
 * GET /api/v2/producao/:id
 * Retorna um registro específico (producao_v2) e seus modelos
 */
router.get("/:id", async (req, res) => {
  try {
    const { id } = req.params;
    const pool = getPool();

    const prodReq = pool.request();
    prodReq.input("id", sql.Int, id);

    const prodQuery = `
      SELECT * FROM dbo.producao_v2
      WHERE id = @id
    `;
    const prodResult = await prodReq.query(prodQuery);

    if (prodResult.recordset.length === 0) {
      return res.status(404).json({ message: "Registro não encontrado (V2)." });
    }
    const producaoItem = prodResult.recordset[0];

    // Buscar modelos
    const modelosReq = pool.request();
    modelosReq.input("producao_id", sql.Int, id);
    const modelosResult = await modelosReq.query(`
      SELECT * FROM dbo.producao_modelos_v2
      WHERE producao_id = @producao_id
      ORDER BY id
    `);

    return res.status(200).json({
      ...producaoItem,
      modelos: modelosResult.recordset,
    });
  } catch (error) {
    console.error("Erro ao buscar por ID (V2):", error);
    return res.status(500).json({
      message: "Erro ao buscar registro V2.",
      error: error.message,
    });
  }
});

/**
 * PUT /api/v2/producao/:id
 * Atualiza um registro (producao_v2) e recria (ou atualiza) seus modelos.
 * Neste exemplo, vamos APAGAR todos os modelos existentes e inserir de novo.
 * Se quiser atualização individual, precisaria de mais lógica.
 */
router.put("/:id", async (req, res) => {
  let transaction;
  try {
    const { id } = req.params;
    const {
      data,
      setor,
      linha,
      maquina,
      familia,
      turno,
      semana,
      producao_real,
      qtd_perda,
      inicio,
      final,
      t_parada,
      parada_em_seg,
      origem,
      codigo_de_parada,
      descricao_da_parada,
      resp_setor,
      oqc,
      quantidade_defeitos,
      modelos = [],
    } = req.body;

    if (!data || !setor || !linha || !turno || !inicio || !final) {
      return res.status(400).json({
        message: "Campos obrigatórios ausentes no body (V2).",
      });
    }

    const pool = getPool();
    transaction = new sql.Transaction(pool);
    await transaction.begin();

    // 1) Atualizar registro principal em producao_v2
    const updateReq = new sql.Request(transaction);
    updateReq
      .input("id", sql.Int, id)
      .input("data", sql.Date, data)
      .input("setor", sql.VarChar(50), setor)
      .input("linha", sql.VarChar(50), linha)
      .input("maquina", sql.VarChar(50), maquina || null)
      .input("familia", sql.VarChar(250), familia || null)
      .input("turno", sql.VarChar(20), turno)
      .input("semana", sql.Int, semana || null)
      .input("producao_real", sql.Decimal(10,2), producao_real || 0)
      .input("qtd_perda", sql.Decimal(10,2), qtd_perda || 0)
      .input("inicio", sql.VarChar(8), inicio)
      .input("final", sql.VarChar(8), final)
      .input("t_parada", sql.Int, t_parada || 0)
      .input("parada_em_seg", sql.Int, parada_em_seg || 0)
      .input("origem", sql.VarChar(100), origem || null)
      .input("codigo_de_parada", sql.VarChar(20), codigo_de_parada || null)
      .input("descricao_da_parada", sql.VarChar(255), descricao_da_parada || null)
      .input("resp_setor", sql.VarChar(50), resp_setor || null)
      .input("oqc", sql.VarChar(50), oqc || null)
      .input("quantidade_defeitos", sql.Int, quantidade_defeitos || 0);

    const updateQuery = `
      UPDATE dbo.producao_v2
      SET
        data = @data,
        setor = @setor,
        linha = @linha,
        maquina = @maquina,
        familia = @familia,
        turno = @turno,
        semana = @semana,
        producao_real = @producao_real,
        qtd_perda = @qtd_perda,
        inicio = @inicio,
        final = @final,
        t_parada = @t_parada,
        parada_em_seg = @parada_em_seg,
        origem = @origem,
        codigo_de_parada = @codigo_de_parada,
        descricao_da_parada = @descricao_da_parada,
        resp_setor = @resp_setor,
        oqc = @oqc,
        quantidade_defeitos = @quantidade_defeitos
      WHERE id = @id
    `;

    const updateResult = await updateReq.query(updateQuery);
    if (updateResult.rowsAffected[0] === 0) {
      await transaction.rollback();
      return res.status(404).json({ message: "Registro não encontrado (V2)." });
    }

    // 2) Apagar todos os modelos antigos
    const delReq = new sql.Request(transaction);
    delReq.input("producao_id", sql.Int, id);
    await delReq.query(`
      DELETE FROM dbo.producao_modelos_v2
      WHERE producao_id = @producao_id
    `);

    // 3) Inserir novamente os modelos atualizados
    for (const m of modelos) {
      const {
        modelo,
        familia_modelo,
        producao_real_modelo,
        descricao,
      } = m;

      const insertModeloReq = new sql.Request(transaction);
      insertModeloReq
        .input("producao_id", sql.Int, id)
        .input("modelo", sql.VarChar(100), modelo || null)
        .input("familia_modelo", sql.VarChar(250), familia_modelo || null)
        .input("producao_real_modelo", sql.Decimal(10, 2), producao_real_modelo || 0)
        .input("descricao", sql.VarChar(255), descricao || null);

      await insertModeloReq.query(`
        INSERT INTO dbo.producao_modelos_v2 (
          producao_id, modelo, familia_modelo, producao_real_modelo, descricao
        )
        VALUES (@producao_id, @modelo, @familia_modelo, @producao_real_modelo, @descricao)
      `);
    }

    await transaction.commit();
    return res
      .status(200)
      .json({ message: "Produção V2 atualizada com sucesso!" });
  } catch (error) {
    console.error("Erro ao atualizar produção V2:", error);
    if (transaction) await transaction.rollback();
    return res
      .status(500)
      .json({ message: "Erro ao atualizar Produção V2.", error: error.message });
  }
});

/**
 * GET /api/v2/producao/verifica-existencia
 * Verifica se já existe um registro em producao_v2 com
 * data, setor, linha, inicio, final iguais.
 */
router.get("/verifica-existencia", async (req, res) => {
  try {
    const { data, setor, linha, inicio, final } = req.query;
    const pool = getPool();

    const checkReq = pool.request();
    checkReq
      .input("data", sql.Date, data)
      .input("setor", sql.VarChar(50), setor)
      .input("linha", sql.VarChar(50), linha)
      .input("inicio", sql.VarChar(8), inicio)
      .input("final", sql.VarChar(8), final);

    const query = `
      SELECT TOP 1 *
      FROM dbo.producao_v2
      WHERE data = @data
        AND setor = @setor
        AND linha = @linha
        AND inicio = @inicio
        AND final = @final
    `;
    const result = await checkReq.query(query);

    if (result.recordset.length > 0) {
      return res.json({
        existe: true,
        dados: result.recordset[0],
      });
    } else {
      return res.json({
        existe: false,
        message: "Não existe registro V2 com esses parâmetros.",
      });
    }
  } catch (error) {
    console.error("Erro ao verificar existência (V2):", error);
    return res
      .status(500)
      .json({ message: "Erro interno (V2).", error: error.message });
  }
});

module.exports = router;
