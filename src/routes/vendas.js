const express = require('express');
const router = express.Router();
const vendas = require('../controllers/vendas');

router.get('/', vendas.listarVendas);
router.get('/:id', vendas.buscarVenda);

module.exports = router;
