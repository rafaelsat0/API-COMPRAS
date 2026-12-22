const express = require('express');
const router = express.Router();
const historicoStatus = require('../controllers/historico_status');

router.get('/', historicoStatus.listarHistorico);
router.get('/:id', historicoStatus.buscarHistorico);

module.exports = router;
