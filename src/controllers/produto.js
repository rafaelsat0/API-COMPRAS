const db = require ('../BANCO/connection');
const { idValido, validarTexto, validarDinheiro, validarNumero } = require('../utils/validacoes');
const { comTransacao } = require('../utils/transacao');

// Valida os dados do produto (serve para criar e para editar)
function validarProduto(body) {
    const { nome, unidade_medida, preco_atual } = body ?? {};

    const nomeValido = validarTexto(nome, 'O nome', 150);
    if (nomeValido.erro) return { erro: nomeValido.erro };

    const unidadeValida = validarTexto(unidade_medida, 'A unidade de medida', 30);
    if (unidadeValida.erro) return { erro: unidadeValida.erro };

    const precoValido = validarDinheiro(preco_atual, 'O preço atual');
    if (precoValido.erro) return { erro: precoValido.erro };

    return { dados: { nome: nomeValido.valor, unidade_medida: unidadeValida.valor, preco_atual: precoValido.valor } };
}

// produto + a quantidade que tem no estoque
const SQL_PRODUTO = `
    SELECT p.id, p.nome, p.unidade_medida, p.preco_atual, e.quantidade_atual
    FROM produto p
    LEFT JOIN estoque e ON e.produto_id = p.id
`;

module.exports = {

    async criarProduto(req, res) {
        try {
            const { dados, erro } = validarProduto(req.body);

            if (erro) {
                return res.status(400).json({ sucesso: false, mensagem: erro });
            }

            // quantidade_inicial é opcional (padrão 0)
            let quantidadeInicial = 0;
            if (req.body.quantidade_inicial !== undefined && req.body.quantidade_inicial !== null) {
                const qtdValida = validarNumero(req.body.quantidade_inicial, 'A quantidade inicial', { min: 0, max: 999999999.999 });
                if (qtdValida.erro) {
                    return res.status(400).json({ sucesso: false, mensagem: qtdValida.erro });
                }
                quantidadeInicial = qtdValida.valor;
            }

            // o produto e a linha do estoque dele nascem juntos (ou nenhum dos dois)
            const id = await comTransacao(async (conexao) => {
                const [result] = await conexao.query(
                    'INSERT INTO produto (nome, unidade_medida, preco_atual) VALUES (?, ?, ?)',
                    [dados.nome, dados.unidade_medida, dados.preco_atual]
                );

                await conexao.query(
                    'INSERT INTO estoque (produto_id, quantidade_atual) VALUES (?, ?)',
                    [result.insertId, quantidadeInicial]
                );

                if (quantidadeInicial > 0) {
                    await conexao.query(
                        "INSERT INTO movimentacao_estoque (produto_id, tipo, quantidade) VALUES (?, 'ENTRADA', ?)",
                        [result.insertId, quantidadeInicial]
                    );
                }

                return result.insertId;
            });

            return res.status(201).json({
                sucesso: true,
                mensagem: 'Produto criado com sucesso',
                dados: { id, ...dados, quantidade_atual: quantidadeInicial }
            });
        } catch (error) {
            console.error('Erro ao criar produto:', error);
            return res.status(500).json({
                sucesso: false,
                mensagem: 'Erro ao criar produto'
            });
        }
    },

    async listarProdutos(req, res) {
        try {
            const [produtos] = await db.query(`${SQL_PRODUTO} ORDER BY p.id`);

            return res.status(200).json({
                sucesso: true,
                mensagem: 'Produtos listados com sucesso',
                dados: produtos
            });
        } catch (error) {
            console.error('Erro ao listar produtos:', error);
            return res.status(500).json({
                sucesso: false,
                mensagem: 'Erro ao listar produtos'
            });
        }
    },

    async buscarProduto(req, res) {
        try {
            const { id } = req.params;

            if (!idValido(id)) {
                return res.status(400).json({ sucesso: false, mensagem: 'ID inválido' });
            }

            const [produtos] = await db.query(`${SQL_PRODUTO} WHERE p.id = ?`, [id]);

            if (produtos.length === 0) {
                return res.status(404).json({ sucesso: false, mensagem: 'Produto não encontrado' });
            }

            return res.status(200).json({
                sucesso: true,
                mensagem: 'Produto encontrado com sucesso',
                dados: produtos[0]
            });
        } catch (error) {
            console.error('Erro ao buscar produto:', error);
            return res.status(500).json({
                sucesso: false,
                mensagem: 'Erro ao buscar produto'
            });
        }
    },

    async editarProduto(req, res) {
        try {
            const { id } = req.params;

            if (!idValido(id)) {
                return res.status(400).json({ sucesso: false, mensagem: 'ID inválido' });
            }

            const { dados, erro } = validarProduto(req.body);

            if (erro) {
                return res.status(400).json({ sucesso: false, mensagem: erro });
            }

            // mudar o preço não altera as vendas antigas (cada venda guarda o preço da época)
            const [resultado] = await db.query(
                'UPDATE produto SET nome = ?, unidade_medida = ?, preco_atual = ? WHERE id = ?',
                [dados.nome, dados.unidade_medida, dados.preco_atual, id]
            );

            if (resultado.affectedRows === 0) {
                return res.status(404).json({ sucesso: false, mensagem: 'Produto não encontrado' });
            }

            return res.status(200).json({
                sucesso: true,
                mensagem: 'Produto atualizado com sucesso',
                dados: { id: Number(id), ...dados }
            });
        } catch (error) {
            console.error('Erro ao editar produto:', error);
            return res.status(500).json({
                sucesso: false,
                mensagem: 'Erro ao editar produto'
            });
        }
    },

    async deletarProduto(req, res) {
        try {
            const { id } = req.params;

            if (!idValido(id)) {
                return res.status(400).json({ sucesso: false, mensagem: 'ID inválido' });
            }

            const [resultado] = await db.query('DELETE FROM produto WHERE id = ?', [id]);

            if (resultado.affectedRows === 0) {
                return res.status(404).json({ sucesso: false, mensagem: 'Produto não encontrado' });
            }

            return res.status(200).json({
                sucesso: true,
                mensagem: 'Produto deletado com sucesso'
            });
        } catch (error) {
            // produto que já foi vendido ou tem movimentação não pode ser apagado
            if (error.code === 'ER_ROW_IS_REFERENCED_2') {
                return res.status(409).json({
                    sucesso: false,
                    mensagem: 'Não é possível deletar o produto, pois ele possui vendas ou movimentações de estoque'
                });
            }
            console.error('Erro ao deletar produto:', error);
            return res.status(500).json({
                sucesso: false,
                mensagem: 'Erro ao deletar produto'
            });
        }
    },
}
