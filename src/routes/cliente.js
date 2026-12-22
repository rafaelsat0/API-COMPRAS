const express = require('express');
const router = express.Router();
const cliente = require('../controllers/cliente');

router.get('/', cliente.listarClientes);
router.get('/:id', cliente.buscarCliente);
router.post('/', cliente.cadastrarCliente);
router.put('/:id', cliente.editarCliente);
router.delete('/:id', cliente.deletarCliente);

module.exports = router;
