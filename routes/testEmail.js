// routes/testEmail.js
const express = require("express");
const router = express.Router();
const emailService = require("../services/emailService");

// GET /api/test-email
router.get("/test-email", async (req, res) => {
  try {
    await emailService.sendEmail(
      "development@venttos.com.br", // Email destinatário para teste
      "Teste de Envio de Email",
      "Este é um email de teste em texto puro.",
      "<h1>Este é um email de teste em HTML</h1>"
    );
    res.status(200).json({ message: "Email de teste enviado com sucesso!" });
  } catch (error) {
    res.status(500).json({
      message: "Erro ao enviar email de teste.",
      error: error.message,
    });
  }
});

module.exports = router;
