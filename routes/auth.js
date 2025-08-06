const express = require("express");
const router = express.Router();

// Lista de usuários para simular um banco de dados
const users = [
  { username: "user1", password: "123456" },
  { username: "user2", password: "password123" },
  { username: "ermeson", password: "Venttos@25k" },
  { ursaname: "kodigos", password: "Kodigos@25k"}
];

// Endpoint de login
router.post("/login", (req, res) => {
  const { username, password } = req.body;

  // Validação de campos obrigatórios
  if (!username || !password) {
    return res.status(400).json({ message: "Usuário e senha são obrigatórios." });
  }

  // Verificar se o usuário existe e a senha está correta
  const user = users.find(
    (u) => u.username === username && u.password === password
  );

  if (user) {
    return res.json({ token: "fake-token", username: user.username });
  } else {
    return res.status(401).json({ message: "Usuário ou senha inválidos." });
  }
});

module.exports = router;
