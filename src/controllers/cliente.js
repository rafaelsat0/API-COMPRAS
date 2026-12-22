const db = require ('../BANCO/connection')
const { idValido, validarTexto } = require('../utils/validacoes');

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Valida e normaliza os dados do cliente (serve para cadastrar e para editar).
// Regra do banco: PF precisa de CPF (e não pode ter CNPJ), PJ precisa de CNPJ (e não pode ter CPF).
function validarCliente(body) {
    const { nome, email, telefone, tipo_cliente, cpf, cnpj } = body ?? {};

    const nomeValido = validarTexto(nome, 'O nome', 150);
    if (nomeValido.erro) return { erro: nomeValido.erro };

    const emailValido = validarTexto(email, 'O e-mail', 150);
    if (emailValido.erro) return { erro: emailValido.erro };
    if (!EMAIL_REGEX.test(emailValido.valor)) {
        return { erro: 'E-mail inválido' };
    }

    let telefoneFinal = null;
    if (telefone !== undefined && telefone !== null && telefone !== '') {
        const telefoneValido = validarTexto(telefone, 'O telefone', 20);
        if (telefoneValido.erro) return { erro: telefoneValido.erro };
        telefoneFinal = telefoneValido.valor;
    }

    const tipo = typeof tipo_cliente === 'string' ? tipo_cliente.trim().toUpperCase() : '';
    if (tipo !== 'PF' && tipo !== 'PJ') {
        return { erro: "O tipo do cliente deve ser 'PF' ou 'PJ'" };
    }

    // deixa só os números (aceita 123.456.789-00 e 12.345.678/0001-90)
    const apenasNumeros = (valor) => String(valor ?? '').replace(/\D/g, '');
    let cpfFinal = null;
    let cnpjFinal = null;

    if (tipo === 'PF') {
        cpfFinal = apenasNumeros(cpf);
        if (cpfFinal.length !== 11) {
            return { erro: 'Cliente PF precisa de um CPF com 11 dígitos' };
        }
        if (cnpj) {
            return { erro: 'Cliente PF não pode ter CNPJ' };
        }
    } else {
        cnpjFinal = apenasNumeros(cnpj);
        if (cnpjFinal.length !== 14) {
            return { erro: 'Cliente PJ precisa de um CNPJ com 14 dígitos' };
        }
        if (cpf) {
            return { erro: 'Cliente PJ não pode ter CPF' };
        }
    }

    return {
        dados: {
            nome: nomeValido.valor,
            email: emailValido.valor.toLowerCase(),
            telefone: telefoneFinal,
            tipo_cliente: tipo,
            cpf: cpfFinal,
            cnpj: cnpjFinal,
        }
    };
}

// Descobre qual campo único gerou o erro de duplicidade (e-mail, CPF ou CNPJ)
function mensagemDuplicado(error) {
    const detalhe = error.sqlMessage || '';
    if (detalhe.includes('uq_cliente_email')) return 'Já existe um cliente com esse e-mail';
    if (detalhe.includes('uq_cliente_cpf')) return 'Já existe um cliente com esse CPF';
    if (detalhe.includes('uq_cliente_cnpj')) return 'Já existe um cliente com esse CNPJ';
    return 'Já existe um cliente com esses dados';
}

const COLUNAS = 'id, nome, email, telefone, tipo_cliente, cpf, cnpj, criado_em';

module.exports = {
    async listarClientes(req, res) {
        try {
            const [clientes] = await db.query(`SELECT ${COLUNAS} FROM cliente ORDER BY id`);

            return res.status(200).json({
                sucesso: true,
                mensagem: 'Clientes listados com sucesso',
                dados: clientes
            });
        } catch (error) {
            console.error('Erro ao listar clientes:', error);
            return res.status(500).json({
                sucesso: false,
                mensagem: 'Erro ao listar clientes'
            });
        }
    },

    async buscarCliente(req, res) {
        try {
            const { id } = req.params;

            if (!idValido(id)) {
                return res.status(400).json({
                    sucesso: false,
                    mensagem: 'ID inválido'
                });
            }

            const [clientes] = await db.query(`SELECT ${COLUNAS} FROM cliente WHERE id = ?`, [id]);

            if (clientes.length === 0) {
                return res.status(404).json({
                    sucesso: false,
                    mensagem: 'Cliente não encontrado'
                });
            }

            return res.status(200).json({
                sucesso: true,
                mensagem: 'Cliente encontrado com sucesso',
                dados: clientes[0]
            });
        } catch (error) {
            console.error('Erro ao buscar cliente:', error);
            return res.status(500).json({
                sucesso: false,
                mensagem: 'Erro ao buscar cliente'
            });
        }
    },

    async cadastrarCliente(req, res) {
        try {
            const { dados, erro } = validarCliente(req.body);

            if (erro) {
                return res.status(400).json({ sucesso: false, mensagem: erro });
            }

            const sql = `
                INSERT INTO cliente (nome, email, telefone, tipo_cliente, cpf, cnpj)
                VALUES (?, ?, ?, ?, ?, ?)
            `;
            const values = [dados.nome, dados.email, dados.telefone, dados.tipo_cliente, dados.cpf, dados.cnpj];

            const [resultado] = await db.query(sql, values);

            return res.status(201).json({
                sucesso: true,
                mensagem: 'Cliente cadastrado com sucesso',
                dados: { id: resultado.insertId, ...dados }
            });
        } catch (error) {
            if (error.code === 'ER_DUP_ENTRY') {
                return res.status(409).json({ sucesso: false, mensagem: mensagemDuplicado(error) });
            }
            console.error('Erro ao cadastrar cliente:', error);
            return res.status(500).json({
                sucesso: false,
                mensagem: 'Erro ao cadastrar cliente'
            });
        }
    },

    async editarCliente(req, res) {
        try {
            const { id } = req.params;

            if (!idValido(id)) {
                return res.status(400).json({
                    sucesso: false,
                    mensagem: 'ID inválido'
                });
            }

            const { dados, erro } = validarCliente(req.body);

            if (erro) {
                return res.status(400).json({ sucesso: false, mensagem: erro });
            }

            const sql = `
                UPDATE cliente
                SET nome = ?, email = ?, telefone = ?, tipo_cliente = ?, cpf = ?, cnpj = ?
                WHERE id = ?
            `;
            const values = [dados.nome, dados.email, dados.telefone, dados.tipo_cliente, dados.cpf, dados.cnpj, id];

            const [resultado] = await db.query(sql, values);

            // affectedRows conta como "encontrado" mesmo quando nada mudou (mysql2 usa CLIENT_FOUND_ROWS)
            if (resultado.affectedRows === 0) {
                return res.status(404).json({
                    sucesso: false,
                    mensagem: 'Cliente não encontrado'
                });
            }

            return res.status(200).json({
                sucesso: true,
                mensagem: 'Cliente editado com sucesso',
                dados: { id: Number(id), ...dados }
            });
        } catch (error) {
            if (error.code === 'ER_DUP_ENTRY') {
                return res.status(409).json({ sucesso: false, mensagem: mensagemDuplicado(error) });
            }
            console.error('Erro ao editar cliente:', error);
            return res.status(500).json({
                sucesso: false,
                mensagem: 'Erro ao editar o Cliente'
            });
        }
    },

    async deletarCliente(req, res) {
        try {
            const { id } = req.params;

            if (!idValido(id)) {
                return res.status(400).json({
                    sucesso: false,
                    mensagem: 'ID inválido'
                });
            }

            const [resultado] = await db.query('DELETE FROM cliente WHERE id = ?', [id]);

            if (resultado.affectedRows === 0) {
                return res.status(404).json({
                    sucesso: false,
                    mensagem: 'Cliente não encontrado'
                });
            }

            return res.status(200).json({
                sucesso: true,
                mensagem: 'Cliente deletado com sucesso'
            });
        } catch (error) {
            // cliente que já tem pedido não pode ser apagado (chave estrangeira em pedido)
            if (error.code === 'ER_ROW_IS_REFERENCED_2') {
                return res.status(409).json({
                    sucesso: false,
                    mensagem: 'Não é possível deletar o cliente, pois ele possui pedidos'
                });
            }
            console.error('Erro ao deletar cliente:', error);
            return res.status(500).json({
                sucesso: false,
                mensagem: 'Erro ao deletar cliente'
            });
        }
    },
}
