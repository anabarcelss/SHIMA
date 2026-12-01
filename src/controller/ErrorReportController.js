const Controller = require('./Controller.js');
const ErrorReportServices = require('../services/ErrorReportServices.js');
const { loadAuthenticatedUser } = require('../middlewares/authorize.js');
const NotFound = require('../errors/NotFound.js');
const RequisicaoIncorreta = require('../errors/RequisicaoIncorreta.js');
const dataSource = require('../models');

const errorReportServices = new ErrorReportServices();

class ErrorReportController extends Controller {
    constructor() {
        super(errorReportServices);
    }

    // Retorna o perfil de dispositivo salvo do cliente autenticado (ou null se ainda não salvou)
    async getMyDeviceProfile(req, res, next) {
        try {
            const authUser = await loadAuthenticatedUser(req);
            const deviceProfile = await this.entityService.getDeviceProfileByCustomerId(authUser.id);
            return res.status(200).json({ deviceProfile: deviceProfile || null });
        } catch (erro) {
            return next(erro);
        }
    }

    // Cria ou atualiza o perfil de dispositivo do cliente autenticado
    async upsertMyDeviceProfile(req, res, next) {
        try {
            const authUser = await loadAuthenticatedUser(req);
            const deviceProfile = await this.entityService.upsertDeviceProfile(authUser.id, req.body);
            return res.status(200).json({
                msg: 'Dados do dispositivo salvos com sucesso',
                deviceProfile,
            });
        } catch (erro) {
            return next(erro);
        }
    }

    // Registra um novo relato de erro (logado reutiliza/salva o perfil do aparelho; deslogado envia direto)
    async createReport(req, res, next) {
        try {
            let authUser = null;
            if (req.user) {
                authUser = await loadAuthenticatedUser(req);
            }

            const hasDeviceFields =
                req.body.device_type !== undefined &&
                req.body.connection_type !== undefined &&
                req.body.carrier_or_provider !== undefined;

            const result = await dataSource.sequelize.transaction(async (transaction) => {
                let deviceProfile = null;
                let deviceType = req.body.device_type;
                let connectionType = req.body.connection_type;
                let carrierOrProvider = req.body.carrier_or_provider;

                if (authUser) {
                    if (hasDeviceFields) {
                        deviceProfile = await this.entityService.upsertDeviceProfile(
                            authUser.id,
                            {
                                device_type: deviceType,
                                connection_type: connectionType,
                                carrier_or_provider: carrierOrProvider,
                            },
                            { transaction }
                        );
                    } else {
                        deviceProfile = await this.entityService.getDeviceProfileByCustomerId(
                            authUser.id,
                            { transaction }
                        );
                        if (!deviceProfile) {
                            throw new RequisicaoIncorreta(
                                'Informe o tipo do dispositivo, o tipo de conexão e a operadora ou provedor de internet'
                            );
                        }
                        deviceType = deviceProfile.device_type;
                        connectionType = deviceProfile.connection_type;
                        carrierOrProvider = deviceProfile.carrier_or_provider;
                    }
                }

                const report = await this.entityService.createRegistry(
                    {
                        customer_id: authUser ? Number(authUser.id) : null,
                        device_profile_id: deviceProfile ? Number(deviceProfile.id) : null,
                        error_type: req.body.error_type,
                        comment: req.body.comment,
                        device_type: deviceType,
                        connection_type: connectionType,
                        carrier_or_provider: carrierOrProvider,
                        contact_info: authUser ? null : (req.body.contact_info || null),
                        page_origin: req.body.page_origin || null,
                        status: 'Aberto',
                    },
                    { transaction }
                );

                return { report, deviceProfile };
            });

            // Log operacional sem dados sensíveis (fora de NODE_ENV=test)
            if (process.env.NODE_ENV !== 'test') {
                console.info(
                    `[error-report] #${result.report.id} tipo=${result.report.error_type} customer_id=${result.report.customer_id ?? 'anonimo'} dispositivo="${result.report.device_type}" conexao="${result.report.connection_type}" operadora="${result.report.carrier_or_provider}"`
                );
            }

            return res.status(201).json({
                msg: 'Relato de erro enviado com sucesso',
                report: result.report,
                deviceProfile: result.deviceProfile || null,
            });
        } catch (erro) {
            return next(erro);
        }
    }

    async getAll(req, res, next) {
        try {
            const list = await this.entityService.getAllReports({
                filters: req.errorReportFilters || {},
                pagination: req.pagination || null,
            });
            return this.sendListResponse(res, list);
        } catch (erro) {
            return next(erro);
        }
    }

    async getById(req, res, next) {
        try {
            const report = await this.entityService.getReportById(Number(req.params.id));
            if (!report) {
                return next(new NotFound('Registro não encontrado'));
            }
            return res.status(200).json(report);
        } catch (erro) {
            return next(erro);
        }
    }
}

module.exports = ErrorReportController;
