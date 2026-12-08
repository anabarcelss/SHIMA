const BaseError = require('../errors/BaseError.js');
const NotFound = require('../errors/NotFound.js');
const RequisicaoIncorreta = require('../errors/RequisicaoIncorreta.js');
const OrderServices = require('../services/OrderServices.js');
const StoreSettingServices = require('../services/StoreSettingServices.js');
const { PrintServices, resolvePaperConfig } = require('../services/PrintServices.js');
const printSocketModule = require('../cfg/printSocket.js');

const defaultOrderServices = new OrderServices();
const defaultStoreSettingServices = new StoreSettingServices();
const defaultPrintServices = new PrintServices({
    orderServices: defaultOrderServices,
    storeSettingServices: defaultStoreSettingServices,
    printSocket: printSocketModule,
});

function requirePrintAgentToken(req, res, next) {
    const expected = String(process.env.PRINT_AGENT_TOKEN || '').trim();
    const received = String(req.headers['x-print-agent-token'] || '').trim();

    if (!expected || !printSocketModule.timingSafeTokenMatch(received, expected)) {
        return next(new BaseError('Acesso negado ao canal de impressão.', 401));
    }
    return next();
}

class PrinterController {
    constructor(options = {}) {
        this.orderServices = options.orderServices || defaultOrderServices;
        this.storeSettingServices = options.storeSettingServices || defaultStoreSettingServices;
        this.printServices = options.printServices || defaultPrintServices;
        this.printSocket = options.printSocket || printSocketModule;
    }

    async getStatus(req, res, next) {
        try {
            res.set('Cache-Control', 'no-store');
            const config = await this.storeSettingServices.getPrinterSettings();
            const agent = this.printSocket.getPrintAgentStatus();
            return res.status(200).json({ agent, config });
        } catch (erro) {
            return next(erro);
        }
    }

    async updateConfig(req, res, next) {
        try {
            res.set('Cache-Control', 'no-store');
            const updated = await this.storeSettingServices.updatePrinterSettings(req.body);
            const paperConfig = resolvePaperConfig(updated);
            const sentToAgent = this.printSocket.emitPrinterConfig(paperConfig);
            return res.status(200).json({
                msg: 'Configuração da impressora atualizada com sucesso.',
                config: updated,
                agentNotified: sentToAgent,
                agent: this.printSocket.getPrintAgentStatus(),
            });
        } catch (erro) {
            return next(erro);
        }
    }

    async printOrderManual(req, res, next) {
        try {
            const orderId = Number(req.params.id);
            const existing = await this.orderServices.getOrderWithDetailsById(orderId);
            if (!existing) {
                return next(new NotFound('Registro não encontrado'));
            }
            if (existing.status === 'Cancelado') {
                return next(
                    new RequisicaoIncorreta(`O pedido #${orderId} está cancelado e não pode ser impresso.`)
                );
            }

            const fieldsToUpdate = {};
            if (req.body.courier_name !== undefined) {
                fieldsToUpdate.courier_name = req.body.courier_name;
            }
            if (req.body.estimated_delivery_at !== undefined) {
                fieldsToUpdate.estimated_delivery_at = req.body.estimated_delivery_at;
            }
            if (Object.keys(fieldsToUpdate).length > 0) {
                await this.orderServices.updateRegistry(fieldsToUpdate, orderId);
            }

            const agentStatus = this.printSocket.getPrintAgentStatus();
            if (!agentStatus.online) {
                return next(new BaseError('Agente de impressão está offline no momento.', 503));
            }

            const requestedType = req.body.ticketType || 'both';
            const ticketTypes =
                requestedType === 'both' ? ['kitchen', 'delivery'] : [requestedType];

            const dispatchResult = await this.printServices.dispatchOrderPrintJobs(orderId, {
                ticketTypes,
                reprint: req.body.reprint !== false,
                waitAckMs: 5000,
            });

            const failed = dispatchResult.results.find((item) => !item.ok);
            if (failed) {
                const detail =
                    (failed.error && failed.error.errorMessage) ||
                    'Falha ao imprimir comanda na impressora térmica.';
                return next(new BaseError(detail, failed.offline ? 503 : 502));
            }

            return res.status(200).json({
                msg: `Impressão enviada para pedido #${orderId}.`,
                orderId,
                ticketTypes,
                results: dispatchResult.results,
            });
        } catch (erro) {
            return next(erro);
        }
    }

    async getPendingPrints(req, res, next) {
        try {
            res.set('Cache-Control', 'no-store');
            const jobs = await this.printServices.getPendingPrintJobs({ hoursWindow: 12 });
            return res.status(200).json({ jobs });
        } catch (erro) {
            return next(erro);
        }
    }
}

PrinterController.requirePrintAgentToken = requirePrintAgentToken;

module.exports = PrinterController;
