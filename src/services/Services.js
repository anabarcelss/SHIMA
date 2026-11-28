const dataSource = require('../models')

class Services {
    constructor(modelName, { createFields = null, updateFields = null } = {}){
        this.model = modelName
        this.createFields = createFields
        this.updateFields = updateFields
    }
    
    async getAllRegistries(){
        return dataSource[this.model].findAll()
    }
    async getRegistryById(id){
        return dataSource[this.model].findByPk(id)
    }
    async createRegistry(registryData, extraOptions = {}){
        const options = {
            ...(Array.isArray(this.createFields) ? { fields: this.createFields } : {}),
            ...extraOptions,
        }
        return dataSource[this.model].create(registryData, options)

    }
    async updateRegistry(updatedData, id, extraOptions = {}){
        const options = {
            where: {id:id},
            ...(Array.isArray(this.updateFields) ? { fields: this.updateFields } : {}),
            ...extraOptions,
        }
        const updatedRegistryData = await dataSource[this.model].update(updatedData, options)
        if(updatedRegistryData[0] === 0 ){
            return false
        } 
        return true


    }
    async deleteRegistry(id){
        return dataSource[this.model].destroy({where: {id:id}})
    }
}
module.exports = Services