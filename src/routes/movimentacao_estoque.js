const express = require('express');
const router = express.Router();
const movimentacaoEstoque = require('../controllers/movimentacao_estoque');

router.get('/', movimentacaoEstoque.listarMovimentacoes);
router.get('/:id', movimentacaoEstoque.buscarMovimentacao);
router.post('/', movimentacaoEstoque.registrarMovimentacao);

module.exports = router;
