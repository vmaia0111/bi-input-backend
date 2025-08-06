const express = require("express");
const { sql, getPool } = require("../database");
const emailService = require("../services/emailService"); // Importa o serviço de email

const router = express.Router();

/**
 * Função auxiliar para converter um valor de tempo ISO para o formato "hh:mm:ss".
 * Se o valor já estiver no formato correto, ele é retornado inalterado.
 */
function formatTime(timeStr) {
  if (typeof timeStr === "string" && timeStr.includes("T")) {
    const dateObj = new Date(timeStr);
    const hours = dateObj.getHours().toString().padStart(2, "0");
    const minutes = dateObj.getMinutes().toString().padStart(2, "0");
    const seconds = dateObj.getSeconds().toString().padStart(2, "0");
    return `${hours}:${minutes}:${seconds}`;
  }
  return timeStr;
}

/**
 * @description Insere ou atualiza metas de produção.
 * Ao atualizar (quando vem 'id'), faz o log de auditoria das mudanças
 * e envia um e-mail consolidado para development@venttos.com.br contendo somente os horários que tiveram alterações.
 */
router.post("/", async (req, res) => {
  const { payload: metas, justificativa } = req.body;
  console.log("Payload recebido no backend:", metas);

  let transaction;
  try {
    if (!Array.isArray(metas) || metas.length === 0) {
      console.error("Payload inválido ou vazio.");
      return res.status(400).json({ message: "O payload deve ser uma lista de metas." });
    }

    const pool = getPool();
    transaction = new sql.Transaction(pool);
    await transaction.begin();

    // Array para acumular as alterações (apenas os registros que tiveram mudanças)
    let allChanges = [];

    for (const meta of metas) {
      const {
        id,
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
        setup, // novo campo
      } = meta;

      // Validação mínima
      if (!setor || !linha || !inicio || !final || !meta_hora) {
        console.error("Campos obrigatórios estão faltando:", meta);
        return res.status(400).json({ message: "Campos obrigatórios estão faltando." });
      }
      if (isNaN(parseFloat(meta_hora))) {
        console.error("Erro: Meta Hora inválida.");
        return res.status(400).json({ message: "Meta Hora deve ser um número válido." });
      }

      // tempoDisponivel = 60 (exemplo de regra de negócio)
      let tempoDisponivel = 60;
      const setupValue = setup === "yes" ? "yes" : "no";

      // Preparar inputs para query
      const requestQuery = new sql.Request(transaction);
      requestQuery.input("setor", sql.VarChar(50), setor.trim());
      requestQuery.input("linha", sql.VarChar(50), linha.trim());
      requestQuery.input("meta_hora", sql.Decimal(10, 2), meta_hora);
      requestQuery.input("total_meta_hora", sql.Decimal(10, 2), total_meta_hora);
      requestQuery.input("inicio", sql.VarChar(8), formatTime(inicio));
      requestQuery.input("final", sql.VarChar(8), formatTime(final));
      requestQuery.input("data", sql.Date, data);
      requestQuery.input("turno", sql.VarChar(50), turno.trim());
      requestQuery.input("tempo_disponivel", sql.Decimal(10, 2), tempoDisponivel);
      requestQuery.input("setup", sql.VarChar(3), setupValue);

      // Ajuste do campo "modelo"
      let modeloFinal = Array.isArray(modelo) ? modelo[0] : modelo;
      if (typeof modeloFinal === "string") {
        modeloFinal = modeloFinal.replace(/^["']|["']$/g, "").trim();
      }
      requestQuery.input("modelo", sql.NVarChar, modeloFinal || null);

      requestQuery.input("cliente", sql.VarChar(100), cliente || null);
      requestQuery.input("descricao", sql.VarChar(255), descricao || null);
      requestQuery.input("justificativa", sql.VarChar(255), justificativa || "Sem justificativa");

      if (id) {
        // UPDATE
        requestQuery.input("id", sql.Int, id);

        // Buscar registro antigo para comparar
        const oldDataRequest = new sql.Request(transaction);
        oldDataRequest.input("id", sql.Int, id);
        const oldDataQuery = `
          SELECT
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
            justificativa AS justificativa_antiga,
            tempo_disponivel,
            setup
          FROM dbo.metas_producao
          WHERE id = @id
        `;
        const oldResult = await oldDataRequest.query(oldDataQuery);
        let oldRecord = oldResult.recordset.length > 0 ? oldResult.recordset[0] : null;

        // Executa o UPDATE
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
            tempo_disponivel = @tempo_disponivel,
            setup = @setup
          WHERE id = @id
        `;
        await requestQuery.query(updateQuery);

        // Compara e detecta alterações
        let changedFields = [];
        if (oldRecord) {
          const compareAndPush = (fieldName, oldValue, newValue) => {
            const oldValStr = oldValue != null ? String(oldValue).trim() : "";
            const newValStr = newValue != null ? String(newValue).trim() : "";
            if (oldValStr !== newValStr) {
              changedFields.push({ field: fieldName, oldValue: oldValStr, newValue: newValStr });
            }
          };

          compareAndPush("setor", oldRecord.setor, setor);
          compareAndPush("linha", oldRecord.linha, linha);
          compareAndPush("meta_hora", oldRecord.meta_hora, meta_hora);
          compareAndPush("total_meta_hora", oldRecord.total_meta_hora, total_meta_hora);
          compareAndPush("inicio", oldRecord.inicio, formatTime(inicio));
          compareAndPush("final", oldRecord.final, formatTime(final));
          compareAndPush("data", oldRecord.data, data);
          compareAndPush("turno", oldRecord.turno, turno);
          compareAndPush("modelo", oldRecord.modelo, modeloFinal);
          compareAndPush("cliente", oldRecord.cliente, cliente);
          compareAndPush("descricao", oldRecord.descricao, descricao);
          compareAndPush("justificativa", oldRecord.justificativa_antiga, justificativa);
          compareAndPush("tempo_disponivel", oldRecord.tempo_disponivel, tempoDisponivel);
          compareAndPush("setup", oldRecord.setup, setupValue);
        }

        // Se houve alterações, insere auditoria e acumula para envio de e-mail
        if (changedFields.length > 0) {
          // Insere log de auditoria
          for (const fieldChange of changedFields) {
            const auditInsertRequest = new sql.Request(transaction);
            auditInsertRequest.input("metasProducaoId", sql.Int, id);
            auditInsertRequest.input("campo", sql.VarChar(50), fieldChange.field);
            auditInsertRequest.input("valorAntigo", sql.VarChar(sql.MAX), fieldChange.oldValue);
            auditInsertRequest.input("valorNovo", sql.VarChar(sql.MAX), fieldChange.newValue);
            auditInsertRequest.input("usuario", sql.VarChar(100), "UsuarioDesconhecido");
            auditInsertRequest.input("justificativa", sql.VarChar(255), justificativa || "Sem justificativa");
            const auditQuery = `
              INSERT INTO dbo.metas_producao_auditoria
                (metas_producao_id, campo, valor_antigo, valor_novo, usuario, data_hora, justificativa)
              VALUES
                (@metasProducaoId, @campo, @valorAntigo, @valorNovo, @usuario, GETDATE(), @justificativa)
            `;
            await auditInsertRequest.query(auditQuery);
          }
          // Acumula a alteração para o e-mail consolidado
          allChanges.push({
            data,
            linha,
            horarioInicio: formatTime(inicio),
            horarioFinal: formatTime(final),
            modelo: modeloFinal,
            changedFields
          });
        }
      } else {
        // INSERT
        const insertQuery = `
          INSERT INTO dbo.metas_producao
            (setor, linha, meta_hora, total_meta_hora, inicio, final, data, turno,
             modelo, cliente, descricao, justificativa, tempo_disponivel, setup)
          VALUES
            (@setor, @linha, @meta_hora, @total_meta_hora, @inicio, @final, @data, @turno,
             @modelo, @cliente, @descricao, @justificativa, @tempo_disponivel, @setup)
        `;
        await requestQuery.query(insertQuery);
      }
    } // fim do for

    // Se houver alterações acumuladas, envia um e-mail consolidado
    if (allChanges.length > 0) {
      try {
        const subject = `Plano de Voo Atualizado - ${allChanges.length} alteração(ões)`;
        let text = "Olá,\n\nO plano de voo foi atualizado com as seguintes alterações:\n";
        let html = "<h1>Plano de Voo Atualizado</h1><p>O plano de voo foi atualizado e identificamos as seguintes alterações:</p>";

        allChanges.forEach((change, i) => {
          const { data, linha, horarioInicio, horarioFinal, modelo, changedFields } = change;
          text += `\n(${i + 1}) Data: ${data} | Linha: ${linha} | Horário: ${horarioInicio} - ${horarioFinal}\n`;
          text += `Modelo: ${modelo}\nAlterações:\n`;
          html += `<h3>(${i + 1}) Data: ${data} | Linha: ${linha} | Horário: ${horarioInicio} - ${horarioFinal}</h3>`;
          html += `<p><strong>Modelo:</strong> ${modelo}</p>`;
          html += "<ul>";
          changedFields.forEach(cf => {
            text += `  - ${cf.field}: de "${cf.oldValue}" para "${cf.newValue}"\n`;
            html += `<li><strong>${cf.field}:</strong> de "${cf.oldValue}" para "${cf.newValue}"</li>`;
          });
          html += "</ul>";
        });

        text += `\nJustificativa: ${justificativa}\n\nAtenciosamente,\nNoReply@venttos.com.br`;
        html += `<p><strong>Justificativa:</strong> ${justificativa}</p>`;
        html += `<p>Atenciosamente,<br>NoReply@venttos.com.br</p>`;

        await emailService.sendEmail("development@venttos.com.br", subject, text, html);
      } catch (emailError) {
        console.error("Erro ao enviar e-mail consolidado:", emailError);
      }
    }

    await transaction.commit();
    console.log("Transação concluída com sucesso!");
    res.status(201).json({ message: "Metas de produção salvas/atualizadas com sucesso!" });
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
    res.status(500).json({
      message: "Erro ao salvar metas de produção.",
      error: error.message,
    });
  }
});

/**
 * @description Lista todos os produtos (tabela dbo.produtos).
 */
router.get("/produtos", async (req, res) => {
  try {
    const pool = await getPool();
    const request = pool.request();
    const result = await request.query(`
      SELECT 
          filial,
          cliente,
          produto,
          descricao,
          producao_por_hora
      FROM dbo.produtos
    `);
    res.status(200).json(result.recordset);
  } catch (error) {
    console.error("Erro ao buscar produtos:", error);
    res.status(500).json({ message: "Erro ao buscar produtos." });
  }
});

/**
 * @description Verifica se já existem dados de metas_producao para um setor/linha/turno/data específicos.
 *              Retorna a lista formatada (para exibir no front).
 */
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
          tempo_disponivel,
          intervalo_tempo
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
          tempo_disponivel,
          intervalo_tempo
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

    const formattedResult = result.recordset.map((item) => {
      let horario = "";
      if (item.intervalo_tempo) {
        horario = item.intervalo_tempo;
      } else {
        // Ajuste local da função de formatação
        const formatTimeLocal = (timeValue) => {
          const dateObj = new Date(timeValue);
          const hours = dateObj.getUTCHours().toString().padStart(2, "0");
          const minutes = dateObj.getUTCMinutes().toString().padStart(2, "0");
          return `${hours}:${minutes}`;
        };
        horario = `${formatTimeLocal(item.inicio)} - ${formatTimeLocal(item.final)}`;
      }

      let modelos = [];
      if (item.modelo) {
        if (item.modelo.trim().startsWith("[")) {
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
        tempo_disponivel: item.tempo_disponivel || null,
      };
    });

    res.status(200).json({ data: formattedResult });
  } catch (error) {
    console.error("Erro ao buscar dados:", error);
    res.status(500).json({ message: "Erro ao buscar dados." });
  }
});

/**
 * @description Retorna dados detalhados do plano de voo para data/linha/turno.
 */
router.get("/dados-plano-voo", async (req, res) => {
  try {
    const { data, linha, turno } = req.query;
    if (!data || !linha || !turno) {
      return res.status(400).json({
        message: "Os parâmetros data, linha e turno são obrigatórios.",
      });
    }

    const pool = await getPool();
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
        intervalo_tempo,
        FORMAT(inicio, 'HH:mm') AS horario_inicio,
        FORMAT(final, 'HH:mm') AS horario_fim,
        tempo_disponivel
      FROM dbo.metas_producao
      WHERE data = @data
        AND linha = @linha
        AND turno = @turno
      ORDER BY inicio
    `;

    const result = await request.query(query);
    if (result.recordset.length === 0) {
      return res.status(404).json({ message: "Nenhum dado encontrado para os parâmetros fornecidos." });
    }

    const cliente = result.recordset[0]?.cliente || "Desconhecido";
    const setor = result.recordset[0]?.setor || "Não informado";

    const dados = result.recordset.map((item) => ({
      horario_inicio: item.horario_inicio,
      horario_fim: item.horario_fim,
      intervalo_tempo: item.intervalo_tempo,
      modelo: item.modelo,
      meta_hora: item.meta_hora,
      total_meta_hora: item.total_meta_hora,
      descricao: item.descricao,
      tempo_disponivel: item.tempo_disponivel,
    }));

    res.status(200).json({ cliente, setor, dados });
  } catch (error) {
    console.error("Erro ao buscar dados do plano de voo:", error);
    res.status(500).json({ message: "Erro ao buscar os dados do plano de voo." });
  }
});

/**
 * @description Retorna TODOS os registros da tabela metas_producao.
 */
router.get("/todos-planos-voo", async (req, res) => {
  try {
    const pool = await getPool();
    const request = pool.request();

    const result = await request.query(`
      SELECT
        id,
        setor,
        linha,
        turno,
        data,
        inicio,
        final,
        meta_hora,
        total_meta_hora,
        modelo,
        cliente,
        descricao,
        justificativa,
        tempo_disponivel
      FROM dbo.metas_producao
      ORDER BY data DESC, id DESC
    `);

    res.status(200).json(result.recordset);
  } catch (error) {
    console.error("Erro ao buscar todos os planos de voo:", error);
    res.status(500).json({ message: "Erro ao buscar todos os planos de voo." });
  }
});

/**
 * @description (Opcional) Rota para buscar histórico de alterações de um registro (pelo ID).
 */
router.get("/historico/:id", async (req, res) => {
  try {
    const { id } = req.params;
    const pool = await getPool();
    const request = pool.request();
    request.input("id", sql.Int, id);

    const result = await request.query(`
      SELECT
        campo,
        valor_antigo AS valorAntigo,
        valor_novo AS valorNovo,
        usuario,
        data_hora AS dataHora,
        justificativa
      FROM dbo.metas_producao_auditoria
      WHERE metas_producao_id = @id
      ORDER BY data_hora DESC
    `);

    res.status(200).json(result.recordset);
  } catch (error) {
    console.error("Erro ao buscar histórico:", error);
    res.status(500).json({ message: "Erro ao buscar histórico de alterações." });
  }
});

module.exports = router;
