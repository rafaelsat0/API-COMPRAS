require('dotenv').config();

const express = require('express');
const db = require('./BANCO/connection');
const routes = require('./routes');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());

app.get('/', (req, res) => {
  res.json({
    message: 'API de compras funcionando!',
    status: 'ok'
  });
});

app.get('/health', (req, res) => {
  res.json({
    ok: true,
    service: 'api-compras',
    uptime: process.uptime()
  });
});

// todas as rotas da API (status, clientes, produtos, pedidos...)
app.use(routes);

// rota que não existe
app.use((req, res) => {
  res.status(404).json({
    sucesso: false,
    mensagem: 'Rota não encontrada'
  });
});

// JSON inválido no body e qualquer erro que escapar dos controllers
app.use((error, req, res, next) => {
  if (error.type === 'entity.parse.failed') {
    return res.status(400).json({
      sucesso: false,
      mensagem: 'JSON inválido no corpo da requisição'
    });
  }

  console.error('Erro não tratado:', error);
  return res.status(500).json({
    sucesso: false,
    mensagem: 'Erro interno do servidor'
  });
});

// testa a conexão com o banco antes de subir o servidor
async function iniciar() {
  try {
    const connection = await db.getConnection();
    console.log('Conexão com o banco de dados estabelecida com sucesso!');
    connection.release(); // devolve a conexão para o pool
  } catch (error) {
    console.error('Erro ao conectar com o banco de dados:', error.message);
    process.exit(1);
  }

  app.listen(PORT, () => {
    console.log(`Servidor rodando em http://localhost:${PORT}`);
  });
}

iniciar();
