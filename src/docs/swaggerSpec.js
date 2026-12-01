// Monta a especificação OpenAPI 3.0.3 completa da Shimã Sushi API
const { securitySchemes, parameters, schemas, responses } = require('./schemas.js');
const generalPaths = require('./paths/generalPaths.js');
const authCustomerPaths = require('./paths/authCustomerPaths.js');
const addressPaths = require('./paths/addressPaths.js');
const menuPaths = require('./paths/menuPaths.js');
const menuImagePaths = require('./paths/menuImagePaths.js');
const unitPaths = require('./paths/unitPaths.js');
const orderPaths = require('./paths/orderPaths.js');
const errorReportPaths = require('./paths/errorReportPaths.js');

const swaggerSpec = {
    openapi: '3.0.3',
    info: {
        title: 'Shimã Sushi API',
        version: '1.0.0',
        description: [
            'API REST do restaurante **Shimã Sushi** para cadastro e autenticação de clientes, endereços, cardápio com imagens, pedidos e notificações de despacho via WhatsApp Web.',
            '',
            '### Autenticação e Segurança',
            '- **JWT (`bearerAuth`)**: tokens assinados em `HS256` (`issuer: "shima-api"`, validade de 15 minutos) emitidos em `POST /login`.',
            '- **RBAC e anti-IDOR/BOLA**: o middleware `authorize.js` consulta o papel atualizado (`user` ou `admin`) no banco de dados e restringe acesso a recursos de terceiros.',
            '- **Limite de payload e Rate Limiting**: corpos JSON limitados a `16kb` (`413`) e limite de requisições por IP via `express-rate-limit` (`429`).',
            '- **Padrão de erro**: todas as falhas retornam `{ "msg": "...", "status": <código> }`.',
        ].join('\n'),
    },
    servers: [
        {
            url: '/',
            description: 'Servidor atual (relativo)',
        },
        {
            url: 'https://api.shimaoriental.tech',
            description: 'Produção (VPS)',
        },
        {
            url: 'http://localhost:3000',
            description: 'Desenvolvimento local (padrão)',
        },
    ],
    tags: [
        { name: 'Geral', description: 'Verificação de saúde e status da API' },
        { name: 'Autenticação', description: 'Cadastro de clientes e login via CPF/senha com emissão de JWT' },
        { name: 'Clientes', description: 'Consulta, atualização e remoção de clientes (RBAC/anti-IDOR)' },
        { name: 'Endereços', description: 'Gerenciamento dos endereços estruturados vinculados aos clientes' },
        { name: 'Cardápio', description: 'Consulta pública e administração dos itens do cardápio' },
        { name: 'Imagens do Cardápio', description: 'Gerenciamento de imagens e definição automática de imagem principal' },
        { name: 'Unidades', description: 'Consulta pública e administração das peças unitárias (Monte seu Combo)' },
        { name: 'Pedidos', description: 'Criação, consulta, manutenção e despacho de pedidos com notificação no WhatsApp' },
        { name: 'Relatos de Erro', description: 'Feedback de erros e perfil de dispositivo do cliente (ativo apenas em desenvolvimento)' },
    ],
    paths: {
        ...generalPaths,
        ...authCustomerPaths,
        ...addressPaths,
        ...menuPaths,
        ...menuImagePaths,
        ...unitPaths,
        ...orderPaths,
        ...errorReportPaths,
    },
    components: {
        securitySchemes,
        parameters,
        responses,
        schemas,
    },
};

module.exports = swaggerSpec;
