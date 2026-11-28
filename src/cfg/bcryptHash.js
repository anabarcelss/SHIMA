const bcrypt = require("bcrypt");
require("dotenv/config");

function getSaltRounds() {
        const rounds = Number(process.env.SALTROUNDS);
        if (!Number.isInteger(rounds) || rounds < 4 || rounds > 31) {
                throw new Error("Configuração inválida: SALTROUNDS deve ser um inteiro entre 4 e 31.");
        }
        return rounds;
}

async function EncryptPassword(pw){
        const salt = await bcrypt.genSalt(getSaltRounds())
        const hash = await bcrypt.hash(pw, salt)
        return hash

}
async function ComparePassword(data, encriptedPassword) {

const result = await bcrypt.compare(data, encriptedPassword)
        return result   
}

module.exports = { EncryptPassword, ComparePassword };