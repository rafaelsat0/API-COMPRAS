const express = require('express');
const router = express.Router();
const status = require('../controllers/status');

router.get('/', status.listarStatus);
router.get('/:id', status.buscarStatus);
router.post('/', status.cadastrarStatus);
router.put('/:id', status.editarStatus);
router.delete('/:id', status.deletarStatus);

module.exports = router;
