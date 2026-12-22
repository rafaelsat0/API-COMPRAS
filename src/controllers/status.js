const db = require ('../BANCO/connection')
const { idValido } = require('../utils/validacoes');


// vai validar e normalizar o nome dos status, quero evitar possiveis erros.

function validarNome(valor){
    if (typeof valor !== 'string' || !valor.trim()) {
        return { erro: "O nome do status é obrigatorio" };
    }
    const nome = valor.trim().toUpperCase();
    if (nome.length > 50) {
        return { erro: 'O nome do status deve ter no máximo 50 caracteres' };
    }
    return { nome };
}

module.exports = {
    async listarStatus(req, res) {
        try {
            const [status] = await db.query('SELECT id, nome FROM status ORDER BY id');

            return res.status(200).json({
                sucesso: true,
                mensagem: 'Status listados com sucesso',
                dados: status
            });
        } catch (error) {
            console.error('Erro ao listar status:', error);
            return res.status(500).json({
                sucesso: false,
                mensagem: 'Erro interno ao listar status'
            });
        }
    },


    async buscarStatus(req, res) {
        try {
            const { id } = req.params;

            if (!idValido(id)) {
                return res.status(400).json({
                    sucesso: false,
                    mensagem: 'ID inválido'
                });
            }

            const [status] = await db.query('SELECT id, nome FROM status WHERE id = ?', [id]);

            if (status.length === 0) {
                return res.status(404).json({
                    sucesso: false,
                    mensagem: 'Status não pode ser encontrado'
                });
            }
            return res.status(200).json({
                sucesso: true,
                mensagem: 'Status encontrado com sucesso',
                dados: status[0]
            });
        } catch (error) {
            console.error('Erro ao buscar status:', error);
            return res.status(500).json({
                sucesso: false,
                mensagem: 'Erro interno ao buscar status'
            });
        }
    },


    async cadastrarStatus(req, res) {
        try {
            const { nome, erro } = validarNome(req.body?.nome);

            if (erro) {
                return res.status(400).json({ sucesso: false, mensagem: erro });
            }

            const [resultado] = await db.query('INSERT INTO status (nome) VALUES (?)', [nome]);

            return res.status(201).json({
                sucesso: true,
                mensagem: 'Status cadastrado com sucesso',
                dados: { id: resultado.insertId, nome }
            });
        } catch (error) {
            if (error.code === 'ER_DUP_ENTRY') {
                return res.status(409).json({
                    sucesso: false,
                    mensagem: 'Ja existe um status com esse nome'
                });
            }
            console.error('Erro ao cadastrar status:', error);
            return res.status(500).json({
                sucesso: false,
                mensagem: 'Erro interno ao cadastrar status'
            });
        }
    },

    async editarStatus(req, res) {
        try {
            const { id } = req.params;

            if (!idValido(id)) {
                return res.status(400).json({
                    sucesso: false,
                    mensagem: 'ID inválido'
                });
            }

            const { nome, erro } = validarNome(req.body?.nome);

            if (erro) {
                return res.status(400).json({ sucesso: false, mensagem: erro });
            }
            const [resultado] = await db.query('UPDATE status SET nome = ? WHERE id = ?', [nome, id]);

            if (resultado.affectedRows === 0) {
                return res.status(404).json({
                    sucesso: false,
                    mensagem: 'Status não encontrado'
                });
            }
            return res.status(200).json({
                sucesso: true,
                mensagem: 'Status atualizado com sucesso',
                dados: { id: Number(id), nome }
            });
        } catch (error) {
            if (error.code === 'ER_DUP_ENTRY') {
                return res.status(409).json({
                    sucesso: false,
                    mensagem: 'Ja existe um status com esse nome'
                });
            }
            console.error('Erro ao editar status:', error);
            return res.status(500).json({
                sucesso: false,
                mensagem: 'Erro interno ao editar status'
            });
        }
    },

    async deletarStatus(req, res){
        try {
            const { id } = req.params;

            if (!idValido(id)) {
                return res.status(400).json({
                    sucesso: false,
                    mensagem: 'ID inválido'
                });
            }

            const [resultado] = await db.query('DELETE FROM status WHERE id = ?', [id]);

            if (resultado.affectedRows === 0) {
                return res.status(404).json({
                    sucesso: false,
                    mensagem: 'Status não encontrado'
                });
            }

            return res.status(200).json({
                sucesso: true,
                mensagem: 'Status deletado com sucesso',
            });
        } catch (error) {
            // O status em uso pelo pedido/historico_status não pode ser deletado, então vou tratar o erro de chave estrangeira aqui.
            if (error.code === 'ER_ROW_IS_REFERENCED_2') {
                return res.status(409).json({
                    sucesso: false,
                    mensagem: 'Não é possível deletar o status, pois ele está em uso'
                });
            }

            console.error('Erro ao deletar status:', error);
            return res.status(500).json({
                sucesso: false,
                mensagem: 'Erro interno ao deletar status'
            });
        }
    },
};
