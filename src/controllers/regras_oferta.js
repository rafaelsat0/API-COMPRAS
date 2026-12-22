const db = require ('../BANCO/connection');
const { idValido, validarDinheiro } = require('../utils/validacoes');
const { TIPOS_OFERTA } = require('../utils/oferta');

// Valida os dados da regra (serve para cadastrar e para editar)
function validarRegra(body) {
    const { tipo, valor, valor_minimo, ativo } = body ?? {};

    const tipoFinal = typeof tipo === 'string' ? tipo.trim().toUpperCase() : '';
    if (!TIPOS_OFERTA.includes(tipoFinal)) {
        return { erro: `O tipo da regra deve ser um destes: ${TIPOS_OFERTA.join(', ')}` };
    }

    const valorValido = validarDinheiro(valor, 'O valor');
    if (valorValido.erro) return { erro: valorValido.erro };
    if (tipoFinal === 'PERCENTUAL' && valorValido.valor > 100) {
        return { erro: 'O desconto percentual não pode ser maior que 100' };
    }

    // valor_minimo é opcional (padrão 0)
    let valorMinimo = 0;
    if (valor_minimo !== undefined && valor_minimo !== null) {
        const minimoValido = validarDinheiro(valor_minimo, 'O valor mínimo');
        if (minimoValido.erro) return { erro: minimoValido.erro };
        valorMinimo = minimoValido.valor;
    }

    // ativo é opcional (padrão true)
    let ativoFinal = true;
    if (ativo !== undefined && ativo !== null) {
        if (![true, false, 1, 0].includes(ativo)) {
            return { erro: "O campo 'ativo' deve ser true ou false" };
        }
        ativoFinal = Boolean(ativo);
    }

    return { dados: { tipo: tipoFinal, valor: valorValido.valor, valor_minimo: valorMinimo, ativo: ativoFinal } };
}

const COLUNAS = 'id, tipo, valor, valor_minimo, ativo';

// o MySQL devolve BOOLEAN como 0/1, aqui eu converto para true/false
function formatar(regra) {
    return { ...regra, ativo: Boolean(regra.ativo) };
}

module.exports = {
    async listarRegrasOferta(req, res) {
        try {
            // filtro opcional: /regras-oferta?ativo=true
            let sql = `SELECT ${COLUNAS} FROM regra_oferta`;
            const values = [];
            if (req.query.ativo === 'true' || req.query.ativo === 'false') {
                sql += ' WHERE ativo = ?';
                values.push(req.query.ativo === 'true' ? 1 : 0);
            }
            sql += ' ORDER BY id';

            const [regras] = await db.query(sql, values);

            return res.status(200).json({
                sucesso: true,
                mensagem: 'Regras de oferta listadas com sucesso',
                dados: regras.map(formatar)
            });
        } catch (error) {
            console.error('Erro ao listar regras de oferta:', error);
            return res.status(500).json({
                sucesso: false,
                mensagem: 'Erro interno ao listar regras de oferta'
            });
        }
    },

    async buscarRegraOferta(req, res) {
        try {
            const { id } = req.params;

            if (!idValido(id)) {
                return res.status(400).json({ sucesso: false, mensagem: 'ID inválido' });
            }

            const [regras] = await db.query(`SELECT ${COLUNAS} FROM regra_oferta WHERE id = ?`, [id]);

            if (regras.length === 0) {
                return res.status(404).json({ sucesso: false, mensagem: 'Regra de oferta não encontrada' });
            }

            return res.status(200).json({
                sucesso: true,
                mensagem: 'Regra de oferta encontrada com sucesso',
                dados: formatar(regras[0])
            });
        } catch (error) {
            console.error('Erro ao buscar regra de oferta:', error);
            return res.status(500).json({
                sucesso: false,
                mensagem: 'Erro interno ao buscar regra de oferta'
            });
        }
    },

    async cadastrarRegraOferta(req, res) {
        try {
            const { dados, erro } = validarRegra(req.body);

            if (erro) {
                return res.status(400).json({ sucesso: false, mensagem: erro });
            }

            const [resultado] = await db.query(
                'INSERT INTO regra_oferta (tipo, valor, valor_minimo, ativo) VALUES (?, ?, ?, ?)',
                [dados.tipo, dados.valor, dados.valor_minimo, dados.ativo]
            );

            return res.status(201).json({
                sucesso: true,
                mensagem: 'Regra de oferta cadastrada com sucesso',
                dados: { id: resultado.insertId, ...dados }
            });
        } catch (error) {
            console.error('Erro ao cadastrar regra de oferta:', error);
            return res.status(500).json({
                sucesso: false,
                mensagem: 'Erro interno ao cadastrar regra de oferta'
            });
        }
    },

    async editarRegraOferta(req, res) {
        try {
            const { id } = req.params;

            if (!idValido(id)) {
                return res.status(400).json({ sucesso: false, mensagem: 'ID inválido' });
            }

            const { dados, erro } = validarRegra(req.body);

            if (erro) {
                return res.status(400).json({ sucesso: false, mensagem: erro });
            }

            const [resultado] = await db.query(
                'UPDATE regra_oferta SET tipo = ?, valor = ?, valor_minimo = ?, ativo = ? WHERE id = ?',
                [dados.tipo, dados.valor, dados.valor_minimo, dados.ativo, id]
            );

            if (resultado.affectedRows === 0) {
                return res.status(404).json({ sucesso: false, mensagem: 'Regra de oferta não encontrada' });
            }

            return res.status(200).json({
                sucesso: true,
                mensagem: 'Regra de oferta atualizada com sucesso',
                dados: { id: Number(id), ...dados }
            });
        } catch (error) {
            console.error('Erro ao editar regra de oferta:', error);
            return res.status(500).json({
                sucesso: false,
                mensagem: 'Erro interno ao editar regra de oferta'
            });
        }
    },

    async deletarRegraOferta(req, res) {
        try {
            const { id } = req.params;

            if (!idValido(id)) {
                return res.status(400).json({ sucesso: false, mensagem: 'ID inválido' });
            }

            // os pedidos que usaram a regra continuam existindo (a FK é ON DELETE SET NULL)
            const [resultado] = await db.query('DELETE FROM regra_oferta WHERE id = ?', [id]);

            if (resultado.affectedRows === 0) {
                return res.status(404).json({ sucesso: false, mensagem: 'Regra de oferta não encontrada' });
            }

            return res.status(200).json({
                sucesso: true,
                mensagem: 'Regra de oferta deletada com sucesso'
            });
        } catch (error) {
            console.error('Erro ao deletar regra de oferta:', error);
            return res.status(500).json({
                sucesso: false,
                mensagem: 'Erro interno ao deletar regra de oferta'
            });
        }
    },
};
