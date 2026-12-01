const Services = require('./Services.js');
const dataSource = require('../models');

const CUSTOMER_PUBLIC_ATTRS = ['id', 'name', 'phone'];
const DEVICE_PROFILE_ATTRS = ['id', 'customer_id', 'device_type', 'connection_type', 'carrier_or_provider', 'updatedAt'];

class ErrorReportServices extends Services {
    constructor() {
        super('Error_report', {
            createFields: [
                'customer_id',
                'device_profile_id',
                'error_type',
                'comment',
                'device_type',
                'connection_type',
                'carrier_or_provider',
                'contact_info',
                'page_origin',
                'status',
            ],
            updateFields: ['status'],
        });
    }

    async getDeviceProfileByCustomerId(customerId, options = {}) {
        return dataSource.Customer_device_profile.findOne({
            where: { customer_id: Number(customerId) },
            attributes: DEVICE_PROFILE_ATTRS,
            ...options,
        });
    }

    async upsertDeviceProfile(customerId, data, options = {}) {
        const numericCustomerId = Number(customerId);
        const existing = await dataSource.Customer_device_profile.findOne({
            where: { customer_id: numericCustomerId },
            ...options,
        });

        const payload = {
            device_type: data.device_type,
            connection_type: data.connection_type,
            carrier_or_provider: data.carrier_or_provider,
        };

        if (existing) {
            await existing.update(payload, options);
            return existing;
        }

        return dataSource.Customer_device_profile.create(
            {
                customer_id: numericCustomerId,
                ...payload,
            },
            options
        );
    }

    async getAllReports({ filters = {}, pagination = null } = {}) {
        const where = {};
        if (filters.error_type) {
            where.error_type = filters.error_type;
        }
        if (filters.status) {
            where.status = filters.status;
        }

        const queryOptions = {
            where,
            include: [
                {
                    model: dataSource.Customer,
                    as: 'customer',
                    attributes: CUSTOMER_PUBLIC_ATTRS,
                    required: false,
                },
                {
                    model: dataSource.Customer_device_profile,
                    as: 'deviceProfile',
                    attributes: DEVICE_PROFILE_ATTRS,
                    required: false,
                },
            ],
            order: [['id', 'DESC']],
        };

        if (pagination) {
            queryOptions.limit = pagination.limit;
            queryOptions.offset = pagination.offset;
        }

        return dataSource.Error_report.findAll(queryOptions);
    }

    async getReportById(id) {
        return dataSource.Error_report.findByPk(Number(id), {
            include: [
                {
                    model: dataSource.Customer,
                    as: 'customer',
                    attributes: CUSTOMER_PUBLIC_ATTRS,
                    required: false,
                },
                {
                    model: dataSource.Customer_device_profile,
                    as: 'deviceProfile',
                    attributes: DEVICE_PROFILE_ATTRS,
                    required: false,
                },
            ],
        });
    }
}

module.exports = ErrorReportServices;
