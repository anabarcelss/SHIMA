#!/usr/bin/env node
// Utilitário CLI executável para simular a liberação pelo admin de um pedido para entrega e notificar no WhatsApp

const [rawPhoneArg = '', optionalOrderIdArg = ''] = process.argv.slice(2);
const rawPhone = rawPhoneArg.trim();
const numericDigits = rawPhone.replace(/\D/g, '');
const optionalOrderId = optionalOrderIdArg.trim();

if (!rawPhone || numericDigits.length < 10) {
    console.error('Uso: node tests/dispatchLastOrder.js <numero_whatsapp> [order_id]');
    console.error('Ou:  npm run test -- --dispatch <numero_whatsapp> [order_id]');
    console.error('Exemplo (último pedido pendente): node tests/dispatchLastOrder.js 27988460599');
    console.error('Exemplo (pedido específico): node tests/dispatchLastOrder.js 27988460599 24');
    process.exit(1);
}

require('dotenv/config');
const { createBotClient } = require('../src/cfg/botClient.js');

const botClient = createBotClient();
const dataSource = botClient.isRemote ? null : require('../src/models');

async function main() {
    try {
        const result = optionalOrderId
            ? await botClient.dispatchOrderForDelivery(optionalOrderId, {
                  adminRole: 'admin',
                  phone: rawPhone,
              })
            : await botClient.dispatchLastCustomerOrder(rawPhone, {
                  adminRole: 'admin',
              });

        console.log(
            `\nPedido #${result.orderId} liberado para entrega (status: ${result.status}) e enviado para ${result.chatId}!`
        );
        console.log('--- Mensagem enviada ---');
        console.log(result.message);
    } finally {
        await botClient.disconnect().catch(() => {});
        if (dataSource) {
            await dataSource.sequelize.close().catch(() => {});
        }
    }
}

main().catch((error) => {
    console.error('Erro ao liberar pedido para entrega via WhatsApp:', error.message || error);
    process.exit(1);
});
