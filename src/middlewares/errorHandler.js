const BaseError = require("../errors/BaseError.js");
const RequisicaoIncorreta = require("../errors/RequisicaoIncorreta.js");

function errorHandler(erro, req, res, next){
  if (erro?.type === "entity.parse.failed" || (erro instanceof SyntaxError && erro.status === 400 && "body" in erro)) {
    return new RequisicaoIncorreta("JSON inválido no corpo da requisição").sendResponse(res);
  }
  if (erro?.type === "entity.too.large" || erro?.status === 413) {
    return new BaseError("Corpo da requisição excede o limite permitido (16kb).", 413).sendResponse(res);
  }

  // Captura códigos de erro MySQL diretos ou encapsulados pelo Sequelize (parent/original)
  const codigoErro = erro.code || erro.parent?.code || erro.original?.code;
  if (codigoErro === "ER_ROW_IS_REFERENCED_2" || codigoErro === "ER_ROW_IS_REFERENCED") {
    return new BaseError("Não é possível excluir registro vinculado a pedidos existentes.", 409).sendResponse(res);
  }

  const requisicaoIncorretaCodigos =[
    "ER_TRUNCATED_WRONG_VALUE", // Tipo incompatível (ex: texto em coluna INT/DATE)
    "ER_BAD_FIELD_ERROR",       // Coluna informada não existe na tabela
    "ER_DATA_TOO_LONG",         // Texto excede o limite definido no VARCHAR
    "ER_BAD_NULL_ERROR",        // Campo obrigatório enviado como null
    "ER_NO_DEFAULT_FOR_FIELD",  // Campo obrigatório ausente na requisição
    "ER_NO_REFERENCED_ROW_2"    // Chave estrangeira informada não existe
  ];
  const sequelizeErros = [
    "SequelizeValidationError",
    "SequelizeUniqueConstraintError",
    "SequelizeForeignKeyConstraintError"
  ];

  if(requisicaoIncorretaCodigos.includes(codigoErro) || sequelizeErros.includes(erro.name)){
    new RequisicaoIncorreta().sendResponse(res)
  }else if (erro instanceof BaseError){
    erro.sendResponse(res)
  } else{
    if (process.env.NODE_ENV !== 'test') {
      console.error('[Erro Interno]', erro?.message || erro);
    }
    new BaseError().sendResponse(res)
  }
}
module.exports = errorHandler;