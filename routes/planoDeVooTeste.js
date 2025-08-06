
const express = require("express");
const { sql, getPool } = require("../database");

const router = express.Router();


router.post("/", async (req, res) => {
  const { payload: metas, justificativa } = req.body;
  console.log("Payload recebido no backend:", metas);

  let transaction;
  try {
    if (!Array.isArray(metas) || metas.length === 0) {
      console.error("Payload inválido ou vazio.");
      return res
        .status(400)
        .json({ message: "O payload deve ser uma lista de metas." });
    }

    const pool = getPool();
    transaction = new sql.Transaction(pool);
    await transaction.begin();

    for (const meta of metas) {
      const {
        id, // Se existir, faremos UPDATE
        setor,
        linha,
        meta_hora,
        total_meta_hora,
        inicio,
        final,
        data,
        turno,
        modelo,
        cliente,
        descricao,
        tempo_disponivel, // <- Adicionando este campo do payload
      } = meta;

      // Validação mínima
      if (!setor || !linha || !inicio || !final || meta_hora === undefined) {
        console.error("Campos obrigatórios estão faltando:", meta);
        return res
          .status(400)
          .json({ message: "Campos obrigatórios estão faltando." });
      }
      if (isNaN(parseFloat(meta_hora)) || parseFloat(meta_hora) < 0) {
        console.error("Erro: Meta Hora inválida:", meta_hora);
        return res.status(400).json({
          message: "Meta Hora deve ser um número válido e não negativo.",
        });
      }

      // Arredonda os valores para inteiros
      const metaHoraArredondada = Math.round(parseFloat(meta_hora)) || 0;
      const totalMetaHoraArredondada = Math.round(
        parseFloat(total_meta_hora)
      ) || 0;

      // Converte o tempo_disponivel para inteiro, se existir
      const tempoDisponivelInt = tempo_disponivel
        ? parseInt(tempo_disponivel, 10)
        : null;

      const requestTx = new sql.Request(transaction);
      requestTx.input("setor", sql.VarChar(50), setor.trim());
      requestTx.input("linha", sql.VarChar(50), linha.trim());
      requestTx.input("meta_hora", sql.Int, metaHoraArredondada);
      requestTx.input("total_meta_hora", sql.Int, totalMetaHoraArredondada);
      requestTx.input("inicio", sql.VarChar(8), inicio);
      requestTx.input("final", sql.VarChar(8), final);
      requestTx.input("data", sql.Date, data);
      requestTx.input("turno", sql.VarChar(50), turno.trim());
      requestTx.input(
        "modelo",
        sql.NVarChar,
        modelo ? JSON.stringify(modelo) : null
      );
      requestTx.input("cliente", sql.VarChar(100), cliente ? cliente.trim() : null);
      requestTx.input("descricao", sql.VarChar(255), descricao ? descricao.trim() : null);
      requestTx.input(
        "justificativa",
        sql.VarChar(255),
        justificativa ? justificativa.trim() : "Sem justificativa"
      );
      requestTx.input("tempo_disponivel", sql.Int, tempoDisponivelInt);

      if (id) {
        requestTx.input("id", sql.Int, id);
        const updateQuery = `
          UPDATE dbo.metas_producao
          SET
            setor = @setor,
            linha = @linha,
            meta_hora = @meta_hora,
            total_meta_hora = @total_meta_hora,
            inicio = @inicio,
            final = @final,
            data = @data,
            turno = @turno,
            modelo = @modelo,
            cliente = @cliente,
            descricao = @descricao,
            justificativa = @justificativa,
            tempo_disponivel = @tempo_disponivel
          WHERE id = @id
        `;
        await requestTx.query(updateQuery);
      } else {
        const insertQuery = `
          INSERT INTO dbo.metas_producao
            (setor, linha, meta_hora, total_meta_hora, inicio, final, data, turno, modelo, cliente, descricao, justificativa, tempo_disponivel)
          VALUES
            (@setor, @linha, @meta_hora, @total_meta_hora, @inicio, @final, @data, @turno, @modelo, @cliente, @descricao, @justificativa, @tempo_disponivel)
        `;
        await requestTx.query(insertQuery);
      }
    }

    await transaction.commit();
    console.log("Transação concluída com sucesso!");
    return res
      .status(201)
      .json({ message: "Metas de produção salvas/atualizadas com sucesso!" });
  } catch (error) {
    console.error("Erro ao salvar metas de produção:", error);
    if (transaction) {
      try {
        await transaction.rollback();
        console.log("Transação revertida com sucesso.");
      } catch (rollbackError) {
        console.error("Erro ao reverter a transação:", rollbackError);
      }
    }
    return res
      .status(500)
      .json({ message: "Erro ao salvar metas de produção.", error: error.message });
  }
});

/**
 * [GET] /api/plano-de-voo/produtos
 * Retorna a lista de produtos para popular o Select no front-end.
 * Certifique-se de que o endpoint de produtos retorne também o campo `producao_por_hora`
 */
router.get("/produtos", async (req, res) => {
  try {
    const pool = getPool();
    const request = pool.request();

    const result = await request.query(`
      SELECT 
          id,
          filial,
          cliente,
          produto,
          descricao,
          producao_por_hora
      FROM dbo.produtos
      ORDER BY id
    `);

    return res.status(200).json(result.recordset);
  } catch (error) {
    console.error("Erro ao buscar produtos:", error);
    return res.status(500).json({ message: "Erro ao buscar produtos." });
  }
});


router.get("/verificar", async (req, res) => {
  const { setor, linha, turno, data } = req.query;
  const baseDate = new Date(data);
  const nextDay = new Date(baseDate);
  nextDay.setDate(nextDay.getDate() + 1);

  const dataStringBase = baseDate.toISOString().split("T")[0];
  const dataStringNext = nextDay.toISOString().split("T")[0];

  try {
    const pool = getPool();
    const request = pool.request();

    request.input("setor", sql.VarChar(50), setor);
    request.input("linha", sql.VarChar(50), linha);
    request.input("turno", sql.VarChar(50), turno);
    request.input("dataBase", sql.Date, dataStringBase);
    request.input("dataNext", sql.Date, dataStringNext);

    let query;
    if (turno === "2º Turno") {
      query = `
        SELECT
          id,
          inicio,
          final,
          meta_hora,
          modelo,
          cliente,
          descricao,
          data,
          tempo_disponivel
        FROM dbo.metas_producao
        WHERE 
          setor = @setor
          AND linha = @linha
          AND turno = @turno
          AND (
            (data = @dataBase AND inicio >= '17:00')
            OR
            (data = @dataNext AND inicio < '03:00')
          )
        ORDER BY data, inicio
      `;
    } else {
      query = `
        SELECT
          id,
          inicio,
          final,
          meta_hora,
          modelo,
          cliente,
          descricao,
          data,
          tempo_disponivel
        FROM dbo.metas_producao
        WHERE 
          setor = @setor
          AND linha = @linha
          AND turno = @turno
          AND data = @dataBase
        ORDER BY data, inicio
      `;
    }

    const result = await request.query(query);

    
    const formatTime = (timeValue) => {
      
      const dateObj = new Date(`1970-01-01T${timeValue}`);
      const hours = dateObj.getUTCHours().toString().padStart(2, "0");
      const minutes = dateObj.getUTCMinutes().toString().padStart(2, "0");
      return `${hours}:${minutes}`;
    };

    const formattedResult = result.recordset.map((item) => {
      
      const horario = `${formatTime(item.inicio)} - ${formatTime(item.final)}`;

      
      let modelos = [];
      if (item.modelo) {
        const trimmed = item.modelo.trim();
        if (trimmed.startsWith("[") || trimmed.startsWith("{")) {
          try {
            modelos = JSON.parse(item.modelo);
          } catch (e) {
            console.error("Erro ao parsear 'modelo':", e);
            modelos = [item.modelo];
          }
        } else {
          modelos = [item.modelo];
        }
      }

      return {
        id: item.id,
        horario,
        meta_hora: item.meta_hora || "0",
        modelos,
        cliente: item.cliente || "",
        descricao: item.descricao || "",
        data: item.data ? item.data.toISOString().split("T")[0] : null,
        
        tempo_disponivel: item.tempo_disponivel ?? 0,
      };
    });

    return res.status(200).json({ data: formattedResult });
  } catch (error) {
    console.error("Erro ao buscar dados:", error);
    return res.status(500).json({ message: "Erro ao buscar dados." });
  }
});


router.get("/dados-plano-voo", async (req, res) => {
  try {
    const { data, linha, turno } = req.query;

    if (!data || !linha || !turno) {
      return res.status(400).json({
        message: "Os parâmetros data, linha e turno são obrigatórios.",
      });
    }

    const pool = getPool();
    const request = pool.request();
    request.input("data", sql.Date, data);
    request.input("linha", sql.VarChar(50), linha);
    request.input("turno", sql.VarChar(50), turno);

    const query = `
      SELECT 
        data,
        setor,
        linha,
        turno,
        modelo,
        meta_hora,
        total_meta_hora,
        descricao,
        cliente,
        FORMAT(inicio, 'HH:mm') AS horario_inicio,
        FORMAT(final, 'HH:mm') AS horario_fim
      FROM dbo.metas_producao
      WHERE data = @data AND linha = @linha AND turno = @turno
      ORDER BY inicio
    `;

    const result = await request.query(query);
    if (result.recordset.length === 0) {
      return res
        .status(404)
        .json({ message: "Nenhum dado encontrado para os parâmetros fornecidos." });
    }

    const cliente = result.recordset[0]?.cliente || "Desconhecido";
    const setor = result.recordset[0]?.setor || "Não informado";

    const dados = result.recordset.map((item) => ({
      horario_inicio: item.horario_inicio,
      horario_fim: item.horario_fim,
      modelo: item.modelo,
      meta_hora: item.meta_hora,
      total_meta_hora: item.total_meta_hora,
      descricao: item.descricao,
    }));

    return res.status(200).json({ cliente, setor, dados });
  } catch (error) {
    console.error("Erro ao buscar dados do plano de voo:", error);
    return res
      .status(500)
      .json({ message: "Erro ao buscar os dados do plano de voo." });
  }
});

module.exports = router;
