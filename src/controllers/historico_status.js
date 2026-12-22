const db = require ('../BANCO/connection');
const { idValido } = require('../utils/validacoes');

// histórico + nome do status
const SQL_HISTORICO = `
    SELECT h.id, h.pedido_id, h.status_id, s.nome AS status_nome, h.criado_em
    FROM historico_status h
    INNER JOIN status s ON s.id = h.status_id
`;

// O histórico é gravado automaticamente quando o pedido é criado ou muda de status,
// por isso aqui só tem consulta (ninguém cria, edita ou apaga histórico na mão).
module.exports = {

    // filtros opcionais: ?pedido_id=1&status_id=2
    async listarHistorico(req, res) {
        try {
            const { pedido_id, status_id } = req.query;
            const filtros = [];
            const values = [];

            if (pedido_id !== undefined) {
                if (!idValido(pedido_id)) {
                    return res.status(400).json({ sucesso: false, mensagem: 'pedido_id inválido' });
                }
                filtros.push('h.pedido_id = ?');
                values.push(pedido_id);
            }

            if (status_id !== undefined) {
                if (!idValido(status_id)) {
                    return res.status(400).json({ sucesso: false, mensagem: 'status_id inválido' });
                }
                filtros.push('h.status_id = ?');
                values.push(status_id);
            }

            const where = filtros.length ? `WHERE ${filtros.join(' AND ')}` : '';
            const [historico] = await db.query(`${SQL_HISTORICO} ${where} ORDER BY h.id`, values);

            return res.status(200).json({
                sucesso: true,
                mensagem: 'Histórico de status listado com sucesso',
                dados: historico
            });
        } catch (error) {
            console.error('Erro ao listar histórico de status:', error);
            return res.status(500).json({
                sucesso: false,
                mensagem: 'Erro interno ao listar histórico de status'
            });
        }
    },

    async buscarHistorico(req, res) {
        try {
            const { id } = req.params;

            if (!idValido(id)) {
                return res.status(400).json({ sucesso: false, mensagem: 'ID inválido' });
            }

            const [historico] = await db.query(`${SQL_HISTORICO} WHERE h.id = ?`, [id]);

            if (historico.length === 0) {
                return res.status(404).json({ sucesso: false, mensagem: 'Registro de histórico não encontrado' });
            }

            return res.status(200).json({
                sucesso: true,
                mensagem: 'Registro de histórico encontrado com sucesso',
                dados: historico[0]
            });
        } catch (error) {
            console.error('Erro ao buscar histórico de status:', error);
            return res.status(500).json({
                sucesso: false,
                mensagem: 'Erro interno ao buscar histórico de status'
            });
        }
    },
}
