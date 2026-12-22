const db = require('../BANCO/connection');
const { idValido, validarQuantidade, emCentavos, totalItemEmCentavos } = require('../utils/validacoes');
const { calcularDesconto } = require('../utils/oferta');
const { comTransacao, ErroNegocio } = require('../utils/transacao');

// Nomes dos status que o pedido usa por conta própria (estão no INSERT-DB.sql).
// Os outros status (PAGO, ENVIADO...) podem ser livres, o pedido só troca para eles pelo ID.
const STATUS_INICIAL = 'PENDENTE';
const STATUS_CANCELADO = 'CANCELADO';

const MAX_ITENS = 100;

const dinheiro = (centavos) => centavos / 100;

// Busca um status pelo nome (dentro da transação)
async function buscarStatusPorNome(conexao, nome) {
    const [status] = await conexao.query('SELECT id, nome FROM status WHERE nome = ?', [nome]);
    if (status.length === 0) {
        throw new ErroNegocio(`O status ${nome} não está cadastrado. Rode o INSERT-DB.sql`, 500);
    }
    return status[0];
}

// Devolve ao estoque tudo o que o pedido tinha tirado (usado no cancelamento)
async function devolverEstoque(conexao, pedidoId) {
    const [vendas] = await conexao.query(
        'SELECT id, produto_id, quantidade FROM venda WHERE pedido_id = ? ORDER BY produto_id',
        [pedidoId]
    );

    for (const venda of vendas) {
        await conexao.query(
            'UPDATE estoque SET quantidade_atual = quantidade_atual + ? WHERE produto_id = ?',
            [venda.quantidade, venda.produto_id]
        );
        await conexao.query(
            "INSERT INTO movimentacao_estoque (produto_id, venda_id, tipo, quantidade) VALUES (?, ?, 'ENTRADA', ?)",
            [venda.produto_id, venda.id, venda.quantidade]
        );
    }
}

// Troca o status do pedido, grava no histórico e, se for cancelamento, devolve o estoque.
// Tem que ser chamada dentro de uma transação.
async function alterarStatus(conexao, pedidoId, novoStatus) {
    const [pedidos] = await conexao.query(
        `SELECT p.id, p.status_id, s.nome AS status_nome
         FROM pedido p
         INNER JOIN status s ON s.id = p.status_id
         WHERE p.id = ? FOR UPDATE`,
        [pedidoId]
    );

    if (pedidos.length === 0) {
        throw new ErroNegocio('Pedido não encontrado', 404);
    }
    const pedido = pedidos[0];

    if (pedido.status_nome === STATUS_CANCELADO) {
        throw new ErroNegocio('Esse pedido já está cancelado', 409);
    }
    if (pedido.status_id === novoStatus.id) {
        throw new ErroNegocio(`O pedido já está com o status ${novoStatus.nome}`, 409);
    }

    if (novoStatus.nome === STATUS_CANCELADO) {
        await devolverEstoque(conexao, pedidoId);
    }

    await conexao.query('UPDATE pedido SET status_id = ? WHERE id = ?', [novoStatus.id, pedidoId]);
    await conexao.query('INSERT INTO historico_status (pedido_id, status_id) VALUES (?, ?)', [pedidoId, novoStatus.id]);
}

// Resposta padrão para os erros de negócio / erros inesperados
function responderErro(res, error, mensagemPadrao, logMensagem) {
    if (error instanceof ErroNegocio) {
        return res.status(error.status).json({
            sucesso: false,
            mensagem: error.message,
            dados: error.dados
        });
    }
    console.error(logMensagem, error);
    return res.status(500).json({ sucesso: false, mensagem: mensagemPadrao });
}

module.exports = {
    // Cria o pedido inteiro numa transação: pedido + vendas (itens) + baixa de estoque
    // + movimentação de estoque + histórico de status. Se algo falhar, nada é salvo.
    //
    // Body: { cliente_id, regra_oferta_id (opcional), itens: [{ produto_id, quantidade }] }
    async criarPedido(req, res) {
        try {
            const { cliente_id, regra_oferta_id, itens } = req.body ?? {};

            // ---------- validações de entrada ----------
            if (!idValido(cliente_id)) {
                return res.status(400).json({ sucesso: false, mensagem: 'cliente_id inválido' });
            }

            const temRegra = regra_oferta_id !== undefined && regra_oferta_id !== null;
            if (temRegra && !idValido(regra_oferta_id)) {
                return res.status(400).json({ sucesso: false, mensagem: 'regra_oferta_id inválido' });
            }

            if (!Array.isArray(itens) || itens.length === 0) {
                return res.status(400).json({ sucesso: false, mensagem: 'O pedido precisa ter pelo menos um item' });
            }
            if (itens.length > MAX_ITENS) {
                return res.status(400).json({ sucesso: false, mensagem: `O pedido pode ter no máximo ${MAX_ITENS} itens` });
            }

            // junta itens repetidos do mesmo produto somando as quantidades
            const quantidadePorProduto = new Map();
            for (const item of itens) {
                if (!idValido(item?.produto_id)) {
                    return res.status(400).json({ sucesso: false, mensagem: 'Cada item precisa de um produto_id válido' });
                }
                const qtdValida = validarQuantidade(item.quantidade, 'A quantidade do item');
                if (qtdValida.erro) {
                    return res.status(400).json({ sucesso: false, mensagem: qtdValida.erro });
                }
                const produtoId = Number(item.produto_id);
                const somada = (quantidadePorProduto.get(produtoId) ?? 0) + qtdValida.valor;
                quantidadePorProduto.set(produtoId, Math.round(somada * 1000) / 1000);
            }

            // ordem fixa por produto: evita deadlock quando dois pedidos disputam os mesmos produtos
            const itensOrdenados = [...quantidadePorProduto.entries()]
                .sort((a, b) => a[0] - b[0])
                .map(([produto_id, quantidade]) => ({ produto_id, quantidade }));

            // ---------- transação ----------
            const dados = await comTransacao(async (conexao) => {
                const [clientes] = await conexao.query('SELECT id FROM cliente WHERE id = ?', [cliente_id]);
                if (clientes.length === 0) {
                    throw new ErroNegocio('Cliente não encontrado', 404);
                }

                const statusInicial = await buscarStatusPorNome(conexao, STATUS_INICIAL);

                // produtos e preços da hora do pedido
                const [produtos] = await conexao.query(
                    'SELECT id, nome, preco_atual FROM produto WHERE id IN (?)',
                    [itensOrdenados.map((i) => i.produto_id)]
                );
                const produtoPorId = new Map(produtos.map((p) => [p.id, p]));

                let subtotal = 0;
                const linhas = itensOrdenados.map((item) => {
                    const produto = produtoPorId.get(item.produto_id);
                    if (!produto) {
                        throw new ErroNegocio(`Produto ${item.produto_id} não encontrado`, 404);
                    }
                    const total = totalItemEmCentavos(produto.preco_atual, item.quantidade);
                    subtotal += total;
                    return {
                        produto_id: produto.id,
                        produto_nome: produto.nome,
                        quantidade: item.quantidade,
                        preco_unitario: produto.preco_atual,
                        total
                    };
                });

                // oferta (opcional)
                let desconto = 0;
                if (temRegra) {
                    const [regras] = await conexao.query('SELECT * FROM regra_oferta WHERE id = ?', [regra_oferta_id]);
                    if (regras.length === 0) {
                        throw new ErroNegocio('Regra de oferta não encontrada', 404);
                    }
                    const regra = regras[0];
                    if (!regra.ativo) {
                        throw new ErroNegocio('Essa regra de oferta não está ativa', 400);
                    }
                    if (subtotal < emCentavos(regra.valor_minimo)) {
                        throw new ErroNegocio(
                            `O pedido precisa de pelo menos R$ ${Number(regra.valor_minimo).toFixed(2)} para usar essa oferta`,
                            400
                        );
                    }
                    desconto = calcularDesconto(regra, subtotal);
                }

                const valorTotal = subtotal - desconto;

                const [pedido] = await conexao.query(
                    'INSERT INTO pedido (cliente_id, status_id, regra_oferta_id, valor_total) VALUES (?, ?, ?, ?)',
                    [cliente_id, statusInicial.id, temRegra ? regra_oferta_id : null, dinheiro(valorTotal)]
                );
                const pedidoId = pedido.insertId;

                // itens (venda) + baixa de estoque + movimentação
                for (const linha of linhas) {
                    // baixa atômica: só desconta se tiver quantidade suficiente
                    const [baixa] = await conexao.query(
                        'UPDATE estoque SET quantidade_atual = quantidade_atual - ? WHERE produto_id = ? AND quantidade_atual >= ?',
                        [linha.quantidade, linha.produto_id, linha.quantidade]
                    );

                    if (baixa.affectedRows === 0) {
                        const [estoque] = await conexao.query(
                            'SELECT quantidade_atual FROM estoque WHERE produto_id = ?',
                            [linha.produto_id]
                        );
                        throw new ErroNegocio(`Estoque insuficiente para o produto "${linha.produto_nome}"`, 409, {
                            produto_id: linha.produto_id,
                            solicitado: linha.quantidade,
                            disponivel: estoque.length ? estoque[0].quantidade_atual : 0
                        });
                    }

                    const [venda] = await conexao.query(
                        'INSERT INTO venda (pedido_id, produto_id, quantidade, preco_unitario) VALUES (?, ?, ?, ?)',
                        [pedidoId, linha.produto_id, linha.quantidade, linha.preco_unitario]
                    );
                    linha.venda_id = venda.insertId;

                    await conexao.query(
                        "INSERT INTO movimentacao_estoque (produto_id, venda_id, tipo, quantidade) VALUES (?, ?, 'SAIDA', ?)",
                        [linha.produto_id, venda.insertId, linha.quantidade]
                    );
                }

                await conexao.query(
                    'INSERT INTO historico_status (pedido_id, status_id) VALUES (?, ?)',
                    [pedidoId, statusInicial.id]
                );

                return {
                    id: pedidoId,
                    cliente_id: Number(cliente_id),
                    status_id: statusInicial.id,
                    status_nome: statusInicial.nome,
                    regra_oferta_id: temRegra ? Number(regra_oferta_id) : null,
                    subtotal: dinheiro(subtotal),
                    desconto: dinheiro(desconto),
                    valor_total: dinheiro(valorTotal),
                    itens: linhas.map((l) => ({
                        venda_id: l.venda_id,
                        produto_id: l.produto_id,
                        produto_nome: l.produto_nome,
                        quantidade: l.quantidade,
                        preco_unitario: l.preco_unitario,
                        total: dinheiro(l.total)
                    }))
                };
            });

            return res.status(201).json({
                sucesso: true,
                mensagem: 'Pedido criado com sucesso',
                dados
            });
        } catch (error) {
            return responderErro(res, error, 'Erro interno ao criar pedido', 'Erro ao criar pedido:');
        }
    },

    // filtros opcionais: ?cliente_id=1&status_id=2
    async listarPedido(req, res) {
        try {
            const { cliente_id, status_id } = req.query;
            const filtros = [];
            const values = [];

            if (cliente_id !== undefined) {
                if (!idValido(cliente_id)) {
                    return res.status(400).json({ sucesso: false, mensagem: 'cliente_id inválido' });
                }
                filtros.push('p.cliente_id = ?');
                values.push(cliente_id);
            }

            if (status_id !== undefined) {
                if (!idValido(status_id)) {
                    return res.status(400).json({ sucesso: false, mensagem: 'status_id inválido' });
                }
                filtros.push('p.status_id = ?');
                values.push(status_id);
            }

            const where = filtros.length ? `WHERE ${filtros.join(' AND ')}` : '';

            const sql = `
                SELECT p.id, p.cliente_id, c.nome AS cliente_nome,
                       p.status_id, s.nome AS status_nome,
                       p.regra_oferta_id, p.valor_total, p.criado_em
                FROM pedido p
                INNER JOIN cliente c ON c.id = p.cliente_id
                INNER JOIN status s ON s.id = p.status_id
                ${where}
                ORDER BY p.id DESC
            `;

            const [pedidos] = await db.query(sql, values);

            return res.status(200).json({
                sucesso: true,
                mensagem: 'Pedidos listados com sucesso',
                dados: pedidos
            });
        } catch (error) {
            console.error('Erro ao listar pedidos:', error);
            return res.status(500).json({
                sucesso: false,
                mensagem: 'Erro interno ao listar pedidos'
            });
        }
    },

    // pedido completo: dados, itens e histórico de status
    async buscarPedido(req, res) {
        try {
            const { id } = req.params;

            if (!idValido(id)) {
                return res.status(400).json({ sucesso: false, mensagem: 'ID do pedido inválido' });
            }

            const [pedidos] = await db.query(
                `SELECT p.id, p.cliente_id, c.nome AS cliente_nome,
                        p.status_id, s.nome AS status_nome,
                        p.regra_oferta_id, p.valor_total, p.criado_em
                 FROM pedido p
                 INNER JOIN cliente c ON c.id = p.cliente_id
                 INNER JOIN status s ON s.id = p.status_id
                 WHERE p.id = ?`,
                [id]
            );

            if (pedidos.length === 0) {
                return res.status(404).json({ sucesso: false, mensagem: 'Pedido não encontrado' });
            }

            const [vendas] = await db.query(
                `SELECT v.id AS venda_id, v.produto_id, p.nome AS produto_nome, p.unidade_medida,
                        v.quantidade, v.preco_unitario
                 FROM venda v
                 INNER JOIN produto p ON p.id = v.produto_id
                 WHERE v.pedido_id = ?
                 ORDER BY v.id`,
                [id]
            );

            const [historico] = await db.query(
                `SELECT h.id, h.status_id, s.nome AS status_nome, h.criado_em
                 FROM historico_status h
                 INNER JOIN status s ON s.id = h.status_id
                 WHERE h.pedido_id = ?
                 ORDER BY h.id`,
                [id]
            );

            const itens = vendas.map((v) => ({
                ...v,
                total: dinheiro(totalItemEmCentavos(v.preco_unitario, v.quantidade))
            }));
            const subtotal = vendas.reduce((soma, v) => soma + totalItemEmCentavos(v.preco_unitario, v.quantidade), 0);
            const pedido = pedidos[0];

            return res.status(200).json({
                sucesso: true,
                mensagem: 'Pedido encontrado com sucesso',
                dados: {
                    ...pedido,
                    subtotal: dinheiro(subtotal),
                    desconto: dinheiro(subtotal - emCentavos(pedido.valor_total)),
                    itens,
                    historico
                }
            });
        } catch (error) {
            console.error('Erro ao buscar pedido:', error);
            return res.status(500).json({
                sucesso: false,
                mensagem: 'Erro interno ao buscar pedido'
            });
        }
    },

    // Body: { status_id }
    // Trocar para CANCELADO também devolve os itens ao estoque.
    async atualizarStatusPedido(req, res) {
        try {
            const { id } = req.params;
            const { status_id } = req.body ?? {};

            if (!idValido(id)) {
                return res.status(400).json({ sucesso: false, mensagem: 'ID do pedido inválido' });
            }
            if (!idValido(status_id)) {
                return res.status(400).json({ sucesso: false, mensagem: 'status_id inválido' });
            }

            const dados = await comTransacao(async (conexao) => {
                const [status] = await conexao.query('SELECT id, nome FROM status WHERE id = ?', [status_id]);
                if (status.length === 0) {
                    throw new ErroNegocio('Status não encontrado', 404);
                }

                await alterarStatus(conexao, id, status[0]);

                return { id: Number(id), status_id: status[0].id, status_nome: status[0].nome };
            });

            return res.status(200).json({
                sucesso: true,
                mensagem: 'Status do pedido atualizado com sucesso',
                dados
            });
        } catch (error) {
            return responderErro(res, error, 'Erro interno ao atualizar status do pedido', 'Erro ao atualizar status do pedido:');
        }
    },

    // O pedido não é apagado do banco: ele é CANCELADO, os itens voltam para o estoque
    // e o histórico fica registrado.
    async deletarPedido(req, res) {
        try {
            const { id } = req.params;

            if (!idValido(id)) {
                return res.status(400).json({ sucesso: false, mensagem: 'ID do pedido inválido' });
            }

            const dados = await comTransacao(async (conexao) => {
                const cancelado = await buscarStatusPorNome(conexao, STATUS_CANCELADO);

                await alterarStatus(conexao, id, cancelado);

                return { id: Number(id), status_id: cancelado.id, status_nome: cancelado.nome };
            });

            return res.status(200).json({
                sucesso: true,
                mensagem: 'Pedido cancelado com sucesso',
                dados
            });
        } catch (error) {
            return responderErro(res, error, 'Erro interno ao cancelar pedido', 'Erro ao cancelar pedido:');
        }
    }
};
