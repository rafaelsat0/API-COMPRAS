// Testes de integração da API-COMPRAS.
// Precisa do banco criado (CRIAR_DB.sql) e da API rodando (npm start).
//
//   npm test                          -> usa http://localhost:3000
//   BASE_URL=http://localhost:4000 npm test
//
// Os testes criam os próprios dados (com sufixo único), então podem rodar várias vezes.

const test = require('node:test');
const assert = require('node:assert/strict');

const BASE_URL = process.env.BASE_URL || 'http://localhost:3000';
const SUFIXO = Date.now().toString(36);

async function chamar(metodo, caminho, corpo) {
    const resposta = await fetch(BASE_URL + caminho, {
        method: metodo,
        headers: { 'Content-Type': 'application/json' },
        body: corpo === undefined ? undefined : JSON.stringify(corpo),
    });
    let json = null;
    try { json = await resposta.json(); } catch { /* sem corpo */ }
    return { status: resposta.status, body: json };
}

// gera um CPF/CNPJ "numérico" único só para os testes
const numeroUnico = (tamanho) => (Date.now().toString() + Math.floor(Math.random() * 1e9)).slice(-tamanho).padStart(tamanho, '1');

// dados compartilhados entre os testes (eles rodam em ordem)
const ctx = {};

test('infra: health, rota inexistente e JSON inválido', async () => {
    const health = await chamar('GET', '/health');
    assert.equal(health.status, 200);
    assert.equal(health.body.ok, true);

    const naoExiste = await chamar('GET', '/rota-que-nao-existe');
    assert.equal(naoExiste.status, 404);
    assert.equal(naoExiste.body.sucesso, false);

    const resposta = await fetch(BASE_URL + '/status', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{nome: invalido',
    });
    assert.equal(resposta.status, 400);
});

test('status: CRUD completo, normalização e erros', async () => {
    const nome = `teste ${SUFIXO}`;

    const criado = await chamar('POST', '/status', { nome });
    assert.equal(criado.status, 201);
    assert.equal(criado.body.dados.nome, nome.toUpperCase());
    const id = criado.body.dados.id;

    const duplicado = await chamar('POST', '/status', { nome: nome.toUpperCase() });
    assert.equal(duplicado.status, 409);

    assert.equal((await chamar('POST', '/status', {})).status, 400);
    assert.equal((await chamar('POST', '/status', { nome: 'x'.repeat(51) })).status, 400);

    const busca = await chamar('GET', `/status/${id}`);
    assert.equal(busca.status, 200);
    assert.equal(busca.body.dados.id, id);

    assert.equal((await chamar('GET', '/status/abc')).status, 400);
    assert.equal((await chamar('GET', '/status/99999999')).status, 404);

    const editado = await chamar('PUT', `/status/${id}`, { nome: `${nome} editado` });
    assert.equal(editado.status, 200);
    assert.equal(editado.body.dados.id, id);
    assert.equal((await chamar('PUT', '/status/99999999', { nome: 'ABC' })).status, 404);

    const lista = await chamar('GET', '/status');
    assert.equal(lista.status, 200);
    assert.ok(lista.body.dados.some((s) => s.id === id));

    assert.equal((await chamar('DELETE', `/status/${id}`)).status, 200);
    assert.equal((await chamar('DELETE', `/status/${id}`)).status, 404);
});

test('status: garante PENDENTE, PAGO e CANCELADO para os testes de pedido', async () => {
    for (const nome of ['PENDENTE', 'PAGO', 'CANCELADO']) {
        const r = await chamar('POST', '/status', { nome });
        assert.ok([201, 409].includes(r.status), `status ${nome}: ${r.status}`);
    }
    const lista = await chamar('GET', '/status');
    ctx.status = Object.fromEntries(lista.body.dados.map((s) => [s.nome, s.id]));
    assert.ok(ctx.status.PENDENTE && ctx.status.PAGO && ctx.status.CANCELADO);
});

test('clientes: PF, PJ, validações, duplicidade, edição e exclusão', async () => {
    const cpf = numeroUnico(11);
    const email = `pf-${SUFIXO}@teste.com`;

    const pf = await chamar('POST', '/clientes', {
        nome: 'Cliente PF', email: email.toUpperCase(), telefone: '18999990000', tipo_cliente: 'pf', cpf,
    });
    assert.equal(pf.status, 201);
    assert.equal(pf.body.dados.email, email); // e-mail normalizado em minúsculas
    assert.equal(pf.body.dados.tipo_cliente, 'PF');
    ctx.clientePF = pf.body.dados.id;

    const cnpj = numeroUnico(14);
    const pj = await chamar('POST', '/clientes', {
        nome: 'Empresa PJ', email: `pj-${SUFIXO}@teste.com`, tipo_cliente: 'PJ', cnpj,
    });
    assert.equal(pj.status, 201);
    assert.equal(pj.body.dados.telefone, null);
    ctx.clientePJ = pj.body.dados.id;

    // CPF aceita pontuação
    const comPontuacao = await chamar('POST', '/clientes', {
        nome: 'Pontuado', email: `pt-${SUFIXO}@teste.com`, tipo_cliente: 'PF', cpf: '529.982.247-25',
    });
    assert.ok([201, 409].includes(comPontuacao.status));
    if (comPontuacao.status === 201) assert.equal(comPontuacao.body.dados.cpf, '52998224725');

    // erros de validação
    assert.equal((await chamar('POST', '/clientes', { nome: 'X', email: 'invalido', tipo_cliente: 'PF', cpf })).status, 400);
    assert.equal((await chamar('POST', '/clientes', { nome: 'X', email: 'a@b.com', tipo_cliente: 'PF' })).status, 400);
    assert.equal((await chamar('POST', '/clientes', { nome: 'X', email: 'a@b.com', tipo_cliente: 'PJ', cnpj: '123' })).status, 400);
    assert.equal((await chamar('POST', '/clientes', { nome: 'X', email: 'a@b.com', tipo_cliente: 'PF', cpf, cnpj })).status, 400);
    assert.equal((await chamar('POST', '/clientes', { nome: 'X', email: 'a@b.com', tipo_cliente: 'XX' })).status, 400);

    // duplicidade
    const dupEmail = await chamar('POST', '/clientes', { nome: 'Outro', email, tipo_cliente: 'PF', cpf: numeroUnico(11) });
    assert.equal(dupEmail.status, 409);
    assert.match(dupEmail.body.mensagem, /e-mail/i);
    const dupCpf = await chamar('POST', '/clientes', { nome: 'Outro', email: `outro-${SUFIXO}@teste.com`, tipo_cliente: 'PF', cpf });
    assert.equal(dupCpf.status, 409);
    assert.match(dupCpf.body.mensagem, /CPF/);

    // buscar / listar
    const busca = await chamar('GET', `/clientes/${ctx.clientePF}`);
    assert.equal(busca.status, 200);
    assert.equal(busca.body.dados.cpf, cpf);
    assert.equal((await chamar('GET', '/clientes/99999999')).status, 404);
    assert.equal((await chamar('GET', '/clientes/0')).status, 400);
    assert.ok((await chamar('GET', '/clientes')).body.dados.length >= 2);

    // editar (inclusive mandando os mesmos dados: não pode virar 404)
    const igual = await chamar('PUT', `/clientes/${ctx.clientePF}`, {
        nome: 'Cliente PF', email, telefone: '18999990000', tipo_cliente: 'PF', cpf,
    });
    assert.equal(igual.status, 200);
    const editado = await chamar('PUT', `/clientes/${ctx.clientePF}`, {
        nome: 'Cliente PF Editado', email, tipo_cliente: 'PF', cpf,
    });
    assert.equal(editado.status, 200);
    assert.equal((await chamar('GET', `/clientes/${ctx.clientePF}`)).body.dados.nome, 'Cliente PF Editado');
    assert.equal((await chamar('PUT', '/clientes/99999999', { nome: 'X', email: 'z@z.com', tipo_cliente: 'PF', cpf: numeroUnico(11) })).status, 404);

    // exclusão
    const temp = await chamar('POST', '/clientes', { nome: 'Temp', email: `temp-${SUFIXO}@teste.com`, tipo_cliente: 'PF', cpf: numeroUnico(11) });
    assert.equal((await chamar('DELETE', `/clientes/${temp.body.dados.id}`)).status, 200);
    assert.equal((await chamar('DELETE', `/clientes/${temp.body.dados.id}`)).status, 404);
});

test('regras de oferta: validações, CRUD e filtro', async () => {
    const pct = await chamar('POST', '/regras-oferta', { tipo: 'percentual', valor: 10, valor_minimo: 20 });
    assert.equal(pct.status, 201);
    assert.equal(pct.body.dados.tipo, 'PERCENTUAL');
    assert.equal(pct.body.dados.ativo, true);
    ctx.regraPct = pct.body.dados.id;

    const fixo = await chamar('POST', '/regras-oferta', { tipo: 'VALOR_FIXO', valor: 5 });
    assert.equal(fixo.status, 201);
    assert.equal(fixo.body.dados.valor_minimo, 0);
    ctx.regraFixo = fixo.body.dados.id;

    const inativa = await chamar('POST', '/regras-oferta', { tipo: 'PERCENTUAL', valor: 50, ativo: false });
    assert.equal(inativa.status, 201);
    ctx.regraInativa = inativa.body.dados.id;

    const alta = await chamar('POST', '/regras-oferta', { tipo: 'PERCENTUAL', valor: 5, valor_minimo: 100000 });
    ctx.regraAlta = alta.body.dados.id;

    assert.equal((await chamar('POST', '/regras-oferta', { tipo: 'OUTRO', valor: 5 })).status, 400);
    assert.equal((await chamar('POST', '/regras-oferta', { tipo: 'PERCENTUAL', valor: 101 })).status, 400);
    assert.equal((await chamar('POST', '/regras-oferta', { tipo: 'VALOR_FIXO', valor: -1 })).status, 400);
    assert.equal((await chamar('POST', '/regras-oferta', { tipo: 'VALOR_FIXO', valor: 1.234 })).status, 400);
    assert.equal((await chamar('POST', '/regras-oferta', { tipo: 'VALOR_FIXO' })).status, 400);
    assert.equal((await chamar('POST', '/regras-oferta', { tipo: 'VALOR_FIXO', valor: 1, ativo: 'sim' })).status, 400);

    const ativas = await chamar('GET', '/regras-oferta?ativo=true');
    assert.ok(ativas.body.dados.every((r) => r.ativo === true));
    assert.ok(ativas.body.dados.some((r) => r.id === ctx.regraPct));
    const inativas = await chamar('GET', '/regras-oferta?ativo=false');
    assert.ok(inativas.body.dados.some((r) => r.id === ctx.regraInativa));

    const edit = await chamar('PUT', `/regras-oferta/${ctx.regraFixo}`, { tipo: 'VALOR_FIXO', valor: 7.5, valor_minimo: 10 });
    assert.equal(edit.status, 200);
    assert.equal((await chamar('GET', `/regras-oferta/${ctx.regraFixo}`)).body.dados.valor, 7.5);
    assert.equal((await chamar('GET', '/regras-oferta/99999999')).status, 404);

    const temp = await chamar('POST', '/regras-oferta', { tipo: 'VALOR_FIXO', valor: 1 });
    assert.equal((await chamar('DELETE', `/regras-oferta/${temp.body.dados.id}`)).status, 200);
    assert.equal((await chamar('DELETE', `/regras-oferta/${temp.body.dados.id}`)).status, 404);
});

test('produtos: criação já cria estoque, validações, edição', async () => {
    const a = await chamar('POST', '/produtos', { nome: `Produto A ${SUFIXO}`, unidade_medida: 'UN', preco_atual: 10, quantidade_inicial: 10 });
    assert.equal(a.status, 201);
    assert.equal(a.body.dados.quantidade_atual, 10);
    ctx.prodA = a.body.dados.id;

    const b = await chamar('POST', '/produtos', { nome: `Produto B ${SUFIXO}`, unidade_medida: 'KG', preco_atual: 5.5, quantidade_inicial: 20.5 });
    assert.equal(b.status, 201);
    ctx.prodB = b.body.dados.id;

    const semEstoque = await chamar('POST', '/produtos', { nome: `Sem estoque ${SUFIXO}`, unidade_medida: 'UN', preco_atual: 1 });
    assert.equal(semEstoque.status, 201);
    assert.equal(semEstoque.body.dados.quantidade_atual, 0);
    ctx.prodZero = semEstoque.body.dados.id;

    // preço 0 é permitido (o schema aceita >= 0); preço negativo/ausente não
    assert.equal((await chamar('POST', '/produtos', { nome: `Gratis ${SUFIXO}`, unidade_medida: 'UN', preco_atual: 0 })).status, 201);
    assert.equal((await chamar('POST', '/produtos', { nome: 'X', unidade_medida: 'UN', preco_atual: -1 })).status, 400);
    assert.equal((await chamar('POST', '/produtos', { nome: 'X', unidade_medida: 'UN' })).status, 400);
    assert.equal((await chamar('POST', '/produtos', { unidade_medida: 'UN', preco_atual: 1 })).status, 400);
    assert.equal((await chamar('POST', '/produtos', { nome: 'X', unidade_medida: 'UN', preco_atual: 1, quantidade_inicial: -5 })).status, 400);

    const busca = await chamar('GET', `/produtos/${ctx.prodA}`);
    assert.equal(busca.status, 200);
    assert.equal(busca.body.dados.preco_atual, 10);
    assert.equal(busca.body.dados.quantidade_atual, 10);
    assert.equal((await chamar('GET', '/produtos/99999999')).status, 404);

    const edit = await chamar('PUT', `/produtos/${ctx.prodB}`, { nome: `Produto B ${SUFIXO}`, unidade_medida: 'KG', preco_atual: 5.5 });
    assert.equal(edit.status, 200);
    assert.equal((await chamar('PUT', '/produtos/99999999', { nome: 'X', unidade_medida: 'UN', preco_atual: 1 })).status, 404);

    assert.ok((await chamar('GET', '/produtos')).body.dados.some((p) => p.id === ctx.prodA));
});

test('estoque: consulta e criação para produto sem linha de estoque', async () => {
    const lista = await chamar('GET', '/estoque');
    assert.equal(lista.status, 200);
    assert.ok(lista.body.dados.some((e) => e.produto_id === ctx.prodA));

    const busca = await chamar('GET', `/estoque/${ctx.prodA}`);
    assert.equal(busca.status, 200);
    assert.equal(busca.body.dados.quantidade_atual, 10);
    assert.equal((await chamar('GET', '/estoque/99999999')).status, 404);
    assert.equal((await chamar('GET', '/estoque/abc')).status, 400);

    // produto já tem estoque -> 409; produto inexistente -> 404
    assert.equal((await chamar('POST', '/estoque', { produto_id: ctx.prodA, quantidade_atual: 5 })).status, 409);
    assert.equal((await chamar('POST', '/estoque', { produto_id: 99999999 })).status, 404);
    assert.equal((await chamar('POST', '/estoque', { produto_id: 'x' })).status, 400);
    assert.equal((await chamar('POST', '/estoque', { produto_id: ctx.prodA, quantidade_atual: -1 })).status, 400);
});

test('movimentações: ENTRADA, SAIDA, AJUSTE, saldo insuficiente e filtros', async () => {
    const entrada = await chamar('POST', '/movimentacoes-estoque', { produto_id: ctx.prodA, tipo: 'ENTRADA', quantidade: 5 });
    assert.equal(entrada.status, 201);
    assert.equal(entrada.body.dados.quantidade_atual, 15);

    const saida = await chamar('POST', '/movimentacoes-estoque', { produto_id: ctx.prodA, tipo: 'saida', quantidade: 3 });
    assert.equal(saida.status, 201);
    assert.equal(saida.body.dados.quantidade_atual, 12);

    const demais = await chamar('POST', '/movimentacoes-estoque', { produto_id: ctx.prodA, tipo: 'SAIDA', quantidade: 100 });
    assert.equal(demais.status, 409);
    assert.equal((await chamar('GET', `/estoque/${ctx.prodA}`)).body.dados.quantidade_atual, 12); // não mexeu

    const ajuste = await chamar('POST', '/movimentacoes-estoque', { produto_id: ctx.prodA, tipo: 'AJUSTE', quantidade: 10 });
    assert.equal(ajuste.status, 201);
    assert.equal(ajuste.body.dados.quantidade_atual, 10);

    assert.equal((await chamar('POST', '/movimentacoes-estoque', { produto_id: ctx.prodA, tipo: 'XYZ', quantidade: 1 })).status, 400);
    assert.equal((await chamar('POST', '/movimentacoes-estoque', { produto_id: ctx.prodA, tipo: 'ENTRADA', quantidade: 0 })).status, 400);
    assert.equal((await chamar('POST', '/movimentacoes-estoque', { produto_id: ctx.prodA, tipo: 'ENTRADA', quantidade: 1.0001 })).status, 400);
    assert.equal((await chamar('POST', '/movimentacoes-estoque', { produto_id: 99999999, tipo: 'ENTRADA', quantidade: 1 })).status, 404);

    const lista = await chamar('GET', `/movimentacoes-estoque?produto_id=${ctx.prodA}`);
    assert.equal(lista.status, 200);
    // 1 entrada inicial (criação do produto) + entrada + saída + ajuste
    assert.equal(lista.body.dados.length, 4);
    const soSaidas = await chamar('GET', `/movimentacoes-estoque?produto_id=${ctx.prodA}&tipo=SAIDA`);
    assert.equal(soSaidas.body.dados.length, 1);
    assert.equal((await chamar('GET', '/movimentacoes-estoque?tipo=NADA')).status, 400);

    const um = await chamar('GET', `/movimentacoes-estoque/${entrada.body.dados.id}`);
    assert.equal(um.status, 200);
    assert.equal(um.body.dados.tipo, 'ENTRADA');
    assert.equal((await chamar('GET', '/movimentacoes-estoque/99999999')).status, 404);
});

test('pedido: cria com itens e oferta, baixa estoque, grava venda, movimentação e histórico', async () => {
    // estoque atual: A = 10, B = 20.5
    // A: 2 x 10,00 = 20,00 | B: 1,5 x 5,50 = 8,25 | subtotal 28,25 | 10% = 2,825 -> 2,83 | total 25,42
    const criado = await chamar('POST', '/pedidos', {
        cliente_id: ctx.clientePF,
        regra_oferta_id: ctx.regraPct,
        itens: [
            { produto_id: ctx.prodB, quantidade: 1.5 },
            { produto_id: ctx.prodA, quantidade: 1 },
            { produto_id: ctx.prodA, quantidade: 1 }, // repetido: deve somar com o anterior
        ],
    });
    assert.equal(criado.status, 201, JSON.stringify(criado.body));
    const p = criado.body.dados;
    ctx.pedido = p.id;
    assert.equal(p.status_nome, 'PENDENTE');
    assert.equal(p.subtotal, 28.25);
    assert.equal(p.desconto, 2.83);
    assert.equal(p.valor_total, 25.42);
    assert.equal(p.itens.length, 2);
    const itemA = p.itens.find((i) => i.produto_id === ctx.prodA);
    assert.equal(itemA.quantidade, 2);
    assert.equal(itemA.total, 20);

    // estoque baixou
    assert.equal((await chamar('GET', `/estoque/${ctx.prodA}`)).body.dados.quantidade_atual, 8);
    assert.equal((await chamar('GET', `/estoque/${ctx.prodB}`)).body.dados.quantidade_atual, 19);

    // pedido completo
    const busca = await chamar('GET', `/pedidos/${ctx.pedido}`);
    assert.equal(busca.status, 200);
    assert.equal(busca.body.dados.valor_total, 25.42);
    assert.equal(busca.body.dados.subtotal, 28.25);
    assert.equal(busca.body.dados.desconto, 2.83);
    assert.equal(busca.body.dados.itens.length, 2);
    assert.equal(busca.body.dados.historico.length, 1);
    assert.equal(busca.body.dados.historico[0].status_nome, 'PENDENTE');
    assert.equal(busca.body.dados.cliente_nome, 'Cliente PF Editado');

    // vendas e movimentações ligadas ao pedido
    const vendas = await chamar('GET', `/vendas?pedido_id=${ctx.pedido}`);
    assert.equal(vendas.body.dados.length, 2);
    assert.equal(vendas.body.dados[0].status_pedido, 'PENDENTE');
    const vendaA = vendas.body.dados.find((v) => v.produto_id === ctx.prodA);
    assert.equal(vendaA.total, 20);
    const umaVenda = await chamar('GET', `/vendas/${vendaA.id}`);
    assert.equal(umaVenda.status, 200);
    assert.equal(umaVenda.body.dados.preco_unitario, 10);

    const movs = await chamar('GET', `/movimentacoes-estoque?venda_id=${vendaA.id}`);
    assert.equal(movs.body.dados.length, 1);
    assert.equal(movs.body.dados[0].tipo, 'SAIDA');
    assert.equal(movs.body.dados[0].quantidade, 2);

    // histórico pela rota própria
    const hist = await chamar('GET', `/historico-status?pedido_id=${ctx.pedido}`);
    assert.equal(hist.body.dados.length, 1);
    assert.equal((await chamar('GET', `/historico-status/${hist.body.dados[0].id}`)).status, 200);

    // a mudança de preço do produto não altera o preço da venda já feita
    await chamar('PUT', `/produtos/${ctx.prodA}`, { nome: `Produto A ${SUFIXO}`, unidade_medida: 'UN', preco_atual: 99 });
    assert.equal((await chamar('GET', `/vendas/${vendaA.id}`)).body.dados.preco_unitario, 10);
    await chamar('PUT', `/produtos/${ctx.prodA}`, { nome: `Produto A ${SUFIXO}`, unidade_medida: 'UN', preco_atual: 10 });

    // listagem com filtros
    const porCliente = await chamar('GET', `/pedidos?cliente_id=${ctx.clientePF}`);
    assert.ok(porCliente.body.dados.some((x) => x.id === ctx.pedido));
    const porStatus = await chamar('GET', `/pedidos?status_id=${ctx.status.PENDENTE}`);
    assert.ok(porStatus.body.dados.every((x) => x.status_id === ctx.status.PENDENTE));
});

test('pedido: validações e regras de negócio (nada é salvo quando falha)', async () => {
    const antesA = (await chamar('GET', `/estoque/${ctx.prodA}`)).body.dados.quantidade_atual;
    const pedidosAntes = (await chamar('GET', `/pedidos?cliente_id=${ctx.clientePJ}`)).body.dados.length;

    const item = (produto_id, quantidade) => ({ produto_id, quantidade });
    const criar = (corpo) => chamar('POST', '/pedidos', { cliente_id: ctx.clientePJ, ...corpo });

    assert.equal((await chamar('POST', '/pedidos', { itens: [item(ctx.prodA, 1)] })).status, 400);        // sem cliente
    assert.equal((await criar({ itens: [] })).status, 400);                                              // sem itens
    assert.equal((await criar({})).status, 400);
    assert.equal((await criar({ itens: [item(ctx.prodA, 0)] })).status, 400);                            // quantidade 0
    assert.equal((await criar({ itens: [item(ctx.prodA, -2)] })).status, 400);
    assert.equal((await criar({ itens: [item('x', 1)] })).status, 400);
    assert.equal((await chamar('POST', '/pedidos', { cliente_id: 99999999, itens: [item(ctx.prodA, 1)] })).status, 404);
    assert.equal((await criar({ itens: [item(99999999, 1)] })).status, 404);
    assert.equal((await criar({ regra_oferta_id: 99999999, itens: [item(ctx.prodA, 1)] })).status, 404);

    const inativa = await criar({ regra_oferta_id: ctx.regraInativa, itens: [item(ctx.prodA, 1)] });
    assert.equal(inativa.status, 400);
    assert.match(inativa.body.mensagem, /ativa/);

    const minimo = await criar({ regra_oferta_id: ctx.regraAlta, itens: [item(ctx.prodA, 1)] });
    assert.equal(minimo.status, 400);
    assert.match(minimo.body.mensagem, /pelo menos/);

    // estoque insuficiente no 2º item: o 1º item também não pode ser baixado (rollback)
    const semEstoque = await criar({ itens: [item(ctx.prodA, 1), item(ctx.prodB, 9999)] });
    assert.equal(semEstoque.status, 409);
    assert.equal(semEstoque.body.dados.produto_id, ctx.prodB);
    assert.equal(semEstoque.body.dados.disponivel, 19);

    // produto sem estoque
    assert.equal((await criar({ itens: [item(ctx.prodZero, 1)] })).status, 409);

    assert.equal((await chamar('GET', `/estoque/${ctx.prodA}`)).body.dados.quantidade_atual, antesA);
    assert.equal((await chamar('GET', `/pedidos?cliente_id=${ctx.clientePJ}`)).body.dados.length, pedidosAntes);

    // sem oferta: total = subtotal
    const semOferta = await criar({ itens: [item(ctx.prodA, 1)] });
    assert.equal(semOferta.status, 201);
    assert.equal(semOferta.body.dados.desconto, 0);
    assert.equal(semOferta.body.dados.valor_total, 10);
    ctx.pedidoSimples = semOferta.body.dados.id;

    // valor fixo maior que o subtotal nunca deixa o total negativo
    await chamar('PUT', `/regras-oferta/${ctx.regraFixo}`, { tipo: 'VALOR_FIXO', valor: 50, valor_minimo: 0 });
    const grande = await criar({ regra_oferta_id: ctx.regraFixo, itens: [item(ctx.prodA, 1)] });
    assert.equal(grande.status, 201);
    assert.equal(grande.body.dados.valor_total, 0);
    assert.equal(grande.body.dados.desconto, 10);
    ctx.pedidoGratis = grande.body.dados.id;
});

test('pedido: troca de status gera histórico e cancelamento devolve o estoque', async () => {
    const antesA = (await chamar('GET', `/estoque/${ctx.prodA}`)).body.dados.quantidade_atual;
    const antesB = (await chamar('GET', `/estoque/${ctx.prodB}`)).body.dados.quantidade_atual;

    // PENDENTE -> PAGO
    const pago = await chamar('PATCH', `/pedidos/${ctx.pedido}/status`, { status_id: ctx.status.PAGO });
    assert.equal(pago.status, 200);
    assert.equal(pago.body.dados.status_nome, 'PAGO');
    assert.equal((await chamar('PATCH', `/pedidos/${ctx.pedido}/status`, { status_id: ctx.status.PAGO })).status, 409);
    assert.equal((await chamar('PATCH', `/pedidos/${ctx.pedido}/status`, { status_id: 99999999 })).status, 404);
    assert.equal((await chamar('PATCH', `/pedidos/${ctx.pedido}/status`, {})).status, 400);
    assert.equal((await chamar('PATCH', '/pedidos/99999999/status', { status_id: ctx.status.PAGO })).status, 404);

    // cancelar (A: +2, B: +1,5)
    const cancelado = await chamar('DELETE', `/pedidos/${ctx.pedido}`);
    assert.equal(cancelado.status, 200);
    assert.equal(cancelado.body.dados.status_nome, 'CANCELADO');
    assert.equal((await chamar('GET', `/estoque/${ctx.prodA}`)).body.dados.quantidade_atual, antesA + 2);
    assert.equal((await chamar('GET', `/estoque/${ctx.prodB}`)).body.dados.quantidade_atual, antesB + 1.5);

    // histórico: PENDENTE, PAGO, CANCELADO
    const completo = await chamar('GET', `/pedidos/${ctx.pedido}`);
    assert.deepEqual(completo.body.dados.historico.map((h) => h.status_nome), ['PENDENTE', 'PAGO', 'CANCELADO']);

    // devolução ficou registrada como ENTRADA ligada à venda
    const vendas = await chamar('GET', `/vendas?pedido_id=${ctx.pedido}`);
    const movs = await chamar('GET', `/movimentacoes-estoque?venda_id=${vendas.body.dados[0].id}`);
    assert.deepEqual(movs.body.dados.map((m) => m.tipo).sort(), ['ENTRADA', 'SAIDA']);

    // cancelado não muda mais (e não devolve o estoque duas vezes)
    assert.equal((await chamar('DELETE', `/pedidos/${ctx.pedido}`)).status, 409);
    assert.equal((await chamar('PATCH', `/pedidos/${ctx.pedido}/status`, { status_id: ctx.status.PAGO })).status, 409);
    assert.equal((await chamar('GET', `/estoque/${ctx.prodA}`)).body.dados.quantidade_atual, antesA + 2);

    // cancelar pelo PATCH também devolve o estoque
    const antesA2 = (await chamar('GET', `/estoque/${ctx.prodA}`)).body.dados.quantidade_atual;
    const viaPatch = await chamar('PATCH', `/pedidos/${ctx.pedidoSimples}/status`, { status_id: ctx.status.CANCELADO });
    assert.equal(viaPatch.status, 200);
    assert.equal((await chamar('GET', `/estoque/${ctx.prodA}`)).body.dados.quantidade_atual, antesA2 + 1);

    assert.equal((await chamar('DELETE', '/pedidos/99999999')).status, 404);
    assert.equal((await chamar('GET', '/pedidos/99999999')).status, 404);
    assert.equal((await chamar('GET', '/pedidos/abc')).status, 400);
});

test('integridade: cliente, produto e status em uso não podem ser apagados', async () => {
    assert.equal((await chamar('DELETE', `/clientes/${ctx.clientePF}`)).status, 409);
    assert.equal((await chamar('DELETE', `/produtos/${ctx.prodA}`)).status, 409);
    assert.equal((await chamar('DELETE', `/status/${ctx.status.PENDENTE}`)).status, 409);

    // regra usada em pedido pode ser apagada: o pedido continua, só perde o vínculo
    const apagada = await chamar('DELETE', `/regras-oferta/${ctx.regraPct}`);
    assert.equal(apagada.status, 200);
    const pedido = await chamar('GET', `/pedidos/${ctx.pedido}`);
    assert.equal(pedido.body.dados.regra_oferta_id, null);
    assert.equal(pedido.body.dados.valor_total, 25.42);
});

test('concorrência: 6 pedidos ao mesmo tempo pela última unidade -> só 1 passa', async () => {
    const p = await chamar('POST', '/produtos', { nome: `Ultima unidade ${SUFIXO}`, unidade_medida: 'UN', preco_atual: 3, quantidade_inicial: 1 });
    const produtoId = p.body.dados.id;

    const respostas = await Promise.all(
        Array.from({ length: 6 }, () =>
            chamar('POST', '/pedidos', { cliente_id: ctx.clientePJ, itens: [{ produto_id: produtoId, quantidade: 1 }] })
        )
    );

    const status = respostas.map((r) => r.status);
    assert.equal(status.filter((s) => s === 201).length, 1, `status recebidos: ${status}`);
    assert.equal(status.filter((s) => s === 409).length, 5, `status recebidos: ${status}`);
    assert.equal((await chamar('GET', `/estoque/${produtoId}`)).body.dados.quantidade_atual, 0);
    assert.equal((await chamar('GET', `/vendas?produto_id=${produtoId}`)).body.dados.length, 1);
});
