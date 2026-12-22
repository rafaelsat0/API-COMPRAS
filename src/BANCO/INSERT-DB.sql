-- ============================================================
-- DADOS INICIAIS - API DE VENDAS
-- Rode depois do CRIAR_DB.sql
-- ============================================================

USE api_vendas;


-- ============================================================
-- 1. STATUS
-- PENDENTE e CANCELADO são usados pela API (criação e cancelamento do pedido),
-- então precisam existir. Os outros são livres.
-- INSERT IGNORE: pode rodar de novo sem dar erro de nome duplicado.
-- ============================================================

INSERT IGNORE INTO status (nome) VALUES
    ('PENDENTE'),
    ('PAGO'),
    ('ENVIADO'),
    ('ENTREGUE'),
    ('CANCELADO');


-- ============================================================
-- 2. DADOS DE EXEMPLO (opcional, serve para testar a API)
-- Rode só uma vez.
-- ============================================================

INSERT INTO cliente (nome, email, telefone, tipo_cliente, cpf, cnpj) VALUES
    ('Maria Silva', 'maria@exemplo.com', '18999990000', 'PF', '12345678901', NULL),
    ('Padaria Pão Quente LTDA', 'contato@paoquente.com', '1832220000', 'PJ', NULL, '12345678000199');

INSERT INTO regra_oferta (tipo, valor, valor_minimo, ativo) VALUES
    ('PERCENTUAL', 10.00, 100.00, TRUE),
    ('VALOR_FIXO', 20.00, 150.00, TRUE);

INSERT INTO produto (nome, unidade_medida, preco_atual) VALUES
    ('Arroz 5kg', 'UN', 28.90),
    ('Feijão carioca', 'KG', 8.50),
    ('Café torrado 500g', 'UN', 18.75);

-- todo produto precisa de uma linha no estoque
INSERT INTO estoque (produto_id, quantidade_atual) VALUES
    (1, 50.000),
    (2, 120.500),
    (3, 30.000);

-- e a entrada inicial fica registrada na movimentação
INSERT INTO movimentacao_estoque (produto_id, tipo, quantidade) VALUES
    (1, 'ENTRADA', 50.000),
    (2, 'ENTRADA', 120.500),
    (3, 'ENTRADA', 30.000);
