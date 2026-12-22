// Funções de validação reaproveitadas pelos controllers.
// Todas devolvem { valor } quando está ok ou { erro } com a mensagem pronta.

// Valida o ID que vem da URL (inteiro positivo, sem zeros à esquerda)
function idValido(id) {
    return /^[1-9]\d*$/.test(String(id));
}

// Texto obrigatório com tamanho máximo
function validarTexto(valor, campo, max) {
    if (typeof valor !== 'string' || !valor.trim()) {
        return { erro: `${campo} é obrigatório` };
    }
    const texto = valor.trim();
    if (texto.length > max) {
        return { erro: `${campo} deve ter no máximo ${max} caracteres` };
    }
    return { valor: texto };
}

// Número obrigatório. opcoes: { min, max, exclusivoMin }
function validarNumero(valor, campo, { min = 0, max = Infinity, exclusivoMin = false } = {}) {
    if (valor === undefined || valor === null || valor === '' || typeof valor === 'boolean') {
        return { erro: `${campo} é obrigatório` };
    }
    const numero = Number(valor);
    if (!Number.isFinite(numero)) {
        return { erro: `${campo} deve ser um número` };
    }
    if (exclusivoMin ? numero <= min : numero < min) {
        return { erro: exclusivoMin ? `${campo} deve ser maior que ${min}` : `${campo} não pode ser menor que ${min}` };
    }
    if (numero > max) {
        return { erro: `${campo} não pode ser maior que ${max}` };
    }
    return { valor: numero };
}

// Dinheiro: até 2 casas decimais e limite do DECIMAL(10,2) do banco
function validarDinheiro(valor, campo) {
    const resultado = validarNumero(valor, campo, { min: 0, max: 99999999.99 });
    if (resultado.erro) return resultado;
    if (Math.round(resultado.valor * 100) !== Number((resultado.valor * 100).toFixed(6))) {
        return { erro: `${campo} deve ter no máximo 2 casas decimais` };
    }
    return resultado;
}

// Quantidade: maior que zero, até 3 casas decimais (DECIMAL(12,3))
function validarQuantidade(valor, campo = 'Quantidade') {
    const resultado = validarNumero(valor, campo, { min: 0, max: 999999999.999, exclusivoMin: true });
    if (resultado.erro) return resultado;
    if (Math.abs(resultado.valor * 1000 - Math.round(resultado.valor * 1000)) > 1e-6) {
        return { erro: `${campo} deve ter no máximo 3 casas decimais` };
    }
    return { valor: Math.round(resultado.valor * 1000) / 1000 };
}

// Converte valor monetário para centavos (inteiro) para não ter erro de ponto flutuante
function emCentavos(valor) {
    return Math.round(Number(valor) * 100);
}

// Total de uma linha (preço x quantidade) em centavos, arredondado
function totalItemEmCentavos(preco, quantidade) {
    return Math.round(Number((emCentavos(preco) * Number(quantidade)).toFixed(6)));
}

module.exports = {
    idValido,
    validarTexto,
    validarNumero,
    validarDinheiro,
    validarQuantidade,
    emCentavos,
    totalItemEmCentavos,
};
