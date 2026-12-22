const express = require('express');
const router = express.Router();
const estoque = require('../controllers/estoque');

router.get('/', estoque.listarEstoque);
router.get('/:produto_id', estoque.buscarEstoque);
router.post('/', estoque.criarEstoque);

module.exports = router;
