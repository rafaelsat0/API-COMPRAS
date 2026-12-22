const db = require('../BANCO/connection');

// Executa uma função dentro de uma transação:
//  - se ela terminar sem erro, faz COMMIT;
//  - se lançar erro, faz ROLLBACK e repassa o erro para o controller tratar.
// A função recebe a conexão da transação (use "conexao.query" nela, e não "db.query").
async function comTransacao(funcao) {
    const conexao = await db.getConnection();
    try {
        await conexao.beginTransaction();
        const resultado = await funcao(conexao);
        await conexao.commit();
        return resultado;
    } catch (error) {
        await conexao.rollback();
        throw error;
    } finally {
        conexao.release();
    }
}

// Erro "de negócio" (ex.: estoque insuficiente). Carrega o status HTTP que o controller deve responder.
class ErroNegocio extends Error {
    constructor(mensagem, status = 400, dados = undefined) {
        super(mensagem);
        this.name = 'ErroNegocio';
        this.status = status;
        this.dados = dados;
    }
}

module.exports = { comTransacao, ErroNegocio };
