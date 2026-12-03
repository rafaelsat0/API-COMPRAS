
const db = require('../BANCO/connection');

module.exports = {
    async criarPedido(req, res) {
        try {
            const {
                nome,
                quantidade,
                preco_atual,
                unidade_medida
            } = req.body ?? {};

            // Validar campos obrigatórios
            if (
                typeof nome !== 'string' ||
                !nome.trim() ||
                quantidade === undefined ||
                quantidade === null ||
                preco_atual === undefined ||
                preco_atual === null ||
                typeof unidade_medida !== 'string' ||
                !unidade_medida.trim()
            ) {
                return res.status(400).json({
                    sucesso: false,
                    mensagem: 'Todos os campos são obrigatórios'
                });
            }

            // Validar números
            const qtd = Number(quantidade);
            const preco = Number(preco_atual);

            if (
                !Number.isFinite(qtd) ||
                qtd <= 0 ||
                !Number.isFinite(preco) ||
                preco < 0
            ) {
                return res.status(400).json({
                    sucesso: false,
                    mensagem: 'Quantidade ou preço inválido'
                });
            }

            const pedido_ativo = 1;

            const sql = `
                INSERT INTO pedido (
                    nome,
                    quantidade,
                    preco_atual,
                    unidade_medida,
                    pedido_ativo
                )
                VALUES (?, ?, ?, ?, ?)
            `;

            const values = [
                nome.trim(),
                qtd,
                preco,
                unidade_medida.trim(),
                pedido_ativo
            ];

            const [result] = await db.query(sql, values);

            return res.status(201).json({
                sucesso: true,
                mensagem: 'Pedido criado com sucesso',
                dados: {
                    pedido_id: result.insertId,
                    nome: nome.trim(),
                    quantidade: qtd,
                    preco_atual: preco,
                    unidade_medida: unidade_medida.trim(),
                    pedido_ativo
                }
            });

        } catch (error) {
            console.error('Erro ao criar pedido:', error);

            return res.status(500).json({
                sucesso: false,
                mensagem: 'Erro interno ao criar pedido'
            });
        }
    },

    async listarPedido(req, res) {
        try {
            const sql = `
                SELECT *
                FROM pedido
                WHERE pedido_ativo = 1
                ORDER BY pedido_id DESC
            `;

            const [result] = await db.query(sql);

            return res.status(200).json({
                sucesso: true,
                mensagem: 'Pedidos listados com sucesso',
                dados: result
            });

        } catch (error) {
            console.error('Erro ao listar pedidos:', error);

            return res.status(500).json({
                sucesso: false,
                mensagem: 'Erro interno ao listar pedidos'
            });
        }
    },

    async deletarPedido(req, res) {
        try {
            const { id } = req.params;

            // Validar o identificador
            if (
                !id ||
                !/^[1-9]\d*$/.test(id)
            ) {
                return res.status(400).json({
                    sucesso: false,
                    mensagem: 'ID do pedido inválido'
                });
            }

            // Exclusão lógica: mantém o registro no banco
            const sql = `
                UPDATE pedido
                SET pedido_ativo = 0
                WHERE pedido_id = ?
                  AND pedido_ativo = 1
            `;

            const [result] = await db.query(sql, [id]);

            if (result.affectedRows === 0) {
                return res.status(404).json({
                    sucesso: false,
                    mensagem: 'Pedido não encontrado ou já inativo'
                });
            }

            return res.status(200).json({
                sucesso: true,
                mensagem: 'Pedido desativado com sucesso',
                dados: {
                    pedido_id: Number(id),
                    pedido_ativo: 0
                }
            });

        } catch (error) {
            console.error('Erro ao desativar pedido:', error);

            return res.status(500).json({
                sucesso: false,
                mensagem: 'Erro interno ao desativar pedido'
            });
        }
    }
};
