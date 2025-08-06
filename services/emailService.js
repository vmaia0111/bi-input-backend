// backend/services/emailService.js
const nodemailer = require("nodemailer");
require("dotenv").config();

const transporter = nodemailer.createTransport({
  host: "smtp.gmail.com", // Atualize para o host correto
  port: 465,                   // Porta para conexões seguras (SSL)
  secure: true,                // true para porta 465
  auth: {
    user: process.env.EMAIL_USER, // no.reply@venttos.com.br
    pass: process.env.EMAIL_PASS, // NoReply@25k
  },
});


async function sendEmail(to, subject, text, html) {
  try {
    const info = await transporter.sendMail({
      from: process.env.EMAIL_USER,
      to,
      subject,
      text,
      html,
    });
    console.log("Email enviado:", info.messageId);
  } catch (error) {
    console.error("Erro ao enviar email:", error);
  }
}

module.exports = { sendEmail };
