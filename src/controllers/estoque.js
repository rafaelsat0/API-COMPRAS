const db = require ('../BANCO/connection');
const { idValido, validarNumero } = require('../utils/validacoes');
const { comTransacao } = require('../utils/transacao');

// estoque + dados do produto
const SQL_ESTOQUE = `
    SELECT e.produto_id, p.nome AS produto_nome, p.unidade_medida, e.quantidade_atual, e.atualizado_em
    FROM estoque e
    INNER JOIN produto p ON p.id = e.produto_id
`;

module.exports = {

    async listarEstoque(req, res) {
        try {
            const [estoque] = await db.query(`${SQL_ESTOQUE} ORDER BY e.produto_id`);

            return res.status(200).json({
                sucesso: true,
                mensagem: 'Estoque listado com sucesso',
                dados: estoque
            });
        } catch (error) {
            console.error('Erro ao listar estoque:', error);
            return res.status(500).json({
                sucesso: false,
                mensagem: 'Erro ao listar estoque'
            });
        }
    },

    // busca o estoque de um produto (o ID da URL é o ID do produto)
    async buscarEstoque(req, res) {
        try {
            const { produto_id } = req.params;

            if (!idValido(produto_id)) {
                return res.status(400).json({ sucesso: false, mensagem: 'ID do produto inválido' });
            }

            const [estoque] = await db.query(`${SQL_ESTOQUE} WHERE e.produto_id = ?`, [produto_id]);

            if (estoque.length === 0) {
                return res.status(404).json({ sucesso: false, mensagem: 'Estoque não encontrado para esse produto' });
            }

            return res.status(200).json({
                sucesso: true,
                mensagem: 'Estoque encontrado com sucesso',
                dados: estoque[0]
            });
        } catch (error) {
            console.error('Erro ao buscar estoque:', error);
            return res.status(500).json({
                sucesso: false,
                mensagem: 'Erro ao buscar estoque'
            });
        }
    },

    // Cria a linha de estoque de um produto que ainda não tem.
    // (produtos criados pela API já nascem com estoque; isso serve para produtos inseridos direto no banco)
    async criarEstoque(req, res) {
        try {
            const { produto_id, quantidade_atual } = req.body ?? {};

            if (!idValido(produto_id)) {
                return res.status(400).json({ sucesso: false, mensagem: 'ID do produto inválido' });
            }

            // quantidade_atual é opcional (padrão 0)
            let quantidade = 0;
            if (quantidade_atual !== undefined && quantidade_atual !== null) {
                const qtdValida = validarNumero(quantidade_atual, 'A quantidade', { min: 0, max: 999999999.999 });
                if (qtdValida.erro) {
                    return res.status(400).json({ sucesso: false, mensagem: qtdValida.erro });
                }
                quantidade = qtdValida.valor;
            }

            await comTransacao(async (conexao) => {
                await conexao.query(
                    'INSERT INTO estoque (produto_id, quantidade_atual) VALUES (?, ?)',
                    [produto_id, quantidade]
                );

                if (quantidade > 0) {
                    await conexao.query(
                        "INSERT INTO movimentacao_estoque (produto_id, tipo, quantidade) VALUES (?, 'ENTRADA', ?)",
                        [produto_id, quantidade]
                    );
                }
            });

            return res.status(201).json({
                sucesso: true,
                mensagem: 'Estoque criado com sucesso',
                dados: { produto_id: Number(produto_id), quantidade_atual: quantidade }
            });
        } catch (error) {
            if (error.code === 'ER_DUP_ENTRY') {
                return res.status(409).json({
                    sucesso: false,
                    mensagem: 'Esse produto já possui estoque. Use as movimentações para alterar a quantidade'
                });
            }
            if (error.code === 'ER_NO_REFERENCED_ROW_2') {
                return res.status(404).json({ sucesso: false, mensagem: 'Produto não encontrado' });
            }
            console.error('Erro ao criar estoque:', error);
            return res.status(500).json({
                sucesso: false,
                mensagem: 'Erro ao criar estoque'
            });
        }
    },

}
