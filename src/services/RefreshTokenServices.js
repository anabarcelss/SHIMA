const Services = require('./Services.js');
const dataSource = require('../models');
const {
    generateOpaqueRefreshToken,
    hashRefreshToken,
    getRefreshTtlMs,
} = require('../middlewares/refreshToken.js');

class RefreshTokenServices extends Services {
    constructor() {
        super('Refresh_token', {
            createFields: ['customer_id', 'token_hash', 'remember_me', 'expires_at', 'revoked_at', 'replaced_by_hash'],
            updateFields: ['revoked_at', 'replaced_by_hash'],
        });
    }

    async createToken({ customerId, rememberMe = false }, { transaction } = {}) {
        const rememberFlag = Boolean(rememberMe);
        const ttlMs = getRefreshTtlMs(rememberFlag);
        const rawToken = generateOpaqueRefreshToken();
        const tokenHash = hashRefreshToken(rawToken);
        const expiresAt = new Date(Date.now() + ttlMs);

        const record = await this.createRegistry(
            {
                customer_id: customerId,
                token_hash: tokenHash,
                remember_me: rememberFlag,
                expires_at: expiresAt,
            },
            transaction ? { transaction } : {}
        );

        return {
            rawToken,
            tokenHash,
            record,
            rememberMe: rememberFlag,
            ttlMs,
        };
    }

    async revokeAllForCustomer(customerId, { transaction } = {}) {
        const options = {
            where: {
                customer_id: customerId,
                revoked_at: null,
            },
        };
        if (transaction) {
            options.transaction = transaction;
        }
        await dataSource.Refresh_token.update({ revoked_at: new Date() }, options);
    }

    async rotateToken(rawToken) {
        const tokenHash = hashRefreshToken(rawToken);

        return dataSource.sequelize.transaction(async (transaction) => {
            const record = await dataSource.Refresh_token.findOne({
                where: { token_hash: tokenHash },
                lock: transaction.LOCK.UPDATE,
                transaction,
            });

            if (!record) {
                return { ok: false, reason: 'not_found' };
            }

            if (record.revoked_at !== null) {
                // Reuso detectado: revoga todas as sessões ativas do cliente
                await this.revokeAllForCustomer(record.customer_id, { transaction });
                return { ok: false, reason: 'reused' };
            }

            if (new Date(record.expires_at).getTime() <= Date.now()) {
                await dataSource.Refresh_token.update(
                    { revoked_at: new Date() },
                    { where: { id: record.id }, transaction }
                );
                return { ok: false, reason: 'expired' };
            }

            const rememberMe = Boolean(record.remember_me);
            const created = await this.createToken(
                { customerId: record.customer_id, rememberMe },
                { transaction }
            );

            await dataSource.Refresh_token.update(
                {
                    revoked_at: new Date(),
                    replaced_by_hash: created.tokenHash,
                },
                { where: { id: record.id }, transaction }
            );

            return {
                ok: true,
                customerId: record.customer_id,
                rawToken: created.rawToken,
                rememberMe,
                ttlMs: created.ttlMs,
            };
        });
    }

    async revokeByRawToken(rawToken) {
        if (!rawToken) return false;
        const tokenHash = hashRefreshToken(rawToken);
        const [affected] = await dataSource.Refresh_token.update(
            { revoked_at: new Date() },
            {
                where: {
                    token_hash: tokenHash,
                    revoked_at: null,
                },
            }
        );
        return affected > 0;
    }
}

module.exports = RefreshTokenServices;
