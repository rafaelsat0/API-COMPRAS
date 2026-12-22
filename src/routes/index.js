const express = require('express');
const router = express.Router();

// A ordem segue a hierarquia das chaves estrangeiras do banco
router.use('/status', require('./status'));
router.use('/clientes', require('./cliente'));
router.use('/regras-oferta', require('./regras_oferta'));
router.use('/produtos', require('./produto'));
router.use('/estoque', require('./estoque'));
router.use('/pedidos', require('./pedido'));
router.use('/historico-status', require('./historico_status'));
router.use('/vendas', require('./vendas'));
router.use('/movimentacoes-estoque', require('./movimentacao_estoque'));

module.exports = router;
