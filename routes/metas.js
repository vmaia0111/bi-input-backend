const express = require("express");
const { sql } = require("../database");
const router = express.Router();

router.get("/meta-hora", async (req, res) => {
  const { data, setor, linha, inicio, final } = req.query;

  try {
    console.log("Parâmetros recebidos pela API:", { data, setor, linha, inicio, final });

    // Validação dos parâmetros
    if (!data || !setor || !linha || !inicio || !final) {
      return res.status(400).json({ message: "Parâmetros insuficientes fornecidos." });
    }

    // Formatando os horários para o formato esperado pelo banco
    const formattedInicio = inicio.length === 5 ? `${inicio}:00` : inicio;
    const formattedFinal = final.length === 5 ? `${final}:00` : final;

    console.log("Horários formatados:", { formattedInicio, formattedFinal });

    // Consulta ao banco de dados
    const request = new sql.Request();
    request.input("data", sql.Date, data);
    request.input("setor", sql.VarChar(50), setor);
    request.input("linha", sql.VarChar(50), linha);
    request.input("inicio", sql.VarChar(8), formattedInicio); // Usando VARCHAR(8) para horários
    request.input("final", sql.VarChar(8), formattedFinal);

    const query = `
      SELECT meta_hora, modelo, cliente
      FROM dbo.metas_producao
      WHERE data = @data
        AND setor = @setor
        AND linha = @linha
        AND inicio = CAST(@inicio AS TIME) -- Conversão explícita
        AND final = CAST(@final AS TIME) -- Conversão explícita
    `;

    console.log("Consulta SQL executada:", query);

    const result = await request.query(query);

    // Verificação dos resultados e resposta
    if (result.recordset.length > 0) {
      const { meta_hora, modelo, cliente } = result.recordset[0];
      console.log("Dados retornados:", { meta_hora, modelo, cliente });
      res.status(200).json({ meta_hora, modelo, cliente });
    } else {
      res.status(404).json({ message: "Dados não encontrados." });
    }
  } catch (error) {
    console.error("Erro ao buscar meta hora e informações adicionais:", error);
    res.status(500).json({ message: "Erro ao buscar dados.", error: error.message });
  }
});

module.exports = router;
