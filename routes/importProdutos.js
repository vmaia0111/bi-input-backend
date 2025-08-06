// routes/importProdutos.js

require("dotenv").config();
const cron = require("node-cron");
const { sql, getPool } = require("../database");

// Configuração da fonte DADOSADV
const configADV = {
  user:     process.env.DB_USER,
  password: process.env.DB_PASS,
  server:   process.env.DB_HOST,
  port:     parseInt(process.env.DB_PORT, 10) || 1433,
  database: process.env.ADV_DB_NAME || "DADOSADV",
  options: { trustServerCertificate: true, encrypt: false },
};

async function importarProdutos() {
  let poolAdv;
  try {
    // ⚠️ Cria um pool isolado, sem invocar sql.connect global
    poolAdv = await new sql.ConnectionPool(configADV).connect();

    // Busca modelo, cliente (nome) e descrição com JOIN corrigido
    const modelos = (
      await poolAdv.request().query(`
        SELECT DISTINCT
          SC5.C5_FILIAL    AS Filial,
          SA1.A1_NOME      AS Cliente,   -- aqui trazemos o nome do cliente
          SB1.B1_COD       AS Produto,
          SB1.B1_DESC      AS Descricao
        FROM DADOSADV.dbo.SC5010 SC5
        JOIN DADOSADV.dbo.SC6010 SC6
          ON SC5.C5_FILIAL = SC6.C6_FILIAL
         AND SC5.C5_NUM    = SC6.C6_NUM
        JOIN DADOSADV.dbo.SA1010 SA1
          ON SA1.A1_COD = SC5.C5_CLIENTE
        JOIN DADOSADV.dbo.SB1010 SB1
          ON SB1.B1_COD = SC6.C6_PRODUTO
        WHERE SC5.D_E_L_E_T_ <> '*'
          AND SC6.D_E_L_E_T_ <> '*'
          AND SA1.D_E_L_E_T_ <> '*'
          AND SB1.D_E_L_E_T_ <> '*'
          AND SB1.B1_TIPO = 'PA'
          AND SB1.B1_UM   = 'PC';
      `)
    ).recordset;

    // Usa o pool global (getPool) para DBPROBI
    const poolProbi = await getPool();

    // Insere só se o produto não existir
    for (const m of modelos) {
      const exists = await poolProbi
        .request()
        .input("produto", sql.VarChar(50), m.Produto)
        .query(`
          SELECT 1
          FROM dbo.produtos
          WHERE produto = @produto
        `);

      if (exists.recordset.length === 0) {
        await poolProbi
          .request()
          .input("filial",                   sql.VarChar(10),   m.Filial)
          .input("cliente",                  sql.VarChar(255),  m.Cliente)   // agora é VarChar para armazenar o nome
          .input("produto",                  sql.VarChar(50),   m.Produto)
          .input("descricao",                sql.NVarChar(255),  m.Descricao)
          .input("qtd_prevista_hora_smd",    sql.Decimal(10,2),  0)
          .input("qtd_prevista_hora_im",     sql.Decimal(10,2),  0)
          .input("qtd_prevista_hora_pa",     sql.Decimal(10,2),  0)
          .query(`
            INSERT INTO dbo.produtos
              (filial, cliente, produto, descricao,
               qtd_prevista_hora_smd, qtd_prevista_hora_im, qtd_prevista_hora_pa)
            VALUES
              (@filial, @cliente, @produto, @descricao,
               @qtd_prevista_hora_smd, @qtd_prevista_hora_im, @qtd_prevista_hora_pa)
          `);
      }
    }

    console.log(`Importação concluída: ${modelos.length} registros verificados.`);
  } catch (err) {
    console.error("Erro ao importar produtos:", err);
  } finally {
    // Fecha apenas a conexão com o ERP DADOSADV
    if (poolAdv) await poolAdv.close();
    // NÃO fecha o poolProbi (getPool), para não interromper as outras rotas!
  }
}

// Agenda diária às 02:00
cron.schedule("0 2 * * *", () => {
  console.log(">> Iniciando importação automática de produtos...");
  importarProdutos();
});

// Roda imediatamente na inicialização
importarProdutos();
