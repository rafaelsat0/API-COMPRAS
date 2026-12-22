const express = require('express');
const router = express.Router();
const produto = require('../controllers/produto');

router.get('/', produto.listarProdutos);
router.get('/:id', produto.buscarProduto);
router.post('/', produto.criarProduto);
router.put('/:id', produto.editarProduto);
router.delete('/:id', produto.deletarProduto);

module.exports = router;
