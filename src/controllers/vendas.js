const db = require ('../BANCO/connection');
const { idValido, totalItemEmCentavos } = require('../utils/validacoes');

// venda (item do pedido) + dados do produto e do pedido
const SQL_VENDA = `
    SELECT v.id, v.pedido_id, s.nome AS status_pedido,
           v.produto_id, p.nome AS produto_nome, p.unidade_medida,
           v.quantidade, v.preco_unitario
    FROM venda v
    INNER JOIN produto p ON p.id = v.produto_id
    INNER JOIN pedido ped ON ped.id = v.pedido_id
    INNER JOIN status s ON s.id = ped.status_id
`;

// adiciona o total da linha (preço x quantidade)
function comTotal(venda) {
    return { ...venda, total: totalItemEmCentavos(venda.preco_unitario, venda.quantidade) / 100 };
}

// As vendas (itens) são criadas junto com o pedido, com o preço da hora da compra.
// Por isso aqui só tem consulta.
module.exports = {

    // filtros opcionais: ?pedido_id=1&produto_id=2
    async listarVendas(req, res) {
        try {
            const { pedido_id, produto_id } = req.query;
            const filtros = [];
            const values = [];

            if (pedido_id !== undefined) {
                if (!idValido(pedido_id)) {
                    return res.status(400).json({ sucesso: false, mensagem: 'pedido_id inválido' });
                }
                filtros.push('v.pedido_id = ?');
                values.push(pedido_id);
            }

            if (produto_id !== undefined) {
                if (!idValido(produto_id)) {
                    return res.status(400).json({ sucesso: false, mensagem: 'produto_id inválido' });
                }
                filtros.push('v.produto_id = ?');
                values.push(produto_id);
            }

            const where = filtros.length ? `WHERE ${filtros.join(' AND ')}` : '';
            const [vendas] = await db.query(`${SQL_VENDA} ${where} ORDER BY v.id DESC`, values);

            return res.status(200).json({
                sucesso: true,
                mensagem: 'Vendas listadas com sucesso',
                dados: vendas.map(comTotal)
            });
        } catch (error) {
            console.error('Erro ao listar vendas:', error);
            return res.status(500).json({
                sucesso: false,
                mensagem: 'Erro interno ao listar vendas'
            });
        }
    },

    async buscarVenda(req, res) {
        try {
            const { id } = req.params;

            if (!idValido(id)) {
                return res.status(400).json({ sucesso: false, mensagem: 'ID inválido' });
            }

            const [vendas] = await db.query(`${SQL_VENDA} WHERE v.id = ?`, [id]);

            if (vendas.length === 0) {
                return res.status(404).json({ sucesso: false, mensagem: 'Venda não encontrada' });
            }

            return res.status(200).json({
                sucesso: true,
                mensagem: 'Venda encontrada com sucesso',
                dados: comTotal(vendas[0])
            });
        } catch (error) {
            console.error('Erro ao buscar venda:', error);
            return res.status(500).json({
                sucesso: false,
                mensagem: 'Erro interno ao buscar venda'
            });
        }
    },
}
