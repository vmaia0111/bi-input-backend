// middlewares/errorHandler.js

function errorHandler(err, req, res, next) {
    console.error("Erro não tratado:", err);
    res.status(500).json({ message: "Erro interno no servidor", error: err.message });
  }
  
  module.exports = errorHandler;
  