const { emCentavos } = require('./validacoes');

// Tipos de regra de oferta aceitos pela API:
//  - PERCENTUAL: "valor" é a porcentagem de desconto (0 a 100)
//  - VALOR_FIXO: "valor" é o desconto em reais
const TIPOS_OFERTA = ['PERCENTUAL', 'VALOR_FIXO'];

// Calcula o desconto (em centavos) que a regra dá sobre o subtotal (em centavos).
// Se a regra está inativa ou o subtotal não chega no valor mínimo, o desconto é 0.
// O desconto nunca passa do subtotal (o pedido não fica com valor negativo).
function calcularDesconto(regra, subtotalCentavos) {
    if (!regra || !regra.ativo) return 0;
    if (subtotalCentavos < emCentavos(regra.valor_minimo)) return 0;

    let desconto = 0;
    if (regra.tipo === 'PERCENTUAL') {
        desconto = Math.round(subtotalCentavos * Number(regra.valor) / 100);
    } else if (regra.tipo === 'VALOR_FIXO') {
        desconto = emCentavos(regra.valor);
    }

    return Math.min(desconto, subtotalCentavos);
}

module.exports = { TIPOS_OFERTA, calcularDesconto };
