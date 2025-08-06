/**************************************************************************
 * routes/producao.js — revisão 06-ago-2025 14 h 25 (UTC-04:00 Manaus)
 * © Venttos Electronics — Vinícius Maia & GPT-Assist
 **************************************************************************/

const express          = require("express");
const { sql, getPool } = require("../database");
const emailService     = require("../services/emailService");

const router = express.Router();

/* --------------------------------------------------
   💬 Logger utilitário
--------------------------------------------------*/
const ts  = () => new Date().toISOString();
const log = (...m) => console.log(`[${ts()}] [PRODUCAO] ✅`, ...m);
const spy = (...m) => console.debug(`[${ts()}] [PRODUCAO] 🕵`, ...m);
const errLog = (tag, err) =>
  console.error(`[${ts()}] [PRODUCAO] ❌ ${tag}: ${err.message}\n${err.stack}`);

/* --------------------------------------------------
   Helpers
--------------------------------------------------*/
function toHHMMSS(v) {
  const d = v instanceof Date ? v : new Date(v);
  return `${String(d.getHours()).padStart(2, "0")}:${String(
    d.getMinutes()
  ).padStart(2, "0")}:${String(d.getSeconds()).padStart(2, "0")}`;
}
function validateAndFormatTime(t) {
  if (t instanceof Date) return toHHMMSS(t);
  if (typeof t === "string") {
    if (t.includes("T")) return toHHMMSS(t);
    if (/^\d{2}:\d{2}(:\d{2})?$/.test(t))
      return t.length === 5 ? `${t}:00` : t;
  }
  throw new Error(`Formato inválido de tempo: ${t}. Use hh:mm ou hh:mm:ss.`);
}
const MAX_STR = 4000;
const safeStr = (v) => {
  if (v == null) return "";
  const s =
    typeof v === "object" ? JSON.stringify(v) : v.toString ? v.toString() : "";
  return s.length > MAX_STR ? s.slice(0, MAX_STR) : s;
};
const normalizarCliente = (s = "") =>
  s
    .toUpperCase()
    .replace(/\s+/g, " ")
    .replace(/\b(LTDA|EIRELI|S\/A|ME|LT)\b/g, "")
    .replace(/\s+/g, " ")
    .trim();
function buildAuditEmail(_, __, ___, ____, _____, changes, justificativa) {
  const subject = `Plano de Voo Atualizado - ${changes.length} alteração(ões)`;
  let text = "Olá,\n\nO plano de voo foi atualizado:\n";
  let html =
    "<h1>Plano de Voo Atualizado</h1><p>O plano de voo foi atualizado:</p>";

  changes.forEach((c, i) => {
    text += `\n(${i + 1}) ${c.data}  ${c.linha}  ${c.horarioInicio}-${c.horarioFinal}\nModelo: ${c.modelo}\n`;
    html += `<h3>(${i + 1}) ${c.data}  ${c.linha}  ${c.horarioInicio}-${c.horarioFinal}</h3><p><strong>Modelo:</strong> ${c.modelo}</p><ul>`;
    c.changedFields.forEach((cf) => {
      text += ` • ${cf.field}: "${cf.oldValue}" → "${cf.newValue}"\n`;
      html += `<li><b>${cf.field}:</b> "${cf.oldValue}" → "${cf.newValue}"</li>`;
    });
    html += "</ul>";
  });

  text += `\nJustificativa: ${justificativa}\n\nNoReply@venttos.com.br`;
  html += `<p><b>Justificativa:</b> ${justificativa}</p><p>NoReply@venttos.com.br</p>`;
  return { subject, text, html };
}

/* ===============================================================
   ⬇️  ENDPOINTS
   =============================================================== */

/* ----------------------------------------------------------------
   GET /relatorio-produtividade
-----------------------------------------------------------------*/
router.get("/relatorio-produtividade", async (req, res) => {
  log("GET /relatorio-produtividade", req.query);
  const { cliente = "", setor = "", modelo = "", dataIni, dataFim } = req.query;
  if (!dataIni || !dataFim)
    return res
      .status(400)
      .json({ message: "dataIni e dataFim são obrigatórios." });

  try {
    const rq = (await getPool()).request()
      .input("cliente", sql.NVarChar(100), cliente)
      .input("setor",   sql.NVarChar(50),  setor)
      .input("modelo",  sql.NVarChar(50),  modelo)
      .input("dataIni", sql.Date,         dataIni)
      .input("dataFim", sql.Date,         dataFim);

    const sqlRel = `
      SELECT
        CONVERT(varchar,
          CASE WHEN mp.turno='2º Turno' AND CAST(mp.inicio AS time)<'03:00'
               THEN DATEADD(day,-1,mp.data) ELSE mp.data END, 23) AS dia_producao,
        mp.turno, mp.linha, mp.modelo,
        SUM(CASE WHEN DATEDIFF(MINUTE,mp.inicio,mp.final)<0
                 THEN 1440+Datediff(MINUTE,mp.inicio,mp.final)
                 ELSE DATEDIFF(MINUTE,mp.inicio,mp.final) END)/60.0 AS horas_produzidas,
        SUM(mp.meta_hora) AS meta_total_calculada,
        AVG(mp.meta_hora) AS meta_por_hora_original,
        SUM(ISNULL(pr.producao_real,0)) AS total_produzido_bruto,
        (
          SELECT
            FORMAT(mp2.inicio,'HH:mm') AS hora_inicio,
            FORMAT(mp2.final ,'HH:mm') AS hora_fim ,
            mp2.meta_hora,
            ISNULL((
              SELECT SUM(pr2.producao_real)
              FROM dbo.producao pr2
              WHERE (CASE WHEN pr2.turno='2º Turno' AND CAST(pr2.inicio AS time)<'03:00'
                           THEN DATEADD(day,-1,pr2.data) ELSE pr2.data END) =
                    (CASE WHEN mp2.turno='2º Turno' AND CAST(mp2.inicio AS time)<'03:00'
                           THEN DATEADD(day,-1,mp2.data) ELSE mp2.data END)
                AND pr2.setor   = mp2.setor
                AND pr2.linha   = mp2.linha
                AND pr2.turno   = mp2.turno
                AND pr2.modelos = mp2.modelo
                AND pr2.inicio  = mp2.inicio
                AND pr2.final   = mp2.final
            ),0) AS producao_real
          FROM dbo.metas_producao mp2
          WHERE (CASE WHEN mp2.turno='2º Turno' AND CAST(mp2.inicio AS time)<'03:00'
                       THEN DATEADD(day,-1,mp2.data) ELSE mp2.data END) =
                (CASE WHEN mp.turno='2º Turno' AND CAST(mp.inicio AS time)<'03:00'
                       THEN DATEADD(day,-1,mp.data) ELSE mp.data END)
            AND mp2.turno = mp.turno
            AND mp2.linha = mp.linha
            AND mp2.modelo= mp.modelo
          FOR JSON PATH
        ) AS detalhes
      FROM dbo.metas_producao mp
      LEFT JOIN dbo.producao pr
             ON (CASE WHEN pr.turno='2º Turno' AND CAST(pr.inicio AS time)<'03:00'
                      THEN DATEADD(day,-1,pr.data) ELSE pr.data END) =
                (CASE WHEN mp.turno='2º Turno' AND CAST(mp.inicio AS time)<'03:00'
                      THEN DATEADD(day,-1,mp.data) ELSE mp.data END)
            AND pr.setor   = mp.setor
            AND pr.linha   = mp.linha
            AND pr.turno   = mp.turno
            AND pr.modelos = mp.modelo
      WHERE (@cliente='' OR mp.cliente=@cliente)
        AND (@setor  ='' OR mp.setor  =@setor )
        AND (@modelo ='' OR mp.modelo =@modelo)
        AND mp.data BETWEEN @dataIni AND @dataFim
      GROUP BY
        CASE WHEN mp.turno='2º Turno' AND CAST(mp.inicio AS time)<'03:00'
             THEN DATEADD(day,-1,mp.data) ELSE mp.data END,
        mp.turno, mp.linha, mp.modelo
      ORDER BY dia_producao, mp.turno, mp.linha, mp.modelo;`;

    spy("SQL /relatorio-produtividade", sqlRel);
    const { recordset } = await rq.query(sqlRel);

    const data = recordset.map((r) => {
      const detalhes = r.detalhes ? JSON.parse(r.detalhes) : [];
      const prod     = detalhes.reduce((s, d) => s + +d.producao_real, 0);
      const meta     = +r.meta_total_calculada || 0;
      return {
        dia_producao       : r.dia_producao,
        turno              : r.turno,
        linha              : r.linha,
        modelo             : r.modelo,
        horas_produzidas   : (+r.horas_produzidas).toFixed(2),
        meta_total         : meta.toFixed(2),
        meta_por_hora      : (+r.meta_por_hora_original).toFixed(2),
        total_produzido    : prod,
        indice_produtividade: meta ? ((prod / meta) * 100).toFixed(1) : "0",
        detalhes
      };
    });
    res.json({
      totals: {
        metaTotal      : data.reduce((s, d) => s + +d.meta_total, 0),
        totalProduzido : data.reduce((s, d) => s + d.total_produzido, 0)
      },
      data
    });
  } catch (err) {
    errLog("/relatorio-produtividade", err);
    res
      .status(500)
      .json({ message: "Erro ao gerar relatório.", detail: err.message });
  }
});

/* ----------------------------------------------------------------
   GET /relatorio-detalhes
-----------------------------------------------------------------*/
router.get("/relatorio-detalhes", async (req, res) => {
  log("GET /relatorio-detalhes", req.query);
  const { data, turno, linha, modelo } = req.query;
  try {
    const rq = (await getPool()).request()
      .input("data",   sql.Date,        data)
      .input("turno",  sql.NVarChar(50),turno)
      .input("linha",  sql.NVarChar(50),linha)
      .input("modelo", sql.NVarChar(50),modelo);

    const sqlDet = `
      SELECT FORMAT(mp.inicio,'HH:mm') AS hora_inicio,
             FORMAT(mp.final ,'HH:mm') AS hora_fim ,
             mp.meta_hora,
             SUM(ISNULL(pr.producao_real,0)) AS producao_real
      FROM dbo.metas_producao mp
      LEFT JOIN dbo.producao pr
             ON (CASE WHEN pr.turno='2º Turno' AND CAST(pr.inicio AS time)<'03:00'
                      THEN DATEADD(day,-1,pr.data) ELSE pr.data END) =
                (CASE WHEN mp.turno='2º Turno' AND CAST(mp.inicio AS time)<'03:00'
                      THEN DATEADD(day,-1,mp.data) ELSE mp.data END)
            AND pr.setor   = mp.setor
            AND pr.linha   = mp.linha
            AND pr.turno   = mp.turno
            AND pr.modelos = mp.modelo
            AND pr.inicio  = mp.inicio
            AND pr.final   = mp.final
      WHERE (CASE WHEN mp.turno='2º Turno' AND CAST(mp.inicio AS time)<'03:00'
                  THEN DATEADD(day,-1,mp.data) ELSE mp.data END) = @data
        AND mp.turno=@turno AND mp.linha=@linha AND mp.modelo=@modelo
      GROUP BY mp.inicio, mp.final, mp.meta_hora
      ORDER BY mp.inicio;`;
    spy("SQL /relatorio-detalhes", sqlDet);
    const { recordset } = await rq.query(sqlDet);
    res.json(recordset);
  } catch (err) {
    errLog("/relatorio-detalhes", err);
    res
      .status(500)
      .json({ message: "Erro ao buscar detalhes.", detail: err.message });
  }
});

/* ----------------------------------------------------------------
   POST /  (inserir / atualizar / excluir metas)
-----------------------------------------------------------------*/
router.post("/", async (req, res) => {
  const { payload: metas, justificativa } = req.body;
  log("POST / (metas)", { linhas: metas?.length });

  let tx;
  try {
    if (!Array.isArray(metas) || !metas.length)
      return res.status(400).json({ message: "Payload inválido." });

    tx = new sql.Transaction(await getPool());
    await tx.begin();

    const todasAlteracoes = [];

    for (const meta of metas) {
      const {
        id, _action,
        setor, linha, meta_hora, total_meta_hora,
        inicio, final, data, turno,
        modelo, cliente, descricao,
        tempo_disponivel = 60,
        setup = "no",
        observacao
      } = meta;

      /* ---------- DELETE ---------- */
      if (_action === "delete" && id) {
        await tx.request()
          .input("id", sql.Int, id)
          .query("DELETE FROM dbo.metas_producao WHERE id=@id");
        continue;
      }

      /* ---------- VALIDAR ---------- */
      if (!setor || !linha || meta_hora == null || !inicio || !final)
        throw new Error("Campos obrigatórios em falta.");

      const metaHoraNum  = +meta_hora;
      const totalMetaNum = +total_meta_hora || 0;
      const tempoDispNum = +tempo_disponivel || 0;
      if (Number.isNaN(metaHoraNum))
        throw new Error(`Meta Hora inválida (${meta_hora}).`);

      const horaIni = validateAndFormatTime(inicio);
      const horaFim = validateAndFormatTime(final);
      const modeloOK = Array.isArray(modelo) ? modelo[0] : modelo || null;
      const setupOK  = setup === "yes" ? "yes" : "no";

      const rq = new sql.Request(tx)
        .input("setor",  sql.NVarChar(50),  setor.trim())
        .input("linha",  sql.NVarChar(50),  linha.trim())
        .input("meta_hora",       sql.Decimal(10, 2), metaHoraNum)
        .input("total_meta_hora", sql.Decimal(10, 2), totalMetaNum)
        .input("inicio", sql.VarChar(8), horaIni)
        .input("final",  sql.VarChar(8), horaFim)
        .input("data",   sql.Date,       data)
        .input("turno",  sql.NVarChar(20),turno.trim())
        .input("tempo_disponivel", sql.Decimal(10, 2), tempoDispNum)
        .input("setup",  sql.VarChar(3), setupOK)
        .input("observacao", sql.VarChar(255), observacao || null)
        .input("modelo", sql.NVarChar(100), modeloOK)
        .input("cliente", sql.NVarChar(100), cliente || null)
        .input("descricao", sql.NVarChar(255), descricao || null)
        .input("just",   sql.NVarChar(255), justificativa || "Sem justificativa");

      /* ---------- UPDATE ---------- */
      if (id) {
        rq.input("id", sql.Int, id);

        const old = await tx
          .request()
          .input("id", sql.Int, id)
          .query("SELECT * FROM dbo.metas_producao WHERE id=@id");

        await rq.query(`
          UPDATE dbo.metas_producao SET
            setor=@setor, linha=@linha, meta_hora=@meta_hora,
            total_meta_hora=@total_meta_hora, inicio=@inicio, final=@final,
            data=@data, turno=@turno, modelo=@modelo, cliente=@cliente,
            descricao=@descricao, justificativa=@just,
            tempo_disponivel=@tempo_disponivel, setup=@setup,
            observacao=@observacao
          WHERE id=@id;
        `);

        if (old.recordset.length) {
          const o = old.recordset[0];
          const diff = [
            ["setor", o.setor, setor],
            ["linha", o.linha, linha],
            ["meta_hora", o.meta_hora, metaHoraNum],
            ["total_meta_hora", o.total_meta_hora, totalMetaNum],
            ["inicio", toHHMMSS(o.inicio), horaIni],
            ["final",  toHHMMSS(o.final),  horaFim],
            ["data",   o.data?.toISOString().split("T")[0], data],
            ["turno",  o.turno, turno],
            ["modelo", o.modelo, modeloOK],
            ["cliente",o.cliente, cliente],
            ["descricao",o.descricao, descricao],
            ["tempo_disponivel", o.tempo_disponivel, tempoDispNum],
            ["setup", o.setup, setupOK],
            ["observacao", o.observacao, observacao]
          ].filter(([_, a, b]) => String(a ?? "").trim() !== String(b ?? "").trim());

          for (const [campo, va, vn] of diff) {
            await tx.request()
              .input("mpId", sql.Int, id)
              .input("campo", sql.VarChar(50), campo)
              .input("va", safeStr(va))
              .input("vn", safeStr(vn))
              .input("user", sql.NVarChar(100), "Sistema")
              .input("just", sql.NVarChar(255), justificativa || "Sem justificativa")
              .query(`
                INSERT INTO dbo.metas_producao_auditoria
                  (metas_producao_id,campo,valor_antigo,valor_novo,usuario,data_hora,justificativa)
                VALUES (@mpId,@campo,@va,@vn,@user,GETDATE(),@just);
              `);
          }
          if (diff.length) {
            todasAlteracoes.push({
              data, linha, horarioInicio: horaIni, horarioFinal: horaFim,
              modelo: modeloOK, changedFields: diff.map(([f, va, vn]) => ({
                field: f, oldValue: safeStr(va), newValue: safeStr(vn)
              }))
            });
          }
        }
      }
      /* ---------- INSERT ---------- */
      else {
        await rq.query(`
          INSERT INTO dbo.metas_producao
            (setor,linha,meta_hora,total_meta_hora,inicio,final,data,turno,
             modelo,cliente,descricao,justificativa,tempo_disponivel,setup,observacao)
          VALUES
            (@setor,@linha,@meta_hora,@total_meta_hora,@inicio,@final,@data,@turno,
             @modelo,@cliente,@descricao,@just,@tempo_disponivel,@setup,@observacao);
        `);
      }
    }

    /* ---- E-mail auditoria ---- */
    if (todasAlteracoes.length) {
      const { subject, text, html } = buildAuditEmail(
        "", "", "", "", "", todasAlteracoes, justificativa
      );
      try {
        await emailService.sendEmail("development@venttos.com.br", subject, text, html);
      } catch (mailErr) {
        errLog("envio e-mail auditoria", mailErr);
      }
    }

    await tx.commit();
    res.status(201).json({ message: "Metas gravadas com sucesso." });
  } catch (err) {
    errLog("POST /", err);
    if (tx) try { await tx.rollback(); } catch {}
    res.status(500).json({ message: err.message });
  }
});

/* ----------------------------------------------------------------
   GET /produtos
-----------------------------------------------------------------*/
router.get("/produtos", async (_req, res) => {
  log("GET /produtos");
  try {
    const { recordset } = await (await getPool()).request().query(`
      SELECT filial, cliente, produto, descricao,
             qtd_prevista_hora_smd,
             qtd_prevista_hora_im,
             qtd_prevista_hora_pa
      FROM dbo.produtos;`);
    res.json(recordset);
  } catch (err) {
    errLog("/produtos", err);
    res.status(500).json({ message: "Erro ao buscar produtos." });
  }
});

/* ----------------------------------------------------------------
   GET /verificar
-----------------------------------------------------------------*/
router.get("/verificar", async (req, res) => {
  log("GET /verificar", req.query);
  const { setor, linha, turno, data } = req.query;

  const base = new Date(data);
  const next = new Date(base); next.setDate(next.getDate() + 1);
  const dataBase = base.toISOString().split("T")[0];
  const dataNext = next.toISOString().split("T")[0];

  try {
    const rq = (await getPool()).request()
      .input("setor", sql.NVarChar(50), setor)
      .input("linha", sql.NVarChar(50), linha)
      .input("turno", sql.NVarChar(50), turno)
      .input("dataBase", sql.Date, dataBase)
      .input("dataNext", sql.Date, dataNext);

    let sqlVer;
    if (turno === "2º Turno") {
      sqlVer = `
        SELECT id, FORMAT(inicio,'HH:mm') AS inicio,
               FORMAT(final,'HH:mm') AS final,
               meta_hora, modelo, cliente, descricao, data,
               tempo_disponivel, intervalo_tempo, setup, observacao
        FROM dbo.metas_producao
        WHERE setor=@setor AND linha=@linha AND turno=@turno
          AND ((data=@dataBase AND inicio>='17:00')
            OR (data=@dataNext AND inicio<'03:00'))
        ORDER BY data,
                 inicio,
                 CASE WHEN meta_hora>0 THEN 0 ELSE 1 END,
                 id;`;
    } else if (turno === "3º Turno") {
      sqlVer = `
        SELECT id, FORMAT(inicio,'HH:mm') AS inicio,
               FORMAT(final,'HH:mm') AS final,
               meta_hora, modelo, cliente, descricao, data,
               tempo_disponivel, intervalo_tempo, setup, observacao
        FROM dbo.metas_producao
        WHERE setor=@setor AND linha=@linha AND turno=@turno
          AND data=@dataNext AND inicio>='02:35' AND final<='07:00'
        ORDER BY data,
                 inicio,
                 CASE WHEN meta_hora>0 THEN 0 ELSE 1 END,
                 id;`;
    } else {
      sqlVer = `
        SELECT id, FORMAT(inicio,'HH:mm') AS inicio,
               FORMAT(final,'HH:mm') AS final,
               meta_hora, modelo, cliente, descricao, data,
               tempo_disponivel, intervalo_tempo, setup, observacao
        FROM dbo.metas_producao
        WHERE setor=@setor AND linha=@linha AND turno=@turno
          AND data=@dataBase
        ORDER BY data,
                 inicio,
                 CASE WHEN meta_hora>0 THEN 0 ELSE 1 END,
                 id;`;
    }
    spy("SQL /verificar", sqlVer);
    const { recordset } = await rq.query(sqlVer);

    const resp = recordset.map((r) => ({
      id          : r.id,
      horario     : r.intervalo_tempo || `${r.inicio} - ${r.final}`,
      meta_hora   : r.meta_hora || "0",
      modelos     : r.modelo
        ? (r.modelo.trim().startsWith("[") ? JSON.parse(r.modelo) : [r.modelo])
        : [],
      cliente     : r.cliente || "",
      descricao   : r.descricao || "",
      data        : r.data?.toISOString().split("T")[0] || null,
      tempo_disponivel: r.tempo_disponivel,
      setup       : r.setup || "no",
      observacao  : r.observacao || ""
    }));
    res.json({ data: resp });
  } catch (err) {
    errLog("/verificar", err);
    res.status(500).json({ message: "Erro ao verificar.", detail: err.message });
  }
});

/* ----------------------------------------------------------------
   GET /dados-plano-voo
-----------------------------------------------------------------*/
router.get("/dados-plano-voo", async (req, res) => {
  log("GET /dados-plano-voo", req.query);
  try {
    const { data, linha, turno } = req.query;
    if (!data || !linha || !turno)
      return res
        .status(400)
        .json({ message: "Parâmetros data, linha e turno são obrigatórios." });

    const base = new Date(data);
    const next = new Date(base); next.setDate(next.getDate() + 1);
    const dataBase = base.toISOString().split("T")[0];
    const dataNext = next.toISOString().split("T")[0];

    const rq = (await getPool()).request()
      .input("linha", sql.NVarChar(50), linha)
      .input("turno", sql.NVarChar(50), turno)
      .input("dataBase", sql.Date, dataBase)
      .input("dataNext", sql.Date, dataNext);

    const select = `
      id, data, setor, linha, turno, modelo, meta_hora, total_meta_hora, descricao, cliente,
      intervalo_tempo, FORMAT(inicio,'HH:mm') AS horario_inicio,
      FORMAT(final ,'HH:mm') AS horario_fim   , tempo_disponivel, observacao, setup`;

    let sqlPlano;
    if (turno === "2º Turno") {
      sqlPlano = `
        SELECT ${select}
        FROM dbo.metas_producao
        WHERE linha=@linha AND turno=@turno
          AND ((data=@dataBase AND inicio>='17:00')
            OR (data=@dataNext AND inicio<'03:00'))
        ORDER BY data,
                 inicio,
                 CASE WHEN meta_hora>0 THEN 0 ELSE 1 END,
                 id;`;
    } else if (turno === "3º Turno") {
      sqlPlano = `
        SELECT ${select}
        FROM dbo.metas_producao
        WHERE linha=@linha AND turno=@turno AND data=@dataNext
          AND inicio>='02:35' AND final<='07:00'
        ORDER BY data,
                 inicio,
                 CASE WHEN meta_hora>0 THEN 0 ELSE 1 END,
                 id;`;
    } else {
      sqlPlano = `
        SELECT ${select}
        FROM dbo.metas_producao
        WHERE data=@dataBase AND linha=@linha AND turno=@turno
        ORDER BY inicio,
                 CASE WHEN meta_hora>0 THEN 0 ELSE 1 END,
                 id;`;
    }
    spy("SQL /dados-plano-voo", sqlPlano);
    const { recordset } = await rq.query(sqlPlano);
    if (!recordset.length)
      return res.status(404).json({ message: "Nenhum dado encontrado." });

    const head = recordset[0];
    res.json({
      cliente      : head.cliente || "Desconhecido",
      setor        : head.setor   || "Não informado",
      dataCadastro : head.data,
      dados        : recordset.map((r) => ({
        horario_inicio : r.horario_inicio,
        horario_fim    : r.horario_fim,
        intervalo_tempo: r.intervalo_tempo,
        modelo         : r.modelo,
        meta_hora      : r.meta_hora,
        total_meta_hora: r.total_meta_hora,
        descricao      : r.descricao,
        tempo_disponivel: r.tempo_disponivel,
        observacao     : r.observacao,
        setup          : r.setup
      }))
    });
  } catch (err) {
    errLog("/dados-plano-voo", err);
    res
      .status(500)
      .json({ message: "Erro ao buscar dados.", detail: err.message });
  }
});

/* ----------------------------------------------------------------
   GET /todos-planos-voo
-----------------------------------------------------------------*/
router.get("/todos-planos-voo", async (_req, res) => {
  log("GET /todos-planos-voo");
  try {
    const { recordset } = await (await getPool()).request().query(`
      SELECT id,setor,linha,turno,data,inicio,final,
             meta_hora,total_meta_hora,modelo,cliente,
             descricao,justificativa,tempo_disponivel,
             setup,observacao
      FROM dbo.metas_producao
      ORDER BY data DESC,id DESC;`);
    res.json(recordset);
  } catch (err) {
    errLog("/todos-planos-voo", err);
    res
      .status(500)
      .json({ message: "Erro ao buscar planos.", detail: err.message });
  }
});

/* ----------------------------------------------------------------
   GET /historico/:id
-----------------------------------------------------------------*/
router.get("/historico/:id", async (req, res) => {
  const { id } = req.params;
  log("GET /historico", id);
  try {
    const { recordset } = await (await getPool()).request()
      .input("id", sql.Int, id)
      .query(`
        SELECT campo,
               valor_antigo AS valorAntigo,
               valor_novo   AS valorNovo,
               usuario,
               data_hora    AS dataHora,
               justificativa
        FROM dbo.metas_producao_auditoria
        WHERE metas_producao_id=@id
        ORDER BY data_hora DESC;`);
    res.json(recordset);
  } catch (err) {
    errLog("/historico", err);
    res
      .status(500)
      .json({ message: "Erro ao buscar histórico.", detail: err.message });
  }
});

/* ----------------------------------------------------------------
   GET /clientes
-----------------------------------------------------------------*/
router.get("/clientes", async (_req, res) => {
  log("GET /clientes");
  try {
    const { recordset } = await (await getPool()).request().query(`
      SELECT DISTINCT cliente
      FROM dbo.produtos
      WHERE cliente IS NOT NULL AND cliente<>'';`);

    const seen = new Set();
    const clientes = [];
    for (const r of recordset) {
      const base = normalizarCliente(r.cliente);
      if (!seen.has(base)) {
        seen.add(base);
        clientes.push((r.cliente || "").replace(/\s+/g, " ").trim());
      }
    }
    clientes.sort((a, b) => a.localeCompare(b));
    res.json(clientes);
  } catch (err) {
    errLog("/clientes", err);
    res
      .status(500)
      .json({ message: "Erro ao buscar clientes.", detail: err.message });
  }
});

/* =============================================================== */
module.exports = router;
