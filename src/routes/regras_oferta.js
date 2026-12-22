const express = require('express');
const router = express.Router();
const regrasOferta = require('../controllers/regras_oferta');

router.get('/', regrasOferta.listarRegrasOferta);
router.get('/:id', regrasOferta.buscarRegraOferta);
router.post('/', regrasOferta.cadastrarRegraOferta);
router.put('/:id', regrasOferta.editarRegraOferta);
router.delete('/:id', regrasOferta.deletarRegraOferta);

module.exports = router;
