const db = require ('../BANCO/connection');
const { idValido, validarQuantidade } = require('../utils/validacoes');
const { comTransacao, ErroNegocio } = require('../utils/transacao');

const TIPOS_MOVIMENTACAO = ['ENTRADA', 'SAIDA', 'AJUSTE'];

// movimentação + nome do produto
const SQL_MOVIMENTACAO = `
    SELECT m.id, m.produto_id, p.nome AS produto_nome, m.venda_id, m.tipo, m.quantidade, m.criado_em
    FROM movimentacao_estoque m
    INNER JOIN produto p ON p.id = m.produto_id
`;

module.exports = {

    // filtros opcionais: ?produto_id=1&tipo=ENTRADA&venda_id=3
    async listarMovimentacoes(req, res) {
        try {
            const { produto_id, tipo, venda_id } = req.query;
            const filtros = [];
            const values = [];

            if (produto_id !== undefined) {
                if (!idValido(produto_id)) {
                    return res.status(400).json({ sucesso: false, mensagem: 'produto_id inválido' });
                }
                filtros.push('m.produto_id = ?');
                values.push(produto_id);
            }

            if (venda_id !== undefined) {
                if (!idValido(venda_id)) {
                    return res.status(400).json({ sucesso: false, mensagem: 'venda_id inválido' });
                }
                filtros.push('m.venda_id = ?');
                values.push(venda_id);
            }

            if (tipo !== undefined) {
                const tipoFinal = String(tipo).toUpperCase();
                if (!TIPOS_MOVIMENTACAO.includes(tipoFinal)) {
                    return res.status(400).json({
                        sucesso: false,
                        mensagem: `O tipo deve ser um destes: ${TIPOS_MOVIMENTACAO.join(', ')}`
                    });
                }
                filtros.push('m.tipo = ?');
                values.push(tipoFinal);
            }

            const where = filtros.length ? `WHERE ${filtros.join(' AND ')}` : '';
            const [movimentacoes] = await db.query(`${SQL_MOVIMENTACAO} ${where} ORDER BY m.id DESC`, values);

            return res.status(200).json({
                sucesso: true,
                mensagem: 'Movimentações listadas com sucesso',
                dados: movimentacoes
            });
        } catch (error) {
            console.error('Erro ao listar movimentações:', error);
            return res.status(500).json({
                sucesso: false,
                mensagem: 'Erro ao listar movimentações de estoque'
            });
        }
    },

    async buscarMovimentacao(req, res) {
        try {
            const { id } = req.params;

            if (!idValido(id)) {
                return res.status(400).json({ sucesso: false, mensagem: 'ID inválido' });
            }

            const [movimentacoes] = await db.query(`${SQL_MOVIMENTACAO} WHERE m.id = ?`, [id]);

            if (movimentacoes.length === 0) {
                return res.status(404).json({ sucesso: false, mensagem: 'Movimentação não encontrada' });
            }

            return res.status(200).json({
                sucesso: true,
                mensagem: 'Movimentação encontrada com sucesso',
                dados: movimentacoes[0]
            });
        } catch (error) {
            console.error('Erro ao buscar movimentação:', error);
            return res.status(500).json({
                sucesso: false,
                mensagem: 'Erro ao buscar movimentação de estoque'
            });
        }
    },

    // Movimentação manual de estoque:
    //  - ENTRADA: soma a quantidade no estoque
    //  - SAIDA:   subtrai a quantidade (não deixa ficar negativo)
    //  - AJUSTE:  define o estoque para a quantidade informada (contagem de inventário)
    // As movimentações de venda (SAIDA/ENTRADA com venda_id) são criadas pelo pedido.
    async registrarMovimentacao(req, res) {
        try {
            const { produto_id, tipo, quantidade } = req.body ?? {};

            if (!idValido(produto_id)) {
                return res.status(400).json({ sucesso: false, mensagem: 'ID do produto inválido' });
            }

            const tipoFinal = typeof tipo === 'string' ? tipo.trim().toUpperCase() : '';
            if (!TIPOS_MOVIMENTACAO.includes(tipoFinal)) {
                return res.status(400).json({
                    sucesso: false,
                    mensagem: `O tipo deve ser um destes: ${TIPOS_MOVIMENTACAO.join(', ')}`
                });
            }

            const qtdValida = validarQuantidade(quantidade);
            if (qtdValida.erro) {
                return res.status(400).json({ sucesso: false, mensagem: qtdValida.erro });
            }
            const qtd = qtdValida.valor;

            const dados = await comTransacao(async (conexao) => {
                // trava a linha do estoque até o fim da transação
                const [estoque] = await conexao.query(
                    'SELECT quantidade_atual FROM estoque WHERE produto_id = ? FOR UPDATE',
                    [produto_id]
                );

                if (estoque.length === 0) {
                    throw new ErroNegocio('Estoque não encontrado para esse produto', 404);
                }

                if (tipoFinal === 'ENTRADA') {
                    await conexao.query(
                        'UPDATE estoque SET quantidade_atual = quantidade_atual + ? WHERE produto_id = ?',
                        [qtd, produto_id]
                    );
                } else if (tipoFinal === 'SAIDA') {
                    const [saida] = await conexao.query(
                        'UPDATE estoque SET quantidade_atual = quantidade_atual - ? WHERE produto_id = ? AND quantidade_atual >= ?',
                        [qtd, produto_id, qtd]
                    );
                    if (saida.affectedRows === 0) {
                        throw new ErroNegocio('Estoque insuficiente para essa saída', 409, {
                            quantidade_atual: estoque[0].quantidade_atual
                        });
                    }
                } else {
                    await conexao.query(
                        'UPDATE estoque SET quantidade_atual = ? WHERE produto_id = ?',
                        [qtd, produto_id]
                    );
                }

                const [movimentacao] = await conexao.query(
                    'INSERT INTO movimentacao_estoque (produto_id, tipo, quantidade) VALUES (?, ?, ?)',
                    [produto_id, tipoFinal, qtd]
                );

                const [novo] = await conexao.query(
                    'SELECT quantidade_atual FROM estoque WHERE produto_id = ?',
                    [produto_id]
                );

                return {
                    id: movimentacao.insertId,
                    produto_id: Number(produto_id),
                    tipo: tipoFinal,
                    quantidade: qtd,
                    quantidade_atual: novo[0].quantidade_atual
                };
            });

            return res.status(201).json({
                sucesso: true,
                mensagem: 'Movimentação registrada com sucesso',
                dados
            });
        } catch (error) {
            if (error instanceof ErroNegocio) {
                return res.status(error.status).json({
                    sucesso: false,
                    mensagem: error.message,
                    dados: error.dados
                });
            }
            console.error('Erro ao registrar movimentação:', error);
            return res.status(500).json({
                sucesso: false,
                mensagem: 'Erro ao registrar movimentação de estoque'
            });
        }
    },
}
