require('dotenv').config();
const mysql = require('mysql2/promise');

// configuração para o banco de dados referente ao .env
// (mantive os nomes das variáveis que já estavam no projeto)
const config = {
    host: process.env.BD_SERVIDOR,
    port: process.env.BD_SERVIDOR_PORT,
    user: process.env.BD_USARIO,
    password: process.env.BD_SENHA,
    database: process.env.BD_BANCO,
    waitForConnections: true,
    connectionLimit: 10, // limite de conexões simultâneas do pool
    queueLimit: 0,
    decimalNumbers: true, // DECIMAL volta como número no JSON (e não como string)
};

// O pool é criado na hora (sem async) para que o `require` já devolva o pool pronto.
// Antes ele era criado dentro de uma função async e o module.exports saía como undefined.
const pool = mysql.createPool(config);

module.exports = pool;
