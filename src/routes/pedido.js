const express = require('express');
const router = express.Router();
const pedido = require('../controllers/pedido');

router.get('/', pedido.listarPedido);
router.get('/:id', pedido.buscarPedido);
router.post('/', pedido.criarPedido);
router.patch('/:id/status', pedido.atualizarStatusPedido);
router.delete('/:id', pedido.deletarPedido); // cancela o pedido e devolve o estoque

module.exports = router;
