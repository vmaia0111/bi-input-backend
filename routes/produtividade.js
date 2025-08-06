
const express = require("express");
const { sql, getPool } = require("../database");
const router = express.Router();

router.get("/", async (req, res) => {
  try {
    
    const { start, end, setor, linha } = req.query;

    if (!start || !end) {
      return res.status(400).json({ message: "Falta start/end para filtrar o período." });
    }

    const pool = await getPool();
    const request = pool.request();

    request.input("start", sql.Date, start);
    request.input("end", sql.Date, end);

    let whereClause = `mp.data BETWEEN @start AND @end`;
    if (setor) {
      request.input("setor", sql.VarChar(50), setor);
      whereClause += " AND mp.setor = @setor";
    }
    if (linha) {
      request.input("linha", sql.VarChar(50), linha);
      whereClause += " AND mp.linha = @linha";
    }

    
    const query = `
      SELECT
        mp.data,
        mp.setor,
        mp.linha,
        mp.inicio,
        mp.final,
        mp.meta_hora,
        p.producao_real,
        p.quantidade_defeitos
      FROM dbo.metas_producao mp
      LEFT JOIN dbo.producao p
        ON p.data = mp.data
        AND p.setor = mp.setor
        AND p.linha = mp.linha
        AND p.inicio = mp.inicio
        AND p.final = mp.final
      WHERE ${whereClause}
      ORDER BY mp.data, mp.inicio
    `;
    const result = await request.query(query);

    if (result.recordset.length === 0) {
      return res.status(404).json({ message: "Nenhum registro encontrado no intervalo." });
    }

    
    const lista = result.recordset.map((row) => {
      const meta = Number(row.meta_hora) || 0;
      const real = Number(row.producao_real) || 0;
      const defeitos = Number(row.quantidade_defeitos) || 0;

     
      let porcentagem = 0;
      if (meta > 0) {
        porcentagem = (real / meta) * 100;
      }

      
      let indiceQualidade = 0;
      if (real > 0) {
        indiceQualidade = 100 - ((defeitos / real) * 100);
      }

      return {
        data: row.data,
        setor: row.setor,
        linha: row.linha,
        inicio: row.inicio,  
        final: row.final,
        meta_hora: meta,
        producao_real: real,
        quantidade_defeitos: defeitos,
        porcentagem: +porcentagem.toFixed(2),        
        indice_qualidade: +indiceQualidade.toFixed(2) 
      };
    });

    res.status(200).json(lista);
  } catch (error) {
    console.error("Erro /api/produtividade (listar hora a hora):", error);
    res.status(500).json({
      message: "Erro ao buscar produtividade/qualidade.",
      error: error.message,
    });
  }
});

module.exports = router;