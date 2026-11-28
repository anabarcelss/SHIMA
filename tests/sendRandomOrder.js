#!/usr/bin/env node
// Utilitário CLI executável para sortear um ID de pedido real no banco e enviá-lo no WhatsApp

const rawPhone = process.argv.slice(2).join(' ').trim();
const numericDigits = rawPhone.replace(/\D/g, '');

if (!rawPhone || numericDigits.length < 10) {
    console.error('Uso: node tests/sendRandomOrder.js <numero_whatsapp>');
    console.error('Ou:  npm run test -- --random <numero_whatsapp>');
    console.error('Exemplo: node tests/sendRandomOrder.js 27988460599');
    process.exit(1);
}

require('dotenv/config');
const { createBotClient } = require('../src/cfg/botClient.js');

const botClient = createBotClient();
const dataSource = botClient.isRemote ? null : require('../src/models');

async function main() {
    try {
        const result = await botClient.sendRandomCustomerOrder(rawPhone);

        console.log(`\nPedido aleatório #${result.orderId} (do banco) enviado para ${result.chatId}!`);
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
    console.error('Erro ao enviar pedido aleatório via WhatsApp:', error.message || error);
    process.exit(1);
});
