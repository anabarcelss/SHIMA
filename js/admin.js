"use strict";

// Isola o escopo do painel admin para evitar colisão de variáveis com sessao.js
(function () {
const {
    CHAVE_USUARIO,
    ehIdPositivo,
    limparDigitos,
    normalizarTelefone,
    mascaraTelefone,
    mascaraCpf,
    mascaraCep,
    buscarToken,
    buscarUsuarioSalvo,
    limparSessao,
    tokenExpirado,
    lerPayloadToken,
    renovarToken,
    requisicaoApi,
    enviarArquivoImagemApi,
    resolverUrlImagemSegura,
    buscarConfigAmbiente,
} = window.SHIMA_API

const ADMIN_CARREGANDO = document.querySelector('#adminCarregando')
const ADMIN_BLOQUEADO = document.querySelector('#adminBloqueado')
const MENSAGEM_BLOQUEIO = document.querySelector('#mensagemBloqueioAdmin')
const ADMIN_CONTEUDO = document.querySelector('#adminConteudo')
const MENSAGEM_ADMIN = document.querySelector('#mensagemAdmin')
const STATUS_LOJA_BADGE = document.querySelector('#statusLojaBadge')
const STATUS_LOJA_TEXTO = document.querySelector('#statusLojaTexto')
const BTN_ALTERNAR_STATUS_LOJA = document.querySelector('#btnAlternarStatusLoja')
const BOTOES_ABAS = document.querySelectorAll('.admin__tab')
const PAINEIS_ABAS = document.querySelectorAll('.admin__painel')
const BTN_SAIR = document.querySelector('#btnMenuSair')

const ABA_PDV = document.querySelector('#aba_pdv')
const BTN_PDV_CRIAR_PEDIDO = document.querySelector('#btnPdvCriarPedido')
const PDV_FILTRO_MODALIDADE = document.querySelector('#pdvFiltroModalidade')
const PDV_STATUS_LOJA_BADGE = document.querySelector('#pdvStatusLojaBadge')
const BTN_SAIR_PDV = document.querySelector('#btnSairPdv')
const PDV_LISTA_PEDIDOS_ATIVOS = document.querySelector('#pdvListaPedidosAtivos')
const PDV_RESUMO_CAIXA = document.querySelector('#pdvResumoCaixa')

const MODAL_PDV_CRIAR = document.querySelector('#modalPdvCriarPedido')
const BTN_FECHAR_MODAL_PDV_CRIAR = document.querySelector('#btnFecharModalPdvCriarPedido')
const BTN_FECHAR_MODAL_PDV_CRIAR_TOPO = document.querySelector('#btnFecharModalPdvCriarPedidoTopo')
const PDV_NUMERO_MESA_HEADER = document.querySelector('#pdvNumeroMesaHeader')
const PDV_HORA_INICIO_COMANDA = document.querySelector('#pdvHoraInicioComanda')
const PDV_CRIADO_POR_NOME = document.querySelector('#pdvCriadoPorNome')
const PDV_CRIADO_POR_SELECT = document.querySelector('#pdvCriadoPorSelect')
const PDV_BLOQUEAR_PEDIDO = document.querySelector('#pdvBloquearPedido')
const PDV_EXIBICAO_COMPLETA = document.querySelector('#pdvExibicaoCompleta')
const PDV_TITULO_ITENS_PEDIDO = document.querySelector('#pdvTituloItensPedido')
const PDV_SUBTOTAL_PREVIEW = document.querySelector('#pdvSubtotalPreview')
const BTN_PDV_PRODUTOS_F3 = document.querySelector('#btnPdvProdutosF3')
const BTN_PDV_VINCULAR_CLIENTE_F11 = document.querySelector('#btnPdvVincularClienteF11')
const BTN_PDV_MAIS_OPCOES_F12 = document.querySelector('#btnPdvMaisOpcoesF12')
const PDV_DETALHES_OPCOES = document.querySelector('#pdvDetalhesOpcoes')
const PDV_BLOCO_TAXAS_MODALIDADE = document.querySelector('#pdvBlocoTaxasModalidade')
const BTN_PDV_IMPRIMIR_F9 = document.querySelector('#btnPdvImprimirF9')
const BTN_PDV_ABRIR_PAGAMENTO = document.querySelector('#btnPdvAbrirPagamento')
const PDV_BUSCA_ITEM = document.querySelector('#pdvBuscaItem')
const PDV_CATEGORIAS = document.querySelector('#pdvCategorias')
const PDV_DROPDOWN_ITENS = document.querySelector('#pdvDropdownItens')

const MODAL_PDV_PAGAMENTO = document.querySelector('#modalPdvPagamento')
const TITULO_MODAL_PDV_PAGAMENTO = document.querySelector('#tituloModalPdvPagamento')
const BTN_FECHAR_MODAL_PDV_PAGAMENTO = document.querySelector('#btnFecharModalPdvPagamento')
const BTN_PDV_SELECIONAR_DIVIDIR = document.querySelector('#btnPdvSelecionarDividir')
const PDV_PAGAMENTO_MOSTRAR_OBS = document.querySelector('#pdvPagamentoMostrarObs')
const PDV_PAGAMENTO_RESUMO_ITENS = document.querySelector('#pdvPagamentoResumoItens')
const PDV_DIVIDIR_PESSOAS = document.querySelector('#pdvDividirPessoas')
const PDV_VALOR_POR_PESSOA = document.querySelector('#pdvValorPorPessoa')
const PDV_PAGAMENTO_TOTAL_PAGAR = document.querySelector('#pdvPagamentoTotalPagar')
const BTN_PDV_PAGAMENTO_TAXAS_F10 = document.querySelector('#btnPdvPagamentoTaxasF10')
const BTN_PDV_PAGAMENTO_IMPRIMIR_F6 = document.querySelector('#btnPdvPagamentoImprimirF6')
const PDV_PAGAMENTO_CLIENTE_FAIXA = document.querySelector('#pdvPagamentoClienteFaixa')
const PDV_METODOS_GRID = document.querySelector('#pdvMetodosGrid')
const PDV_LISTA_PAGAMENTOS = document.querySelector('#pdvListaPagamentos')
const PDV_PAGAMENTO_FALTA = document.querySelector('#pdvPagamentoFalta')
const PDV_PAGAMENTO_TROCO_INFO = document.querySelector('#pdvPagamentoTrocoInfo')
const PDV_PAGAMENTO_TOTAL_PAGO = document.querySelector('#pdvPagamentoTotalPago')
const MENSAGEM_MODAL_PDV_PAGAMENTO = document.querySelector('#mensagemModalPdvPagamento')
const BTN_PDV_PAGAMENTO_VOLTAR = document.querySelector('#btnPdvPagamentoVoltar')
const BTN_PDV_PAGAMENTO_FINALIZAR = document.querySelector('#btnPdvPagamentoFinalizar')
const BTN_PDV_PAGAMENTO_FINALIZAR_IMPRIMIR = document.querySelector('#btnPdvPagamentoFinalizarImprimir')

const PDV_SUBMODAL_PAGAMENTO = document.querySelector('#pdvSubmodalPagamento')
const PDV_SUBMODAL_TITULO = document.querySelector('#pdvSubmodalTitulo')
const PDV_SUBMODAL_VALOR = document.querySelector('#pdvSubmodalValor')
const BTN_PDV_SUBMODAL_FALTANDO = document.querySelector('#btnPdvSubmodalFaltando')
const BTN_PDV_SUBMODAL_LIMPAR = document.querySelector('#btnPdvSubmodalLimpar')
const PDV_SUBMODAL_OBS = document.querySelector('#pdvSubmodalObs')
const PDV_SUBMODAL_BLOCO_CARTAO = document.querySelector('#pdvSubmodalBlocoCartao')
const PDV_SUBMODAL_POS = document.querySelector('#pdvSubmodalPos')
const PDV_SUBMODAL_AUT = document.querySelector('#pdvSubmodalAut')
const PDV_SUBMODAL_NSU = document.querySelector('#pdvSubmodalNsu')
const MENSAGEM_SUBMODAL_PAGAMENTO = document.querySelector('#mensagemSubmodalPagamento')
const BTN_PDV_SUBMODAL_VOLTAR = document.querySelector('#btnPdvSubmodalVoltar')
const BTN_PDV_SUBMODAL_SALVAR = document.querySelector('#btnPdvSubmodalSalvar')

const PDV_PAINEL_CLIENTE = document.querySelector('#pdvPainelCliente')
const PDV_CLIENTE_OPCOES = document.querySelector('#pdvClienteOpcoes')
const BTN_PDV_ABRIR_NOVO_CLIENTE = document.querySelector('#btnPdvAbrirNovoCliente')
const BTN_PDV_MODO_PESQUISA_CLIENTE = document.querySelector('#btnPdvModoPesquisaCliente')
const PDV_CLIENTE_MODO_BUSCA = document.querySelector('#pdvClienteModoBusca')
const BTN_PDV_VOLTAR_OPCOES_CLIENTE = document.querySelector('#btnPdvVoltarOpcoesCliente')
const PDV_BUSCA_CLIENTE = document.querySelector('#pdvBuscaCliente')
const PDV_RESULTADOS_CLIENTE = document.querySelector('#pdvResultadosCliente')
const BTN_PDV_CADASTRAR_TERMO = document.querySelector('#btnPdvCadastrarTermo')
const PDV_CLIENTE_SELECIONADO = document.querySelector('#pdvClienteSelecionado')

const PDV_LISTA_COMANDA = document.querySelector('#pdvListaComanda')
const PDV_OBSERVACOES = document.querySelector('#pdvObservacoes')
const PDV_MODALIDADE = document.querySelector('#pdvModalidade')
const PDV_GRUPO_ENTREGA = document.querySelector('#pdvGrupoEntrega')
const PDV_SELECT_ENDERECO = document.querySelector('#pdvSelectEndereco')
const PDV_CEP = document.querySelector('#pdvCep')
const PDV_ESTADO = document.querySelector('#pdvEstado')
const PDV_RUA = document.querySelector('#pdvRua')
const PDV_NUMERO = document.querySelector('#pdvNumero')
const BTN_PDV_SEM_NUMERO = document.querySelector('#btnPdvSemNumero')
const PDV_BAIRRO = document.querySelector('#pdvBairro')
const PDV_CIDADE = document.querySelector('#pdvCidade')
const PDV_REFERENCIA = document.querySelector('#pdvReferencia')
const PDV_TAXA_INFO = document.querySelector('#pdvTaxaInfo')
const PDV_TAXA_MANUAL = document.querySelector('#pdvTaxaManual')
const PDV_GRUPO_MESA = document.querySelector('#pdvGrupoMesa')
const PDV_MESA = document.querySelector('#pdvMesa')
const PDV_PAGAMENTO = document.querySelector('#pdvPagamento')
const PDV_PIX_CONFIRMADO = document.querySelector('#pdvPixConfirmado')
const PDV_TROCO_PARA = document.querySelector('#pdvTrocoPara')
const PDV_ENCOMENDA = document.querySelector('#pdvEncomenda')
const PDV_ENCOMENDA_NOTA = document.querySelector('#pdvEncomendaNota')
const PDV_TOTAL_PREVIEW = document.querySelector('#pdvTotalPreview')
const MENSAGEM_PDV = document.querySelector('#mensagemPdv')
const BTN_PDV_FINALIZAR = document.querySelector('#btnPdvFinalizar')

const MODAL_PDV_ITEM = document.querySelector('#modalPdvItem')
const PDV_ITEM_NOME = document.querySelector('#pdvItemNome')
const BTN_PDV_ITEM_MENOS = document.querySelector('#btnPdvItemMenos')
const PDV_ITEM_QTD = document.querySelector('#pdvItemQtd')
const BTN_PDV_ITEM_MAIS = document.querySelector('#btnPdvItemMais')
const PDV_ITEM_SUBTOTAL = document.querySelector('#pdvItemSubtotal')
const PDV_ITEM_OBS_RAPIDAS = document.querySelector('#pdvItemObsRapidas')
const PDV_ITEM_OBS_LIVRE = document.querySelector('#pdvItemObsLivre')
const PDV_ITEM_FICHA_TECNICA = document.querySelector('#pdvItemFichaTecnica')
const PDV_ITEM_COMPLEMENTOS = document.querySelector('#pdvItemComplementos')
const BTN_PDV_ITEM_CANCELAR = document.querySelector('#btnPdvItemCancelar')
const BTN_PDV_ITEM_CONFIRMAR = document.querySelector('#btnPdvItemConfirmar')

const MODAL_PDV_NOVO_CLIENTE = document.querySelector('#modalPdvNovoCliente')
const FORM_PDV_NOVO_CLIENTE = document.querySelector('#formPdvNovoCliente')
const PDV_CAD_NOME = document.querySelector('#pdvCadNome')
const PDV_CAD_TELEFONE = document.querySelector('#pdvCadTelefone')
const PDV_CAD_CPF = document.querySelector('#pdvCadCpf')
const PDV_CAD_CEP = document.querySelector('#pdvCadCep')
const PDV_CAD_ESTADO = document.querySelector('#pdvCadEstado')
const PDV_CAD_RUA = document.querySelector('#pdvCadRua')
const PDV_CAD_NUMERO = document.querySelector('#pdvCadNumero')
const BTN_PDV_CAD_SEM_NUMERO = document.querySelector('#btnPdvCadSemNumero')
const PDV_CAD_BAIRRO = document.querySelector('#pdvCadBairro')
const PDV_CAD_CIDADE = document.querySelector('#pdvCadCidade')
const PDV_CAD_REFERENCIA = document.querySelector('#pdvCadReferencia')
const PDV_CAD_APELIDO = document.querySelector('#pdvCadApelido')
const MENSAGEM_MODAL_PDV_NOVO_CLIENTE = document.querySelector('#mensagemModalPdvNovoCliente')
const BTN_SALVAR_PDV_NOVO_CLIENTE = document.querySelector('#btnSalvarPdvNovoCliente')
const BTN_FECHAR_MODAL_PDV_NOVO_CLIENTE = document.querySelector('#btnFecharModalPdvNovoCliente')

const CHECK_HORARIO_AUTOMATICO = document.querySelector('#checkHorarioAutomatico')
const LISTA_HORARIOS_SEMANA = document.querySelector('#listaHorariosSemana')
const MENSAGEM_HORARIOS = document.querySelector('#mensagemHorarios')
const BTN_SALVAR_HORARIOS = document.querySelector('#btnSalvarHorarios')

const FILTRO_PERIODO_DASHBOARD = document.querySelector('#filtroPeriodoDashboard')
const FILTRO_DATA_INICIO_DASHBOARD = document.querySelector('#filtroDataInicioDashboard')
const FILTRO_DATA_FIM_DASHBOARD = document.querySelector('#filtroDataFimDashboard')
const BTN_RECARREGAR_DASHBOARD = document.querySelector('#btnRecarregarDashboard')
const MSG_ERRO_FILTRO_DASHBOARD = document.querySelector('#msgErroFiltroDashboard')
const DASHBOARD_CARDS_HOJE = document.querySelector('#dashboardCardsHoje')
const TITULO_PERIODO_DASHBOARD = document.querySelector('#tituloPeriodoDashboard')
const BADGE_DIAS_PERIODO_DASHBOARD = document.querySelector('#badgeDiasPeriodoDashboard')
const DASHBOARD_CARDS_PERIODO = document.querySelector('#dashboardCardsPeriodo')
const DASHBOARD_PAGAMENTOS = document.querySelector('#dashboardPagamentos')
const DASHBOARD_ORIGENS = document.querySelector('#dashboardOrigens')
const DASHBOARD_MODALIDADES = document.querySelector('#dashboardModalidades')
const SECAO_IFOOD_DASHBOARD = document.querySelector('#secaoIfoodDashboard')
const BADGE_IFOOD_DASHBOARD = document.querySelector('#badgeIfoodDashboard')
const DASHBOARD_IFOOD_CAIXAS = document.querySelector('#dashboardIfoodCaixas')
const BADGE_MOTOBOYS_DASHBOARD = document.querySelector('#badgeMotoboysDashboard')
const DASHBOARD_MOTOBOYS = document.querySelector('#dashboardMotoboys')
const FILTRO_CATEGORIA_POPULARES_DASHBOARD = document.querySelector('#filtroCategoriaPopularesDashboard')
const DASHBOARD_COMBOS_POPULARES = document.querySelector('#dashboardCombosPopulares')
const SECAO_RESUMO_DIARIO_DASHBOARD = document.querySelector('#secaoResumoDiarioDashboard')
const DASHBOARD_TABELA_DIARIA = document.querySelector('#dashboardTabelaDiaria')
const BOTOES_SUBABAS_MKT = document.querySelectorAll('.dashboard__mkt__tab')
const PAINEIS_SUBABAS_MKT = {
    populares: document.querySelector('#painelMktPopulares'),
    bairros: document.querySelector('#painelMktBairros'),
    ocultos: document.querySelector('#painelMktOcultos'),
    horarios: document.querySelector('#painelMktHorarios'),
    crm: document.querySelector('#painelMktCrm'),
}
const DASHBOARD_MKT_BAIRROS = document.querySelector('#dashboardMktBairros')
const DASHBOARD_MKT_UNIDADES = document.querySelector('#dashboardMktUnidades')
const DASHBOARD_MKT_PERSONALIZACOES = document.querySelector('#dashboardMktPersonalizacoes')
const DASHBOARD_MKT_DESTAQUES_TEMPO = document.querySelector('#dashboardMktDestaquesTempo')
const DASHBOARD_MKT_HORAS = document.querySelector('#dashboardMktHoras')
const DASHBOARD_MKT_DIAS_SEMANA = document.querySelector('#dashboardMktDiasSemana')
const FILTRO_SEGMENTO_CRM_DASHBOARD = document.querySelector('#filtroSegmentoCrmDashboard')
const FILTRO_DIAS_CHURN_DASHBOARD = document.querySelector('#filtroDiasChurnDashboard')
const DASHBOARD_MKT_CRM_RESUMO = document.querySelector('#dashboardMktCrmResumo')
const DASHBOARD_MKT_CRM_LISTA = document.querySelector('#dashboardMktCrmLista')

const BADGE_STATUS_DESTAQUES = document.querySelector('#badgeStatusDestaques')
const BTN_COPIAR_PERIODO_DASHBOARD = document.querySelector('#btnCopiarPeriodoDashboard')
const CFG_DESTAQUES_MODO = document.querySelector('#cfgDestaquesModo')
const GRUPO_DATAS_DESTAQUES = document.querySelector('#grupoDatasDestaques')
const CFG_DESTAQUES_INICIO = document.querySelector('#cfgDestaquesInicio')
const CFG_DESTAQUES_FIM = document.querySelector('#cfgDestaquesFim')
const CFG_DESTAQUES_LIMITE = document.querySelector('#cfgDestaquesLimite')
const BTN_SALVAR_DESTAQUES = document.querySelector('#btnSalvarDestaques')
const MSG_CONFIG_DESTAQUES = document.querySelector('#msgConfigDestaques')
const TEXTO_REGRA_DESTAQUES = document.querySelector('#textoRegraDestaques')
const DASHBOARD_PREVIA_DESTAQUES = document.querySelector('#dashboardPreviaDestaques')

let ultimoDadosDashboard = null
let configDestaquesSalva = null
let salvandoDestaques = false

const FILTRO_STATUS_PEDIDO = document.querySelector('#filtroStatusPedido')
const FILTRO_TIPO_PEDIDO = document.querySelector('#filtroTipoPedido')
const BTN_NOVO_PEDIDO = document.querySelector('#btnNovoPedido')
const BTN_DESPACHAR_ULTIMO = document.querySelector('#btnDespacharUltimo')
const BTN_RECARREGAR_PEDIDOS = document.querySelector('#btnRecarregarPedidos')
const FORM_BUSCA_PEDIDOS = document.querySelector('#formBuscaPedidos')
const INPUT_BUSCA_PEDIDOS = document.querySelector('#buscaPedidos')
const FILTRO_HORAS_PEDIDOS = document.querySelector('#filtroHorasPedidos')
const LABEL_HORAS_PERSONALIZADAS = document.querySelector('#labelHorasPersonalizadas')
const INPUT_HORAS_PERSONALIZADAS = document.querySelector('#inputHorasPersonalizadas')
const FILTRO_DATA_PEDIDOS = document.querySelector('#filtroDataPedidos')
const CHECK_HISTORICO_PEDIDOS = document.querySelector('#checkHistoricoPedidos')
const BTN_LIMPAR_FILTROS_PEDIDOS = document.querySelector('#btnLimparFiltrosPedidos')
const RESUMO_PEDIDOS = document.querySelector('#resumoPedidos')
const MODAL_PEDIDO = document.querySelector('#modalPedido')
const TITULO_MODAL_PEDIDO = document.querySelector('#tituloModalPedido')
const MENSAGEM_MODAL_PEDIDO = document.querySelector('#mensagemModalPedido')
const BTN_FECHAR_MODAL_PEDIDO = document.querySelector('#btnFecharModalPedido')
const INPUT_BUSCA_ITEM_PEDIDO = document.querySelector('#buscaItemPedido')
const ITEM_PEDIDO_SELECIONADO = document.querySelector('#itemPedidoSelecionado')
const LISTA_SUGESTOES_CARDAPIO = document.querySelector('#listaSugestoesCardapio')
const FORM_PEDIDO = document.querySelector('#formPedido')
const INPUT_PEDIDO_ID = document.querySelector('#pedidoId')
const SELECT_CLIENTE_MODAL_PEDIDO_ADMIN = document.querySelector('#selectClienteModalPedidoAdmin')
const INPUT_PEDIDO_CUSTOMER_ID = document.querySelector('#pedidoCustomerId')
const INPUT_PEDIDO_MENU_ID = document.querySelector('#pedidoMenuItemId')
const INPUT_PEDIDO_QUANTITY = document.querySelector('#pedidoQuantity')
const INPUT_PEDIDO_ITEM_NOTE = document.querySelector('#pedidoItemNote')
const BTN_ADICIONAR_ITEM_MODAL_PEDIDO = document.querySelector('#btnAdicionarItemModalPedido')
const LISTA_ITENS_MODAL_PEDIDO = document.querySelector('#listaItensModalPedido')
const SELECT_PEDIDO_PAYMENT = document.querySelector('#pedidoPaymentMethod')
const SELECT_PEDIDO_STATUS = document.querySelector('#pedidoStatus')
const SELECT_PEDIDO_ORDER_TYPE = document.querySelector('#pedidoOrderType')
const INPUT_PEDIDO_TABLE_NUMBER = document.querySelector('#pedidoTableNumber')
const INPUT_PEDIDO_DELIVERY_FEE = document.querySelector('#pedidoDeliveryFee')
const BTN_RETIRAR_TAXA_ENTREGA = document.querySelector('#btnRetirarTaxaEntrega')
const INPUT_PEDIDO_TOTAL = document.querySelector('#pedidoTotalAmount')
const SELECT_MOTOBOY_MODAL_PEDIDO_ADMIN = document.querySelector('#selectMotoboyModalPedidoAdmin')
const INPUT_PEDIDO_COURIER = document.querySelector('#pedidoCourierName')
const INPUT_PEDIDO_ESTIMATED = document.querySelector('#pedidoEstimatedDeliveryAt')
const INPUT_PEDIDO_NOTES = document.querySelector('#pedidoNotes')
const BTN_LIMPAR_PEDIDO = document.querySelector('#btnLimparPedido')
const LISTA_PEDIDOS = document.querySelector('#listaPedidos')

const STATUS_IMPRESSORA_BADGE = document.querySelector('#statusImpressoraBadge')
const STATUS_IMPRESSORA_TEXTO = document.querySelector('#statusImpressoraTexto')
const BTN_ABRIR_CONFIG_IMPRESSORA = document.querySelector('#btnAbrirConfigImpressora')
const BTN_ATUALIZAR_IMPRESSORA = document.querySelector('#btnAtualizarImpressora')
const MODAL_CONFIG_IMPRESSORA = document.querySelector('#modalConfigImpressora')
const MENSAGEM_MODAL_IMPRESSORA = document.querySelector('#mensagemModalImpressora')
const BTN_FECHAR_MODAL_IMPRESSORA = document.querySelector('#btnFecharModalImpressora')
const FORM_CONFIG_IMPRESSORA = document.querySelector('#formConfigImpressora')
const SELECT_PAPEL_IMPRESSORA = document.querySelector('#selectPapelImpressora')
const INPUT_COLUNAS_IMPRESSORA = document.querySelector('#inputColunasImpressora')
const INPUT_TEMPO_ENTREGA_PADRAO = document.querySelector('#inputTempoEntregaPadrao')

const BTN_RECARREGAR_CARDAPIO = document.querySelector('#btnRecarregarCardapio')
const FORM_MENU_ITEM = document.querySelector('#formMenuItem')
const INPUT_MENU_NAME = document.querySelector('#menuName')
const INPUT_MENU_CATEGORY = document.querySelector('#menuCategory')
const INPUT_MENU_PRICE = document.querySelector('#menuPrice')
const INPUT_MENU_QUANTITY = document.querySelector('#menuQuantity')
const INPUT_MENU_STOCK = document.querySelector('#menuStock')
const INPUT_MENU_IMAGE_URL = document.querySelector('#menuImageUrl')
const INPUT_MENU_INGREDIENTS = document.querySelector('#menuIngredients')
const INPUT_MENU_DESCRIPTION = document.querySelector('#menuDescription')
const BTN_LIMPAR_MENU = document.querySelector('#btnLimparMenuItem')
const LISTA_MENU_ITEMS = document.querySelector('#listaMenuItems')
const MODAL_EDITAR_MENU_ITEM = document.querySelector('#modalEditarMenuItem')
const TITULO_MODAL_EDITAR_MENU_ITEM = document.querySelector('#tituloModalEditarMenuItem')
const MENSAGEM_MODAL_EDITAR_MENU_ITEM = document.querySelector('#mensagemModalEditarMenuItem')
const FORM_EDITAR_MENU_ITEM = document.querySelector('#formEditarMenuItem')
const INPUT_EDIT_MENU_ID = document.querySelector('#editMenuItemId')
const INPUT_EDIT_MENU_NAME = document.querySelector('#editMenuName')
const INPUT_EDIT_MENU_CATEGORY = document.querySelector('#editMenuCategory')
const INPUT_EDIT_MENU_PRICE = document.querySelector('#editMenuPrice')
const INPUT_EDIT_MENU_QUANTITY = document.querySelector('#editMenuQuantity')
const INPUT_EDIT_MENU_STOCK = document.querySelector('#editMenuStock')
const INPUT_EDIT_MENU_INGREDIENTS = document.querySelector('#editMenuIngredients')
const INPUT_EDIT_MENU_DESCRIPTION = document.querySelector('#editMenuDescription')
const CHECK_MENU_IS_FEATURED = document.querySelector('#menuIsFeatured')
const INPUT_MENU_FEATURED_ORDER = document.querySelector('#menuFeaturedOrder')
const CHECK_EDIT_MENU_IS_FEATURED = document.querySelector('#editMenuIsFeatured')
const INPUT_EDIT_MENU_FEATURED_ORDER = document.querySelector('#editMenuFeaturedOrder')
const LISTA_GRUPOS_COMPLEMENTO_MODAL = document.querySelector('#listaGruposComplementoModal')
const LISTA_PECAS_COMBO_MODAL = document.querySelector('#listaPecasComboModal')
const BTN_ADICIONAR_GRUPO_COMPLEMENTO_MODAL = document.querySelector('#btnAdicionarGrupoComplementoModal')
const BTN_FECHAR_MODAL_EDITAR_MENU_ITEM = document.querySelector('#btnFecharModalEditarMenuItem')

const BTN_RECARREGAR_COMPLEMENTOS = document.querySelector('#btnRecarregarComplementos')
const GAVETA_FORM_CATALOG_OPTION = document.querySelector('#gavetaFormCatalogOption')
const FORM_CATALOG_OPTION = document.querySelector('#formCatalogOption')
const INPUT_CATALOG_OPTION_NAME = document.querySelector('#catalogOptionName')
const SELECT_CATALOG_OPTION_TYPE = document.querySelector('#catalogOptionType')
const INPUT_CATALOG_OPTION_PRICE = document.querySelector('#catalogOptionPrice')
const INPUT_CATALOG_OPTION_SORT = document.querySelector('#catalogOptionSortOrder')
const BTN_LIMPAR_CATALOG_OPTION = document.querySelector('#btnLimparCatalogOption')
const MODAL_EDITAR_CATALOG_OPTION = document.querySelector('#modalEditarCatalogOption')
const TITULO_MODAL_EDITAR_CATALOG_OPTION = document.querySelector('#tituloModalEditarCatalogOption')
const MENSAGEM_MODAL_EDITAR_CATALOG_OPTION = document.querySelector('#mensagemModalEditarCatalogOption')
const FORM_EDITAR_CATALOG_OPTION = document.querySelector('#formEditarCatalogOption')
const INPUT_EDIT_CATALOG_OPTION_ID = document.querySelector('#editCatalogOptionId')
const INPUT_EDIT_CATALOG_OPTION_NAME = document.querySelector('#editCatalogOptionName')
const SELECT_EDIT_CATALOG_OPTION_TYPE = document.querySelector('#editCatalogOptionType')
const INPUT_EDIT_CATALOG_OPTION_PRICE = document.querySelector('#editCatalogOptionPrice')
const INPUT_EDIT_CATALOG_OPTION_SORT = document.querySelector('#editCatalogOptionSortOrder')
const BTN_FECHAR_MODAL_EDITAR_CATALOG_OPTION = document.querySelector('#btnFecharModalEditarCatalogOption')
const AVISO_CONFLITO_EXCLUSAO_OPTION = document.querySelector('#avisoConflitoExclusaoOption')
const TEXTO_CONFLITO_EXCLUSAO_OPTION = document.querySelector('#textoConflitoExclusaoOption')
const BTN_CONFIRMAR_EXCLUSAO_FORCADA_OPTION = document.querySelector('#btnConfirmarExclusaoForcadaOption')
const BTN_CANCELAR_EXCLUSAO_FORCADA_OPTION = document.querySelector('#btnCancelarExclusaoForcadaOption')
const LISTA_OPCOES_COMPLEMENTOS_PECA = document.querySelector('#listaOpcoesComplementosPeca')
const LISTA_OPCOES_BIGHOT_GELEIA = document.querySelector('#listaOpcoesBigHotGeleia')
const LISTA_OPCOES_ADICIONAIS_AVULSOS = document.querySelector('#listaOpcoesAdicionaisAvulsos')
const LISTA_OPCOES_YAKISOBA = document.querySelector('#listaOpcoesYakisoba')

const BTN_RECARREGAR_IMAGENS = document.querySelector('#btnRecarregarImagens')
const GAVETA_FORM_MENU_IMAGE = document.querySelector('#gavetaFormMenuImage')
const FORM_MENU_IMAGE = document.querySelector('#formMenuImage')
const SELECT_PRATO_IMAGEM_ADMIN = document.querySelector('#selectPratoImagemAdmin')
const INPUT_IMAGE_ID = document.querySelector('#menuImageId')
const INPUT_IMAGE_ITEM_ID = document.querySelector('#menuImageItemId')
const INPUT_IMAGE_URL = document.querySelector('#menuImageUrlInput')
const INPUT_IMAGE_FILE = document.querySelector('#menuImageFileInput')
const CHECK_IMAGE_PRIMARY = document.querySelector('#menuImagePrimary')
const BTN_LIMPAR_IMAGE = document.querySelector('#btnLimparMenuImage')
const LISTA_MENU_IMAGES = document.querySelector('#listaMenuImages')

const BTN_RECARREGAR_UNIDADES = document.querySelector('#btnRecarregarUnidades')
const GAVETA_FORM_UNIDADE = document.querySelector('#gavetaFormUnidade')
const FORM_UNIDADE = document.querySelector('#formUnidade')
const INPUT_UNIDADE_NAME = document.querySelector('#unidadeName')
const INPUT_UNIDADE_CATEGORY = document.querySelector('#unidadeCategory')
const INPUT_UNIDADE_PRICE = document.querySelector('#unidadePrice')
const INPUT_UNIDADE_IMAGE_URL = document.querySelector('#unidadeImageUrl')
const INPUT_UNIDADE_IMAGE_FILE = document.querySelector('#unidadeImageFile')
const BTN_LIMPAR_UNIDADE = document.querySelector('#btnLimparUnidade')
const MODAL_EDITAR_UNIDADE = document.querySelector('#modalEditarUnidade')
const TITULO_MODAL_EDITAR_UNIDADE = document.querySelector('#tituloModalEditarUnidade')
const MENSAGEM_MODAL_EDITAR_UNIDADE = document.querySelector('#mensagemModalEditarUnidade')
const FORM_EDITAR_UNIDADE = document.querySelector('#formEditarUnidade')
const INPUT_EDIT_UNIDADE_ID = document.querySelector('#editUnidadeId')
const INPUT_EDIT_UNIDADE_NAME = document.querySelector('#editUnidadeName')
const INPUT_EDIT_UNIDADE_CATEGORY = document.querySelector('#editUnidadeCategory')
const INPUT_EDIT_UNIDADE_PRICE = document.querySelector('#editUnidadePrice')
const INPUT_EDIT_UNIDADE_IMAGE_URL = document.querySelector('#editUnidadeImageUrl')
const INPUT_EDIT_UNIDADE_IMAGE_FILE = document.querySelector('#editUnidadeImageFile')
const CHECK_EDIT_UNIDADE_REMOVER_FOTO = document.querySelector('#editUnidadeRemoverFoto')
const EDIT_UNIDADE_FOTO_PREVIEW_BOX = document.querySelector('#editUnidadeFotoPreviewBox')
const BTN_FECHAR_MODAL_EDITAR_UNIDADE = document.querySelector('#btnFecharModalEditarUnidade')
const LISTA_UNIDADES = document.querySelector('#listaUnidades')

const BTN_RECARREGAR_MOTOBOYS = document.querySelector('#btnRecarregarMotoboys')
const FILTRO_PERIODO_COLABORADORES = document.querySelector('#filtroPeriodoColaboradores')
const FILTRO_DATA_INICIO_COLABORADORES = document.querySelector('#filtroDataInicioColaboradores')
const FILTRO_DATA_FIM_COLABORADORES = document.querySelector('#filtroDataFimColaboradores')
const FILTRO_CARGO_COLABORADORES = document.querySelector('#filtroCargoColaboradores')
const FILTRO_STATUS_COLABORADORES = document.querySelector('#filtroStatusColaboradores')
const MSG_ERRO_FILTRO_COLABORADORES = document.querySelector('#msgErroFiltroColaboradores')
const RESUMO_COLABORADORES_CARDS = document.querySelector('#resumoColaboradoresCards')
const TABELA_A_PAGAR_COLABORADORES = document.querySelector('#tabelaAPagarColaboradores')
const GAVETA_FORM_MOTOBOY = document.querySelector('#gavetaFormMotoboy')
const FORM_MOTOBOY = document.querySelector('#formMotoboy')
const INPUT_MOTOBOY_NAME = document.querySelector('#motoboyName')
const INPUT_MOTOBOY_ROLE = document.querySelector('#motoboyRole')
const INPUT_MOTOBOY_DAILY_RATE = document.querySelector('#motoboyDailyRate')
const INPUT_MOTOBOY_PHONE = document.querySelector('#motoboyPhone')
const INPUT_MOTOBOY_NOTES = document.querySelector('#motoboyNotes')
const CHECK_MOTOBOY_IS_DEFAULT = document.querySelector('#motoboyIsDefault')
const BTN_LIMPAR_MOTOBOY = document.querySelector('#btnLimparMotoboy')
const MODAL_EDITAR_MOTOBOY = document.querySelector('#modalEditarMotoboy')
const TITULO_MODAL_EDITAR_MOTOBOY = document.querySelector('#tituloModalEditarMotoboy')
const MENSAGEM_MODAL_EDITAR_MOTOBOY = document.querySelector('#mensagemModalEditarMotoboy')
const FORM_EDITAR_MOTOBOY = document.querySelector('#formEditarMotoboy')
const INPUT_EDIT_MOTOBOY_ID = document.querySelector('#editMotoboyId')
const INPUT_EDIT_MOTOBOY_NAME = document.querySelector('#editMotoboyName')
const INPUT_EDIT_MOTOBOY_ROLE = document.querySelector('#editMotoboyRole')
const INPUT_EDIT_MOTOBOY_DAILY_RATE = document.querySelector('#editMotoboyDailyRate')
const INPUT_EDIT_MOTOBOY_PHONE = document.querySelector('#editMotoboyPhone')
const INPUT_EDIT_MOTOBOY_NOTES = document.querySelector('#editMotoboyNotes')
const CHECK_EDIT_MOTOBOY_IS_ACTIVE = document.querySelector('#editMotoboyIsActive')
const CHECK_EDIT_MOTOBOY_IS_DEFAULT = document.querySelector('#editMotoboyIsDefault')
const BTN_FECHAR_MODAL_EDITAR_MOTOBOY = document.querySelector('#btnFecharModalEditarMotoboy')
const RESUMO_HISTORICO_MOTOBOY_MODAL = document.querySelector('#resumoHistoricoMotoboyModal')
const LISTA_DIARIAS_COLAB_MODAL = document.querySelector('#listaDiariasColabModal')
const LISTA_PAGAMENTOS_COLAB_MODAL = document.querySelector('#listaPagamentosColabModal')
const LISTA_ENTREGAS_MOTOBOY_MODAL = document.querySelector('#listaEntregasMotoboyModal')
const MODAL_DIARIA_COLABORADOR = document.querySelector('#modalDiariaColaborador')
const TITULO_MODAL_DIARIA_COLAB = document.querySelector('#tituloModalDiariaColab')
const MENSAGEM_MODAL_DIARIA_COLAB = document.querySelector('#mensagemModalDiariaColab')
const FORM_DIARIA_COLABORADOR = document.querySelector('#formDiariaColaborador')
const INPUT_DIARIA_COLAB_ID = document.querySelector('#inputDiariaColabId')
const INPUT_DIARIA_COLAB_DATA = document.querySelector('#inputDiariaColabData')
const INPUT_DIARIA_COLAB_VALOR = document.querySelector('#inputDiariaColabValor')
const INPUT_DIARIA_COLAB_BONUS = document.querySelector('#inputDiariaColabBonus')
const INPUT_DIARIA_COLAB_OBS = document.querySelector('#inputDiariaColabObs')
const BTN_FECHAR_MODAL_DIARIA_COLAB = document.querySelector('#btnFecharModalDiariaColab')
const MODAL_PAGAMENTO_COLABORADOR = document.querySelector('#modalPagamentoColaborador')
const TITULO_MODAL_PAGAMENTO_COLAB = document.querySelector('#tituloModalPagamentoColab')
const RESUMO_SALDO_PAGAMENTO_COLAB = document.querySelector('#resumoSaldoPagamentoColab')
const MENSAGEM_MODAL_PAGAMENTO_COLAB = document.querySelector('#mensagemModalPagamentoColab')
const FORM_PAGAMENTO_COLABORADOR = document.querySelector('#formPagamentoColaborador')
const INPUT_PAGAMENTO_COLAB_ID = document.querySelector('#inputPagamentoColabId')
const INPUT_PAGAMENTO_COLAB_DATA = document.querySelector('#inputPagamentoColabData')
const INPUT_PAGAMENTO_COLAB_VALOR = document.querySelector('#inputPagamentoColabValor')
const SELECT_PAGAMENTO_COLAB_METODO = document.querySelector('#selectPagamentoColabMetodo')
const INPUT_PAGAMENTO_COLAB_OBS = document.querySelector('#inputPagamentoColabObs')
const BTN_FECHAR_MODAL_PAGAMENTO_COLAB = document.querySelector('#btnFecharModalPagamentoColab')
const LISTA_MOTOBOYS = document.querySelector('#listaMotoboys')

const FORM_BUSCA_CLIENTES = document.querySelector('#formBuscaClientes')
const INPUT_BUSCA_CLIENTES = document.querySelector('#buscaClientes')
const BTN_LIMPAR_BUSCA_CLIENTES = document.querySelector('#btnLimparBuscaClientes')
const RESUMO_CLIENTES = document.querySelector('#resumoClientes')
const BTN_RECARREGAR_CLIENTES = document.querySelector('#btnRecarregarClientes')
const FORM_CLIENTE = document.querySelector('#formCliente')
const INPUT_CLIENTE_NAME = document.querySelector('#clienteName')
const INPUT_CLIENTE_CPF = document.querySelector('#clienteCpf')
const INPUT_CLIENTE_PHONE = document.querySelector('#clientePhone')
const INPUT_CLIENTE_PASSWORD = document.querySelector('#clientePassword')
const INPUT_CLIENTE_REPEAT = document.querySelector('#clienteRepeatPassword')
const INPUT_CLIENTE_CEP = document.querySelector('#clienteCep')
const INPUT_CLIENTE_ESTADO = document.querySelector('#clienteEstado')
const INPUT_CLIENTE_RUA = document.querySelector('#clienteRua')
const INPUT_CLIENTE_NUMERO = document.querySelector('#clienteNumero')
const INPUT_CLIENTE_BAIRRO = document.querySelector('#clienteBairro')
const INPUT_CLIENTE_CIDADE = document.querySelector('#clienteCidade')
const INPUT_CLIENTE_REFERENCIA = document.querySelector('#clienteReferencia')
const BTN_LIMPAR_CLIENTE = document.querySelector('#btnLimparCliente')
const LISTA_CLIENTES = document.querySelector('#listaClientes')
const MODAL_EDITAR_CLIENTE = document.querySelector('#modalEditarCliente')
const TITULO_MODAL_EDITAR_CLIENTE = document.querySelector('#tituloModalEditarCliente')
const MENSAGEM_MODAL_EDITAR_CLIENTE = document.querySelector('#mensagemModalEditarCliente')
const FORM_EDITAR_CLIENTE = document.querySelector('#formEditarCliente')
const INPUT_EDIT_CLIENTE_ID = document.querySelector('#editClienteId')
const INPUT_EDIT_CLIENTE_NAME = document.querySelector('#editClienteName')
const INPUT_EDIT_CLIENTE_CPF = document.querySelector('#editClienteCpf')
const INPUT_EDIT_CLIENTE_PHONE = document.querySelector('#editClientePhone')
const INPUT_EDIT_CLIENTE_PASSWORD = document.querySelector('#editClientePassword')
const INPUT_EDIT_CLIENTE_CEP = document.querySelector('#editClienteCep')
const INPUT_EDIT_CLIENTE_ESTADO = document.querySelector('#editClienteEstado')
const INPUT_EDIT_CLIENTE_RUA = document.querySelector('#editClienteRua')
const INPUT_EDIT_CLIENTE_NUMERO = document.querySelector('#editClienteNumero')
const INPUT_EDIT_CLIENTE_BAIRRO = document.querySelector('#editClienteBairro')
const INPUT_EDIT_CLIENTE_CIDADE = document.querySelector('#editClienteCidade')
const INPUT_EDIT_CLIENTE_REFERENCIA = document.querySelector('#editClienteReferencia')
const BTN_FECHAR_MODAL_EDITAR_CLIENTE = document.querySelector('#btnFecharModalEditarCliente')

const BTN_RECARREGAR_ENDERECOS = document.querySelector('#btnRecarregarEnderecos')
const FORM_ENDERECO = document.querySelector('#formEndereco')
const SELECT_CLIENTE_ENDERECO_ADMIN = document.querySelector('#selectClienteEnderecoAdmin')
const INPUT_ENDERECO_CUSTOMER_ID = document.querySelector('#enderecoCustomerId')
const INPUT_ENDERECO_CEP = document.querySelector('#enderecoCep')
const INPUT_ENDERECO_ESTADO = document.querySelector('#enderecoEstado')
const INPUT_ENDERECO_RUA = document.querySelector('#enderecoRua')
const INPUT_ENDERECO_NUMERO = document.querySelector('#enderecoNumero')
const INPUT_ENDERECO_BAIRRO = document.querySelector('#enderecoBairro')
const INPUT_ENDERECO_CIDADE = document.querySelector('#enderecoCidade')
const INPUT_ENDERECO_REFERENCIA = document.querySelector('#enderecoReferencia')
const BTN_LIMPAR_ENDERECO = document.querySelector('#btnLimparEndereco')
const LISTA_ENDERECOS = document.querySelector('#listaEnderecos')
const MODAL_EDITAR_ENDERECO = document.querySelector('#modalEditarEndereco')
const TITULO_MODAL_EDITAR_ENDERECO = document.querySelector('#tituloModalEditarEndereco')
const MENSAGEM_MODAL_EDITAR_ENDERECO = document.querySelector('#mensagemModalEditarEndereco')
const FORM_EDITAR_ENDERECO = document.querySelector('#formEditarEndereco')
const INPUT_EDIT_ENDERECO_ID = document.querySelector('#editEnderecoId')
const INPUT_EDIT_ENDERECO_NAME = document.querySelector('#editEnderecoName')
const INPUT_EDIT_ENDERECO_CEP = document.querySelector('#editEnderecoCep')
const INPUT_EDIT_ENDERECO_ESTADO = document.querySelector('#editEnderecoEstado')
const INPUT_EDIT_ENDERECO_RUA = document.querySelector('#editEnderecoRua')
const INPUT_EDIT_ENDERECO_NUMERO = document.querySelector('#editEnderecoNumero')
const INPUT_EDIT_ENDERECO_BAIRRO = document.querySelector('#editEnderecoBairro')
const INPUT_EDIT_ENDERECO_CIDADE = document.querySelector('#editEnderecoCidade')
const INPUT_EDIT_ENDERECO_REFERENCIA = document.querySelector('#editEnderecoReferencia')
const BTN_FECHAR_MODAL_EDITAR_ENDERECO = document.querySelector('#btnFecharModalEditarEndereco')

const TAB_RELATOS = document.querySelector('#tabRelatos')
const FILTRO_TIPO_RELATO = document.querySelector('#filtroTipoRelato')
const FILTRO_STATUS_RELATO = document.querySelector('#filtroStatusRelato')
const BTN_RECARREGAR_RELATOS = document.querySelector('#btnRecarregarRelatos')
const LISTA_RELATOS = document.querySelector('#listaRelatos')

const DEBOUNCE_BUSCA_MS = 400
const DEBOUNCE_CARDAPIO_MS = 550

let ADICIONAIS_PDV = [
    { name: 'Molho tarê', price: 3.0 },
    { name: 'Molho shoyo', price: 3.0 },
    { name: 'Gengibre', price: 4.0 },
    { name: 'Wasabi', price: 4.0 },
    { name: 'Cream cheese', price: 1.0 },
    { name: 'Açúcar mascavo', price: 1.0 },
    { name: 'Alho-poró', price: 1.0 },
    { name: 'Cenoura frita', price: 1.0 },
    { name: 'Gambei', price: 1.0 },
    { name: 'Geleia de morango', price: 1.0 },
    { name: 'Geleia de pimenta', price: 1.0 },
    { name: 'Doritos', price: 1.0 },
]

const OBS_RAPIDAS_PDV = [
    'Molhos separados',
    'Sem cebolinha',
    'Hashi normal',
    'Hashi adaptador',
    'Sem gengibre',
    'Sem wasabi',
]

const DIAS_SEMANA_HORARIOS = [
    { dia: '0', nome: 'Domingo' },
    { dia: '1', nome: 'Segunda-feira' },
    { dia: '2', nome: 'Terça-feira' },
    { dia: '3', nome: 'Quarta-feira' },
    { dia: '4', nome: 'Quinta-feira' },
    { dia: '5', nome: 'Sexta-feira' },
    { dia: '6', nome: 'Sábado' },
]

function criarGradeHorariosPadrao() {
    const grade = {}
    for (const item of DIAS_SEMANA_HORARIOS) {
        grade[item.dia] = {
            enabled: true,
            shifts: [{ open: '18:30', close: '22:30' }],
        }
    }
    return grade
}

let pedidosEmCache = []
let menuItemsEmCache = []
let unidadesEmCache = []
let catalogOptionsEmCache = []
let motoboysEmCache = []
let pecasSelecionadasComboModal = new Set()
let conflitoExclusaoOptionId = null
let gruposEdicaoMenu = []
let relatosEmCache = []
let filtroImagemPorPrato = null
let lojaAberta = true
let alternandoLoja = false
let sequenciaCepCliente = 0
let sequenciaCepEndereco = 0
let sequenciaCepEditCliente = 0
let sequenciaCepEditEndereco = 0
let sequenciaCepPdv = 0
let sequenciaCepPdvCliente = 0
let sequenciaBuscaPedidos = 0
let sequenciaBuscaClientes = 0
let sequenciaBuscaCardapioPedido = 0
let sequenciaBuscaClientePdv = 0
let timerBuscaPedidos = null
let timerBuscaClientes = null
let timerBuscaCardapioPedido = null
let timerBuscaClientePdv = null
let totalPedidoEditadoManualmente = false
let totalOriginalEdicaoPedido = null
let taxaOriginalEdicaoPedido = 0
let itensModalPedido = []
let itensModalPedidoModificados = false

let categoriaPdvAtual = 'Todas'
let comandaPdvItens = []
let itemPdvEmEdicao = null
let clientePdvSelecionado = null
let nomeAdminLogado = 'Admin'
let pedidoPdvBloqueado = false
let exibicaoCompletaPdv = true
let pagamentosPdv = []
let metodoSubmodalAtual = null
let bandeiraSubmodalAtual = ''
let proximoIdPagamentoPdv = 1

const METODOS_PAGAMENTO_PDV = {
    dinheiro: { rotulo: 'Dinheiro', metodoApi: 'Dinheiro', exigeBandeira: false },
    debito: { rotulo: 'Cartão de Débito', metodoApi: 'Cartão Débito', exigeBandeira: true },
    credito: { rotulo: 'Cartão de Crédito', metodoApi: 'Cartão Crédito', exigeBandeira: true },
    pix: { rotulo: 'Pix', metodoApi: 'Pix', exigeBandeira: false },
    vale_refeicao: { rotulo: 'Vale Refeição', metodoApi: 'Voucher', exigeBandeira: false },
    vale_alimentacao: { rotulo: 'Vale Alimentação', metodoApi: 'Voucher', exigeBandeira: false },
    fiado: { rotulo: 'Fiado', metodoApi: 'Dinheiro', exigeBandeira: false },
    outros: { rotulo: 'Outros', metodoApi: 'Pix', exigeBandeira: false },
}
let taxaEntregaPdvCalculada = 0
let taxaEntregaACombinarPdv = false
let enviandoPdv = false
let enviandoNovoClientePdv = false
let salvandoHorarios = false
let horarioAutomaticoAtivo = true
let gradeHorariosAtual = criarGradeHorariosPadrao()
const reenviandoWhatsAppIds = new Set()

function mostrarMensagemElemento(elemento, texto, tipo) {
    if (!elemento) return
    elemento.textContent = texto || ''
    elemento.classList.remove('erro', 'sucesso')
    if (tipo) {
        elemento.classList.add(tipo)
    }
}

function mostrarMensagemAdmin(texto, tipo) {
    mostrarMensagemElemento(MENSAGEM_ADMIN, texto, tipo)
}

function abrirModalAdmin(modal, elementoMensagem) {
    mostrarMensagemElemento(elementoMensagem, '', null)
    if (!modal) return
    if (typeof modal.showModal === 'function') {
        if (!modal.open) {
            modal.showModal()
        }
    } else {
        modal.open = true
    }
}

function fecharModalAdmin(modal) {
    if (!modal) return
    if (typeof modal.close === 'function') {
        if (modal.open) {
            modal.close()
        }
    } else {
        modal.open = false
    }
}

function bloquearPainel(mensagem) {
    if (ADMIN_CARREGANDO) ADMIN_CARREGANDO.hidden = true
    if (ADMIN_CONTEUDO) ADMIN_CONTEUDO.hidden = true
    if (ADMIN_BLOQUEADO) ADMIN_BLOQUEADO.hidden = false
    if (MENSAGEM_BLOQUEIO && mensagem) {
        MENSAGEM_BLOQUEIO.textContent = mensagem
    }
}

function lerTexto(elemento) {
    if (!elemento || typeof elemento.value !== 'string') return ''
    return elemento.value.trim()
}

function lerValorDecimal(elemento) {
    const bruto = lerTexto(elemento).replace(',', '.')
    if (!bruto) return undefined
    const num = Number(bruto)
    return Number.isFinite(num) ? num : bruto
}

function lerValorInteiro(elemento) {
    const bruto = lerTexto(elemento)
    if (!bruto) return undefined
    if (/^\d+$/.test(bruto)) {
        return Number(bruto)
    }
    return bruto
}

function extrairLista(dados) {
    if (Array.isArray(dados)) {
        return dados
    }
    if (dados && Array.isArray(dados.data)) {
        return dados.data
    }
    return []
}

function formatarMoeda(valor) {
    const num = Number(valor)
    const seguro = Number.isFinite(num) ? num : 0
    return seguro.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
}

function criarTexto(tag, texto, classe) {
    const el = document.createElement(tag)
    if (classe) el.className = classe
    el.textContent = texto
    return el
}

function criarBotaoAcao(rotulo, classeExtra, aoClicar) {
    const btn = document.createElement('button')
    btn.type = 'button'
    btn.className = classeExtra ? `admin__btn ${classeExtra}` : 'admin__btn'
    btn.textContent = rotulo
    btn.addEventListener('click', (evento) => {
        if (evento && typeof evento.stopPropagation === 'function') {
            evento.stopPropagation()
        }
        aoClicar(evento)
    })
    return btn
}

function adicionarSeDefinido(destino, chave, valor) {
    if (valor !== undefined && valor !== '') {
        destino[chave] = valor
    }
}

function classeBadgeStatus(status) {
    if (status === 'Pendente') return 'admin__badge admin__badge--pendente'
    if (status === 'Confirmado') return 'admin__badge admin__badge--confirmado'
    if (status === 'Saiu para entrega' || status === 'Entregue') return 'admin__badge admin__badge--saiu'
    if (status === 'Cancelado') return 'admin__badge admin__badge--cancelado'
    return 'admin__badge'
}

function ativarAba(nomeAba) {
    for (const btn of BOTOES_ABAS) {
        const ehAlvo = btn.dataset.aba === nomeAba
        btn.classList.toggle('ativa', ehAlvo)
    }
    for (const painel of PAINEIS_ABAS) {
        painel.hidden = painel.id !== `aba_${nomeAba}`
    }
    const ehPdv = nomeAba === 'pdv'
    if (document.body && document.body.classList) {
        document.body.classList.toggle('modo-pdv-ativo', ehPdv)
    }
    if (ehPdv) {
        renderizarPedidosAtivosPdv()
        renderizarResumoCaixaPdv()
        if (ABA_PDV && typeof ABA_PDV.scrollIntoView === 'function') {
            ABA_PDV.scrollIntoView({ block: 'start' })
        }
    }
}

function fecharSubmodalPagamentoPdv() {
    if (PDV_SUBMODAL_PAGAMENTO) {
        PDV_SUBMODAL_PAGAMENTO.classList.remove('is-open')
        PDV_SUBMODAL_PAGAMENTO.hidden = true
    }
    metodoSubmodalAtual = null
    bandeiraSubmodalAtual = ''
}

function sairDoPdv() {
    fecharSubmodalPagamentoPdv()
    fecharModalAdmin(MODAL_PDV_NOVO_CLIENTE)
    fecharModalAdmin(MODAL_PDV_ITEM)
    fecharModalAdmin(MODAL_PDV_PAGAMENTO)
    fecharModalAdmin(MODAL_PDV_CRIAR)
    ativarAba('dashboard')
}

let timerTransicaoLojaAdmin = null

function formatarHoraTransicaoBrt(iso) {
    if (!iso) return ''
    const dt = new Date(iso)
    if (Number.isNaN(dt.getTime())) return ''
    try {
        return new Intl.DateTimeFormat('pt-BR', {
            timeZone: 'America/Sao_Paulo',
            hour: '2-digit',
            minute: '2-digit',
            hour12: false,
        }).format(dt)
    } catch (_err) {
        return ''
    }
}

function agendarProximaTransicaoLojaAdmin(nextIso) {
    if (timerTransicaoLojaAdmin !== null) {
        clearTimeout(timerTransicaoLojaAdmin)
        timerTransicaoLojaAdmin = null
    }
    if (!nextIso) return
    const alvoMs = new Date(nextIso).getTime()
    if (!Number.isFinite(alvoMs)) return
    const delayMs = alvoMs - Date.now() + 1500
    if (delayMs > 0 && delayMs <= 6 * 60 * 60 * 1000) {
        timerTransicaoLojaAdmin = setTimeout(() => {
            timerTransicaoLojaAdmin = null
            carregarStatusLoja()
        }, delayMs)
    }
}

function atualizarUiStatusLoja(aberta, detalhes) {
    lojaAberta = Boolean(aberta)
    const textoBadge = lojaAberta ? 'Restaurante Aberto' : 'Restaurante Fechado'
    const classeBadge = lojaAberta
        ? 'admin__badge admin__badge--confirmado'
        : 'admin__badge admin__badge--cancelado'
    if (STATUS_LOJA_BADGE) {
        STATUS_LOJA_BADGE.textContent = textoBadge
        STATUS_LOJA_BADGE.className = classeBadge
    }
    if (PDV_STATUS_LOJA_BADGE) {
        PDV_STATUS_LOJA_BADGE.textContent = textoBadge
        PDV_STATUS_LOJA_BADGE.className = classeBadge
    }
    if (STATUS_LOJA_TEXTO) {
        let baseTexto = lojaAberta
            ? 'Recebendo pedidos normalmente.'
            : 'Pedidos imediatos bloqueados; clientes podem enviar encomendas.'
        if (detalhes && detalhes.manual_override_active && detalhes.next_transition_at) {
            const horaFmt = formatarHoraTransicaoBrt(detalhes.next_transition_at)
            if (horaFmt) {
                baseTexto += ` (Sobrescrita manual ativa até ${horaFmt}.)`
            }
        }
        STATUS_LOJA_TEXTO.textContent = baseTexto
    }
    if (BTN_ALTERNAR_STATUS_LOJA) {
        BTN_ALTERNAR_STATUS_LOJA.textContent = lojaAberta ? 'Fechar restaurante' : 'Abrir restaurante'
    }
    if (detalhes && detalhes.next_transition_at) {
        agendarProximaTransicaoLojaAdmin(detalhes.next_transition_at)
    }
}

async function carregarStatusLoja() {
    const res = await requisicaoApi('/store/status', { method: 'GET' })
    if (!res.ok || !res.dados) return
    atualizarUiStatusLoja(res.dados.is_open !== false, res.dados)
    if (res.dados.auto_schedule_enabled !== undefined) {
        horarioAutomaticoAtivo = Boolean(res.dados.auto_schedule_enabled)
        if (CHECK_HORARIO_AUTOMATICO) {
            CHECK_HORARIO_AUTOMATICO.checked = horarioAutomaticoAtivo
        }
    }
    if (res.dados.business_hours && typeof res.dados.business_hours === 'object') {
        gradeHorariosAtual = normalizarGradeHorariosEstado(res.dados.business_hours)
    }
    renderizarHorariosSemana()
}

const COLUNAS_POR_PAPEL = {
    80: '48',
    72: '42',
    58: '32',
}

function atualizarUiImpressora(dados) {
    if (!dados || typeof dados !== 'object') return
    const agente = dados.agent || {}
    const config = dados.config || {}
    const online = Boolean(agente.online)

    if (STATUS_IMPRESSORA_BADGE) {
        STATUS_IMPRESSORA_BADGE.textContent = online ? 'Impressora Online' : 'Impressora Offline'
        STATUS_IMPRESSORA_BADGE.className = online
            ? 'admin__badge admin__badge--confirmado'
            : 'admin__badge admin__badge--cancelado'
    }

    if (STATUS_IMPRESSORA_TEXTO) {
        if (online) {
            const modoLabel = agente.mode === 'tcp' ? 'Impressão real (rede)' : 'Modo simulação (mock)'
            const papelAtual = agente.paperSizeMm || config.printer_paper_size_mm || '80'
            const colAtual = agente.columns || config.printer_columns || 48
            STATUS_IMPRESSORA_TEXTO.textContent = `${modoLabel} | Papel: ${papelAtual}mm (${colAtual} colunas)`
        } else {
            STATUS_IMPRESSORA_TEXTO.textContent = 'Agente local desconectado. Impressões automáticas aguardam reconexão.'
        }
    }

    if (SELECT_PAPEL_IMPRESSORA && config.printer_paper_size_mm) {
        SELECT_PAPEL_IMPRESSORA.value = String(config.printer_paper_size_mm)
    }
    if (INPUT_COLUNAS_IMPRESSORA && config.printer_columns !== undefined) {
        INPUT_COLUNAS_IMPRESSORA.value = String(config.printer_columns)
    }
    if (INPUT_TEMPO_ENTREGA_PADRAO && config.default_delivery_minutes !== undefined) {
        INPUT_TEMPO_ENTREGA_PADRAO.value = String(config.default_delivery_minutes)
    }
}

async function carregarStatusImpressora() {
    const res = await requisicaoApi('/impressora/status', { method: 'GET', comAuth: true })
    if (!res.ok || !res.dados) return
    atualizarUiImpressora(res.dados)
}

function formatarDataBrCurta(isoDate) {
    if (typeof isoDate !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate.trim())) {
        return String(isoDate || '')
    }
    const [ano, mes, dia] = isoDate.trim().split('-')
    return `${dia}/${mes}/${ano}`
}

function mostrarErroFiltroDashboard(texto) {
    if (!MSG_ERRO_FILTRO_DASHBOARD) return
    if (!texto) {
        MSG_ERRO_FILTRO_DASHBOARD.textContent = ''
        MSG_ERRO_FILTRO_DASHBOARD.hidden = true
        return
    }
    MSG_ERRO_FILTRO_DASHBOARD.textContent = String(texto)
    MSG_ERRO_FILTRO_DASHBOARD.hidden = false
}

function mostrarMensagemConfigDestaques(texto, tipo = 'sucesso') {
    if (!MSG_CONFIG_DESTAQUES) return
    if (!texto) {
        MSG_CONFIG_DESTAQUES.textContent = ''
        MSG_CONFIG_DESTAQUES.hidden = true
        return
    }
    MSG_CONFIG_DESTAQUES.className = `mensagem__form ${tipo === 'erro' ? 'erro' : 'sucesso'}`
    MSG_CONFIG_DESTAQUES.textContent = String(texto)
    MSG_CONFIG_DESTAQUES.hidden = false
}

function descreverConfigDestaques(cfg) {
    if (!cfg || typeof cfg !== 'object') {
        return 'Automático · Últimos 30 dias · Top 8'
    }
    const limite = Number(cfg.limit || 8)
    const modo = String(cfg.mode || '30d')
    const mapa = {
        '7d': 'Automático · Últimos 7 dias',
        '14d': 'Automático · Últimos 14 dias',
        '30d': 'Automático · Últimos 30 dias',
        '60d': 'Automático · Últimos 60 dias',
        '90d': 'Automático · Últimos 90 dias',
        all: 'Automático · Todo o histórico',
    }
    if (modo === 'custom' && cfg.start_date) {
        const ini = formatarDataBrCurta(cfg.start_date)
        const fim = formatarDataBrCurta(cfg.end_date || cfg.start_date)
        const faixa = ini === fim ? `Data ${ini}` : `${ini} até ${fim}`
        return `Personalizado · ${faixa} · Top ${limite}`
    }
    return `${mapa[modo] || 'Automático · Últimos 30 dias'} · Top ${limite}`
}

function criarCardMetricaDashboard(titulo, valor, detalhe, variante = '') {
    const card = document.createElement('article')
    card.className = variante ? `admin__card dashboard__card dashboard__card--${variante}` : 'admin__card dashboard__card'
    card.appendChild(criarTexto('h4', titulo, 'admin__card__titulo dashboard__card__label'))
    card.appendChild(criarTexto('p', valor, 'dashboard__valor'))
    if (detalhe) {
        card.appendChild(criarTexto('p', detalhe, 'admin__card__texto dashboard__card__detalhe'))
    }
    return card
}

function criarBarraProporcaoDashboard(percentual, variante = '') {
    const num = Number(percentual || 0)
    const clamped = Number.isFinite(num) ? Math.max(0, Math.min(100, num)) : 0
    const barra = document.createElement('progress')
    barra.className = variante ? `dashboard__meter dashboard__meter--${variante}` : 'dashboard__meter'
    barra.setAttribute('max', '100')
    barra.setAttribute('value', String(Number(clamped.toFixed(1))))
    barra.setAttribute('aria-hidden', 'true')
    return barra
}

function formatarDataHoraCurtaBrt(iso) {
    if (!iso) return ''
    const dt = new Date(iso)
    if (Number.isNaN(dt.getTime())) return ''
    try {
        return new Intl.DateTimeFormat('pt-BR', {
            timeZone: 'America/Sao_Paulo',
            day: '2-digit',
            month: '2-digit',
            hour: '2-digit',
            minute: '2-digit',
            hour12: false,
        }).format(dt)
    } catch (_err) {
        return String(iso).slice(0, 16)
    }
}

function atualizarOpcoesCategoriaPopulares(dados) {
    if (!FILTRO_CATEGORIA_POPULARES_DASHBOARD) return
    const valorAtual = FILTRO_CATEGORIA_POPULARES_DASHBOARD.value || 'combos'
    const itens = Array.isArray(dados && dados.popular_items)
        ? dados.popular_items
        : Array.isArray(dados && dados.popular_combos)
            ? dados.popular_combos
            : []

    const categoriasUnicas = Array.from(
        new Set(
            itens
                .map((it) => String(it && it.category ? it.category : '').trim())
                .filter(Boolean)
        )
    ).sort((a, b) => a.localeCompare(b, 'pt-BR'))

    FILTRO_CATEGORIA_POPULARES_DASHBOARD.replaceChildren()
    const optCombos = document.createElement('option')
    optCombos.value = 'combos'
    optCombos.textContent = 'Somente Combos (padrão)'
    FILTRO_CATEGORIA_POPULARES_DASHBOARD.appendChild(optCombos)

    const optTodos = document.createElement('option')
    optTodos.value = 'all'
    optTodos.textContent = 'Todos os Itens'
    FILTRO_CATEGORIA_POPULARES_DASHBOARD.appendChild(optTodos)

    for (const cat of categoriasUnicas) {
        const opt = document.createElement('option')
        opt.value = cat
        opt.textContent = cat
        FILTRO_CATEGORIA_POPULARES_DASHBOARD.appendChild(opt)
    }

    const opcoesValidas = new Set(['combos', 'all', ...categoriasUnicas])
    FILTRO_CATEGORIA_POPULARES_DASHBOARD.value = opcoesValidas.has(valorAtual) ? valorAtual : 'combos'
}

function renderizarPopularesDashboard() {
    if (!DASHBOARD_COMBOS_POPULARES) return
    DASHBOARD_COMBOS_POPULARES.replaceChildren()
    const dados = ultimoDadosDashboard || {}
    const filtro = FILTRO_CATEGORIA_POPULARES_DASHBOARD
        ? FILTRO_CATEGORIA_POPULARES_DASHBOARD.value || 'combos'
        : 'combos'

    let lista = []
    if (filtro === 'combos') {
        lista = Array.isArray(dados.popular_combos) ? dados.popular_combos : []
    } else {
        const base = Array.isArray(dados.popular_items)
            ? dados.popular_items
            : Array.isArray(dados.popular_combos)
                ? dados.popular_combos
                : []
        lista = filtro === 'all'
            ? base
            : base.filter((it) => String(it && it.category ? it.category : '').trim() === filtro)
    }

    if (lista.length === 0) {
        const msgVazio =
            filtro === 'combos'
                ? 'Nenhum combo vendido no período.'
                : 'Nenhum item vendido nessa categoria no período.'
        DASHBOARD_COMBOS_POPULARES.appendChild(criarTexto('p', msgVazio, 'admin__vazio'))
        return
    }

    lista.forEach((item, idx) => {
        const linha = document.createElement('div')
        linha.className = 'dashboard__linha dashboard__linha--barra'

        const topo = document.createElement('div')
        topo.className = 'dashboard__linha__topo'

        const blocoTitulo = document.createElement('div')
        blocoTitulo.className = 'dashboard__linha__titulo'
        blocoTitulo.appendChild(criarTexto('span', `${idx + 1}º`, 'dashboard__rank'))
        blocoTitulo.appendChild(criarTexto('strong', String(item.name || 'Combo')))
        if (item.category) {
            blocoTitulo.appendChild(criarTexto('span', String(item.category), 'dashboard__tag__categoria'))
        }
        if (item.in_stock === false) {
            blocoTitulo.appendChild(criarTexto('span', 'Sem estoque', 'dashboard__tag__categoria dashboard__tag__alerta'))
        }
        topo.appendChild(blocoTitulo)

        const temScore = item.popularity_score !== undefined && item.popularity_score !== null
        const qtdConfirmada = item.confirmed_quantity !== undefined ? Number(item.confirmed_quantity) : Number(item.total_quantity || 0)
        const pedConfirmados = item.confirmed_order_count !== undefined ? Number(item.confirmed_order_count) : Number(item.order_count || 0)
        const recConfirmada = item.confirmed_revenue !== undefined ? Number(item.confirmed_revenue) : Number(item.total_revenue || 0)
        const qtdPendente = Number(item.pending_quantity || 0)

        let resumoTexto = ''
        if (qtdConfirmada === 0 && qtdPendente > 0) {
            resumoTexto = `${qtdPendente} un. pendente(s) (Pix não confirmado — fora do score) — ${formatarMoeda(item.total_revenue || 0)}`
        } else {
            const partes = [
                `${pedConfirmados} ped.`,
                `${qtdConfirmada} un.${item.share_percent !== undefined ? ` (${item.share_percent}%)` : ''}`,
                formatarMoeda(recConfirmada),
            ]
            if (temScore) {
                partes.push(`Score ${Number(item.popularity_score || 0).toFixed(1).replace('.', ',')}`)
            }
            if (qtdPendente > 0) {
                partes.push(`+${qtdPendente} pend.`)
            }
            resumoTexto = partes.join(' · ')
        }

        topo.appendChild(criarTexto('span', resumoTexto, 'dashboard__metrica__num'))
        linha.appendChild(topo)
        linha.appendChild(criarBarraProporcaoDashboard(item.share_percent || 0))
        DASHBOARD_COMBOS_POPULARES.appendChild(linha)
    })
}

function renderizarDashboard(dados) {
    if (!dados || typeof dados !== 'object') return
    ultimoDadosDashboard = dados
    if (dados.restaurant_open !== undefined) {
        atualizarUiStatusLoja(dados.restaurant_open)
    }

    const hoje = dados.today || {}
    const periodo = dados.period || {}
    const ifoodDados = dados.ifood || {}

    if (DASHBOARD_CARDS_HOJE) {
        DASHBOARD_CARDS_HOJE.replaceChildren()
        const hojeConf = hoje.confirmed_orders !== undefined ? hoje.confirmed_orders : (hoje.valid_orders || 0)
        const hojeConfRev = hoje.confirmed_revenue !== undefined ? hoje.confirmed_revenue : (hoje.total_revenue || 0)
        const hojeIfood = Number(hoje.ifood_revenue !== undefined ? hoje.ifood_revenue : (ifoodDados.today_total || 0))
        const hojeTotalConsolidado =
            hoje.consolidated_revenue !== undefined
                ? Number(hoje.consolidated_revenue)
                : Number((Number(hoje.total_revenue || 0) + hojeIfood).toFixed(2))
        const hojeConfConsolidado =
            hoje.consolidated_confirmed_revenue !== undefined
                ? Number(hoje.consolidated_confirmed_revenue)
                : Number((Number(hojeConfRev || 0) + hojeIfood).toFixed(2))
        const hojeTicket = hoje.confirmed_orders > 0 && hoje.confirmed_average_ticket !== undefined
            ? hoje.confirmed_average_ticket
            : (hoje.average_ticket || 0)
        const hojeIfoodCaixas = Number(hoje.ifood_registers_count || ifoodDados.today_registers_count || 0)
        const hojeIfoodLancs = Number(hoje.ifood_entries_count || ifoodDados.today_entries_count || 0)

        DASHBOARD_CARDS_HOJE.appendChild(
            criarCardMetricaDashboard(
                'Faturamento hoje',
                formatarMoeda(hojeTotalConsolidado),
                hojeIfood > 0
                    ? `Pedidos: ${formatarMoeda(hoje.total_revenue || 0)} · iFood: ${formatarMoeda(hojeIfood)} · Confirmado: ${formatarMoeda(hojeConfConsolidado)}`
                    : `Confirmado: ${formatarMoeda(hojeConfRev)} · Entregas: ${formatarMoeda(hoje.total_delivery_fees || 0)}`,
                'hero'
            )
        )
        DASHBOARD_CARDS_HOJE.appendChild(
            criarCardMetricaDashboard(
                'Pedidos hoje',
                String(hoje.valid_orders || 0),
                `${hojeConf} confirmado(s) · ${hoje.canceled_orders || 0} cancelado(s)`
            )
        )
        DASHBOARD_CARDS_HOJE.appendChild(
            criarCardMetricaDashboard(
                'iFood hoje (Caixas fechados)',
                formatarMoeda(hojeIfood),
                hojeIfood > 0
                    ? `${hojeIfoodCaixas} caixa(s) fechado(s) · ${hojeIfoodLancs} lançamento(s)`
                    : 'Atualizado ao fechar o caixa no PDV',
                'ifood'
            )
        )
        DASHBOARD_CARDS_HOJE.appendChild(
            criarCardMetricaDashboard(
                'Ticket médio hoje',
                formatarMoeda(hojeTicket),
                `Descontos: ${formatarMoeda(hoje.total_discounts || 0)} · Encomendas: ${hoje.preorder_count || 0}`
            )
        )
        DASHBOARD_CARDS_HOJE.appendChild(
            criarCardMetricaDashboard(
                'Pendentes hoje',
                `${hoje.pending_orders || 0} (${formatarMoeda(hoje.pending_revenue || 0)})`,
                'Aguardando confirmação (fora do score)',
                Number(hoje.pending_orders || 0) > 0 ? 'warn' : ''
            )
        )
        const motoboyDados = dados.motoboy_fees || {}
        const hojeTaxasQtd = Number(
            hoje.confirmed_delivery_fees_count !== undefined
                ? hoje.confirmed_delivery_fees_count
                : (motoboyDados.today_fees_count || 0)
        )
        const hojeTaxasTotal = Number(
            hoje.confirmed_delivery_fees !== undefined
                ? hoje.confirmed_delivery_fees
                : (motoboyDados.today_total_amount || 0)
        )
        const hojeTaxasTba = Number(
            hoje.confirmed_delivery_tba_count !== undefined
                ? hoje.confirmed_delivery_tba_count
                : (motoboyDados.today_tba_count || 0)
        )
        const detalheMotoboyHoje = hojeTaxasTba > 0
            ? `${hojeTaxasQtd} taxa(s) confirmada(s) · ${hojeTaxasTba} a combinar`
            : `${hojeTaxasQtd} taxa(s) confirmada(s)`
        DASHBOARD_CARDS_HOJE.appendChild(
            criarCardMetricaDashboard(
                'Taxas do Motoboy (Hoje)',
                formatarMoeda(hojeTaxasTotal),
                detalheMotoboyHoje,
                'motoboy'
            )
        )
    }

    if (TITULO_PERIODO_DASHBOARD) {
        TITULO_PERIODO_DASHBOARD.textContent = periodo.label
            ? `Resumo — ${periodo.label}`
            : 'Resumo do Período'
    }
    if (BADGE_DIAS_PERIODO_DASHBOARD) {
        const qtdDias = Number(periodo.days_count || 0)
        if (qtdDias > 1) {
            BADGE_DIAS_PERIODO_DASHBOARD.textContent = `${qtdDias} dias no intervalo`
            BADGE_DIAS_PERIODO_DASHBOARD.hidden = false
        } else if (qtdDias === 1) {
            BADGE_DIAS_PERIODO_DASHBOARD.textContent = 'Dia único'
            BADGE_DIAS_PERIODO_DASHBOARD.hidden = false
        } else {
            BADGE_DIAS_PERIODO_DASHBOARD.hidden = true
        }
    }

    if (DASHBOARD_CARDS_PERIODO) {
        DASHBOARD_CARDS_PERIODO.replaceChildren()
        const perConf = periodo.confirmed_orders !== undefined ? periodo.confirmed_orders : (periodo.valid_orders || 0)
        const perConfRev = periodo.confirmed_revenue !== undefined ? periodo.confirmed_revenue : (periodo.total_revenue || 0)
        const perIfood = Number(periodo.ifood_revenue !== undefined ? periodo.ifood_revenue : (ifoodDados.period_total || 0))
        const perConfConsolidado =
            periodo.consolidated_confirmed_revenue !== undefined
                ? Number(periodo.consolidated_confirmed_revenue)
                : Number((Number(perConfRev || 0) + perIfood).toFixed(2))
        const perTicket = periodo.confirmed_orders > 0 && periodo.confirmed_average_ticket !== undefined
            ? periodo.confirmed_average_ticket
            : (periodo.average_ticket || 0)
        const perIfoodCaixas = Number(periodo.ifood_registers_count || ifoodDados.period_registers_count || 0)
        const perIfoodLancs = Number(periodo.ifood_entries_count || ifoodDados.period_entries_count || 0)

        DASHBOARD_CARDS_PERIODO.appendChild(
            criarCardMetricaDashboard(
                'Faturamento confirmado',
                formatarMoeda(perConfConsolidado),
                perIfood > 0
                    ? `Pedidos: ${formatarMoeda(perConfRev)} · iFood: ${formatarMoeda(perIfood)} · Entregas: ${formatarMoeda(periodo.total_delivery_fees || 0)}`
                    : `Bruto c/ pendentes: ${formatarMoeda(periodo.total_revenue || 0)} · Entregas: ${formatarMoeda(periodo.total_delivery_fees || 0)}`,
                'hero'
            )
        )
        DASHBOARD_CARDS_PERIODO.appendChild(
            criarCardMetricaDashboard(
                'Pedidos no período',
                String(periodo.valid_orders || 0),
                `${perConf} confirmado(s) · ${periodo.canceled_orders || 0} cancelado(s)`
            )
        )
        DASHBOARD_CARDS_PERIODO.appendChild(
            criarCardMetricaDashboard(
                'iFood no período (Caixas fechados)',
                formatarMoeda(perIfood),
                perIfood > 0
                    ? `${perIfoodCaixas} caixa(s) fechado(s) · ${perIfoodLancs} lançamento(s)`
                    : 'Sem entradas iFood fechadas no período',
                'ifood'
            )
        )
        DASHBOARD_CARDS_PERIODO.appendChild(
            criarCardMetricaDashboard(
                'Ticket médio (confirmados)',
                formatarMoeda(perTicket),
                `Descontos: ${formatarMoeda(periodo.total_discounts || 0)} · Encomendas: ${periodo.preorder_count || 0}`
            )
        )
        DASHBOARD_CARDS_PERIODO.appendChild(
            criarCardMetricaDashboard(
                'Pendentes no período',
                `${periodo.pending_orders || 0} (${formatarMoeda(periodo.pending_revenue || 0)})`,
                'Pix aguardando confirmação',
                Number(periodo.pending_orders || 0) > 0 ? 'warn' : ''
            )
        )
        const motoboyDadosPer = dados.motoboy_fees || {}
        const perTaxasQtd = Number(
            periodo.confirmed_delivery_fees_count !== undefined
                ? periodo.confirmed_delivery_fees_count
                : (motoboyDadosPer.period_fees_count || 0)
        )
        const perTaxasTotal = Number(
            periodo.confirmed_delivery_fees !== undefined
                ? periodo.confirmed_delivery_fees
                : (motoboyDadosPer.period_total_amount || 0)
        )
        const perTaxasTba = Number(
            periodo.confirmed_delivery_tba_count !== undefined
                ? periodo.confirmed_delivery_tba_count
                : (motoboyDadosPer.period_tba_count || 0)
        )
        const detalheMotoboyPer = perTaxasTba > 0
            ? `${perTaxasQtd} taxa(s) confirmada(s) · ${perTaxasTba} a combinar`
            : `${perTaxasQtd} taxa(s) confirmada(s)`
        DASHBOARD_CARDS_PERIODO.appendChild(
            criarCardMetricaDashboard(
                'Taxas do Motoboy (Período)',
                formatarMoeda(perTaxasTotal),
                detalheMotoboyPer,
                'motoboy'
            )
        )
    }

    if (DASHBOARD_MOTOBOYS) {
        DASHBOARD_MOTOBOYS.replaceChildren()
        const motoboyInfo = dados.motoboy_fees || {}
        const listaMotoboysPer = Array.isArray(motoboyInfo.by_courier) ? motoboyInfo.by_courier : []
        if (BADGE_MOTOBOYS_DASHBOARD) {
            if (listaMotoboysPer.length > 0) {
                const totalQtdMot = Number(motoboyInfo.period_fees_count || 0)
                const totalValMot = Number(motoboyInfo.period_total_amount || 0)
                BADGE_MOTOBOYS_DASHBOARD.textContent = `${totalQtdMot} taxa(s) · ${formatarMoeda(totalValMot)}`
                BADGE_MOTOBOYS_DASHBOARD.hidden = false
            } else {
                BADGE_MOTOBOYS_DASHBOARD.hidden = true
            }
        }
        if (listaMotoboysPer.length === 0) {
            DASHBOARD_MOTOBOYS.appendChild(
                criarTexto('p', 'Nenhuma entrega confirmada no período.', 'admin__vazio')
            )
        } else {
            for (const entry of listaMotoboysPer) {
                const linha = document.createElement('div')
                linha.className = 'dashboard__linha'
                const topo = document.createElement('div')
                topo.className = 'dashboard__linha__topo'
                const nomeWrap = document.createElement('div')
                nomeWrap.className = 'dashboard__linha__titulo'
                nomeWrap.appendChild(criarTexto('strong', String(entry.name || 'Sem motoboy atribuído')))
                if (entry.is_default) {
                    nomeWrap.appendChild(criarTexto('span', 'Padrão', 'admin__badge admin__badge--confirmado'))
                }
                topo.appendChild(nomeWrap)
                const tbaSufixo = Number(entry.tba_count || 0) > 0
                    ? ` · ${Number(entry.tba_count)} a combinar`
                    : ''
                topo.appendChild(
                    criarTexto(
                        'span',
                        `${Number(entry.fees_count || 0)} taxa(s) · ${Number(entry.deliveries_count || 0)} entrega(s)${tbaSufixo} — ${formatarMoeda(entry.total_fees || 0)}`,
                        'dashboard__metrica__num'
                    )
                )
                linha.appendChild(topo)
                DASHBOARD_MOTOBOYS.appendChild(linha)
            }
        }
    }

    if (DASHBOARD_PAGAMENTOS) {
        DASHBOARD_PAGAMENTOS.replaceChildren()
        const metodos = Array.isArray(dados.payment_methods) ? dados.payment_methods : []
        if (metodos.length === 0) {
            DASHBOARD_PAGAMENTOS.appendChild(criarTexto('p', 'Nenhum pedido válido no período.', 'admin__vazio'))
        } else {
            for (const metodo of metodos) {
                const linha = document.createElement('div')
                linha.className = 'dashboard__linha dashboard__linha--barra'
                const topo = document.createElement('div')
                topo.className = 'dashboard__linha__topo'
                topo.appendChild(criarTexto('strong', String(metodo.method || 'Outro')))
                topo.appendChild(
                    criarTexto(
                        'span',
                        `${metodo.count || 0} pedido(s) (${metodo.percentage || 0}%) — ${formatarMoeda(metodo.total || 0)}`,
                        'dashboard__metrica__num'
                    )
                )
                linha.appendChild(topo)
                linha.appendChild(criarBarraProporcaoDashboard(metodo.percentage || 0))
                DASHBOARD_PAGAMENTOS.appendChild(linha)
            }
        }
    }

    if (DASHBOARD_ORIGENS) {
        DASHBOARD_ORIGENS.replaceChildren()
        const origens = dados.origins || {}
        const entradasOrigens = [
            { chave: 'site', rotulo: 'Site (Cardápio)' },
            { chave: 'pdv', rotulo: 'PDV (Balcão/Salão)' },
            { chave: 'whatsapp', rotulo: 'WhatsApp' },
        ]
        const totalOrigens = entradasOrigens.reduce((acc, item) => acc + Number((origens[item.chave] && origens[item.chave].count) || 0), 0)
        const ifoodOrig = origens.ifood || {
            count: Number(ifoodDados.period_entries_count || 0),
            total: Number(ifoodDados.period_total || 0),
            registers_count: Number(ifoodDados.period_registers_count || 0),
            revenue_share: 0,
        }
        const temIfoodOrigem = Number(ifoodOrig.total || 0) > 0

        if (totalOrigens === 0 && !temIfoodOrigem) {
            DASHBOARD_ORIGENS.appendChild(criarTexto('p', 'Nenhum pedido válido no período.', 'admin__vazio'))
        } else {
            for (const item of entradasOrigens) {
                const info = origens[item.chave] || { count: 0, total: 0, percentage: 0 }
                const pct = info.percentage !== undefined
                    ? info.percentage
                    : (totalOrigens > 0 ? Number(((Number(info.count || 0) / totalOrigens) * 100).toFixed(1)) : 0)
                const linha = document.createElement('div')
                linha.className = 'dashboard__linha dashboard__linha--barra'
                const topo = document.createElement('div')
                topo.className = 'dashboard__linha__topo'
                topo.appendChild(criarTexto('strong', item.rotulo))
                topo.appendChild(
                    criarTexto('span', `${info.count || 0} ped. (${pct}%) — ${formatarMoeda(info.total || 0)}`, 'dashboard__metrica__num')
                )
                linha.appendChild(topo)
                linha.appendChild(criarBarraProporcaoDashboard(pct))
                DASHBOARD_ORIGENS.appendChild(linha)
            }
            if (temIfoodOrigem) {
                const totalConsol = Number(periodo.consolidated_revenue || (Number(periodo.total_revenue || 0) + Number(ifoodOrig.total || 0)))
                const pctIfood = ifoodOrig.revenue_share !== undefined && ifoodOrig.revenue_share > 0
                    ? ifoodOrig.revenue_share
                    : (totalConsol > 0 ? Number(((Number(ifoodOrig.total || 0) / totalConsol) * 100).toFixed(1)) : 100)
                const linhaIfood = document.createElement('div')
                linhaIfood.className = 'dashboard__linha dashboard__linha--barra dashboard__linha--ifood'
                const topoIfood = document.createElement('div')
                topoIfood.className = 'dashboard__linha__topo'
                topoIfood.appendChild(criarTexto('strong', 'iFood (Caixa Fechado)'))
                topoIfood.appendChild(
                    criarTexto(
                        'span',
                        `${ifoodOrig.registers_count || 1} caixa(s) · ${ifoodOrig.count || 0} lanç. (${pctIfood}% rec.) — ${formatarMoeda(ifoodOrig.total || 0)}`,
                        'dashboard__metrica__num'
                    )
                )
                linhaIfood.appendChild(topoIfood)
                linhaIfood.appendChild(criarBarraProporcaoDashboard(pctIfood, 'ifood'))
                DASHBOARD_ORIGENS.appendChild(linhaIfood)
            }
        }
    }

    if (DASHBOARD_MODALIDADES) {
        DASHBOARD_MODALIDADES.replaceChildren()
        const tipos = dados.order_types || {}
        const entradasTipos = [
            { chave: 'delivery', rotulo: 'Delivery (Entrega)' },
            { chave: 'pickup', rotulo: 'Retirada no Balcão' },
            { chave: 'dine_in', rotulo: 'Mesa / Salão' },
        ]
        const totalTipos = entradasTipos.reduce((acc, item) => acc + Number((tipos[item.chave] && tipos[item.chave].count) || 0), 0)
        if (totalTipos === 0) {
            DASHBOARD_MODALIDADES.appendChild(criarTexto('p', 'Nenhum pedido válido no período.', 'admin__vazio'))
        } else {
            for (const item of entradasTipos) {
                const info = tipos[item.chave] || { count: 0, total: 0, percentage: 0 }
                const pct = info.percentage !== undefined
                    ? info.percentage
                    : Number(((Number(info.count || 0) / totalTipos) * 100).toFixed(1))
                const linha = document.createElement('div')
                linha.className = 'dashboard__linha dashboard__linha--barra'
                const topo = document.createElement('div')
                topo.className = 'dashboard__linha__topo'
                topo.appendChild(criarTexto('strong', item.rotulo))
                topo.appendChild(
                    criarTexto('span', `${info.count || 0} ped. (${pct}%) — ${formatarMoeda(info.total || 0)}`, 'dashboard__metrica__num')
                )
                linha.appendChild(topo)
                linha.appendChild(criarBarraProporcaoDashboard(pct))
                DASHBOARD_MODALIDADES.appendChild(linha)
            }
        }
    }

    if (DASHBOARD_IFOOD_CAIXAS) {
        DASHBOARD_IFOOD_CAIXAS.replaceChildren()
        const caixasFechadosIfood = Array.isArray(ifoodDados.closed_registers) ? ifoodDados.closed_registers : []
        const totalIfoodPer = Number(ifoodDados.period_total || periodo.ifood_revenue || 0)
        if (BADGE_IFOOD_DASHBOARD) {
            BADGE_IFOOD_DASHBOARD.textContent = caixasFechadosIfood.length > 0
                ? `Total: ${formatarMoeda(totalIfoodPer)} · ${caixasFechadosIfood.length} caixa(s) fechado(s)`
                : 'Nenhum caixa fechado com iFood'
        }
        if (caixasFechadosIfood.length === 0) {
            const boxVazio = document.createElement('div')
            boxVazio.className = 'dashboard__vazio__box'
            boxVazio.appendChild(
                criarTexto(
                    'p',
                    'Nenhuma entrada iFood em caixas fechados neste período. Lance no Caixa do PDV e feche o turno para contabilizar aqui.',
                    'admin__vazio'
                )
            )
            const linkCaixa = document.createElement('a')
            linkCaixa.setAttribute('href', 'pdv.html')
            linkCaixa.className = 'container__botao container__botao--secundario'
            linkCaixa.textContent = 'Abrir Caixa no PDV'
            boxVazio.appendChild(linkCaixa)
            DASHBOARD_IFOOD_CAIXAS.appendChild(boxVazio)
        } else {
            for (const reg of caixasFechadosIfood) {
                const itemEl = document.createElement('article')
                itemEl.className = 'dashboard__ifood__item'

                const cab = document.createElement('div')
                cab.className = 'dashboard__ifood__item__topo'

                const infoWrap = document.createElement('div')
                infoWrap.className = 'dashboard__linha__titulo'
                infoWrap.appendChild(criarTexto('strong', `Caixa #${Number(reg.cash_register_id || 0)}`))
                const fechadoFmt = formatarDataHoraCurtaBrt(reg.closed_at) || formatarDataBrCurta(reg.closed_date_brt)
                infoWrap.appendChild(
                    criarTexto(
                        'span',
                        `Fechado em ${fechadoFmt || '—'} · Operador: ${String(reg.opened_by_name || 'Admin')}`,
                        'dashboard__ifood__meta'
                    )
                )
                cab.appendChild(infoWrap)
                cab.appendChild(criarTexto('span', formatarMoeda(reg.total || 0), 'dashboard__ifood__valor'))
                itemEl.appendChild(cab)

                const lancs = Array.isArray(reg.entries) ? reg.entries : []
                if (lancs.length > 0) {
                    const ul = document.createElement('ul')
                    ul.className = 'dashboard__ifood__entradas'
                    for (const ent of lancs) {
                        const li = document.createElement('li')
                        li.appendChild(criarTexto('span', String(ent.description || 'Repasse iFood')))
                        li.appendChild(criarTexto('strong', formatarMoeda(ent.amount || 0), 'dashboard__metrica__num'))
                        ul.appendChild(li)
                    }
                    itemEl.appendChild(ul)
                }

                DASHBOARD_IFOOD_CAIXAS.appendChild(itemEl)
            }
        }
    }

    atualizarOpcoesCategoriaPopulares(dados)
    renderizarPopularesDashboard()
    renderizarMarketingDashboard(dados)

    if (SECAO_RESUMO_DIARIO_DASHBOARD && DASHBOARD_TABELA_DIARIA) {
        const diarias = Array.isArray(dados.daily_sales) ? dados.daily_sales : []
        const temIfoodDiario = diarias.some((d) => Number(d.ifood_revenue || 0) > 0)
        const mostrarDiario = diarias.length > 1 || (Number(periodo.days_count || 0) > 1 && diarias.length > 0) || temIfoodDiario
        SECAO_RESUMO_DIARIO_DASHBOARD.hidden = !mostrarDiario
        DASHBOARD_TABELA_DIARIA.replaceChildren()
        if (mostrarDiario) {
            for (const dia of diarias) {
                const tr = document.createElement('tr')
                const confQtd = dia.confirmed_orders !== undefined ? dia.confirmed_orders : (dia.valid_orders || 0)
                const confRev = dia.confirmed_revenue !== undefined ? dia.confirmed_revenue : (dia.total_revenue || 0)
                const ifoodDia = Number(dia.ifood_revenue || 0)
                const totalComIfoodDia =
                    dia.consolidated_confirmed_revenue !== undefined
                        ? Number(dia.consolidated_confirmed_revenue)
                        : Number((Number(confRev || 0) + ifoodDia).toFixed(2))
                const ticketDia = dia.confirmed_orders > 0 && dia.confirmed_average_ticket !== undefined
                    ? dia.confirmed_average_ticket
                    : (dia.average_ticket || 0)
                const colunas = [
                    formatarDataBrCurta(dia.date_brt),
                    String(confQtd),
                    String(dia.pending_orders || 0),
                    String(dia.canceled_orders || 0),
                    formatarMoeda(confRev),
                    formatarMoeda(ifoodDia),
                    formatarMoeda(totalComIfoodDia),
                    formatarMoeda(ticketDia),
                ]
                for (const valorCol of colunas) {
                    const td = document.createElement('td')
                    td.textContent = valorCol
                    tr.appendChild(td)
                }
                DASHBOARD_TABELA_DIARIA.appendChild(tr)
            }
        }
    }
}

function renderizarPreviaDestaques(payload, sincronizarInputs = false) {
    if (!payload || typeof payload !== 'object') return
    if (payload.config) {
        configDestaquesSalva = payload.config
    }

    const cfgSalva = configDestaquesSalva || payload.config || { mode: '30d', start_date: null, end_date: null, limit: 8 }
    if (BADGE_STATUS_DESTAQUES) {
        BADGE_STATUS_DESTAQUES.textContent = `Ativo no cardápio: ${descreverConfigDestaques(cfgSalva)}`
    }

    if (sincronizarInputs) {
        if (CFG_DESTAQUES_MODO) CFG_DESTAQUES_MODO.value = cfgSalva.mode || '30d'
        if (CFG_DESTAQUES_LIMITE) CFG_DESTAQUES_LIMITE.value = String(cfgSalva.limit || 8)
        if (CFG_DESTAQUES_INICIO) CFG_DESTAQUES_INICIO.value = cfgSalva.start_date || ''
        if (CFG_DESTAQUES_FIM) CFG_DESTAQUES_FIM.value = cfgSalva.end_date || ''
    }

    if (GRUPO_DATAS_DESTAQUES && CFG_DESTAQUES_MODO) {
        GRUPO_DATAS_DESTAQUES.hidden = CFG_DESTAQUES_MODO.value !== 'custom'
    }

    if (TEXTO_REGRA_DESTAQUES) {
        const usaRecencia = Boolean(payload.apply_recency_bonus)
        TEXTO_REGRA_DESTAQUES.textContent = usaRecencia
            ? 'Regra da prévia: 2 pts/pedido + 1 pt/unidade (amortecido >3 un./pedido) + bônus de +35% nos últimos 7 dias · ignora Cancelados, Pendentes e estoque 0.'
            : 'Regra da prévia: 2 pts/pedido + 1 pt/unidade (amortecido >3 un./pedido) · peso igual em todo o período · ignora Cancelados, Pendentes e estoque 0.'
    }

    if (DASHBOARD_PREVIA_DESTAQUES) {
        DASHBOARD_PREVIA_DESTAQUES.replaceChildren()
        const lista = Array.isArray(payload.preview) ? payload.preview : []
        if (lista.length === 0) {
            DASHBOARD_PREVIA_DESTAQUES.appendChild(
                criarTexto('p', 'Nenhum combo elegível em estoque para a aba Destaques.', 'admin__vazio')
            )
            return
        }

        const mapaFonte = {
            sales_30d: 'Vendas na base',
            sales_window: 'Vendas na base',
            sales_all_time: 'Histórico geral',
            featured_fallback: 'Fallback padrão',
            default_fallback: 'Fallback padrão',
        }

        lista.forEach((item, idx) => {
            const card = document.createElement('article')
            card.className = 'dashboard__destaques__card'

            const topo = document.createElement('div')
            topo.className = 'dashboard__destaques__card__topo'
            topo.appendChild(criarTexto('strong', `#${Number(item.highlight_rank || idx + 1)} ${item.name || 'Combo'}`))

            const fonteChave = String(item.highlight_source || 'default_fallback')
            const ehFallback = fonteChave === 'featured_fallback' || fonteChave === 'default_fallback'
            topo.appendChild(
                criarTexto(
                    'span',
                    mapaFonte[fonteChave] || 'Vendas na base',
                    ehFallback ? 'dashboard__destaques__badge dashboard__destaques__badge--fallback' : 'dashboard__destaques__badge'
                )
            )
            card.appendChild(topo)

            const ped = Number(item.window_order_count || 0)
            const un = Number(item.window_quantity || 0)
            const share = Number(item.window_share_percent || 0)
            const rev = Number(item.window_revenue || 0)
            const score = Number(item.popularity_score || 0)

            const metaTexto = ped > 0 || un > 0
                ? `${ped} ped. · ${un} un. (${share}%) · ${formatarMoeda(rev)} · Score ${score.toFixed(1).replace('.', ',')}`
                : item.sales_all_time > 0
                    ? `Sem vendas na janela · Histórico geral: ${item.sales_all_time} un.`
                    : 'Sem vendas ainda — mantido por Destaque padrão (fallback)'
            card.appendChild(criarTexto('p', metaTexto, 'dashboard__destaques__meta'))

            DASHBOARD_PREVIA_DESTAQUES.appendChild(card)
        })
    }
}

async function carregarConfiguracaoDestaques(opcoesPreview = null) {
    let query = ''
    if (opcoesPreview && typeof opcoesPreview === 'object') {
        const params = new URLSearchParams()
        if (opcoesPreview.mode) params.set('preview_mode', opcoesPreview.mode)
        if (opcoesPreview.limit) params.set('preview_limit', String(opcoesPreview.limit))
        if (opcoesPreview.mode === 'custom' && opcoesPreview.start_date) {
            params.set('preview_start_date', opcoesPreview.start_date)
            params.set('preview_end_date', opcoesPreview.end_date || opcoesPreview.start_date)
        }
        const qs = params.toString()
        if (qs) query = `?${qs}`
    }

    const res = await requisicaoApi(`/store/highlights-config${query}`, {
        method: 'GET',
        comAuth: true,
    })
    if (!res.ok || !res.dados) {
        if (BADGE_STATUS_DESTAQUES) {
            BADGE_STATUS_DESTAQUES.textContent = 'Não foi possível carregar a configuração dos Destaques.'
        }
        return
    }
    renderizarPreviaDestaques(res.dados, opcoesPreview === null)
}

async function salvarConfiguracaoDestaques() {
    if (salvandoDestaques) return
    const mode = CFG_DESTAQUES_MODO ? CFG_DESTAQUES_MODO.value : '30d'
    const limit = CFG_DESTAQUES_LIMITE ? Number(CFG_DESTAQUES_LIMITE.value || 8) : 8
    const startDate = CFG_DESTAQUES_INICIO ? CFG_DESTAQUES_INICIO.value.trim() : ''
    const endDate = CFG_DESTAQUES_FIM ? CFG_DESTAQUES_FIM.value.trim() : ''

    if (mode === 'custom') {
        if (!startDate) {
            mostrarMensagemConfigDestaques('Informe a data inicial (De) para o período personalizado dos Destaques.', 'erro')
            return
        }
        if (endDate && startDate > endDate) {
            mostrarMensagemConfigDestaques('A data inicial (De) não pode ser maior que a data final (Até).', 'erro')
            return
        }
    }

    salvandoDestaques = true
    if (BTN_SALVAR_DESTAQUES) BTN_SALVAR_DESTAQUES.disabled = true
    mostrarMensagemConfigDestaques('', 'sucesso')

    try {
        const body = {
            mode,
            limit,
            start_date: mode === 'custom' ? startDate : null,
            end_date: mode === 'custom' ? (endDate || startDate) : null,
        }
        const res = await requisicaoApi('/store/highlights-config', {
            method: 'PUT',
            body,
            comAuth: true,
        })
        if (!res.ok || !res.dados) {
            mostrarMensagemConfigDestaques(res.erro || 'Não foi possível salvar a base dos Destaques.', 'erro')
            return
        }
        renderizarPreviaDestaques(res.dados, true)
        mostrarMensagemConfigDestaques(
            `Base dos Destaques salva! Cardápio atualizado (${descreverConfigDestaques(res.dados.config)}).`,
            'sucesso'
        )
    } finally {
        salvandoDestaques = false
        if (BTN_SALVAR_DESTAQUES) BTN_SALVAR_DESTAQUES.disabled = false
    }
}

function ativarSubAbaMarketing(chaveAba) {
    const alvo = PAINEIS_SUBABAS_MKT[chaveAba] ? chaveAba : 'populares'
    BOTOES_SUBABAS_MKT.forEach((btn) => {
        const ativa = btn.getAttribute('data-mkt-aba') === alvo
        btn.classList.toggle('ativo', ativa)
        btn.setAttribute('aria-selected', ativa ? 'true' : 'false')
    })
    for (const [chave, painel] of Object.entries(PAINEIS_SUBABAS_MKT)) {
        if (!painel) continue
        painel.hidden = chave !== alvo
    }
}

function montarUrlWhatsAppCrm(cliente, segmento) {
    if (!cliente || !cliente.phone) return null
    const digitos = limparDigitos(cliente.phone)
    if (digitos.length < 10) return null
    const telefoneComDdi = digitos.startsWith('55') && digitos.length >= 12 ? digitos : `55${digitos}`
    const primeiroNome = String(cliente.name || 'Cliente').trim().split(/\s+/)[0] || 'Cliente'
    const pratoFavorito = cliente.favorite_item ? String(cliente.favorite_item).trim() : ''

    let mensagem = ''
    if (segmento === 'churn') {
        mensagem = pratoFavorito
            ? `Olá ${primeiroNome}! Sentimos sua falta aqui no Shima. Que tal matar a vontade do seu ${pratoFavorito} hoje?`
            : `Olá ${primeiroNome}! Faz um tempinho desde seu último pedido no Shima. Preparamos novidades no cardápio para você!`
    } else if (segmento === 'silenciosas') {
        mensagem = `Olá ${primeiroNome}! Obrigado pelos pedidos no Shima. Você já pode ativar sua conta no nosso cardápio online em segundos pelo seu WhatsApp e acompanhar seus pedidos.`
    } else {
        mensagem = pratoFavorito
            ? `Olá ${primeiroNome}! Obrigado por ser cliente fiel do Shima. Quando bater vontade do seu ${pratoFavorito}, estamos à disposição!`
            : `Olá ${primeiroNome}! Obrigado por ser cliente fiel do Shima. Estamos à disposição para seu próximo pedido!`
    }

    return `https://wa.me/${telefoneComDdi}?text=${encodeURIComponent(mensagem)}`
}

function renderizarCrmClientesDashboard() {
    if (!DASHBOARD_MKT_CRM_LISTA) return
    DASHBOARD_MKT_CRM_LISTA.replaceChildren()

    const insights = (ultimoDadosDashboard && ultimoDadosDashboard.marketing_insights) || {}
    const crm = insights.customer_crm || {}
    const segmento = FILTRO_SEGMENTO_CRM_DASHBOARD ? FILTRO_SEGMENTO_CRM_DASHBOARD.value || 'vips' : 'vips'
    const diasLimiar = Number(crm.churn_days_threshold || (FILTRO_DIAS_CHURN_DASHBOARD ? FILTRO_DIAS_CHURN_DASHBOARD.value : 25) || 25)

    let lista = []
    let resumo = ''
    let msgVazio = ''

    if (segmento === 'churn') {
        lista = Array.isArray(crm.churn_risk_customers) ? crm.churn_risk_customers : []
        resumo = `Clientes recorrentes (2 ou mais pedidos confirmados) sem comprar há ${diasLimiar} dias ou mais.`
        msgVazio = `Nenhum cliente recorrente inativo há ${diasLimiar} dias ou mais. Você pode reduzir o prazo acima para monitorar recompra mais cedo.`
    } else if (segmento === 'silenciosas') {
        const blocoSil = crm.silent_accounts || {}
        lista = Array.isArray(blocoSil.customers) ? blocoSil.customers : []
        const totalSil = Number(blocoSil.total_count || lista.length || 0)
        resumo = totalSil > 0
            ? `${totalSil} cliente(s) com telefone cadastrado pelo balcão/WhatsApp que ainda não ativaram acesso no site.`
            : 'Clientes com telefone cadastrado no atendimento que ainda não ativaram conta no site.'
        msgVazio = 'Nenhuma conta sem login no site com telefone pendente de ativação.'
    } else {
        lista = Array.isArray(crm.vip_customers) ? crm.vip_customers : []
        resumo = 'Clientes com maior gasto confirmado em todo o histórico da loja.'
        msgVazio = 'Ainda não há pedidos confirmados no histórico para montar o ranking de clientes VIPs.'
    }

    if (DASHBOARD_MKT_CRM_RESUMO) {
        DASHBOARD_MKT_CRM_RESUMO.textContent = resumo
    }

    if (lista.length === 0) {
        DASHBOARD_MKT_CRM_LISTA.appendChild(criarTexto('p', msgVazio, 'admin__vazio'))
        return
    }

    lista.forEach((cli, idx) => {
        const linha = document.createElement('div')
        linha.className = 'dashboard__linha dashboard__crm__linha'

        const blocoEsq = document.createElement('div')
        blocoEsq.className = 'dashboard__crm__info'

        const titulo = document.createElement('div')
        titulo.className = 'dashboard__linha__titulo'
        titulo.appendChild(criarTexto('span', `${idx + 1}º`, 'dashboard__rank'))
        titulo.appendChild(criarTexto('strong', String(cli.name || 'Cliente')))
        if (cli.has_site_account === false) {
            titulo.appendChild(criarTexto('span', 'Sem login no site', 'dashboard__tag__categoria'))
        }
        blocoEsq.appendChild(titulo)

        const detalhes = []
        detalhes.push(`${Number(cli.orders_count || 0)} pedido(s)`)
        detalhes.push(`Total: ${formatarMoeda(cli.total_spent || 0)}`)
        detalhes.push(`Ticket: ${formatarMoeda(cli.average_ticket || 0)}`)
        if (cli.days_since_last_order !== undefined && cli.days_since_last_order !== null) {
            detalhes.push(`Último há ${Number(cli.days_since_last_order)} dias`)
        }
        if (cli.favorite_item) {
            detalhes.push(`Favorito: ${String(cli.favorite_item)}`)
        }
        blocoEsq.appendChild(criarTexto('p', detalhes.join(' · '), 'dashboard__crm__meta'))
        linha.appendChild(blocoEsq)

        const urlWhats = montarUrlWhatsAppCrm(cli, segmento)
        if (urlWhats) {
            const link = document.createElement('a')
            link.className = 'container__botao container__botao--secundario dashboard__crm__whats'
            link.setAttribute('href', urlWhats)
            link.setAttribute('target', '_blank')
            link.setAttribute('rel', 'noopener noreferrer')
            link.textContent = 'Conversar no WhatsApp'
            linha.appendChild(link)
        }

        DASHBOARD_MKT_CRM_LISTA.appendChild(linha)
    })
}

function renderizarMarketingDashboard(dados) {
    const insights = (dados && dados.marketing_insights) || {}

    if (DASHBOARD_MKT_BAIRROS) {
        DASHBOARD_MKT_BAIRROS.replaceChildren()
        const bairros = Array.isArray(insights.neighborhoods) ? insights.neighborhoods : []
        if (bairros.length === 0) {
            DASHBOARD_MKT_BAIRROS.appendChild(
                criarTexto(
                    'p',
                    'Nenhuma entrega confirmada neste período. Selecione um intervalo maior acima (ex.: Últimos 30 dias) para ver o mapa de bairros.',
                    'admin__vazio'
                )
            )
        } else {
            bairros.forEach((b, idx) => {
                const linha = document.createElement('div')
                linha.className = 'dashboard__linha dashboard__linha--barra'
                const topo = document.createElement('div')
                topo.className = 'dashboard__linha__topo'

                const tit = document.createElement('div')
                tit.className = 'dashboard__linha__titulo'
                tit.appendChild(criarTexto('span', `${idx + 1}º`, 'dashboard__rank'))
                tit.appendChild(criarTexto('strong', `${String(b.neighborhood || 'Não informado')} (${String(b.city || 'Não informada')})`))
                if (b.region) {
                    tit.appendChild(criarTexto('span', String(b.region), 'dashboard__tag__categoria'))
                }
                topo.appendChild(tit)

                const resumo = `${Number(b.orders_count || 0)} entrega(s) (${b.share_percent || 0}%) · ${formatarMoeda(b.revenue || 0)} · Ticket ${formatarMoeda(b.average_ticket || 0)} · Frete médio ${formatarMoeda(b.average_delivery_fee || 0)}`
                topo.appendChild(criarTexto('span', resumo, 'dashboard__metrica__num'))
                linha.appendChild(topo)
                linha.appendChild(criarBarraProporcaoDashboard(b.share_percent || 0))
                DASHBOARD_MKT_BAIRROS.appendChild(linha)
            })
        }
    }

    if (DASHBOARD_MKT_UNIDADES) {
        DASHBOARD_MKT_UNIDADES.replaceChildren()
        const unidades = Array.isArray(insights.popular_units) ? insights.popular_units : []
        if (unidades.length === 0) {
            DASHBOARD_MKT_UNIDADES.appendChild(
                criarTexto('p', 'Nenhuma peça avulsa vendida no período filtrado.', 'admin__vazio')
            )
        } else {
            unidades.forEach((u, idx) => {
                const linha = document.createElement('div')
                linha.className = 'dashboard__linha dashboard__linha--barra'
                const topo = document.createElement('div')
                topo.className = 'dashboard__linha__topo'

                const tit = document.createElement('div')
                tit.className = 'dashboard__linha__titulo'
                tit.appendChild(criarTexto('span', `${idx + 1}º`, 'dashboard__rank'))
                tit.appendChild(criarTexto('strong', String(u.name || 'Peça')))
                if (u.category) {
                    tit.appendChild(criarTexto('span', String(u.category), 'dashboard__tag__categoria'))
                }
                topo.appendChild(tit)
                topo.appendChild(
                    criarTexto(
                        'span',
                        `${Number(u.order_count || 0)} ped. · ${Number(u.total_quantity || 0)} un. (${u.share_percent || 0}%) · ${formatarMoeda(u.revenue || 0)}`,
                        'dashboard__metrica__num'
                    )
                )
                linha.appendChild(topo)
                linha.appendChild(criarBarraProporcaoDashboard(u.share_percent || 0))
                DASHBOARD_MKT_UNIDADES.appendChild(linha)
            })
        }
    }

    if (DASHBOARD_MKT_PERSONALIZACOES) {
        DASHBOARD_MKT_PERSONALIZACOES.replaceChildren()
        const pers = Array.isArray(insights.popular_customizations) ? insights.popular_customizations : []
        if (pers.length === 0) {
            DASHBOARD_MKT_PERSONALIZACOES.appendChild(
                criarTexto('p', 'Nenhuma personalização ou adicional registrado no período filtrado.', 'admin__vazio')
            )
        } else {
            pers.forEach((p, idx) => {
                const linha = document.createElement('div')
                linha.className = 'dashboard__linha'
                const topo = document.createElement('div')
                topo.className = 'dashboard__linha__topo'

                const tit = document.createElement('div')
                tit.className = 'dashboard__linha__titulo'
                tit.appendChild(criarTexto('span', `${idx + 1}º`, 'dashboard__rank'))
                tit.appendChild(criarTexto('strong', String(p.name || 'Personalização')))
                if (p.type_label) {
                    tit.appendChild(criarTexto('span', String(p.type_label), 'dashboard__tag__categoria'))
                }
                topo.appendChild(tit)
                const sufixoReceita = Number(p.revenue || 0) > 0 ? ` · ${formatarMoeda(p.revenue)}` : ''
                topo.appendChild(
                    criarTexto(
                        'span',
                        `${Number(p.order_count || 0)} ped. · ${Number(p.total_quantity || 0)}x${sufixoReceita}`,
                        'dashboard__metrica__num'
                    )
                )
                linha.appendChild(topo)
                DASHBOARD_MKT_PERSONALIZACOES.appendChild(linha)
            })
        }
    }

    if (DASHBOARD_MKT_DESTAQUES_TEMPO) {
        DASHBOARD_MKT_DESTAQUES_TEMPO.replaceChildren()
        const horaPico = insights.peak_hour || null
        const diaPico = insights.peak_weekday || null
        if (horaPico) {
            DASHBOARD_MKT_DESTAQUES_TEMPO.appendChild(
                criarTexto(
                    'span',
                    `Horário campeão: ${String(horaPico.label)} (${Number(horaPico.orders_count || 0)} ped. · ${formatarMoeda(horaPico.revenue || 0)})`,
                    'dashboard__badge__dias'
                )
            )
        }
        if (diaPico) {
            DASHBOARD_MKT_DESTAQUES_TEMPO.appendChild(
                criarTexto(
                    'span',
                    `Dia campeão: ${String(diaPico.label)} (${Number(diaPico.orders_count || 0)} ped. · ${formatarMoeda(diaPico.revenue || 0)})`,
                    'dashboard__badge__dias'
                )
            )
        }
    }

    if (DASHBOARD_MKT_HORAS) {
        DASHBOARD_MKT_HORAS.replaceChildren()
        const horas = Array.isArray(insights.peak_hours) ? insights.peak_hours : []
        if (horas.length === 0) {
            DASHBOARD_MKT_HORAS.appendChild(
                criarTexto('p', 'Sem pedidos confirmados para calcular horários de pico neste período.', 'admin__vazio')
            )
        } else {
            for (const h of horas) {
                const linha = document.createElement('div')
                linha.className = 'dashboard__linha dashboard__linha--barra'
                const topo = document.createElement('div')
                topo.className = 'dashboard__linha__topo'
                topo.appendChild(criarTexto('strong', String(h.label || `${h.hour}h`)))
                topo.appendChild(
                    criarTexto(
                        'span',
                        `${Number(h.orders_count || 0)} ped. (${h.share_percent || 0}%) · ${formatarMoeda(h.revenue || 0)}`,
                        'dashboard__metrica__num'
                    )
                )
                linha.appendChild(topo)
                linha.appendChild(criarBarraProporcaoDashboard(h.share_percent || 0))
                DASHBOARD_MKT_HORAS.appendChild(linha)
            }
        }
    }

    if (DASHBOARD_MKT_DIAS_SEMANA) {
        DASHBOARD_MKT_DIAS_SEMANA.replaceChildren()
        const dias = Array.isArray(insights.weekdays) ? insights.weekdays : []
        const temMovimentoSemana = dias.some((d) => Number(d.orders_count || 0) > 0)
        if (!temMovimentoSemana) {
            DASHBOARD_MKT_DIAS_SEMANA.appendChild(
                criarTexto('p', 'Sem pedidos confirmados nos dias da semana deste período.', 'admin__vazio')
            )
        } else {
            for (const d of dias) {
                const linha = document.createElement('div')
                linha.className = 'dashboard__linha dashboard__linha--barra'
                const topo = document.createElement('div')
                topo.className = 'dashboard__linha__topo'
                topo.appendChild(criarTexto('strong', String(d.label || '')))
                topo.appendChild(
                    criarTexto(
                        'span',
                        `${Number(d.orders_count || 0)} ped. · ${formatarMoeda(d.revenue || 0)} · Ticket ${formatarMoeda(d.average_ticket || 0)}`,
                        'dashboard__metrica__num'
                    )
                )
                linha.appendChild(topo)
                linha.appendChild(criarBarraProporcaoDashboard(d.share_percent || 0))
                DASHBOARD_MKT_DIAS_SEMANA.appendChild(linha)
            }
        }
    }

    renderizarCrmClientesDashboard()
}

async function carregarDashboard() {
    const dataInicio = FILTRO_DATA_INICIO_DASHBOARD ? FILTRO_DATA_INICIO_DASHBOARD.value.trim() : ''
    const dataFim = FILTRO_DATA_FIM_DASHBOARD ? FILTRO_DATA_FIM_DASHBOARD.value.trim() : ''
    const periodoSelecionado = FILTRO_PERIODO_DASHBOARD ? FILTRO_PERIODO_DASHBOARD.value : 'today'

    if (dataInicio && dataFim && dataInicio > dataFim) {
        mostrarErroFiltroDashboard('A data inicial (De) não pode ser maior que a data final (Até).')
        return
    }
    mostrarErroFiltroDashboard('')

    let query = ''
    if (dataInicio || dataFim) {
        const ini = dataInicio || dataFim
        const fim = dataFim || dataInicio
        query = `period=custom&start_date=${encodeURIComponent(ini)}&end_date=${encodeURIComponent(fim)}`
    } else if (periodoSelecionado === 'custom') {
        mostrarErroFiltroDashboard('Selecione ao menos uma data (De ou Até) para consultar o período personalizado.')
        return
    } else {
        query = `period=${encodeURIComponent(periodoSelecionado || 'today')}`
    }

    const churnDaysVal = FILTRO_DIAS_CHURN_DASHBOARD ? FILTRO_DIAS_CHURN_DASHBOARD.value.trim() : ''
    if (churnDaysVal) {
        query = `${query}&churn_days=${encodeURIComponent(churnDaysVal)}`
    }

    const res = await requisicaoApi(`/pedidos/dashboard?${query}`, {
        method: 'GET',
        comAuth: true,
    })
    if (!res.ok) {
        mostrarMensagemAdmin(res.erro || 'Não foi possível carregar o dashboard.', 'erro')
        return
    }
    renderizarDashboard(res.dados || {})
}

async function executarAcaoAdmin(caminho, opcoes, mensagemSucesso, aoConcluir) {
    mostrarMensagemAdmin('', null)
    const res = await requisicaoApi(caminho, {
        ...opcoes,
        comAuth: true,
    })

    if (!res.ok) {
        mostrarMensagemAdmin(res.erro || 'Não foi possível concluir esta operação.', 'erro')
        return null
    }

    let textoFinal = mensagemSucesso
    if (res.dados && typeof res.dados.whatsappWarning === 'string' && res.dados.whatsappWarning.trim()) {
        textoFinal = res.dados.whatsappWarning.trim()
    }
    mostrarMensagemAdmin(textoFinal, 'sucesso')

    if (typeof aoConcluir === 'function') {
        await aoConcluir(res.dados)
    }
    return res.dados
}

function extrairCombosLegadosDeObservacoes(notesBruto) {
    if (typeof notesBruto !== 'string' || !notesBruto.trim()) {
        return { combosLegados: [], observacoesLimpas: '' }
    }

    const texto = notesBruto.trim()
    const separador = texto.includes('; ') ? '; ' : ' | '
    const segmentos = texto.split(separador).map((s) => s.trim()).filter(Boolean)
    const combosLegados = []
    const observacoesRestantes = []

    for (const seg of segmentos) {
        const matchCombo = seg.match(/^(?:(\d+x)\s+)?Combo Personalizado\s*\((.+)\)$/i)
        if (matchCombo && /Peças\s*:/i.test(matchCombo[2])) {
            const prefixoQtd = matchCombo[1] ? `${matchCombo[1]} ` : ''
            const partesInternas = matchCombo[2].split('|').map((p) => p.trim()).filter(Boolean)
            const outrasPartes = []

            for (const parte of partesInternas) {
                if (/^Peças\s*:/i.test(parte)) {
                    combosLegados.push(`${prefixoQtd}Combo Personalizado (${parte})`)
                } else {
                    outrasPartes.push(parte)
                }
            }

            if (outrasPartes.length > 0) {
                observacoesRestantes.push(`${prefixoQtd}Combo Personalizado (${outrasPartes.join(' | ')})`)
            }
            continue
        }

        observacoesRestantes.push(seg)
    }

    return {
        combosLegados,
        observacoesLimpas: observacoesRestantes.join(separador),
    }
}

function montarResumoItensEObservacoesAdmin(pedido) {
    const partesItens = []

    if (Array.isArray(pedido.order_items) && pedido.order_items.length > 0) {
        for (const item of pedido.order_items) {
            const nome = item.menuItem && item.menuItem.name ? item.menuItem.name : `Item #${item.menu_item_id}`
            partesItens.push(`${item.quantity || 1}x ${nome}${item.notes ? ` (${item.notes})` : ''}`)
        }
    } else if (pedido.order_items_id) {
        partesItens.push(`Item #${pedido.order_items_id}`)
    }

    const { combosLegados, observacoesLimpas } = extrairCombosLegadosDeObservacoes(pedido.notes)

    if (Array.isArray(pedido.unit_items) && pedido.unit_items.length > 0) {
        const listaPecas = pedido.unit_items
            .map((ui) => `${ui.quantity || 1}x ${ui.name || `Peça #${ui.unit_id}`}`)
            .join(', ')
        partesItens.push(`Combo Personalizado (${listaPecas})`)
    } else if (combosLegados.length > 0) {
        for (const comboTexto of combosLegados) {
            partesItens.push(comboTexto)
        }
    }

    return {
        textoItens: partesItens.length > 0 ? partesItens.join(', ') : 'Itens não informados',
        observacoesLimpas,
    }
}

function resolverTipoPedidoAdmin(pedido) {
    const raw = pedido && typeof pedido.order_type === 'string' ? pedido.order_type.trim().toLowerCase() : ''
    if (raw === 'delivery' || raw === 'pickup' || raw === 'dine_in') {
        return raw
    }
    if (pedido && (pedido.address_id || pedido.deliveryAddressRecord || pedido.delivery_address || pedido.courier_name)) {
        return 'delivery'
    }
    return 'pickup'
}

function limparSugestoesCardapio() {
    if (!LISTA_SUGESTOES_CARDAPIO) return
    LISTA_SUGESTOES_CARDAPIO.replaceChildren()
    LISTA_SUGESTOES_CARDAPIO.hidden = true
}

function ehBuscaNumericaOuHash(texto) {
    return /^#?\s*\d+$/.test(String(texto || '').trim())
}

function termoBuscaCardapioValido(texto) {
    const limpo = String(texto || '').trim()
    if (!limpo) return false
    if (ehBuscaNumericaOuHash(limpo)) return true
    return limpo.length >= 3
}

function selecionarItemCardapioNoModal(item) {
    if (!item) return
    if (INPUT_PEDIDO_MENU_ID) {
        INPUT_PEDIDO_MENU_ID.value = String(item.id)
    }
    if (ITEM_PEDIDO_SELECIONADO) {
        ITEM_PEDIDO_SELECIONADO.textContent = `Selecionado: #${item.id} — ${item.name} (${formatarMoeda(item.price)})`
    }
    limparSugestoesCardapio()
}

function renderizarSugestoesCardapio(itens) {
    if (!LISTA_SUGESTOES_CARDAPIO) return
    LISTA_SUGESTOES_CARDAPIO.replaceChildren()

    if (!Array.isArray(itens) || itens.length === 0) {
        LISTA_SUGESTOES_CARDAPIO.appendChild(
            criarTexto('p', 'Nenhum item do cardápio encontrado.', 'admin__sugestao__vazia')
        )
        LISTA_SUGESTOES_CARDAPIO.hidden = false
        return
    }

    for (const item of itens) {
        const btn = document.createElement('button')
        btn.type = 'button'
        btn.className = 'admin__sugestao__item'

        const estoqueNum = item.stock !== undefined && item.stock !== null ? Number(item.stock) : null
        let statusEstoque = ''
        if (estoqueNum !== null && Number.isFinite(estoqueNum)) {
            statusEstoque = estoqueNum <= 0 ? ' | Indisponível' : ` | Estoque: ${estoqueNum}`
        }

        btn.textContent = `#${item.id} — ${item.name || 'Item'} | ${item.category || 'Cardápio'} | ${formatarMoeda(item.price)}${statusEstoque}`
        btn.addEventListener('click', () => {
            selecionarItemCardapioNoModal(item)
        })
        LISTA_SUGESTOES_CARDAPIO.appendChild(btn)
    }

    LISTA_SUGESTOES_CARDAPIO.hidden = false
}

async function buscarItensCardapioParaModal() {
    const termo = lerTexto(INPUT_BUSCA_ITEM_PEDIDO)
    if (!termoBuscaCardapioValido(termo)) {
        limparSugestoesCardapio()
        return
    }

    const seqAtual = ++sequenciaBuscaCardapioPedido
    const res = await requisicaoApi(`/menu?search=${encodeURIComponent(termo)}`, { method: 'GET' })
    if (seqAtual !== sequenciaBuscaCardapioPedido) {
        return
    }
    if (lerTexto(INPUT_BUSCA_ITEM_PEDIDO) !== termo) {
        return
    }
    if (!res.ok) {
        limparSugestoesCardapio()
        return
    }

    renderizarSugestoesCardapio(extrairLista(res.dados))
}

function atualizarPreviewTotalComTaxa() {
    if (!lerTexto(INPUT_PEDIDO_ID) || totalPedidoEditadoManualmente || totalOriginalEdicaoPedido === null) {
        return
    }
    const taxaTexto = lerTexto(INPUT_PEDIDO_DELIVERY_FEE).replace(/R\$/gi, '').replace(/\s+/g, '').replace(',', '.')
    const novaTaxa = taxaTexto === '' ? 0 : Number(taxaTexto)
    if (!Number.isFinite(novaTaxa) || novaTaxa < 0) return
    const totalPreview = Math.max(0.01, totalOriginalEdicaoPedido - taxaOriginalEdicaoPedido + novaTaxa)
    if (INPUT_PEDIDO_TOTAL) {
        INPUT_PEDIDO_TOTAL.value = totalPreview.toFixed(2)
    }
}

function renderizarItensModalPedido() {
    if (!LISTA_ITENS_MODAL_PEDIDO) return
    LISTA_ITENS_MODAL_PEDIDO.replaceChildren()

    if (itensModalPedido.length === 0) {
        LISTA_ITENS_MODAL_PEDIDO.appendChild(
            criarTexto('p', 'Nenhum item adicionado à lista multi-item. Você ainda pode preencher ID e quantidade acima.', 'admin__vazio')
        )
        return
    }

    itensModalPedido.forEach((item, idx) => {
        const row = document.createElement('div')
        row.className = 'admin__modal__item__row'

        const pratoCache = menuItemsEmCache.find((m) => Number(m.id) === Number(item.menu_item_id))
        const nome = (pratoCache && pratoCache.name) || item.name || `Item #${item.menu_item_id}`
        const texto = `${item.quantity}x ${nome}${item.notes ? ` — Obs: ${item.notes}` : ''}`
        row.appendChild(criarTexto('span', texto, 'admin__card__texto'))

        const btnRemover = document.createElement('button')
        btnRemover.type = 'button'
        btnRemover.className = 'admin__btn admin__btn--perigo'
        btnRemover.textContent = 'Remover'
        btnRemover.addEventListener('click', () => {
            itensModalPedido.splice(idx, 1)
            itensModalPedidoModificados = true
            renderizarItensModalPedido()
        })
        row.appendChild(btnRemover)
        LISTA_ITENS_MODAL_PEDIDO.appendChild(row)
    })
}

function preencherFormularioPedido(pedido) {
    if (INPUT_PEDIDO_ID) INPUT_PEDIDO_ID.value = String(pedido.id || '')
    if (INPUT_PEDIDO_CUSTOMER_ID) INPUT_PEDIDO_CUSTOMER_ID.value = String(pedido.customer_id || '')
    if (INPUT_PEDIDO_MENU_ID) INPUT_PEDIDO_MENU_ID.value = String(pedido.order_items_id || '')
    if (INPUT_PEDIDO_QUANTITY) INPUT_PEDIDO_QUANTITY.value = ''
    if (INPUT_PEDIDO_ITEM_NOTE) INPUT_PEDIDO_ITEM_NOTE.value = ''
    itensModalPedido = Array.isArray(pedido.order_items)
        ? pedido.order_items.map((oi) => ({
            menu_item_id: Number(oi.menu_item_id),
            quantity: Number(oi.quantity) || 1,
            notes: oi.notes ? String(oi.notes) : '',
            name: oi.menuItem && oi.menuItem.name ? String(oi.menuItem.name) : '',
            customizations: Array.isArray(oi.customizations)
                ? oi.customizations
                    .filter((c) => c && c.customization_type)
                    .map((c) => ({
                        ...(c.group_id ? { group_id: Number(c.group_id) } : {}),
                        customization_type: String(c.customization_type),
                        ...(c.selected_option_id ? { option_id: Number(c.selected_option_id) } : {}),
                        ...(c.selected_option_name ? { option_name: String(c.selected_option_name) } : {}),
                        ...(c.customization_type === 'yakisoba_flavor' && c.selected_option_name
                            ? { value: String(c.selected_option_name) }
                            : {}),
                        ...(c.quantity ? { quantity: Number(c.quantity) } : {}),
                    }))
                : [],
        }))
        : []
    itensModalPedidoModificados = false
    renderizarItensModalPedido()
    if (SELECT_PEDIDO_PAYMENT && pedido.payment_method) SELECT_PEDIDO_PAYMENT.value = pedido.payment_method
    if (SELECT_PEDIDO_STATUS && pedido.status) SELECT_PEDIDO_STATUS.value = pedido.status
    if (SELECT_PEDIDO_ORDER_TYPE) SELECT_PEDIDO_ORDER_TYPE.value = resolverTipoPedidoAdmin(pedido)
    if (INPUT_PEDIDO_TABLE_NUMBER) INPUT_PEDIDO_TABLE_NUMBER.value = pedido.table_number || ''
    if (INPUT_PEDIDO_DELIVERY_FEE) {
        INPUT_PEDIDO_DELIVERY_FEE.value = pedido.delivery_fee != null ? String(pedido.delivery_fee) : '0'
    }
    if (INPUT_PEDIDO_TOTAL) INPUT_PEDIDO_TOTAL.value = pedido.total_amount != null ? String(pedido.total_amount) : ''
    totalPedidoEditadoManualmente = false
    totalOriginalEdicaoPedido = pedido.total_amount != null && Number.isFinite(Number(pedido.total_amount))
        ? Number(pedido.total_amount)
        : null
    taxaOriginalEdicaoPedido = pedido.delivery_fee != null && Number.isFinite(Number(pedido.delivery_fee))
        ? Number(pedido.delivery_fee)
        : 0
    if (INPUT_PEDIDO_COURIER) INPUT_PEDIDO_COURIER.value = pedido.courier_name || ''
    preencherSelectMotoboyAdmin(
        SELECT_MOTOBOY_MODAL_PEDIDO_ADMIN,
        pedido.courier_id ? String(pedido.courier_id) : ''
    )
    if (INPUT_PEDIDO_ESTIMATED) {
        INPUT_PEDIDO_ESTIMATED.value = pedido.estimated_delivery_at
            ? formatarParaInputDatetimeLocal(pedido.estimated_delivery_at)
            : ''
    }
    if (INPUT_PEDIDO_NOTES) INPUT_PEDIDO_NOTES.value = pedido.notes || ''
    if (INPUT_BUSCA_ITEM_PEDIDO) INPUT_BUSCA_ITEM_PEDIDO.value = ''
    limparSugestoesCardapio()

    if (ITEM_PEDIDO_SELECIONADO) {
        let nomePratoAtual = ''
        let precoPratoAtual = null
        if (Array.isArray(pedido.order_items) && pedido.order_items.length > 0 && pedido.order_items[0].menuItem) {
            nomePratoAtual = pedido.order_items[0].menuItem.name || ''
            precoPratoAtual = pedido.order_items[0].menuItem.price
        } else if (pedido.order_items_id) {
            const pratoCache = menuItemsEmCache.find((m) => Number(m.id) === Number(pedido.order_items_id))
            if (pratoCache) {
                nomePratoAtual = pratoCache.name || ''
                precoPratoAtual = pratoCache.price
            }
        }
        if (nomePratoAtual && pedido.order_items_id) {
            ITEM_PEDIDO_SELECIONADO.textContent = `Selecionado: #${pedido.order_items_id} — ${nomePratoAtual} (${formatarMoeda(precoPratoAtual)})`
        } else {
            ITEM_PEDIDO_SELECIONADO.textContent = ''
        }
    }

    if (TITULO_MODAL_PEDIDO) {
        TITULO_MODAL_PEDIDO.textContent = `Alterar pedido #${pedido.id}`
    }
    abrirModalAdmin(MODAL_PEDIDO, MENSAGEM_MODAL_PEDIDO)
}

function formatarHoraBrtPedido(valor) {
    if (!valor) return ''
    const data = new Date(valor)
    if (Number.isNaN(data.getTime())) return ''
    return new Intl.DateTimeFormat('pt-BR', {
        timeZone: 'America/Sao_Paulo',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
    }).format(data)
}

function formatarDataHoraBrtPedido(valor) {
    if (!valor) return ''
    const data = new Date(valor)
    if (Number.isNaN(data.getTime())) return ''
    const dataTexto = new Intl.DateTimeFormat('pt-BR', {
        timeZone: 'America/Sao_Paulo',
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
    }).format(data)
    const horaTexto = formatarHoraBrtPedido(data)
    return `${dataTexto} às ${horaTexto}`
}

function formatarParaInputDatetimeLocal(valor) {
    const data = new Date(valor)
    if (Number.isNaN(data.getTime())) return ''
    const partes = new Intl.DateTimeFormat('sv-SE', {
        timeZone: 'America/Sao_Paulo',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
    }).format(data)
    return partes.replace(' ', 'T')
}

function limparFormularioPedido(ehNovoPedido) {
    if (FORM_PEDIDO && typeof FORM_PEDIDO.reset === 'function') FORM_PEDIDO.reset()
    if (INPUT_PEDIDO_ID) INPUT_PEDIDO_ID.value = ''
    if (INPUT_PEDIDO_ITEM_NOTE) INPUT_PEDIDO_ITEM_NOTE.value = ''
    itensModalPedido = []
    itensModalPedidoModificados = false
    renderizarItensModalPedido()
    if (INPUT_PEDIDO_TABLE_NUMBER) INPUT_PEDIDO_TABLE_NUMBER.value = ''
    if (INPUT_PEDIDO_DELIVERY_FEE) INPUT_PEDIDO_DELIVERY_FEE.value = ''
    if (INPUT_PEDIDO_COURIER) INPUT_PEDIDO_COURIER.value = ''
    preencherSelectMotoboyAdmin(
        SELECT_MOTOBOY_MODAL_PEDIDO_ADMIN,
        ehNovoPedido ? obterIdMotoboyPadraoAdmin() : ''
    )
    if (INPUT_PEDIDO_ESTIMATED) INPUT_PEDIDO_ESTIMATED.value = ''
    if (INPUT_BUSCA_ITEM_PEDIDO) INPUT_BUSCA_ITEM_PEDIDO.value = ''
    if (ITEM_PEDIDO_SELECIONADO) ITEM_PEDIDO_SELECIONADO.textContent = ''
    totalPedidoEditadoManualmente = false
    totalOriginalEdicaoPedido = null
    taxaOriginalEdicaoPedido = 0
    limparSugestoesCardapio()
    mostrarMensagemElemento(MENSAGEM_MODAL_PEDIDO, '', null)
    if (TITULO_MODAL_PEDIDO) {
        TITULO_MODAL_PEDIDO.textContent = ehNovoPedido ? 'Criar pedido' : 'Criar ou alterar pedido'
    }
}

function atualizarVisibilidadeHorasPersonalizadas() {
    const mostrar = Boolean(FILTRO_HORAS_PEDIDOS && FILTRO_HORAS_PEDIDOS.value === 'custom')
    if (LABEL_HORAS_PERSONALIZADAS) {
        LABEL_HORAS_PERSONALIZADAS.hidden = !mostrar
    }
    if (INPUT_HORAS_PERSONALIZADAS) {
        INPUT_HORAS_PERSONALIZADAS.hidden = !mostrar
        if (!mostrar) {
            INPUT_HORAS_PERSONALIZADAS.value = ''
        }
    }
}

function montarQueryPedidos() {
    const params = new URLSearchParams()
    const busca = lerTexto(INPUT_BUSCA_PEDIDOS)
    const horasModo = lerTexto(FILTRO_HORAS_PEDIDOS)
    const horasPersonalizadas = lerTexto(INPUT_HORAS_PERSONALIZADAS)
    const dataEspecifica = lerTexto(FILTRO_DATA_PEDIDOS)
    const incluirHistorico = Boolean(CHECK_HISTORICO_PEDIDOS && CHECK_HISTORICO_PEDIDOS.checked)

    if (busca) {
        params.set('search', busca)
    }

    if (dataEspecifica) {
        params.set('date', dataEspecifica)
    } else if (horasModo === 'custom') {
        if (horasPersonalizadas) {
            params.set('hours', horasPersonalizadas.replace(',', '.'))
        }
    } else if (horasModo) {
        params.set('hours', horasModo)
    } else if (incluirHistorico) {
        params.set('include_history', 'true')
    }

    return params.toString()
}

function descreverRecortePedidos() {
    const busca = lerTexto(INPUT_BUSCA_PEDIDOS)
    const horasModo = lerTexto(FILTRO_HORAS_PEDIDOS)
    const horasPersonalizadas = lerTexto(INPUT_HORAS_PERSONALIZADAS)
    const dataEspecifica = lerTexto(FILTRO_DATA_PEDIDOS)
    const incluirHistorico = Boolean(CHECK_HISTORICO_PEDIDOS && CHECK_HISTORICO_PEDIDOS.checked)

    let descricao = 'Hoje (Horário de Brasília)'
    if (dataEspecifica) {
        const partes = dataEspecifica.split('-')
        const dataFormatada = partes.length === 3 ? `${partes[2]}/${partes[1]}/${partes[0]}` : dataEspecifica
        descricao = `Data: ${dataFormatada}`
    } else if (horasModo === 'custom' && horasPersonalizadas) {
        descricao = `Últimas ${horasPersonalizadas} hora(s)`
    } else if (horasModo === '1') {
        descricao = 'Última 1 hora'
    } else if (horasModo) {
        descricao = `Últimas ${horasModo} horas`
    } else if (incluirHistorico) {
        descricao = 'Histórico completo'
    } else if (busca && ehBuscaNumericaOuHash(busca)) {
        descricao = `Busca por comanda (${busca})`
    }

    if (busca && !ehBuscaNumericaOuHash(busca)) {
        descricao += ` | Busca: "${busca}"`
    }
    return descricao
}

function renderizarPedidos() {
    if (!LISTA_PEDIDOS) return
    LISTA_PEDIDOS.replaceChildren()

    const statusFiltro = FILTRO_STATUS_PEDIDO ? FILTRO_STATUS_PEDIDO.value : ''
    const tipoFiltro = FILTRO_TIPO_PEDIDO ? FILTRO_TIPO_PEDIDO.value : ''
    const filtrados = pedidosEmCache.filter((p) => {
        if (statusFiltro && p.status !== statusFiltro) return false
        if (tipoFiltro && resolverTipoPedidoAdmin(p) !== tipoFiltro) return false
        return true
    })

    if (RESUMO_PEDIDOS) {
        RESUMO_PEDIDOS.textContent = `Exibindo ${filtrados.length} pedido(s) — ${descreverRecortePedidos()}`
    }

    if (filtrados.length === 0) {
        const busca = lerTexto(INPUT_BUSCA_PEDIDOS)
        const horasModo = lerTexto(FILTRO_HORAS_PEDIDOS)
        const dataEspecifica = lerTexto(FILTRO_DATA_PEDIDOS)
        const incluirHistorico = Boolean(CHECK_HISTORICO_PEDIDOS && CHECK_HISTORICO_PEDIDOS.checked)
        const recortePadraoHoje = !incluirHistorico && !dataEspecifica && (!horasModo || (horasModo === 'custom' && !lerTexto(INPUT_HORAS_PERSONALIZADAS)))

        let msgVazia = 'Nenhum pedido encontrado.'
        if (busca && !ehBuscaNumericaOuHash(busca) && busca.length < 3) {
            msgVazia = 'Digite pelo menos 3 letras para buscar por nome do cliente ou informe o nº da comanda (ex.: #42).'
        } else if (busca && !ehBuscaNumericaOuHash(busca) && recortePadraoHoje) {
            msgVazia = "Nenhum pedido encontrado para os filtros atuais. Marque 'Mostrar pedidos históricos' para consultar dias anteriores."
        }
        LISTA_PEDIDOS.appendChild(criarTexto('p', msgVazia, 'admin__vazio'))
        return
    }

    for (const pedido of filtrados) {
        const tipoPedido = resolverTipoPedidoAdmin(pedido)
        const ehEntrega = tipoPedido === 'delivery'
        const ehConsumoLocal = tipoPedido === 'dine_in'

        const card = document.createElement('article')
        card.className = 'admin__card'

        const topo = document.createElement('div')
        topo.className = 'admin__card__topo'
        topo.appendChild(criarTexto('h4', `Pedido #${pedido.id}`, 'admin__card__titulo'))
        if (ehEntrega) {
            topo.appendChild(criarTexto('span', 'Entrega', 'admin__badge admin__badge--saiu'))
        } else if (ehConsumoLocal) {
            const rotuloLocal = pedido.table_number ? `Consumo local (Mesa ${pedido.table_number})` : 'Consumo local'
            topo.appendChild(criarTexto('span', rotuloLocal, 'admin__badge admin__badge--confirmado'))
        } else {
            topo.appendChild(criarTexto('span', 'Retirada', 'admin__badge'))
        }
        if (pedido.is_preorder) {
            topo.appendChild(criarTexto('span', 'Encomenda', 'admin__badge admin__badge--encomenda'))
        }
        if (pedido.kitchen_printed_at) {
            topo.appendChild(criarTexto('span', 'Cozinha OK', 'admin__badge admin__badge--confirmado'))
        }
        if (pedido.delivery_printed_at) {
            const rotuloPrint2 = ehEntrega ? 'Motoboy OK' : (ehConsumoLocal ? 'Mesa OK' : 'Balcão OK')
            topo.appendChild(criarTexto('span', rotuloPrint2, 'admin__badge admin__badge--saiu'))
        }
        let rotuloOrigem = 'Site'
        if (pedido.origin === 'pdv') {
            rotuloOrigem = 'PDV'
        } else if (pedido.origin === 'whatsapp') {
            rotuloOrigem = 'WhatsApp'
        }
        topo.appendChild(criarTexto('span', rotuloOrigem, 'admin__badge admin__badge--origem'))

        let rotuloWa = 'WhatsApp Pendente'
        let classeWa = 'admin__badge admin__badge--pendente'
        if (pedido.whatsapp_status === 'sent') {
            rotuloWa = 'WhatsApp Enviado'
            classeWa = 'admin__badge admin__badge--confirmado'
        } else if (pedido.whatsapp_status === 'failed') {
            rotuloWa = 'WhatsApp Falhou'
            classeWa = 'admin__badge admin__badge--cancelado'
        }
        topo.appendChild(criarTexto('span', rotuloWa, classeWa))
        topo.appendChild(criarTexto('span', String(pedido.status || 'Pendente'), classeBadgeStatus(pedido.status)))
        card.appendChild(topo)

        const cliente = pedido.Customer || {}
        const nomeCliente = cliente.name ? String(cliente.name) : `Cliente #${pedido.customer_id}`
        const foneCliente = cliente.phone ? mascaraTelefone(cliente.phone) : 'Não informado'

        card.appendChild(criarTexto('p', `Cliente: ${nomeCliente} — Tel: ${foneCliente}`, 'admin__card__texto'))
        const feitoEmTexto = formatarDataHoraBrtPedido(pedido.order_date || pedido.createdAt)
        if (feitoEmTexto) {
            card.appendChild(criarTexto('p', `Feito em: ${feitoEmTexto}`, 'admin__card__texto'))
        }
        if (ehEntrega) {
            const endPedido = pedido.delivery_address || cliente.address || 'Endereço não informado'
            const taxaTexto = pedido.delivery_fee_to_be_arranged
                ? ' | Taxa: A combinar'
                : (Number(pedido.delivery_fee || 0) > 0 ? ` | Taxa: ${formatarMoeda(pedido.delivery_fee)}` : '')
            card.appendChild(criarTexto('p', `Endereço: ${endPedido}${taxaTexto}`, 'admin__card__texto'))
        } else if (ehConsumoLocal) {
            const textoMesa = pedido.table_number ? `Consumo local — Mesa ${pedido.table_number}` : 'Consumo local'
            card.appendChild(criarTexto('p', `Modalidade: ${textoMesa}`, 'admin__card__texto'))
        } else {
            card.appendChild(criarTexto('p', 'Modalidade: Retirada no balcão', 'admin__card__texto'))
        }
        const resumoItensObs = montarResumoItensEObservacoesAdmin(pedido)
        card.appendChild(criarTexto('p', `Itens: ${resumoItensObs.textoItens}`, 'admin__card__texto'))
        let textoPagamento = `Pagamento: ${pedido.payment_method || 'Pix'} | Total: ${formatarMoeda(pedido.total_amount)}`
        if (pedido.change_for) {
            textoPagamento += ` | Troco para: ${formatarMoeda(pedido.change_for)}`
        }
        card.appendChild(criarTexto('p', textoPagamento, 'admin__card__texto'))
        if (ehEntrega && pedido.estimated_delivery_at) {
            const horaEta = formatarHoraBrtPedido(pedido.estimated_delivery_at)
            if (horaEta) {
                card.appendChild(criarTexto('p', `Entregar até: ${horaEta}`, 'admin__card__texto'))
            }
        }
        if (ehEntrega && pedido.courier_name) {
            card.appendChild(criarTexto('p', `Motoboy: ${pedido.courier_name}`, 'admin__card__texto'))
        }
        if (pedido.is_preorder && pedido.preorder_note) {
            card.appendChild(criarTexto('p', `Encomenda para: ${pedido.preorder_note}`, 'admin__card__texto'))
        }
        if (resumoItensObs.observacoesLimpas) {
            card.appendChild(criarTexto('p', `Observações: ${resumoItensObs.observacoesLimpas}`, 'admin__card__texto'))
        }
        if (pedido.last_print_error) {
            card.appendChild(criarTexto('p', `Último erro de impressão: ${pedido.last_print_error}`, 'admin__card__erro'))
        }
        if (pedido.whatsapp_error) {
            card.appendChild(criarTexto('p', `Erro WhatsApp: ${pedido.whatsapp_error}`, 'admin__card__erro'))
        }

        let inputMotoboyRapido = null
        let selectMotoboyRapido = null
        if (ehEntrega && pedido.status !== 'Cancelado') {
            const blocoMotoboy = document.createElement('div')
            blocoMotoboy.className = 'admin__pedido__motoboy'
            const motoboysAtivos = motoboysEmCache.filter((m) => m.is_active !== false)
            if (motoboysAtivos.length > 0) {
                selectMotoboyRapido = document.createElement('select')
                selectMotoboyRapido.className = 'admin__motoboy__select'
                selectMotoboyRapido.setAttribute('aria-label', `Selecionar motoboy do pedido #${pedido.id}`)
                preencherSelectMotoboyAdmin(
                    selectMotoboyRapido,
                    pedido.courier_id ? String(pedido.courier_id) : obterIdMotoboyPadraoAdmin()
                )
                blocoMotoboy.appendChild(selectMotoboyRapido)
            } else {
                inputMotoboyRapido = document.createElement('input')
                inputMotoboyRapido.type = 'text'
                inputMotoboyRapido.maxLength = 100
                inputMotoboyRapido.placeholder = 'Nome do motoboy (opcional)'
                inputMotoboyRapido.value = pedido.courier_name ? String(pedido.courier_name) : ''
                inputMotoboyRapido.setAttribute('aria-label', `Motoboy do pedido #${pedido.id}`)
                blocoMotoboy.appendChild(inputMotoboyRapido)
            }
            card.appendChild(blocoMotoboy)
        }

        const acoes = document.createElement('div')
        acoes.className = 'admin__card__acoes'

        const recarregarPedidosEDashboard = () => Promise.all([carregarPedidos(), carregarDashboard(), carregarStatusImpressora()])

        if (pedido.status !== 'Cancelado') {
            acoes.appendChild(
                criarBotaoAcao('Imprimir Cozinha', '', () => {
                    executarAcaoAdmin(
                        `/pedidos/${pedido.id}/imprimir`,
                        { method: 'POST', body: { ticketType: 'kitchen' } },
                        `Comanda da cozinha do pedido #${pedido.id} enviada para impressão.`,
                        recarregarPedidosEDashboard
                    )
                })
            )
            const rotuloBtn2aVia = ehEntrega
                ? 'Imprimir Motoboy'
                : (ehConsumoLocal ? 'Imprimir Mesa' : 'Imprimir Balcão')
            const msgBtn2aVia = ehEntrega
                ? `Comanda do motoboy do pedido #${pedido.id} enviada para impressão.`
                : `Comanda do pedido #${pedido.id} enviada para impressão.`
            acoes.appendChild(
                criarBotaoAcao(rotuloBtn2aVia, '', () => {
                    const corpoImpressao = { ticketType: 'delivery' }
                    if (selectMotoboyRapido && selectMotoboyRapido.value) {
                        corpoImpressao.courier_id = Number(selectMotoboyRapido.value)
                    } else if (inputMotoboyRapido && inputMotoboyRapido.value.trim()) {
                        corpoImpressao.courier_name = inputMotoboyRapido.value.trim()
                    }
                    executarAcaoAdmin(
                        `/pedidos/${pedido.id}/imprimir`,
                        { method: 'POST', body: corpoImpressao },
                        msgBtn2aVia,
                        async () => {
                            await recarregarPedidosEDashboard()
                            await carregarMotoboys()
                        }
                    )
                })
            )
        }

        if (pedido.status === 'Pendente') {
            let rotuloConfirmar = 'Confirmar pedido'
            if (pedido.is_preorder) {
                rotuloConfirmar = 'Confirmar encomenda'
            } else if (pedido.payment_method === 'Pix') {
                rotuloConfirmar = 'Confirmar Pix'
            }
            acoes.appendChild(
                criarBotaoAcao(rotuloConfirmar, 'admin__btn--destaque', () => {
                    executarAcaoAdmin(
                        `/pedidos/${pedido.id}`,
                        { method: 'PUT', body: { status: 'Confirmado' } },
                        `Pedido #${pedido.id} confirmado e notificação enviada ao WhatsApp.`,
                        recarregarPedidosEDashboard
                    )
                })
            )
        }

        if (pedido.status !== 'Saiu para entrega' && pedido.status !== 'Entregue' && pedido.status !== 'Cancelado') {
            const rotuloDespacho = ehEntrega ? 'Despachar (WhatsApp)' : 'Avisar Pronto (WhatsApp)'
            acoes.appendChild(
                criarBotaoAcao(rotuloDespacho, 'admin__btn--destaque', () => {
                    executarAcaoAdmin(
                        `/pedidos/${pedido.id}/despachar`,
                        { method: 'PATCH', body: {} },
                        `Pedido #${pedido.id} despachado e cliente avisado no WhatsApp!`,
                        recarregarPedidosEDashboard
                    )
                })
            )
        }

        if (pedido.status !== 'Cancelado') {
            const btnReenviarWa = document.createElement('button')
            btnReenviarWa.type = 'button'
            btnReenviarWa.className = 'admin__btn'
            btnReenviarWa.textContent = 'Reenviar WhatsApp'
            btnReenviarWa.addEventListener('click', async (evento) => {
                if (evento && typeof evento.stopPropagation === 'function') {
                    evento.stopPropagation()
                }
                if (reenviandoWhatsAppIds.has(pedido.id) || btnReenviarWa.disabled) return
                reenviandoWhatsAppIds.add(pedido.id)
                btnReenviarWa.disabled = true
                mostrarMensagemAdmin('', null)

                const tipoNotif = pedido.status === 'Saiu para entrega' || pedido.status === 'Entregue'
                    ? 'dispatch'
                    : 'confirmation'

                try {
                    const res = await requisicaoApi(`/admin/orders/${pedido.id}/resend-whatsapp`, {
                        method: 'POST',
                        comAuth: true,
                        body: { type: tipoNotif },
                    })
                    if (!res.ok) {
                        mostrarMensagemAdmin(
                            res.erro || 'Não foi possível reenviar a notificação no WhatsApp.',
                            'erro'
                        )
                    } else {
                        mostrarMensagemAdmin(
                            `WhatsApp do pedido #${pedido.id} reenviado com sucesso.`,
                            'sucesso'
                        )
                    }
                    await carregarPedidos()
                } finally {
                    reenviandoWhatsAppIds.delete(pedido.id)
                    btnReenviarWa.disabled = false
                }
            })
            acoes.appendChild(btnReenviarWa)
        }

        acoes.appendChild(criarBotaoAcao('Editar', '', () => preencherFormularioPedido(pedido)))

        if (pedido.status !== 'Cancelado') {
            acoes.appendChild(
                criarBotaoAcao('Cancelar', 'admin__btn--perigo', () => {
                    executarAcaoAdmin(
                        `/pedidos/${pedido.id}`,
                        { method: 'PUT', body: { status: 'Cancelado' } },
                        `Pedido #${pedido.id} cancelado.`,
                        () => Promise.all([carregarPedidos(), carregarMenuItems(), carregarDashboard()])
                    )
                })
            )
        }

        acoes.appendChild(
            criarBotaoAcao('Excluir', 'admin__btn--perigo', () => {
                executarAcaoAdmin(
                    `/pedidos/${pedido.id}`,
                    { method: 'DELETE' },
                    `Pedido #${pedido.id} removido.`,
                    recarregarPedidosEDashboard
                )
            })
        )

        card.appendChild(acoes)
        LISTA_PEDIDOS.appendChild(card)
    }
}

async function carregarPedidos() {
    const seqAtual = ++sequenciaBuscaPedidos
    const query = montarQueryPedidos()
    const caminho = query ? `/pedidos?${query}` : '/pedidos'
    const res = await requisicaoApi(caminho, { method: 'GET', comAuth: true })
    if (seqAtual !== sequenciaBuscaPedidos) {
        return
    }
    if (!res.ok) {
        const msgErro = res.erro || 'Não foi possível carregar os pedidos.'
        if (RESUMO_PEDIDOS) RESUMO_PEDIDOS.textContent = msgErro
        mostrarMensagemAdmin(msgErro, 'erro')
        return
    }
    pedidosEmCache = extrairLista(res.dados)
    renderizarPedidos()
    renderizarPedidosAtivosPdv()
    renderizarResumoCaixaPdv()
}

function renderizarGruposComplementoModal() {
    if (!LISTA_GRUPOS_COMPLEMENTO_MODAL) return
    LISTA_GRUPOS_COMPLEMENTO_MODAL.replaceChildren()

    const opcoesPeca = catalogOptionsEmCache.filter((o) => o.type === 'piece_complement')
    if (gruposEdicaoMenu.length === 0) {
        LISTA_GRUPOS_COMPLEMENTO_MODAL.appendChild(
            criarTexto('p', 'Nenhum grupo personalizável configurado para este prato.', 'admin__vazio')
        )
        return
    }

    gruposEdicaoMenu.forEach((grupo, idx) => {
        const linha = document.createElement('div')
        linha.className = 'admin__card admin__grupo-row'
        linha.dataset.groupIndex = String(idx)

        const grid = document.createElement('div')
        grid.className = 'admin__grid'

        const lblNome = document.createElement('label')
        lblNome.textContent = 'Rótulo do grupo'
        const inpLabel = document.createElement('input')
        inpLabel.type = 'text'
        inpLabel.className = 'grupo-edit-label'
        inpLabel.value = grupo.label || ''
        inpLabel.addEventListener('input', () => { grupo.label = inpLabel.value })
        lblNome.appendChild(inpLabel)

        const lblQtd = document.createElement('label')
        lblQtd.textContent = 'Nº peças'
        const inpQtd = document.createElement('input')
        inpQtd.type = 'text'
        inpQtd.className = 'grupo-edit-count'
        inpQtd.value = String(grupo.piece_count || 5)
        inpQtd.addEventListener('input', () => { grupo.piece_count = Number(inpQtd.value) || 1 })
        lblQtd.appendChild(inpQtd)

        const lblModo = document.createElement('label')
        lblModo.textContent = 'Regra de cobrança'
        const selModo = document.createElement('select')
        selModo.className = 'grupo-edit-mode'
        const optSwap = document.createElement('option')
        optSwap.value = 'swap_free'
        optSwap.textContent = 'Troca/retirada grátis (R$ 0)'
        const optBase = document.createElement('option')
        optBase.value = 'base_paid_topping'
        optBase.textContent = 'Base removível + cobertura paga (R$ 1/peça)'
        selModo.appendChild(optSwap)
        selModo.appendChild(optBase)
        selModo.value = grupo.group_mode || 'swap_free'
        selModo.addEventListener('change', () => { grupo.group_mode = selModo.value })
        lblModo.appendChild(selModo)

        const lblPadrao = document.createElement('label')
        lblPadrao.textContent = 'Complemento padrão'
        const selPadrao = document.createElement('select')
        selPadrao.className = 'grupo-edit-default'
        const optSem = document.createElement('option')
        optSem.value = ''
        optSem.textContent = 'Nenhum padrão'
        selPadrao.appendChild(optSem)
        for (const opt of opcoesPeca) {
            const oEl = document.createElement('option')
            oEl.value = String(opt.id)
            oEl.textContent = opt.is_active === false ? `${opt.name} (Pausado)` : opt.name
            selPadrao.appendChild(oEl)
        }
        selPadrao.value = grupo.default_option_id ? String(grupo.default_option_id) : ''
        selPadrao.addEventListener('change', () => {
            grupo.default_option_id = selPadrao.value ? Number(selPadrao.value) : null
        })
        lblPadrao.appendChild(selPadrao)

        grid.appendChild(lblNome)
        grid.appendChild(lblQtd)
        grid.appendChild(lblModo)
        grid.appendChild(lblPadrao)
        linha.appendChild(grid)

        const btnRem = criarBotaoAcao('Remover grupo', 'admin__btn--perigo', () => {
            gruposEdicaoMenu.splice(idx, 1)
            renderizarGruposComplementoModal()
        })
        linha.appendChild(btnRem)
        LISTA_GRUPOS_COMPLEMENTO_MODAL.appendChild(linha)
    })
}

function renderizarPecasComboModal() {
    if (!LISTA_PECAS_COMBO_MODAL) return
    LISTA_PECAS_COMBO_MODAL.replaceChildren()
    if (!Array.isArray(unidadesEmCache) || unidadesEmCache.length === 0) {
        LISTA_PECAS_COMBO_MODAL.appendChild(
            criarTexto('p', 'Nenhuma peça unitária cadastrada ainda.', 'admin__vazio')
        )
        return
    }
    for (const unit of unidadesEmCache) {
        const uid = Number(unit.id)
        const label = document.createElement('label')
        label.className = unit.is_active === false
            ? 'admin__pecas__item admin__pecas__item--pausada'
            : 'admin__pecas__item'
        const checkbox = document.createElement('input')
        checkbox.type = 'checkbox'
        checkbox.value = String(uid)
        checkbox.checked = pecasSelecionadasComboModal.has(uid)
        checkbox.addEventListener('change', () => {
            if (checkbox.checked) {
                pecasSelecionadasComboModal.add(uid)
            } else {
                pecasSelecionadasComboModal.delete(uid)
            }
        })
        label.appendChild(checkbox)
        const sufixoPausa = unit.is_active === false ? ' (pausada)' : ''
        label.appendChild(criarTexto('span', `${unit.name || `Peça #${uid}`}${sufixoPausa}`))
        LISTA_PECAS_COMBO_MODAL.appendChild(label)
    }
}

function abrirModalEditarMenuItem(item) {
    if (INPUT_EDIT_MENU_ID) INPUT_EDIT_MENU_ID.value = String(item.id || '')
    if (INPUT_EDIT_MENU_NAME) INPUT_EDIT_MENU_NAME.value = item.name || ''
    if (INPUT_EDIT_MENU_CATEGORY) INPUT_EDIT_MENU_CATEGORY.value = item.category || ''
    if (INPUT_EDIT_MENU_PRICE) INPUT_EDIT_MENU_PRICE.value = item.price != null ? String(item.price) : ''
    if (INPUT_EDIT_MENU_QUANTITY) INPUT_EDIT_MENU_QUANTITY.value = item.quantity != null ? String(item.quantity) : ''
    if (INPUT_EDIT_MENU_STOCK) INPUT_EDIT_MENU_STOCK.value = item.stock != null ? String(item.stock) : ''
    if (INPUT_EDIT_MENU_INGREDIENTS) INPUT_EDIT_MENU_INGREDIENTS.value = item.ingredients || ''
    if (INPUT_EDIT_MENU_DESCRIPTION) INPUT_EDIT_MENU_DESCRIPTION.value = item.description || ''
    if (CHECK_EDIT_MENU_IS_FEATURED) CHECK_EDIT_MENU_IS_FEATURED.checked = Boolean(item.is_featured)
    if (INPUT_EDIT_MENU_FEATURED_ORDER) {
        INPUT_EDIT_MENU_FEATURED_ORDER.value =
            item.featured_order !== null && item.featured_order !== undefined ? String(item.featured_order) : ''
    }
    gruposEdicaoMenu = Array.isArray(item.complement_groups)
        ? item.complement_groups.map((g) => ({
            label: g.label || '',
            piece_count: Number(g.piece_count || 1),
            group_mode: g.group_mode || 'swap_free',
            default_option_id: g.default_option_id ? Number(g.default_option_id) : null,
            allow_remove: g.allow_remove !== false,
            extra_unit_price: g.extra_unit_price != null ? Number(g.extra_unit_price) : null,
            sort_order: Number(g.sort_order || 0),
        }))
        : []
    renderizarGruposComplementoModal()
    pecasSelecionadasComboModal = new Set(
        Array.isArray(item.linked_unit_ids) ? item.linked_unit_ids.map((id) => Number(id)) : []
    )
    renderizarPecasComboModal()
    if (TITULO_MODAL_EDITAR_MENU_ITEM) {
        TITULO_MODAL_EDITAR_MENU_ITEM.textContent = `Editar prato #${item.id}`
    }
    abrirModalAdmin(MODAL_EDITAR_MENU_ITEM, MENSAGEM_MODAL_EDITAR_MENU_ITEM)
}

function eventoVeioDeAcaoCard(evento, card) {
    let atual = evento ? evento.target : null
    while (atual && atual !== card) {
        if (atual.tagName === 'BUTTON' || (atual.classList && atual.classList.contains('admin__card__acoes'))) {
            return true
        }
        atual = atual.parentNode
    }
    return false
}

function renderizarMenuItems(itens) {
    if (!LISTA_MENU_ITEMS) return
    LISTA_MENU_ITEMS.replaceChildren()

    if (itens.length === 0) {
        LISTA_MENU_ITEMS.appendChild(criarTexto('p', 'Nenhum item no cardápio.', 'admin__vazio'))
        return
    }

    for (const item of itens) {
        const card = document.createElement('article')
        card.className = 'admin__card admin__card--clicavel'
        card.addEventListener('click', (evento) => {
            if (eventoVeioDeAcaoCard(evento, card)) return
            abrirModalEditarMenuItem(item)
        })

        const estoqueAtual = item.stock !== undefined && item.stock !== null ? Number(item.stock) : null
        const semEstoque = estoqueAtual !== null && Number.isFinite(estoqueAtual) && estoqueAtual <= 0

        const topo = document.createElement('div')
        topo.className = 'admin__card__topo'
        topo.appendChild(criarTexto('h4', `#${item.id} — ${item.name}`, 'admin__card__titulo'))
        if (item.is_paused_by_unit) {
            topo.appendChild(criarTexto('span', 'Pausado por peça', 'admin__badge admin__badge--cancelado'))
        } else if (semEstoque) {
            topo.appendChild(criarTexto('span', 'Indisponível', 'admin__badge admin__badge--cancelado'))
        }
        card.appendChild(topo)

        card.appendChild(
            criarTexto(
                'p',
                `Categoria: ${item.category || '-'} | Preço: ${formatarMoeda(item.price)} | Estoque: ${item.stock ?? '-'}`,
                'admin__card__texto'
            )
        )
        if (item.is_paused_by_unit && Array.isArray(item.paused_unit_names) && item.paused_unit_names.length > 0) {
            card.appendChild(
                criarTexto(
                    'p',
                    `Peça(s) pausada(s): ${item.paused_unit_names.join(', ')}`,
                    'admin__card__erro'
                )
            )
        }
        if (item.ingredients) {
            card.appendChild(criarTexto('p', `Ingredientes: ${item.ingredients}`, 'admin__card__texto'))
        }

        const acoes = document.createElement('div')
        acoes.className = 'admin__card__acoes'
        acoes.appendChild(
            criarBotaoAcao('Editar', 'admin__btn--destaque', () => {
                abrirModalEditarMenuItem(item)
            })
        )
        if (semEstoque) {
            acoes.appendChild(
                criarBotaoAcao('Repor estoque (+10)', 'admin__btn--destaque', () => {
                    executarAcaoAdmin(
                        `/menu/${item.id}`,
                        { method: 'PUT', body: { stock: 10 } },
                        `Estoque do prato #${item.id} reposto (10 un.).`,
                        carregarMenuItems
                    )
                })
            )
        } else {
            acoes.appendChild(
                criarBotaoAcao('Indisponibilizar (zerar estoque)', '', () => {
                    executarAcaoAdmin(
                        `/menu/${item.id}`,
                        { method: 'PUT', body: { stock: 0 } },
                        `Prato #${item.id} marcado como indisponível (estoque 0).`,
                        carregarMenuItems
                    )
                })
            )
        }
        acoes.appendChild(
            criarBotaoAcao('Ver Imagens', '', () => {
                filtroImagemPorPrato = item.id
                if (INPUT_IMAGE_ITEM_ID) INPUT_IMAGE_ITEM_ID.value = String(item.id)
                if (SELECT_PRATO_IMAGEM_ADMIN) SELECT_PRATO_IMAGEM_ADMIN.value = String(item.id)
                if (GAVETA_FORM_MENU_IMAGE) GAVETA_FORM_MENU_IMAGE.open = true
                carregarMenuImages()
            })
        )
        acoes.appendChild(
            criarBotaoAcao('Excluir', 'admin__btn--perigo', () => {
                executarAcaoAdmin(
                    `/menu/${item.id}`,
                    { method: 'DELETE' },
                    `Prato #${item.id} excluído.`,
                    carregarMenuItems
                )
            })
        )
        card.appendChild(acoes)
        LISTA_MENU_ITEMS.appendChild(card)
    }
}

function atualizarSelectPratosImagemAdmin(itens) {
    if (!SELECT_PRATO_IMAGEM_ADMIN) return
    const valorAtual = SELECT_PRATO_IMAGEM_ADMIN.value || (INPUT_IMAGE_ITEM_ID ? INPUT_IMAGE_ITEM_ID.value : '')
    SELECT_PRATO_IMAGEM_ADMIN.replaceChildren()
    const optVazio = document.createElement('option')
    optVazio.value = ''
    optVazio.textContent = 'Escolha um prato...'
    SELECT_PRATO_IMAGEM_ADMIN.appendChild(optVazio)
    for (const item of Array.isArray(itens) ? itens : []) {
        const opt = document.createElement('option')
        opt.value = String(item.id)
        opt.textContent = `${item.name || 'Prato'} (#${item.id})`
        SELECT_PRATO_IMAGEM_ADMIN.appendChild(opt)
    }
    if (valorAtual) {
        SELECT_PRATO_IMAGEM_ADMIN.value = String(valorAtual)
    }
}

async function carregarMenuItems() {
    const res = await requisicaoApi('/menu', { method: 'GET' })
    if (!res.ok) {
        mostrarMensagemAdmin(res.erro || 'Não foi possível carregar o cardápio.', 'erro')
        return
    }
    menuItemsEmCache = extrairLista(res.dados)
    renderizarMenuItems(menuItemsEmCache)
    atualizarSelectPratosImagemAdmin(menuItemsEmCache)
    renderizarCategoriasPdv()
    renderizarCatalogoPdv()
}

function renderizarMenuImages(imagens) {
    if (!LISTA_MENU_IMAGES) return
    LISTA_MENU_IMAGES.replaceChildren()

    if (imagens.length === 0) {
        LISTA_MENU_IMAGES.appendChild(criarTexto('p', 'Nenhuma imagem cadastrada.', 'admin__vazio'))
        return
    }

    for (const img of imagens) {
        const card = document.createElement('article')
        card.className = 'admin__card'
        card.appendChild(
            criarTexto(
                'h4',
                `Imagem #${img.id} (Prato #${img.menu_item_id}) ${img.is_primary ? '— Principal' : ''}`,
                'admin__card__titulo'
            )
        )
        card.appendChild(criarTexto('p', `URL: ${img.url || ''}`, 'admin__card__texto'))

        const acoes = document.createElement('div')
        acoes.className = 'admin__card__acoes'
        acoes.appendChild(
            criarBotaoAcao('Editar', '', () => {
                if (INPUT_IMAGE_ID) INPUT_IMAGE_ID.value = String(img.id)
                if (INPUT_IMAGE_ITEM_ID) INPUT_IMAGE_ITEM_ID.value = String(img.menu_item_id || '')
                if (SELECT_PRATO_IMAGEM_ADMIN) SELECT_PRATO_IMAGEM_ADMIN.value = String(img.menu_item_id || '')
                if (INPUT_IMAGE_URL) INPUT_IMAGE_URL.value = img.url || ''
                if (CHECK_IMAGE_PRIMARY) CHECK_IMAGE_PRIMARY.checked = Boolean(img.is_primary)
                if (GAVETA_FORM_MENU_IMAGE) GAVETA_FORM_MENU_IMAGE.open = true
            })
        )
        if (!img.is_primary) {
            acoes.appendChild(
                criarBotaoAcao('Marcar Principal', 'admin__btn--destaque', () => {
                    executarAcaoAdmin(
                        `/menu-images/${img.id}`,
                        { method: 'PUT', body: { is_primary: true } },
                        `Imagem #${img.id} definida como principal.`,
                        carregarMenuImages
                    )
                })
            )
        }
        acoes.appendChild(
            criarBotaoAcao('Excluir', 'admin__btn--perigo', () => {
                executarAcaoAdmin(
                    `/menu-images/${img.id}`,
                    { method: 'DELETE' },
                    `Imagem #${img.id} excluída.`,
                    carregarMenuImages
                )
            })
        )
        card.appendChild(acoes)
        LISTA_MENU_IMAGES.appendChild(card)
    }
}

async function carregarMenuImages() {
    let rota = '/menu-images'
    if (ehIdPositivo(filtroImagemPorPrato)) {
        rota = `/menu/${filtroImagemPorPrato}/images`
    }
    const res = await requisicaoApi(rota, { method: 'GET' })
    if (!res.ok) {
        mostrarMensagemAdmin(res.erro || 'Não foi possível carregar as imagens.', 'erro')
        return
    }
    renderizarMenuImages(extrairLista(res.dados))
}

function abrirModalEditarUnidade(unit) {
    if (INPUT_EDIT_UNIDADE_ID) INPUT_EDIT_UNIDADE_ID.value = String(unit.id || '')
    if (INPUT_EDIT_UNIDADE_NAME) INPUT_EDIT_UNIDADE_NAME.value = unit.name || ''
    if (INPUT_EDIT_UNIDADE_CATEGORY) INPUT_EDIT_UNIDADE_CATEGORY.value = unit.category || ''
    if (INPUT_EDIT_UNIDADE_PRICE) INPUT_EDIT_UNIDADE_PRICE.value = unit.price != null ? String(unit.price) : ''
    if (INPUT_EDIT_UNIDADE_IMAGE_URL) INPUT_EDIT_UNIDADE_IMAGE_URL.value = unit.image_url || ''
    if (INPUT_EDIT_UNIDADE_IMAGE_FILE) INPUT_EDIT_UNIDADE_IMAGE_FILE.value = ''
    if (CHECK_EDIT_UNIDADE_REMOVER_FOTO) CHECK_EDIT_UNIDADE_REMOVER_FOTO.checked = false
    if (EDIT_UNIDADE_FOTO_PREVIEW_BOX) {
        EDIT_UNIDADE_FOTO_PREVIEW_BOX.replaceChildren()
        if (unit.image_url) {
            const urlSegura = resolverUrlImagemSegura(unit.image_url, '')
            if (urlSegura) {
                const imgPrev = document.createElement('img')
                imgPrev.className = 'admin__unit-thumb'
                imgPrev.setAttribute('src', urlSegura)
                imgPrev.setAttribute('alt', String(unit.name || 'Foto da peça'))
                EDIT_UNIDADE_FOTO_PREVIEW_BOX.appendChild(imgPrev)
                EDIT_UNIDADE_FOTO_PREVIEW_BOX.appendChild(
                    criarTexto('span', 'Foto atual cadastrada para esta peça', 'admin__card__texto')
                )
                EDIT_UNIDADE_FOTO_PREVIEW_BOX.hidden = false
            } else {
                EDIT_UNIDADE_FOTO_PREVIEW_BOX.hidden = true
            }
        } else {
            EDIT_UNIDADE_FOTO_PREVIEW_BOX.hidden = true
        }
    }
    if (TITULO_MODAL_EDITAR_UNIDADE) {
        TITULO_MODAL_EDITAR_UNIDADE.textContent = `Editar peça #${unit.id}`
    }
    abrirModalAdmin(MODAL_EDITAR_UNIDADE, MENSAGEM_MODAL_EDITAR_UNIDADE)
}

function renderizarUnidades(unidades) {
    if (!LISTA_UNIDADES) return
    LISTA_UNIDADES.replaceChildren()

    if (unidades.length === 0) {
        LISTA_UNIDADES.appendChild(criarTexto('p', 'Nenhuma peça unitária cadastrada.', 'admin__vazio'))
        return
    }

    for (const unit of unidades) {
        const card = document.createElement('article')
        card.className = 'admin__card admin__card--clicavel'
        card.dataset.unitId = String(unit.id)
        card.addEventListener('click', (evento) => {
            if (eventoVeioDeAcaoCard(evento, card)) return
            abrirModalEditarUnidade(unit)
        })

        const ativoDireto = unit.is_active !== false
        const topo = document.createElement('div')
        topo.className = 'admin__card__topo'
        const ident = document.createElement('div')
        ident.className = 'admin__card__ident'
        if (unit.image_url) {
            const urlThumb = resolverUrlImagemSegura(unit.image_url, '')
            if (urlThumb) {
                const imgUnit = document.createElement('img')
                imgUnit.className = 'admin__unit-thumb'
                imgUnit.setAttribute('src', urlThumb)
                imgUnit.setAttribute('alt', String(unit.name || 'Peça'))
                ident.appendChild(imgUnit)
            }
        }
        ident.appendChild(criarTexto('h4', `#${unit.id} — ${unit.name}`, 'admin__card__titulo'))
        topo.appendChild(ident)
        if (!ativoDireto) {
            topo.appendChild(criarTexto('span', 'Pausada', 'admin__badge admin__badge--cancelado'))
        } else if (unit.is_paused_by_option) {
            topo.appendChild(
                criarTexto(
                    'span',
                    `Pausada (complemento ${unit.linked_option_name || ''} pausado)`.trim(),
                    'admin__badge admin__badge--cancelado'
                )
            )
        } else {
            topo.appendChild(criarTexto('span', 'Ativa', 'admin__badge admin__badge--confirmado'))
        }
        card.appendChild(topo)
        card.appendChild(
            criarTexto(
                'p',
                `Categoria: ${unit.category || '-'} | Preço: ${formatarMoeda(unit.price)}`,
                'admin__card__texto'
            )
        )
        if (Array.isArray(unit.linked_combos) && unit.linked_combos.length > 0) {
            card.appendChild(
                criarTexto(
                    'p',
                    `Combos vinculados: ${unit.linked_combos.map((c) => c.name).join(', ')}`,
                    'admin__card__texto'
                )
            )
        }

        const acoes = document.createElement('div')
        acoes.className = 'admin__card__acoes'
        acoes.appendChild(
            criarBotaoAcao(ativoDireto ? 'Pausar' : 'Reativar', ativoDireto ? '' : 'admin__btn--destaque', async () => {
                const resToggle = await requisicaoApi(`/units/${unit.id}/toggle`, {
                    method: 'PATCH',
                    body: { is_active: !ativoDireto },
                    comAuth: true,
                })
                if (!resToggle.ok) {
                    mostrarMensagemAdmin(resToggle.erro || 'Não foi possível alterar o status da peça.', 'erro')
                    return
                }
                const afetados = resToggle.dados && Array.isArray(resToggle.dados.affected_combos)
                    ? resToggle.dados.affected_combos
                    : []
                let sufixoCombos = ''
                if (!ativoDireto && afetados.length > 0) {
                    sufixoCombos = ` Combos atualizados: ${afetados.map((c) => c.name).join(', ')}.`
                } else if (ativoDireto && afetados.length > 0) {
                    sufixoCombos = ` Combos pausados automaticamente: ${afetados.map((c) => c.name).join(', ')}.`
                }
                mostrarMensagemAdmin(
                    `Peça "${unit.name}" ${ativoDireto ? 'pausada' : 'reativada'}.${sufixoCombos}`,
                    'sucesso'
                )
                await Promise.all([carregarUnidades(), carregarMenuItems()])
            })
        )
        acoes.appendChild(
            criarBotaoAcao('Editar', 'admin__btn--destaque', () => {
                abrirModalEditarUnidade(unit)
            })
        )
        acoes.appendChild(
            criarBotaoAcao('Excluir', 'admin__btn--perigo', () => {
                executarAcaoAdmin(
                    `/units/${unit.id}`,
                    { method: 'DELETE' },
                    `Peça #${unit.id} removida.`,
                    async () => {
                        await Promise.all([carregarUnidades(), carregarMenuItems()])
                    }
                )
            })
        )
        card.appendChild(acoes)
        LISTA_UNIDADES.appendChild(card)
    }
}

async function carregarUnidades() {
    const res = await requisicaoApi('/units?include_paused=true', { method: 'GET' })
    if (!res.ok) {
        mostrarMensagemAdmin(res.erro || 'Não foi possível carregar as peças unitárias.', 'erro')
        return
    }
    unidadesEmCache = extrairLista(res.dados)
    renderizarUnidades(unidadesEmCache)
    renderizarCatalogoPdv()
}

function limparFormularioCatalogOption() {
    if (FORM_CATALOG_OPTION && typeof FORM_CATALOG_OPTION.reset === 'function') {
        FORM_CATALOG_OPTION.reset()
    }
    if (AVISO_CONFLITO_EXCLUSAO_OPTION) AVISO_CONFLITO_EXCLUSAO_OPTION.hidden = true
    conflitoExclusaoOptionId = null
}

function abrirModalEditarCatalogOption(opt) {
    if (INPUT_EDIT_CATALOG_OPTION_ID) INPUT_EDIT_CATALOG_OPTION_ID.value = String(opt.id || '')
    if (INPUT_EDIT_CATALOG_OPTION_NAME) INPUT_EDIT_CATALOG_OPTION_NAME.value = opt.name || ''
    if (SELECT_EDIT_CATALOG_OPTION_TYPE) SELECT_EDIT_CATALOG_OPTION_TYPE.value = opt.type || 'piece_complement'
    if (INPUT_EDIT_CATALOG_OPTION_PRICE) INPUT_EDIT_CATALOG_OPTION_PRICE.value = opt.price != null ? String(opt.price) : '0'
    if (INPUT_EDIT_CATALOG_OPTION_SORT) INPUT_EDIT_CATALOG_OPTION_SORT.value = opt.sort_order != null ? String(opt.sort_order) : '0'
    if (TITULO_MODAL_EDITAR_CATALOG_OPTION) {
        TITULO_MODAL_EDITAR_CATALOG_OPTION.textContent = `Editar opção #${opt.id}`
    }
    abrirModalAdmin(MODAL_EDITAR_CATALOG_OPTION, MENSAGEM_MODAL_EDITAR_CATALOG_OPTION)
}

function renderizarGrupoCatalogOptions(container, opcoes, mostrarSubtipoYakisoba) {
    if (!container) return
    container.replaceChildren()
    if (opcoes.length === 0) {
        container.appendChild(criarTexto('p', 'Nenhuma opção cadastrada neste grupo.', 'admin__vazio'))
        return
    }

    for (const opt of opcoes) {
        const card = document.createElement('article')
        card.className = 'admin__card admin__card--clicavel'
        card.dataset.optionId = String(opt.id)
        card.addEventListener('click', (evento) => {
            if (eventoVeioDeAcaoCard(evento, card)) return
            abrirModalEditarCatalogOption(opt)
        })

        const topo = document.createElement('div')
        topo.className = 'admin__card__topo'
        const subtipoLabel = mostrarSubtipoYakisoba
            ? (opt.type === 'yakisoba_protein' ? ' [Proteína]' : ' [Legume]')
            : ''
        topo.appendChild(
            criarTexto('h4', `#${opt.id} — ${opt.name}${subtipoLabel}`, 'admin__card__titulo')
        )
        const ativo = opt.is_active !== false
        topo.appendChild(
            criarTexto(
                'span',
                ativo ? 'Ativo' : 'Pausado',
                ativo ? 'admin__badge admin__badge--confirmado' : 'admin__badge admin__badge--cancelado'
            )
        )
        card.appendChild(topo)

        if (!mostrarSubtipoYakisoba) {
            card.appendChild(
                criarTexto(
                    'p',
                    `Preço: ${formatarMoeda(opt.price)} | Ordem: ${opt.sort_order ?? 0}`,
                    'admin__card__texto'
                )
            )
        }

        const acoes = document.createElement('div')
        acoes.className = 'admin__card__acoes'
        acoes.appendChild(
            criarBotaoAcao(ativo ? 'Pausar' : 'Reativar', ativo ? '' : 'admin__btn--destaque', async () => {
                await executarAcaoAdmin(
                    `/catalog-options/${opt.id}/toggle`,
                    { method: 'PATCH', body: { is_active: !ativo } },
                    `"${opt.name}" ${ativo ? 'pausado' : 'reativado'} com sucesso.`,
                    async () => {
                        await Promise.all([carregarCatalogOptions(), carregarUnidades(), carregarMenuItems()])
                    }
                )
            })
        )
        acoes.appendChild(
            criarBotaoAcao('Editar', 'admin__btn--destaque', () => {
                abrirModalEditarCatalogOption(opt)
            })
        )
        acoes.appendChild(
            criarBotaoAcao('Excluir', 'admin__btn--perigo', async () => {
                const resDel = await requisicaoApi(`/catalog-options/${opt.id}`, {
                    method: 'DELETE',
                    comAuth: true,
                })
                if (resDel.status === 409 && resDel.dados) {
                    conflitoExclusaoOptionId = opt.id
                    const afetados = Array.isArray(resDel.dados.affected_combos)
                        ? resDel.dados.affected_combos.map((c) => `${c.menu_item_name || `#${c.menu_item_id}`} (${c.group_label})`).join(', ')
                        : ''
                    if (TEXTO_CONFLITO_EXCLUSAO_OPTION) {
                        TEXTO_CONFLITO_EXCLUSAO_OPTION.textContent =
                            `Atenção: "${opt.name}" é padrão nos combos: ${afetados}. Confirme abaixo para desvincular e excluir.`
                    }
                    if (AVISO_CONFLITO_EXCLUSAO_OPTION) AVISO_CONFLITO_EXCLUSAO_OPTION.hidden = false
                    return
                }
                if (!resDel.ok) {
                    mostrarMensagemAdmin(resDel.erro || 'Não foi possível excluir a opção.', 'erro')
                    return
                }
                mostrarMensagemAdmin(`Opção "${opt.name}" excluída.`, 'sucesso')
                await Promise.all([carregarCatalogOptions(), carregarUnidades(), carregarMenuItems()])
            })
        )
        card.appendChild(acoes)
        container.appendChild(card)
    }
}

function renderizarCatalogOptionsAdmin() {
    renderizarGrupoCatalogOptions(
        LISTA_OPCOES_COMPLEMENTOS_PECA,
        catalogOptionsEmCache.filter((o) => o.type === 'piece_complement'),
        false
    )
    renderizarGrupoCatalogOptions(
        LISTA_OPCOES_BIGHOT_GELEIA,
        catalogOptionsEmCache.filter((o) => o.type === 'big_hot_jelly'),
        false
    )
    renderizarGrupoCatalogOptions(
        LISTA_OPCOES_ADICIONAIS_AVULSOS,
        catalogOptionsEmCache.filter((o) => o.type === 'standalone_addon'),
        false
    )
    renderizarGrupoCatalogOptions(
        LISTA_OPCOES_YAKISOBA,
        catalogOptionsEmCache.filter(
            (o) => o.type === 'yakisoba_vegetable' || o.type === 'yakisoba_protein'
        ),
        true
    )
}

async function carregarCatalogOptions() {
    const res = await requisicaoApi('/catalog-options', { method: 'GET' })
    if (!res.ok) return
    catalogOptionsEmCache = extrairLista(res.dados)
    const dinamicosPdv = catalogOptionsEmCache
        .filter((o) => o.is_active !== false && (o.type === 'standalone_addon' || o.type === 'piece_complement'))
        .map((o) => ({ id: o.id, name: o.name, price: Number(o.price || 0), type: o.type }))
    if (dinamicosPdv.length > 0) {
        ADICIONAIS_PDV = dinamicosPdv
    }
    renderizarCatalogOptionsAdmin()
}

function abrirModalEditarCliente(cliente) {
    if (INPUT_EDIT_CLIENTE_ID) INPUT_EDIT_CLIENTE_ID.value = String(cliente.id || '')
    if (INPUT_EDIT_CLIENTE_NAME) INPUT_EDIT_CLIENTE_NAME.value = cliente.name || ''
    if (INPUT_EDIT_CLIENTE_CPF) INPUT_EDIT_CLIENTE_CPF.value = cliente.cpf ? mascaraCpf(cliente.cpf) : ''
    if (INPUT_EDIT_CLIENTE_PHONE) INPUT_EDIT_CLIENTE_PHONE.value = cliente.phone ? mascaraTelefone(cliente.phone) : ''
    if (INPUT_EDIT_CLIENTE_PASSWORD) INPUT_EDIT_CLIENTE_PASSWORD.value = ''
    if (INPUT_EDIT_CLIENTE_CEP) INPUT_EDIT_CLIENTE_CEP.value = ''
    if (INPUT_EDIT_CLIENTE_ESTADO) INPUT_EDIT_CLIENTE_ESTADO.value = ''
    if (INPUT_EDIT_CLIENTE_RUA) INPUT_EDIT_CLIENTE_RUA.value = ''
    if (INPUT_EDIT_CLIENTE_NUMERO) INPUT_EDIT_CLIENTE_NUMERO.value = ''
    if (INPUT_EDIT_CLIENTE_BAIRRO) INPUT_EDIT_CLIENTE_BAIRRO.value = ''
    if (INPUT_EDIT_CLIENTE_CIDADE) INPUT_EDIT_CLIENTE_CIDADE.value = ''
    if (INPUT_EDIT_CLIENTE_REFERENCIA) INPUT_EDIT_CLIENTE_REFERENCIA.value = ''
    if (TITULO_MODAL_EDITAR_CLIENTE) {
        TITULO_MODAL_EDITAR_CLIENTE.textContent = `Editar cliente #${cliente.id}`
    }
    abrirModalAdmin(MODAL_EDITAR_CLIENTE, MENSAGEM_MODAL_EDITAR_CLIENTE)
}

async function abrirEdicaoEnderecoDoClienteAdmin(cliente) {
    if (!cliente || !ehIdPositivo(cliente.id)) return
    let listaEnd = Array.isArray(cliente.addresses) ? cliente.addresses : null
    if (!listaEnd || listaEnd.length === 0) {
        const res = await requisicaoApi(`/users/${Number(cliente.id)}`, { method: 'GET', comAuth: true })
        if (res.ok && res.dados && Array.isArray(res.dados.addresses)) {
            listaEnd = res.dados.addresses
        }
    }
    if (!listaEnd || listaEnd.length === 0) {
        mostrarMensagemAdmin('Este cliente ainda não possui endereço cadastrado para edição.', 'erro')
        return
    }
    abrirModalEditarEndereco(listaEnd[0])
}

function criarBotaoLapisEnderecoAdmin(aoClicar) {
    const btn = document.createElement('button')
    btn.type = 'button'
    btn.className = 'admin__btn__lapis'
    btn.textContent = '\u270E'
    btn.setAttribute('title', 'Editar endereço')
    btn.setAttribute('aria-label', 'Editar endereço')
    btn.addEventListener('click', aoClicar)
    return btn
}

function renderizarClientes(clientes) {
    if (!LISTA_CLIENTES) return
    LISTA_CLIENTES.replaceChildren()

    if (clientes.length === 0) {
        const termo = lerTexto(INPUT_BUSCA_CLIENTES)
        const msgVazia =
            termo && !ehBuscaNumericaOuHash(termo) && termo.length < 3
                ? 'Digite pelo menos 3 letras para buscar por nome do cliente ou informe o nº da comanda (ex.: #42).'
                : 'Nenhum cliente encontrado.'
        LISTA_CLIENTES.appendChild(criarTexto('p', msgVazia, 'admin__vazio'))
        return
    }

    for (const cliente of clientes) {
        const card = document.createElement('article')
        card.className = 'admin__card'
        card.appendChild(criarTexto('h4', `#${cliente.id} — ${cliente.name} (${cliente.role || 'user'})`, 'admin__card__titulo'))
        const linhaEndereco = document.createElement('div')
        linhaEndereco.className = 'admin__endereco__linha'
        linhaEndereco.appendChild(
            criarTexto(
                'p',
                `WhatsApp: ${mascaraTelefone(cliente.phone || '') || '-'} | Endereço: ${cliente.address || '-'}`,
                'admin__card__texto'
            )
        )
        const temEnderecoCliente = Boolean(
            (typeof cliente.address === 'string' && cliente.address.trim()) ||
            (Array.isArray(cliente.addresses) && cliente.addresses.length > 0)
        )
        if (temEnderecoCliente) {
            linhaEndereco.appendChild(
                criarBotaoLapisEnderecoAdmin(() => {
                    abrirEdicaoEnderecoDoClienteAdmin(cliente)
                })
            )
        }
        card.appendChild(linhaEndereco)

        const acoes = document.createElement('div')
        acoes.className = 'admin__card__acoes'
        acoes.appendChild(
            criarBotaoAcao('Editar', 'admin__btn--destaque', () => {
                abrirModalEditarCliente(cliente)
            })
        )
        acoes.appendChild(
            criarBotaoAcao('Excluir', 'admin__btn--perigo', () => {
                executarAcaoAdmin(
                    `/users/${cliente.id}`,
                    { method: 'DELETE' },
                    `Cliente #${cliente.id} excluído.`,
                    carregarClientes
                )
            })
        )
        card.appendChild(acoes)
        LISTA_CLIENTES.appendChild(card)
    }
}

function atualizarSelectsClientesAdmin(clientes) {
    const alvos = [
        { select: SELECT_CLIENTE_ENDERECO_ADMIN, input: INPUT_ENDERECO_CUSTOMER_ID },
        { select: SELECT_CLIENTE_MODAL_PEDIDO_ADMIN, input: INPUT_PEDIDO_CUSTOMER_ID },
    ]
    for (const par of alvos) {
        if (!par.select) continue
        const valorAtual = par.select.value || (par.input ? par.input.value : '')
        par.select.replaceChildren()
        const optVazio = document.createElement('option')
        optVazio.value = ''
        optVazio.textContent = 'Escolha um cliente...'
        par.select.appendChild(optVazio)
        for (const c of Array.isArray(clientes) ? clientes : []) {
            const opt = document.createElement('option')
            opt.value = String(c.id)
            opt.textContent = `${c.name || 'Cliente'} (#${c.id})`
            par.select.appendChild(opt)
        }
        if (valorAtual) {
            par.select.value = String(valorAtual)
        }
    }
}

if (SELECT_PRATO_IMAGEM_ADMIN) {
    SELECT_PRATO_IMAGEM_ADMIN.addEventListener('change', () => {
        if (INPUT_IMAGE_ITEM_ID && SELECT_PRATO_IMAGEM_ADMIN.value) {
            INPUT_IMAGE_ITEM_ID.value = SELECT_PRATO_IMAGEM_ADMIN.value
        }
    })
}
if (SELECT_CLIENTE_ENDERECO_ADMIN) {
    SELECT_CLIENTE_ENDERECO_ADMIN.addEventListener('change', () => {
        if (INPUT_ENDERECO_CUSTOMER_ID && SELECT_CLIENTE_ENDERECO_ADMIN.value) {
            INPUT_ENDERECO_CUSTOMER_ID.value = SELECT_CLIENTE_ENDERECO_ADMIN.value
        }
    })
}
if (SELECT_CLIENTE_MODAL_PEDIDO_ADMIN) {
    SELECT_CLIENTE_MODAL_PEDIDO_ADMIN.addEventListener('change', () => {
        if (INPUT_PEDIDO_CUSTOMER_ID && SELECT_CLIENTE_MODAL_PEDIDO_ADMIN.value) {
            INPUT_PEDIDO_CUSTOMER_ID.value = SELECT_CLIENTE_MODAL_PEDIDO_ADMIN.value
        }
    })
}

async function carregarClientes() {
    const seqAtual = ++sequenciaBuscaClientes
    const termo = lerTexto(INPUT_BUSCA_CLIENTES)
    const caminho = termo ? `/users?search=${encodeURIComponent(termo)}` : '/users'
    const res = await requisicaoApi(caminho, { method: 'GET', comAuth: true })
    if (seqAtual !== sequenciaBuscaClientes) {
        return
    }
    if (!res.ok) {
        const msgErro = res.erro || 'Não foi possível carregar os clientes.'
        if (RESUMO_CLIENTES) RESUMO_CLIENTES.textContent = msgErro
        mostrarMensagemAdmin(msgErro, 'erro')
        return
    }
    const lista = extrairLista(res.dados)
    if (RESUMO_CLIENTES) {
        RESUMO_CLIENTES.textContent = termo
            ? `Exibindo ${lista.length} cliente(s) — Busca: "${termo}"`
            : `Exibindo ${lista.length} cliente(s)`
    }
    renderizarClientes(lista)
    if (!termo || lista.length > 0) {
        atualizarSelectsClientesAdmin(lista)
    }
}

function abrirModalEditarEndereco(end) {
    if (INPUT_EDIT_ENDERECO_ID) INPUT_EDIT_ENDERECO_ID.value = String(end.id || '')
    if (INPUT_EDIT_ENDERECO_NAME) INPUT_EDIT_ENDERECO_NAME.value = end.name || ''
    if (INPUT_EDIT_ENDERECO_CEP) INPUT_EDIT_ENDERECO_CEP.value = end.CEP ? mascaraCep(end.CEP) : ''
    if (INPUT_EDIT_ENDERECO_ESTADO) INPUT_EDIT_ENDERECO_ESTADO.value = end.estado || ''
    if (INPUT_EDIT_ENDERECO_RUA) INPUT_EDIT_ENDERECO_RUA.value = end.rua || ''
    if (INPUT_EDIT_ENDERECO_NUMERO) INPUT_EDIT_ENDERECO_NUMERO.value = end.numero_casa || ''
    if (INPUT_EDIT_ENDERECO_BAIRRO) INPUT_EDIT_ENDERECO_BAIRRO.value = end.bairro || ''
    if (INPUT_EDIT_ENDERECO_CIDADE) INPUT_EDIT_ENDERECO_CIDADE.value = end.cidade || ''
    if (INPUT_EDIT_ENDERECO_REFERENCIA) INPUT_EDIT_ENDERECO_REFERENCIA.value = end.referencia || ''
    if (TITULO_MODAL_EDITAR_ENDERECO) {
        TITULO_MODAL_EDITAR_ENDERECO.textContent = `Editar endereço #${end.id}`
    }
    abrirModalAdmin(MODAL_EDITAR_ENDERECO, MENSAGEM_MODAL_EDITAR_ENDERECO)
}

function renderizarEnderecos(enderecos) {
    if (!LISTA_ENDERECOS) return
    LISTA_ENDERECOS.replaceChildren()

    if (enderecos.length === 0) {
        LISTA_ENDERECOS.appendChild(criarTexto('p', 'Nenhum endereço cadastrado.', 'admin__vazio'))
        return
    }

    for (const end of enderecos) {
        const card = document.createElement('article')
        card.className = 'admin__card'
        card.appendChild(criarTexto('h4', `Endereço #${end.id} (Cliente #${end.customer_id})`, 'admin__card__titulo'))
        const linhaEnd = document.createElement('div')
        linhaEnd.className = 'admin__endereco__linha'
        linhaEnd.appendChild(
            criarTexto(
                'p',
                `${end.rua || ''}, ${end.numero_casa || ''} - ${end.bairro || ''}, ${end.cidade || ''}/${end.estado || ''} — CEP ${mascaraCep(end.CEP || '')}`,
                'admin__card__texto'
            )
        )
        linhaEnd.appendChild(
            criarBotaoLapisEnderecoAdmin(() => {
                abrirModalEditarEndereco(end)
            })
        )
        card.appendChild(linhaEnd)
        if (end.referencia) {
            card.appendChild(criarTexto('p', `Referência: ${end.referencia}`, 'admin__card__texto'))
        }

        const acoes = document.createElement('div')
        acoes.className = 'admin__card__acoes'
        acoes.appendChild(
            criarBotaoAcao('Editar', 'admin__btn--destaque', () => {
                abrirModalEditarEndereco(end)
            })
        )
        acoes.appendChild(
            criarBotaoAcao('Excluir', 'admin__btn--perigo', () => {
                executarAcaoAdmin(
                    `/addresses/${end.id}`,
                    { method: 'DELETE' },
                    `Endereço #${end.id} excluído.`,
                    carregarEnderecos
                )
            })
        )
        card.appendChild(acoes)
        LISTA_ENDERECOS.appendChild(card)
    }
}

async function carregarEnderecos() {
    const res = await requisicaoApi('/addresses', { method: 'GET', comAuth: true })
    if (!res.ok) {
        mostrarMensagemAdmin(res.erro || 'Não foi possível carregar os endereços.', 'erro')
        return
    }
    renderizarEnderecos(extrairLista(res.dados))
}

function classeBadgeStatusRelato(status) {
    if (status === 'Aberto') return 'admin__badge admin__badge--pendente'
    if (status === 'Em análise') return 'admin__badge admin__badge--confirmado'
    if (status === 'Resolvido') return 'admin__badge admin__badge--saiu'
    return 'admin__badge'
}

function renderizarRelatos() {
    if (!LISTA_RELATOS) return
    LISTA_RELATOS.replaceChildren()

    const tipoFiltro = lerTexto(FILTRO_TIPO_RELATO)
    const statusFiltro = lerTexto(FILTRO_STATUS_RELATO)

    const filtrados = relatosEmCache.filter((relato) => {
        if (tipoFiltro && relato.error_type !== tipoFiltro) return false
        if (statusFiltro && relato.status !== statusFiltro) return false
        return true
    })

    if (filtrados.length === 0) {
        LISTA_RELATOS.appendChild(criarTexto('p', 'Nenhum relato de erro encontrado.', 'admin__vazio'))
        return
    }

    for (const relato of filtrados) {
        const card = document.createElement('article')
        card.className = 'admin__card'

        const topo = document.createElement('div')
        topo.className = 'admin__card__topo'
        topo.appendChild(
            criarTexto('h4', `Relato #${relato.id} — ${relato.error_type || 'Outro'}`, 'admin__card__titulo')
        )
        topo.appendChild(criarTexto('span', relato.status || 'Aberto', classeBadgeStatusRelato(relato.status)))
        card.appendChild(topo)

        let infoCliente = 'Cliente: Visitante (não logado)'
        if (relato.customer && relato.customer.name) {
            const fone = relato.customer.phone ? ` — ${mascaraTelefone(relato.customer.phone)}` : ''
            infoCliente = `Cliente: ${relato.customer.name} (ID #${relato.customer.id}${fone})`
        } else if (relato.customer_id) {
            infoCliente = `Cliente: ID #${relato.customer_id}`
        } else if (relato.contact_info) {
            infoCliente = `Visitante — Contato: ${relato.contact_info}`
        }
        card.appendChild(criarTexto('p', infoCliente, 'admin__card__texto'))

        const resumoAmbiente = `Aparelho: ${relato.device_type || '-'} | Conexão: ${relato.connection_type || '-'} | Operadora/Provedor: ${relato.carrier_or_provider || '-'}`
        card.appendChild(criarTexto('p', resumoAmbiente, 'admin__card__texto'))

        if (relato.page_origin) {
            card.appendChild(criarTexto('p', `Tela de origem: ${relato.page_origin}`, 'admin__card__texto'))
        }

        card.appendChild(criarTexto('p', `Relato: ${relato.comment || ''}`, 'admin__card__texto'))

        const acoes = document.createElement('div')
        acoes.className = 'admin__card__acoes'

        if (relato.status !== 'Em análise') {
            acoes.appendChild(
                criarBotaoAcao('Marcar em análise', 'admin__btn--destaque', () => {
                    executarAcaoAdmin(
                        `/error-reports/${relato.id}`,
                        { method: 'PUT', body: { status: 'Em análise' } },
                        `Relato #${relato.id} marcado como Em análise.`,
                        carregarRelatos
                    )
                })
            )
        }

        if (relato.status !== 'Resolvido') {
            acoes.appendChild(
                criarBotaoAcao('Marcar resolvido', 'admin__btn--sucesso', () => {
                    executarAcaoAdmin(
                        `/error-reports/${relato.id}`,
                        { method: 'PUT', body: { status: 'Resolvido' } },
                        `Relato #${relato.id} marcado como Resolvido.`,
                        carregarRelatos
                    )
                })
            )
        }

        acoes.appendChild(
            criarBotaoAcao('Excluir', 'admin__btn--perigo', () => {
                executarAcaoAdmin(
                    `/error-reports/${relato.id}`,
                    { method: 'DELETE' },
                    `Relato #${relato.id} excluído.`,
                    carregarRelatos
                )
            })
        )

        card.appendChild(acoes)
        LISTA_RELATOS.appendChild(card)
    }
}

async function carregarRelatos() {
    const res = await requisicaoApi('/error-reports/', { method: 'GET', comAuth: true })
    if (!res.ok) {
        if (res.status === 404) {
            if (TAB_RELATOS) TAB_RELATOS.hidden = true
            return
        }
        mostrarMensagemAdmin(res.erro || 'Não foi possível carregar os relatos de erro.', 'erro')
        return
    }
    relatosEmCache = extrairLista(res.dados)
    renderizarRelatos()
}

for (const btn of BOTOES_ABAS) {
    btn.addEventListener('click', (evento) => {
        const aba = btn.dataset.aba || 'pedidos'
        if (aba === 'pdv') {
            if (evento && (evento.metaKey || evento.ctrlKey || evento.shiftKey || evento.altKey)) {
                return
            }
            if (evento && typeof evento.preventDefault === 'function') evento.preventDefault()
            window.location.href = 'pdv.html'
            return
        }
        ativarAba(aba)
    })
}

if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    window.addEventListener('hashchange', () => {
        if (window.location && window.location.hash === '#pdv') {
            ativarAba('pdv')
        }
    })
}

if (FILTRO_STATUS_PEDIDO) {
    FILTRO_STATUS_PEDIDO.addEventListener('change', renderizarPedidos)
}
if (FILTRO_TIPO_PEDIDO) {
    FILTRO_TIPO_PEDIDO.addEventListener('change', renderizarPedidos)
}

if (FILTRO_TIPO_RELATO) {
    FILTRO_TIPO_RELATO.addEventListener('change', renderizarRelatos)
}

if (FILTRO_STATUS_RELATO) {
    FILTRO_STATUS_RELATO.addEventListener('change', renderizarRelatos)
}

if (BTN_RECARREGAR_RELATOS) {
    BTN_RECARREGAR_RELATOS.addEventListener('click', carregarRelatos)
}

if (BTN_DESPACHAR_ULTIMO) {
    BTN_DESPACHAR_ULTIMO.addEventListener('click', () => {
        executarAcaoAdmin(
            '/pedidos/despachar-ultimo',
            { method: 'PATCH', body: {} },
            'Último pedido pendente liberado para entrega e cliente notificado!',
            () => Promise.all([carregarPedidos(), carregarDashboard()])
        )
    })
}

if (BTN_ALTERNAR_STATUS_LOJA) {
    BTN_ALTERNAR_STATUS_LOJA.addEventListener('click', async () => {
        if (alternandoLoja) return
        alternandoLoja = true
        BTN_ALTERNAR_STATUS_LOJA.disabled = true
        const proximoEstado = !lojaAberta
        try {
            await executarAcaoAdmin(
                '/store/status',
                { method: 'PUT', body: { is_open: proximoEstado } },
                proximoEstado
                    ? 'Restaurante aberto! Pedidos imediatos liberados.'
                    : 'Restaurante fechado! Clientes poderão enviar apenas encomendas sujeitas à confirmação.',
                async (dadosResp) => {
                    atualizarUiStatusLoja(
                        dadosResp && dadosResp.is_open !== undefined ? dadosResp.is_open : proximoEstado
                    )
                    await carregarDashboard()
                }
            )
        } finally {
            alternandoLoja = false
            BTN_ALTERNAR_STATUS_LOJA.disabled = false
        }
    })
}

if (FILTRO_PERIODO_DASHBOARD) {
    FILTRO_PERIODO_DASHBOARD.addEventListener('change', () => {
        if (FILTRO_PERIODO_DASHBOARD.value !== 'custom') {
            if (FILTRO_DATA_INICIO_DASHBOARD) FILTRO_DATA_INICIO_DASHBOARD.value = ''
            if (FILTRO_DATA_FIM_DASHBOARD) FILTRO_DATA_FIM_DASHBOARD.value = ''
            mostrarErroFiltroDashboard('')
            carregarDashboard()
        } else {
            const temData =
                (FILTRO_DATA_INICIO_DASHBOARD && FILTRO_DATA_INICIO_DASHBOARD.value.trim()) ||
                (FILTRO_DATA_FIM_DASHBOARD && FILTRO_DATA_FIM_DASHBOARD.value.trim())
            if (temData) carregarDashboard()
        }
    })
}
if (FILTRO_DATA_INICIO_DASHBOARD) {
    FILTRO_DATA_INICIO_DASHBOARD.addEventListener('change', () => {
        if (FILTRO_PERIODO_DASHBOARD) FILTRO_PERIODO_DASHBOARD.value = 'custom'
        carregarDashboard()
    })
}
if (FILTRO_DATA_FIM_DASHBOARD) {
    FILTRO_DATA_FIM_DASHBOARD.addEventListener('change', () => {
        if (FILTRO_PERIODO_DASHBOARD) FILTRO_PERIODO_DASHBOARD.value = 'custom'
        carregarDashboard()
    })
}
if (BTN_RECARREGAR_DASHBOARD) {
    BTN_RECARREGAR_DASHBOARD.addEventListener('click', () => {
        Promise.all([carregarDashboard(), carregarConfiguracaoDestaques()])
    })
}
if (FILTRO_CATEGORIA_POPULARES_DASHBOARD) {
    FILTRO_CATEGORIA_POPULARES_DASHBOARD.addEventListener('change', renderizarPopularesDashboard)
}
BOTOES_SUBABAS_MKT.forEach((btn) => {
    btn.addEventListener('click', () => {
        ativarSubAbaMarketing(btn.getAttribute('data-mkt-aba'))
    })
})
if (FILTRO_SEGMENTO_CRM_DASHBOARD) {
    FILTRO_SEGMENTO_CRM_DASHBOARD.addEventListener('change', renderizarCrmClientesDashboard)
}
if (FILTRO_DIAS_CHURN_DASHBOARD) {
    FILTRO_DIAS_CHURN_DASHBOARD.addEventListener('change', () => {
        carregarDashboard()
    })
}

function dispararPreviaConfigDestaques() {
    const mode = CFG_DESTAQUES_MODO ? CFG_DESTAQUES_MODO.value : '30d'
    const limit = CFG_DESTAQUES_LIMITE ? Number(CFG_DESTAQUES_LIMITE.value || 8) : 8
    if (GRUPO_DATAS_DESTAQUES) {
        GRUPO_DATAS_DESTAQUES.hidden = mode !== 'custom'
    }
    mostrarMensagemConfigDestaques('', 'sucesso')
    if (mode === 'custom') {
        const ini = CFG_DESTAQUES_INICIO ? CFG_DESTAQUES_INICIO.value.trim() : ''
        const fim = CFG_DESTAQUES_FIM ? CFG_DESTAQUES_FIM.value.trim() : ''
        if (!ini) return
        if (fim && ini > fim) {
            mostrarMensagemConfigDestaques('A data inicial (De) não pode ser maior que a data final (Até).', 'erro')
            return
        }
        carregarConfiguracaoDestaques({ mode: 'custom', start_date: ini, end_date: fim || ini, limit })
        return
    }
    carregarConfiguracaoDestaques({ mode, limit })
}

if (CFG_DESTAQUES_MODO) {
    CFG_DESTAQUES_MODO.addEventListener('change', dispararPreviaConfigDestaques)
}
if (CFG_DESTAQUES_LIMITE) {
    CFG_DESTAQUES_LIMITE.addEventListener('change', dispararPreviaConfigDestaques)
}
if (CFG_DESTAQUES_INICIO) {
    CFG_DESTAQUES_INICIO.addEventListener('change', dispararPreviaConfigDestaques)
}
if (CFG_DESTAQUES_FIM) {
    CFG_DESTAQUES_FIM.addEventListener('change', dispararPreviaConfigDestaques)
}
if (BTN_COPIAR_PERIODO_DASHBOARD) {
    BTN_COPIAR_PERIODO_DASHBOARD.addEventListener('click', () => {
        const periodoDash = FILTRO_PERIODO_DASHBOARD ? FILTRO_PERIODO_DASHBOARD.value : 'today'
        const iniDash = FILTRO_DATA_INICIO_DASHBOARD ? FILTRO_DATA_INICIO_DASHBOARD.value.trim() : ''
        const fimDash = FILTRO_DATA_FIM_DASHBOARD ? FILTRO_DATA_FIM_DASHBOARD.value.trim() : ''
        const periodoMeta = (ultimoDadosDashboard && ultimoDadosDashboard.period) || {}

        if (CFG_DESTAQUES_MODO) {
            if (iniDash || fimDash) {
                CFG_DESTAQUES_MODO.value = 'custom'
                if (CFG_DESTAQUES_INICIO) CFG_DESTAQUES_INICIO.value = iniDash || fimDash
                if (CFG_DESTAQUES_FIM) CFG_DESTAQUES_FIM.value = fimDash || iniDash
            } else if (['7d', '30d', 'all'].includes(periodoDash)) {
                CFG_DESTAQUES_MODO.value = periodoDash
            } else if (periodoMeta.start_date_brt) {
                CFG_DESTAQUES_MODO.value = 'custom'
                if (CFG_DESTAQUES_INICIO) CFG_DESTAQUES_INICIO.value = periodoMeta.start_date_brt
                if (CFG_DESTAQUES_FIM) CFG_DESTAQUES_FIM.value = periodoMeta.end_date_brt || periodoMeta.start_date_brt
            } else {
                CFG_DESTAQUES_MODO.value = '30d'
            }
        }
        dispararPreviaConfigDestaques()
        mostrarMensagemConfigDestaques(
            'Período copiado para a prévia. Clique em "Salvar base dos Destaques" para publicar no cardápio.',
            'sucesso'
        )
    })
}
if (BTN_SALVAR_DESTAQUES) {
    BTN_SALVAR_DESTAQUES.addEventListener('click', salvarConfiguracaoDestaques)
}

if (BTN_RECARREGAR_PEDIDOS) {
    BTN_RECARREGAR_PEDIDOS.addEventListener('click', () => Promise.all([carregarPedidos(), carregarStatusImpressora()]))
}
if (BTN_NOVO_PEDIDO) {
    BTN_NOVO_PEDIDO.addEventListener('click', () => {
        limparFormularioPedido(true)
        abrirModalAdmin(MODAL_PEDIDO, MENSAGEM_MODAL_PEDIDO)
    })
}
if (BTN_FECHAR_MODAL_PEDIDO) {
    BTN_FECHAR_MODAL_PEDIDO.addEventListener('click', () => {
        fecharModalAdmin(MODAL_PEDIDO)
    })
}
if (BTN_LIMPAR_PEDIDO) {
    BTN_LIMPAR_PEDIDO.addEventListener('click', () => {
        limparFormularioPedido(true)
    })
}
if (INPUT_BUSCA_ITEM_PEDIDO) {
    INPUT_BUSCA_ITEM_PEDIDO.addEventListener('input', () => {
        if (timerBuscaCardapioPedido) {
            clearTimeout(timerBuscaCardapioPedido)
            timerBuscaCardapioPedido = null
        }
        const termo = lerTexto(INPUT_BUSCA_ITEM_PEDIDO)
        if (!termoBuscaCardapioValido(termo)) {
            sequenciaBuscaCardapioPedido += 1
            limparSugestoesCardapio()
            return
        }
        timerBuscaCardapioPedido = setTimeout(() => {
            timerBuscaCardapioPedido = null
            buscarItensCardapioParaModal()
        }, DEBOUNCE_CARDAPIO_MS)
    })
}
if (FORM_BUSCA_PEDIDOS) {
    FORM_BUSCA_PEDIDOS.addEventListener('submit', (evento) => {
        evento.preventDefault()
        if (timerBuscaPedidos) {
            clearTimeout(timerBuscaPedidos)
            timerBuscaPedidos = null
        }
        carregarPedidos()
    })
}
if (INPUT_BUSCA_PEDIDOS) {
    INPUT_BUSCA_PEDIDOS.addEventListener('input', () => {
        if (timerBuscaPedidos) {
            clearTimeout(timerBuscaPedidos)
        }
        timerBuscaPedidos = setTimeout(() => {
            timerBuscaPedidos = null
            carregarPedidos()
        }, DEBOUNCE_BUSCA_MS)
    })
}
if (FILTRO_HORAS_PEDIDOS) {
    FILTRO_HORAS_PEDIDOS.addEventListener('change', () => {
        if (timerBuscaPedidos) {
            clearTimeout(timerBuscaPedidos)
            timerBuscaPedidos = null
        }
        if (FILTRO_DATA_PEDIDOS) FILTRO_DATA_PEDIDOS.value = ''
        if (CHECK_HISTORICO_PEDIDOS) CHECK_HISTORICO_PEDIDOS.checked = false
        atualizarVisibilidadeHorasPersonalizadas()
        if (FILTRO_HORAS_PEDIDOS.value !== 'custom') {
            carregarPedidos()
        }
    })
}
if (INPUT_HORAS_PERSONALIZADAS) {
    INPUT_HORAS_PERSONALIZADAS.addEventListener('input', () => {
        if (timerBuscaPedidos) {
            clearTimeout(timerBuscaPedidos)
        }
        timerBuscaPedidos = setTimeout(() => {
            timerBuscaPedidos = null
            carregarPedidos()
        }, DEBOUNCE_BUSCA_MS)
    })
}
if (FILTRO_DATA_PEDIDOS) {
    FILTRO_DATA_PEDIDOS.addEventListener('change', () => {
        if (timerBuscaPedidos) {
            clearTimeout(timerBuscaPedidos)
            timerBuscaPedidos = null
        }
        if (FILTRO_HORAS_PEDIDOS) FILTRO_HORAS_PEDIDOS.value = ''
        if (CHECK_HISTORICO_PEDIDOS) CHECK_HISTORICO_PEDIDOS.checked = false
        atualizarVisibilidadeHorasPersonalizadas()
        carregarPedidos()
    })
}
if (CHECK_HISTORICO_PEDIDOS) {
    CHECK_HISTORICO_PEDIDOS.addEventListener('change', () => {
        if (timerBuscaPedidos) {
            clearTimeout(timerBuscaPedidos)
            timerBuscaPedidos = null
        }
        if (CHECK_HISTORICO_PEDIDOS.checked) {
            if (FILTRO_HORAS_PEDIDOS) FILTRO_HORAS_PEDIDOS.value = ''
            if (FILTRO_DATA_PEDIDOS) FILTRO_DATA_PEDIDOS.value = ''
            atualizarVisibilidadeHorasPersonalizadas()
        }
        carregarPedidos()
    })
}
if (BTN_LIMPAR_FILTROS_PEDIDOS) {
    BTN_LIMPAR_FILTROS_PEDIDOS.addEventListener('click', () => {
        if (timerBuscaPedidos) {
            clearTimeout(timerBuscaPedidos)
            timerBuscaPedidos = null
        }
        if (INPUT_BUSCA_PEDIDOS) INPUT_BUSCA_PEDIDOS.value = ''
        if (FILTRO_HORAS_PEDIDOS) FILTRO_HORAS_PEDIDOS.value = ''
        if (FILTRO_DATA_PEDIDOS) FILTRO_DATA_PEDIDOS.value = ''
        if (CHECK_HISTORICO_PEDIDOS) CHECK_HISTORICO_PEDIDOS.checked = false
        if (FILTRO_STATUS_PEDIDO) FILTRO_STATUS_PEDIDO.value = ''
        if (FILTRO_TIPO_PEDIDO) FILTRO_TIPO_PEDIDO.value = ''
        atualizarVisibilidadeHorasPersonalizadas()
        carregarPedidos()
    })
}
if (BTN_ATUALIZAR_IMPRESSORA) BTN_ATUALIZAR_IMPRESSORA.addEventListener('click', carregarStatusImpressora)
if (BTN_ABRIR_CONFIG_IMPRESSORA) {
    BTN_ABRIR_CONFIG_IMPRESSORA.addEventListener('click', () => {
        abrirModalAdmin(MODAL_CONFIG_IMPRESSORA, MENSAGEM_MODAL_IMPRESSORA)
    })
}
if (BTN_FECHAR_MODAL_IMPRESSORA) {
    BTN_FECHAR_MODAL_IMPRESSORA.addEventListener('click', () => {
        fecharModalAdmin(MODAL_CONFIG_IMPRESSORA)
    })
}

if (SELECT_PAPEL_IMPRESSORA) {
    SELECT_PAPEL_IMPRESSORA.addEventListener('change', () => {
        const colunasPadrao = COLUNAS_POR_PAPEL[SELECT_PAPEL_IMPRESSORA.value]
        if (colunasPadrao && INPUT_COLUNAS_IMPRESSORA) {
            INPUT_COLUNAS_IMPRESSORA.value = colunasPadrao
        }
    })
}

if (FORM_CONFIG_IMPRESSORA) {
    FORM_CONFIG_IMPRESSORA.addEventListener('submit', async (evento) => {
        evento.preventDefault()
        mostrarMensagemElemento(MENSAGEM_MODAL_IMPRESSORA, '', null)
        mostrarMensagemAdmin('', null)

        const corpo = {}
        const papel = lerTexto(SELECT_PAPEL_IMPRESSORA)
        const colunas = lerValorInteiro(INPUT_COLUNAS_IMPRESSORA)
        const minutosPadrao = lerValorInteiro(INPUT_TEMPO_ENTREGA_PADRAO)

        if (papel) corpo.printer_paper_size_mm = papel
        if (colunas !== undefined) corpo.printer_columns = colunas
        if (minutosPadrao !== undefined) corpo.default_delivery_minutes = minutosPadrao

        const res = await requisicaoApi('/impressora/config', {
            method: 'PUT',
            body: corpo,
            comAuth: true,
        })
        if (!res.ok) {
            mostrarMensagemElemento(
                MENSAGEM_MODAL_IMPRESSORA,
                res.erro || 'Não foi possível salvar a configuração da impressora.',
                'erro'
            )
            return
        }

        fecharModalAdmin(MODAL_CONFIG_IMPRESSORA)
        mostrarMensagemAdmin('Configuração da impressora atualizada com sucesso!', 'sucesso')
        if (res.dados && res.dados.config) {
            atualizarUiImpressora(res.dados)
        } else {
            await carregarStatusImpressora()
        }
    })
}

if (INPUT_PEDIDO_TOTAL) {
    INPUT_PEDIDO_TOTAL.addEventListener('input', () => {
        totalPedidoEditadoManualmente = true
    })
}
if (INPUT_PEDIDO_DELIVERY_FEE) {
    INPUT_PEDIDO_DELIVERY_FEE.addEventListener('input', () => {
        atualizarPreviewTotalComTaxa()
    })
}
if (BTN_RETIRAR_TAXA_ENTREGA) {
    BTN_RETIRAR_TAXA_ENTREGA.addEventListener('click', () => {
        if (INPUT_PEDIDO_DELIVERY_FEE) {
            INPUT_PEDIDO_DELIVERY_FEE.value = '0'
        }
        atualizarPreviewTotalComTaxa()
    })
}

if (BTN_ADICIONAR_ITEM_MODAL_PEDIDO) {
    BTN_ADICIONAR_ITEM_MODAL_PEDIDO.addEventListener('click', () => {
        mostrarMensagemElemento(MENSAGEM_MODAL_PEDIDO, '', null)
        const id = Number(lerTexto(INPUT_PEDIDO_MENU_ID))
        const qty = Number(lerTexto(INPUT_PEDIDO_QUANTITY) || '1')
        if (!Number.isInteger(id) || id <= 0 || !Number.isInteger(qty) || qty <= 0) {
            mostrarMensagemElemento(
                MENSAGEM_MODAL_PEDIDO,
                'Informe ID do item e quantidade válidos (inteiros positivos) para adicionar.',
                'erro'
            )
            return
        }
        const notes = lerTexto(INPUT_PEDIDO_ITEM_NOTE).slice(0, 255)
        const pratoCache = menuItemsEmCache.find((m) => Number(m.id) === id)
        itensModalPedido.push({
            menu_item_id: id,
            quantity: qty,
            notes,
            name: pratoCache ? String(pratoCache.name || '') : '',
        })
        itensModalPedidoModificados = true
        if (INPUT_PEDIDO_MENU_ID) INPUT_PEDIDO_MENU_ID.value = ''
        if (INPUT_PEDIDO_QUANTITY) INPUT_PEDIDO_QUANTITY.value = ''
        if (INPUT_PEDIDO_ITEM_NOTE) INPUT_PEDIDO_ITEM_NOTE.value = ''
        if (ITEM_PEDIDO_SELECIONADO) ITEM_PEDIDO_SELECIONADO.textContent = ''
        renderizarItensModalPedido()
    })
}

let enviandoPedidoModal = false
if (FORM_PEDIDO) {
    FORM_PEDIDO.addEventListener('submit', async (evento) => {
        evento.preventDefault()
        if (enviandoPedidoModal) return
        enviandoPedidoModal = true
        const btnSubmitPedido = FORM_PEDIDO.querySelector('button[type="submit"]')
        if (btnSubmitPedido) btnSubmitPedido.disabled = true
        try {
        mostrarMensagemElemento(MENSAGEM_MODAL_PEDIDO, '', null)
        mostrarMensagemAdmin('', null)

        const idEdicao = lerTexto(INPUT_PEDIDO_ID)
        const corpo = {}
        const itensPayload = itensModalPedido.map((item) => {
            const payloadItem = { menu_item_id: item.menu_item_id, quantity: item.quantity }
            if (item.notes) payloadItem.notes = item.notes
            if (Array.isArray(item.customizations) && item.customizations.length > 0) {
                payloadItem.customizations = item.customizations
            }
            return payloadItem
        })

        adicionarSeDefinido(corpo, 'customer_id', lerValorInteiro(INPUT_PEDIDO_CUSTOMER_ID))
        adicionarSeDefinido(corpo, 'order_items_id', lerValorInteiro(INPUT_PEDIDO_MENU_ID))
        adicionarSeDefinido(corpo, 'payment_method', lerTexto(SELECT_PEDIDO_PAYMENT))
        adicionarSeDefinido(corpo, 'status', lerTexto(SELECT_PEDIDO_STATUS))
        adicionarSeDefinido(corpo, 'order_type', lerTexto(SELECT_PEDIDO_ORDER_TYPE))
        adicionarSeDefinido(corpo, 'table_number', lerTexto(INPUT_PEDIDO_TABLE_NUMBER))
        const taxaEntrega = lerValorDecimal(INPUT_PEDIDO_DELIVERY_FEE)
        if (taxaEntrega !== undefined) {
            corpo.delivery_fee = taxaEntrega
        }
        adicionarSeDefinido(corpo, 'courier_name', lerTexto(INPUT_PEDIDO_COURIER))
        if (SELECT_MOTOBOY_MODAL_PEDIDO_ADMIN) {
            const cidVal = String(SELECT_MOTOBOY_MODAL_PEDIDO_ADMIN.value || '').trim()
            if (cidVal && /^\d+$/.test(cidVal)) {
                corpo.courier_id = Number(cidVal)
            } else if (idEdicao && ehIdPositivo(idEdicao)) {
                corpo.courier_id = null
            }
        }
        const estimadoTexto = lerTexto(INPUT_PEDIDO_ESTIMATED)
        if (estimadoTexto) {
            const dtEstimado = new Date(`${estimadoTexto}:00-03:00`)
            if (!Number.isNaN(dtEstimado.getTime())) {
                corpo.estimated_delivery_at = dtEstimado.toISOString()
            }
        }
        adicionarSeDefinido(corpo, 'notes', lerTexto(INPUT_PEDIDO_NOTES))

        if (idEdicao && ehIdPositivo(idEdicao)) {
            if (itensModalPedidoModificados && itensPayload.length > 0) {
                corpo.order_items = itensPayload
                delete corpo.order_items_id
            }
            if (totalPedidoEditadoManualmente || taxaEntrega === undefined) {
                adicionarSeDefinido(corpo, 'total_amount', lerValorDecimal(INPUT_PEDIDO_TOTAL))
            }
            const resEdicao = await requisicaoApi(`/pedidos/${Number(idEdicao)}`, {
                method: 'PUT',
                body: corpo,
                comAuth: true,
            })
            if (!resEdicao.ok) {
                mostrarMensagemElemento(
                    MENSAGEM_MODAL_PEDIDO,
                    resEdicao.erro || 'Não foi possível atualizar o pedido.',
                    'erro'
                )
                return
            }

            let textoSucesso = `Pedido #${Number(idEdicao)} atualizado.`
            if (resEdicao.dados && typeof resEdicao.dados.whatsappWarning === 'string' && resEdicao.dados.whatsappWarning.trim()) {
                textoSucesso = resEdicao.dados.whatsappWarning.trim()
            }
            limparFormularioPedido(false)
            fecharModalAdmin(MODAL_PEDIDO)
            mostrarMensagemAdmin(textoSucesso, 'sucesso')
            await Promise.all([carregarPedidos(), carregarDashboard(), carregarMenuItems()])
            return
        }

        if (itensPayload.length > 0) {
            corpo.order_items = itensPayload
            delete corpo.order_items_id
        } else {
            adicionarSeDefinido(corpo, 'quantity', lerValorInteiro(INPUT_PEDIDO_QUANTITY))
        }
        const resCriacao = await requisicaoApi('/pedidos', {
            method: 'POST',
            body: corpo,
            comAuth: true,
        })
        if (!resCriacao.ok) {
            mostrarMensagemElemento(
                MENSAGEM_MODAL_PEDIDO,
                resCriacao.erro || 'Não foi possível criar o pedido.',
                'erro'
            )
            return
        }

        limparFormularioPedido(false)
        fecharModalAdmin(MODAL_PEDIDO)
        mostrarMensagemAdmin('Pedido criado com sucesso!', 'sucesso')
        await Promise.all([carregarPedidos(), carregarDashboard(), carregarMenuItems()])
        } finally {
            enviandoPedidoModal = false
            if (btnSubmitPedido) btnSubmitPedido.disabled = false
        }
    })
}

if (BTN_RECARREGAR_CARDAPIO) BTN_RECARREGAR_CARDAPIO.addEventListener('click', carregarMenuItems)
if (BTN_LIMPAR_MENU) {
    BTN_LIMPAR_MENU.addEventListener('click', () => {
        if (FORM_MENU_ITEM && typeof FORM_MENU_ITEM.reset === 'function') FORM_MENU_ITEM.reset()
    })
}

if (FORM_MENU_ITEM) {
    FORM_MENU_ITEM.addEventListener('submit', async (evento) => {
        evento.preventDefault()
        const corpo = {}

        adicionarSeDefinido(corpo, 'name', lerTexto(INPUT_MENU_NAME))
        adicionarSeDefinido(corpo, 'category', lerTexto(INPUT_MENU_CATEGORY))
        adicionarSeDefinido(corpo, 'price', lerValorDecimal(INPUT_MENU_PRICE))
        adicionarSeDefinido(corpo, 'quantity', lerValorInteiro(INPUT_MENU_QUANTITY))
        adicionarSeDefinido(corpo, 'stock', lerValorInteiro(INPUT_MENU_STOCK))
        adicionarSeDefinido(corpo, 'ingredients', lerTexto(INPUT_MENU_INGREDIENTS))
        adicionarSeDefinido(corpo, 'description', lerTexto(INPUT_MENU_DESCRIPTION))
        adicionarSeDefinido(corpo, 'image_url', lerTexto(INPUT_MENU_IMAGE_URL))
        if (CHECK_MENU_IS_FEATURED) {
            corpo.is_featured = Boolean(CHECK_MENU_IS_FEATURED.checked)
        }
        adicionarSeDefinido(corpo, 'featured_order', lerValorInteiro(INPUT_MENU_FEATURED_ORDER))

        await executarAcaoAdmin(
            '/menu',
            { method: 'POST', body: corpo },
            'Prato cadastrado com sucesso!',
            async () => {
                if (typeof FORM_MENU_ITEM.reset === 'function') FORM_MENU_ITEM.reset()
                await carregarMenuItems()
            }
        )
    })
}

if (BTN_FECHAR_MODAL_EDITAR_MENU_ITEM) {
    BTN_FECHAR_MODAL_EDITAR_MENU_ITEM.addEventListener('click', () => {
        fecharModalAdmin(MODAL_EDITAR_MENU_ITEM)
    })
}

if (BTN_ADICIONAR_GRUPO_COMPLEMENTO_MODAL) {
    BTN_ADICIONAR_GRUPO_COMPLEMENTO_MODAL.addEventListener('click', () => {
        gruposEdicaoMenu.push({
            label: '',
            piece_count: 5,
            group_mode: 'swap_free',
            default_option_id: null,
            allow_remove: true,
            extra_unit_price: null,
            sort_order: gruposEdicaoMenu.length + 1,
        })
        renderizarGruposComplementoModal()
    })
}

if (FORM_EDITAR_MENU_ITEM) {
    FORM_EDITAR_MENU_ITEM.addEventListener('submit', async (evento) => {
        evento.preventDefault()
        mostrarMensagemElemento(MENSAGEM_MODAL_EDITAR_MENU_ITEM, '', null)
        mostrarMensagemAdmin('', null)

        const idEdicao = lerTexto(INPUT_EDIT_MENU_ID)
        if (!ehIdPositivo(idEdicao)) {
            mostrarMensagemElemento(MENSAGEM_MODAL_EDITAR_MENU_ITEM, 'Item do cardápio inválido para edição.', 'erro')
            return
        }

        const corpo = {}
        adicionarSeDefinido(corpo, 'name', lerTexto(INPUT_EDIT_MENU_NAME))
        adicionarSeDefinido(corpo, 'category', lerTexto(INPUT_EDIT_MENU_CATEGORY))
        adicionarSeDefinido(corpo, 'price', lerValorDecimal(INPUT_EDIT_MENU_PRICE))
        adicionarSeDefinido(corpo, 'quantity', lerValorInteiro(INPUT_EDIT_MENU_QUANTITY))
        adicionarSeDefinido(corpo, 'stock', lerValorInteiro(INPUT_EDIT_MENU_STOCK))
        adicionarSeDefinido(corpo, 'ingredients', lerTexto(INPUT_EDIT_MENU_INGREDIENTS))
        adicionarSeDefinido(corpo, 'description', lerTexto(INPUT_EDIT_MENU_DESCRIPTION))
        if (CHECK_EDIT_MENU_IS_FEATURED) {
            corpo.is_featured = Boolean(CHECK_EDIT_MENU_IS_FEATURED.checked)
        }
        const featOrderVal = lerValorInteiro(INPUT_EDIT_MENU_FEATURED_ORDER)
        if (featOrderVal !== undefined) {
            corpo.featured_order = featOrderVal
        }

        const res = await requisicaoApi(`/menu/${Number(idEdicao)}`, {
            method: 'PUT',
            body: corpo,
            comAuth: true,
        })
        if (!res.ok) {
            mostrarMensagemElemento(
                MENSAGEM_MODAL_EDITAR_MENU_ITEM,
                res.erro || 'Não foi possível atualizar o prato.',
                'erro'
            )
            return
        }

        if (LISTA_GRUPOS_COMPLEMENTO_MODAL) {
            const gruposLimpos = gruposEdicaoMenu
                .filter((g) => String(g.label || '').trim().length > 0)
                .map((g, idx) => ({
                    label: String(g.label).trim(),
                    piece_count: Math.max(1, Number(g.piece_count || 1)),
                    group_mode: g.group_mode === 'base_paid_topping' ? 'base_paid_topping' : 'swap_free',
                    default_option_id: g.default_option_id ? Number(g.default_option_id) : null,
                    allow_remove: g.allow_remove !== false,
                    extra_unit_price: g.group_mode === 'base_paid_topping' ? 1.0 : null,
                    sort_order: idx + 1,
                }))
            const resGrupos = await requisicaoApi(`/menu/${Number(idEdicao)}/complement-groups`, {
                method: 'PUT',
                body: { groups: gruposLimpos },
                comAuth: true,
            })
            if (!resGrupos.ok && resGrupos.status !== 404) {
                mostrarMensagemElemento(
                    MENSAGEM_MODAL_EDITAR_MENU_ITEM,
                    resGrupos.erro || 'Prato salvo, mas houve erro ao salvar grupos de complementos.',
                    'erro'
                )
                return
            }
        }

        if (LISTA_PECAS_COMBO_MODAL) {
            const resPecas = await requisicaoApi(`/menu/${Number(idEdicao)}/units`, {
                method: 'PUT',
                body: { unit_ids: Array.from(pecasSelecionadasComboModal) },
                comAuth: true,
            })
            if (!resPecas.ok && resPecas.status !== 404) {
                mostrarMensagemElemento(
                    MENSAGEM_MODAL_EDITAR_MENU_ITEM,
                    resPecas.erro || 'Prato salvo, mas houve erro ao salvar peças vinculadas.',
                    'erro'
                )
                return
            }
        }

        fecharModalAdmin(MODAL_EDITAR_MENU_ITEM)
        mostrarMensagemAdmin(`Prato #${Number(idEdicao)} atualizado.`, 'sucesso')
        await Promise.all([carregarMenuItems(), carregarUnidades()])
    })
}

if (BTN_RECARREGAR_COMPLEMENTOS) {
    BTN_RECARREGAR_COMPLEMENTOS.addEventListener('click', carregarCatalogOptions)
}
if (BTN_LIMPAR_CATALOG_OPTION) {
    BTN_LIMPAR_CATALOG_OPTION.addEventListener('click', limparFormularioCatalogOption)
}
if (BTN_CANCELAR_EXCLUSAO_FORCADA_OPTION) {
    BTN_CANCELAR_EXCLUSAO_FORCADA_OPTION.addEventListener('click', () => {
        conflitoExclusaoOptionId = null
        if (AVISO_CONFLITO_EXCLUSAO_OPTION) AVISO_CONFLITO_EXCLUSAO_OPTION.hidden = true
    })
}
if (BTN_CONFIRMAR_EXCLUSAO_FORCADA_OPTION) {
    BTN_CONFIRMAR_EXCLUSAO_FORCADA_OPTION.addEventListener('click', async () => {
        if (!conflitoExclusaoOptionId) return
        const idAlvo = conflitoExclusaoOptionId
        await executarAcaoAdmin(
            `/catalog-options/${idAlvo}?force=true`,
            { method: 'DELETE' },
            `Opção #${idAlvo} desvinculada e excluída com sucesso.`,
            async () => {
                conflitoExclusaoOptionId = null
                if (AVISO_CONFLITO_EXCLUSAO_OPTION) AVISO_CONFLITO_EXCLUSAO_OPTION.hidden = true
                await Promise.all([carregarCatalogOptions(), carregarUnidades(), carregarMenuItems()])
            }
        )
    })
}
if (FORM_CATALOG_OPTION) {
    FORM_CATALOG_OPTION.addEventListener('submit', async (evento) => {
        evento.preventDefault()
        const tipo = SELECT_CATALOG_OPTION_TYPE ? SELECT_CATALOG_OPTION_TYPE.value : 'piece_complement'
        const nome = lerTexto(INPUT_CATALOG_OPTION_NAME)
        if (!nome) {
            mostrarMensagemAdmin('Informe o nome da opção de catálogo.', 'erro')
            return
        }
        const corpo = {
            type: tipo,
            name: nome,
            price: lerValorDecimal(INPUT_CATALOG_OPTION_PRICE) ?? 0,
            sort_order: lerValorInteiro(INPUT_CATALOG_OPTION_SORT) ?? 0,
        }
        await executarAcaoAdmin(
            '/catalog-options',
            { method: 'POST', body: corpo },
            `Opção "${nome}" cadastrada com sucesso!`,
            async () => {
                limparFormularioCatalogOption()
                if (GAVETA_FORM_CATALOG_OPTION) GAVETA_FORM_CATALOG_OPTION.open = false
                await Promise.all([carregarCatalogOptions(), carregarUnidades(), carregarMenuItems()])
            }
        )
    })
}
if (BTN_FECHAR_MODAL_EDITAR_CATALOG_OPTION) {
    BTN_FECHAR_MODAL_EDITAR_CATALOG_OPTION.addEventListener('click', () => {
        fecharModalAdmin(MODAL_EDITAR_CATALOG_OPTION)
    })
}
if (FORM_EDITAR_CATALOG_OPTION) {
    FORM_EDITAR_CATALOG_OPTION.addEventListener('submit', async (evento) => {
        evento.preventDefault()
        mostrarMensagemElemento(MENSAGEM_MODAL_EDITAR_CATALOG_OPTION, '', null)
        const idOpt = lerTexto(INPUT_EDIT_CATALOG_OPTION_ID)
        if (!ehIdPositivo(idOpt)) {
            mostrarMensagemElemento(MENSAGEM_MODAL_EDITAR_CATALOG_OPTION, 'Opção inválida para edição.', 'erro')
            return
        }
        const nome = lerTexto(INPUT_EDIT_CATALOG_OPTION_NAME)
        if (!nome) {
            mostrarMensagemElemento(MENSAGEM_MODAL_EDITAR_CATALOG_OPTION, 'Informe o nome da opção.', 'erro')
            return
        }
        const corpo = {
            type: SELECT_EDIT_CATALOG_OPTION_TYPE ? SELECT_EDIT_CATALOG_OPTION_TYPE.value : 'piece_complement',
            name: nome,
            price: lerValorDecimal(INPUT_EDIT_CATALOG_OPTION_PRICE) ?? 0,
            sort_order: lerValorInteiro(INPUT_EDIT_CATALOG_OPTION_SORT) ?? 0,
        }
        const res = await requisicaoApi(`/catalog-options/${Number(idOpt)}`, {
            method: 'PUT',
            body: corpo,
            comAuth: true,
        })
        if (!res.ok) {
            mostrarMensagemElemento(
                MENSAGEM_MODAL_EDITAR_CATALOG_OPTION,
                res.erro || 'Não foi possível atualizar a opção.',
                'erro'
            )
            return
        }
        fecharModalAdmin(MODAL_EDITAR_CATALOG_OPTION)
        mostrarMensagemAdmin(`Opção #${Number(idOpt)} atualizada.`, 'sucesso')
        await Promise.all([carregarCatalogOptions(), carregarUnidades(), carregarMenuItems()])
    })
}

if (BTN_RECARREGAR_IMAGENS) {
    BTN_RECARREGAR_IMAGENS.addEventListener('click', () => {
        filtroImagemPorPrato = null
        carregarMenuImages()
    })
}
if (BTN_LIMPAR_IMAGE) {
    BTN_LIMPAR_IMAGE.addEventListener('click', () => {
        if (FORM_MENU_IMAGE && typeof FORM_MENU_IMAGE.reset === 'function') FORM_MENU_IMAGE.reset()
        if (INPUT_IMAGE_ID) INPUT_IMAGE_ID.value = ''
        if (INPUT_IMAGE_FILE) INPUT_IMAGE_FILE.value = ''
        if (CHECK_IMAGE_PRIMARY) CHECK_IMAGE_PRIMARY.checked = false
    })
}

if (FORM_MENU_IMAGE) {
    FORM_MENU_IMAGE.addEventListener('submit', async (evento) => {
        evento.preventDefault()
        const idEdicao = lerTexto(INPUT_IMAGE_ID)
        const pratoId = lerTexto(INPUT_IMAGE_ITEM_ID)
        const ehPrincipal = Boolean(CHECK_IMAGE_PRIMARY && CHECK_IMAGE_PRIMARY.checked)
        const arquivoSelecionado =
            INPUT_IMAGE_FILE && INPUT_IMAGE_FILE.files && INPUT_IMAGE_FILE.files[0]
                ? INPUT_IMAGE_FILE.files[0]
                : null

        // Upload direto de arquivo (celular ou computador) para o prato escolhido
        if (arquivoSelecionado && !idEdicao) {
            mostrarMensagemAdmin('', null)
            if (!ehIdPositivo(pratoId)) {
                mostrarMensagemAdmin('Informe o ID do prato para enviar a foto.', 'erro')
                return
            }
            const resUpload = await enviarArquivoImagemApi(
                `/menu/${Number(pratoId)}/images/upload?is_primary=${ehPrincipal ? 'true' : 'false'}`,
                arquivoSelecionado
            )
            if (!resUpload.ok) {
                mostrarMensagemAdmin(resUpload.erro || 'Não foi possível enviar a foto.', 'erro')
                return
            }
            if (typeof FORM_MENU_IMAGE.reset === 'function') FORM_MENU_IMAGE.reset()
            if (INPUT_IMAGE_FILE) INPUT_IMAGE_FILE.value = ''
            if (CHECK_IMAGE_PRIMARY) CHECK_IMAGE_PRIMARY.checked = false
            mostrarMensagemAdmin('Foto enviada e salva com sucesso!', 'sucesso')
            await Promise.all([carregarMenuImages(), carregarMenuItems()])
            return
        }

        const corpo = {
            is_primary: ehPrincipal,
        }
        adicionarSeDefinido(corpo, 'url', lerTexto(INPUT_IMAGE_URL))

        if (idEdicao && ehIdPositivo(idEdicao)) {
            adicionarSeDefinido(corpo, 'menu_item_id', lerValorInteiro(INPUT_IMAGE_ITEM_ID))
            await executarAcaoAdmin(
                `/menu-images/${Number(idEdicao)}`,
                { method: 'PUT', body: corpo },
                `Imagem #${Number(idEdicao)} atualizada.`,
                async () => {
                    if (typeof FORM_MENU_IMAGE.reset === 'function') FORM_MENU_IMAGE.reset()
                    if (INPUT_IMAGE_ID) INPUT_IMAGE_ID.value = ''
                    if (CHECK_IMAGE_PRIMARY) CHECK_IMAGE_PRIMARY.checked = false
                    await Promise.all([carregarMenuImages(), carregarMenuItems()])
                }
            )
            return
        }

        let rotaCriacao = '/menu-images'
        if (pratoId && ehIdPositivo(pratoId)) {
            rotaCriacao = `/menu/${Number(pratoId)}/images`
        } else {
            adicionarSeDefinido(corpo, 'menu_item_id', lerValorInteiro(INPUT_IMAGE_ITEM_ID))
        }

        await executarAcaoAdmin(
            rotaCriacao,
            { method: 'POST', body: corpo },
            'Imagem salva com sucesso!',
            async () => {
                if (typeof FORM_MENU_IMAGE.reset === 'function') FORM_MENU_IMAGE.reset()
                if (CHECK_IMAGE_PRIMARY) CHECK_IMAGE_PRIMARY.checked = false
                await Promise.all([carregarMenuImages(), carregarMenuItems()])
            }
        )
    })
}

if (BTN_RECARREGAR_UNIDADES) BTN_RECARREGAR_UNIDADES.addEventListener('click', carregarUnidades)
if (BTN_LIMPAR_UNIDADE) {
    BTN_LIMPAR_UNIDADE.addEventListener('click', () => {
        if (FORM_UNIDADE && typeof FORM_UNIDADE.reset === 'function') FORM_UNIDADE.reset()
    })
}

if (FORM_UNIDADE) {
    FORM_UNIDADE.addEventListener('submit', async (evento) => {
        evento.preventDefault()
        const corpo = {}

        adicionarSeDefinido(corpo, 'name', lerTexto(INPUT_UNIDADE_NAME))
        adicionarSeDefinido(corpo, 'category', lerTexto(INPUT_UNIDADE_CATEGORY))
        adicionarSeDefinido(corpo, 'price', lerValorDecimal(INPUT_UNIDADE_PRICE))
        const urlFoto = lerTexto(INPUT_UNIDADE_IMAGE_URL)
        if (urlFoto) {
            corpo.image_url = urlFoto
        }
        const arquivoFoto =
            INPUT_UNIDADE_IMAGE_FILE && INPUT_UNIDADE_IMAGE_FILE.files && INPUT_UNIDADE_IMAGE_FILE.files[0]
                ? INPUT_UNIDADE_IMAGE_FILE.files[0]
                : null

        const res = await requisicaoApi('/units', {
            method: 'POST',
            body: corpo,
            comAuth: true,
        })
        if (!res.ok) {
            mostrarMensagemAdmin(res.erro || 'Não foi possível cadastrar a peça unitária.', 'erro')
            return
        }
        const novaId = res.dados && res.dados.id ? Number(res.dados.id) : 0
        let msgFinal = 'Peça unitária cadastrada!'
        if (arquivoFoto && novaId > 0) {
            const resUp = await enviarArquivoImagemApi(`/units/${novaId}/image/upload`, arquivoFoto)
            if (!resUp.ok) {
                msgFinal = `Peça cadastrada, mas a foto não pôde ser enviada: ${resUp.erro || 'tente novamente na edição.'}`
            } else {
                msgFinal = 'Peça unitária cadastrada com foto!'
            }
        }
        if (typeof FORM_UNIDADE.reset === 'function') FORM_UNIDADE.reset()
        if (INPUT_UNIDADE_IMAGE_FILE) INPUT_UNIDADE_IMAGE_FILE.value = ''
        if (GAVETA_FORM_UNIDADE) GAVETA_FORM_UNIDADE.open = false
        mostrarMensagemAdmin(msgFinal, arquivoFoto && msgFinal.includes('não pôde') ? 'erro' : 'sucesso')
        await Promise.all([carregarUnidades(), carregarMenuItems()])
    })
}
if (BTN_FECHAR_MODAL_EDITAR_UNIDADE) {
    BTN_FECHAR_MODAL_EDITAR_UNIDADE.addEventListener('click', () => {
        fecharModalAdmin(MODAL_EDITAR_UNIDADE)
    })
}
if (FORM_EDITAR_UNIDADE) {
    FORM_EDITAR_UNIDADE.addEventListener('submit', async (evento) => {
        evento.preventDefault()
        mostrarMensagemElemento(MENSAGEM_MODAL_EDITAR_UNIDADE, '', null)
        const idEdicao = lerTexto(INPUT_EDIT_UNIDADE_ID)
        if (!ehIdPositivo(idEdicao)) {
            mostrarMensagemElemento(MENSAGEM_MODAL_EDITAR_UNIDADE, 'Peça inválida para edição.', 'erro')
            return
        }
        const corpo = {}
        adicionarSeDefinido(corpo, 'name', lerTexto(INPUT_EDIT_UNIDADE_NAME))
        adicionarSeDefinido(corpo, 'category', lerTexto(INPUT_EDIT_UNIDADE_CATEGORY))
        adicionarSeDefinido(corpo, 'price', lerValorDecimal(INPUT_EDIT_UNIDADE_PRICE))

        const removerFoto = Boolean(CHECK_EDIT_UNIDADE_REMOVER_FOTO && CHECK_EDIT_UNIDADE_REMOVER_FOTO.checked)
        const urlFotoEdit = lerTexto(INPUT_EDIT_UNIDADE_IMAGE_URL)
        const arquivoFotoEdit =
            INPUT_EDIT_UNIDADE_IMAGE_FILE && INPUT_EDIT_UNIDADE_IMAGE_FILE.files && INPUT_EDIT_UNIDADE_IMAGE_FILE.files[0]
                ? INPUT_EDIT_UNIDADE_IMAGE_FILE.files[0]
                : null

        if (removerFoto && !arquivoFotoEdit) {
            corpo.image_url = null
        } else if (urlFotoEdit) {
            corpo.image_url = urlFotoEdit
        }

        const res = await requisicaoApi(`/units/${Number(idEdicao)}`, {
            method: 'PUT',
            body: corpo,
            comAuth: true,
        })
        if (!res.ok) {
            mostrarMensagemElemento(
                MENSAGEM_MODAL_EDITAR_UNIDADE,
                res.erro || 'Não foi possível atualizar a peça.',
                'erro'
            )
            return
        }

        if (arquivoFotoEdit) {
            const resUpload = await enviarArquivoImagemApi(
                `/units/${Number(idEdicao)}/image/upload`,
                arquivoFotoEdit
            )
            if (!resUpload.ok) {
                mostrarMensagemElemento(
                    MENSAGEM_MODAL_EDITAR_UNIDADE,
                    resUpload.erro || 'Dados atualizados, mas não foi possível enviar a foto.',
                    'erro'
                )
                await Promise.all([carregarUnidades(), carregarMenuItems()])
                return
            }
        }

        if (INPUT_EDIT_UNIDADE_IMAGE_FILE) INPUT_EDIT_UNIDADE_IMAGE_FILE.value = ''
        fecharModalAdmin(MODAL_EDITAR_UNIDADE)
        mostrarMensagemAdmin(`Peça #${Number(idEdicao)} atualizada.`, 'sucesso')
        await Promise.all([carregarUnidades(), carregarMenuItems()])
    })
}

function ehCargoEntregaAdmin(cargo) {
    const texto = String(cargo || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .trim()
    if (!texto) return true
    return (
        texto.includes('motoboy') ||
        texto.includes('entregador') ||
        texto.includes('delivery') ||
        texto.includes('motoqueiro')
    )
}

function obterDataHojeIsoBrt() {
    try {
        return new Intl.DateTimeFormat('en-CA', {
            timeZone: 'America/Sao_Paulo',
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
        }).format(new Date())
    } catch (_err) {
        return new Date().toISOString().slice(0, 10)
    }
}

function converterValorMonetarioInput(textoBruto) {
    const limpo = String(textoBruto || '')
        .trim()
        .replace(/^R\$\s*/i, '')
        .replace(/\./g, '')
        .replace(',', '.')
    if (!limpo) return 0
    const num = Number(limpo)
    if (!Number.isFinite(num)) return NaN
    return Number(num.toFixed(2))
}

function obterIdMotoboyPadraoAdmin() {
    const padrao = motoboysEmCache.find(
        (m) => m && m.is_default === true && m.is_active !== false && ehCargoEntregaAdmin(m.role_title)
    )
    return padrao ? String(padrao.id) : ''
}

function preencherSelectMotoboyAdmin(selectEl, courierIdPreferido) {
    if (!selectEl) return
    const ativos = motoboysEmCache.filter((m) => m.is_active !== false && ehCargoEntregaAdmin(m.role_title))
    const valorAlvo = courierIdPreferido !== undefined ? String(courierIdPreferido || '') : String(selectEl.value || '')
    selectEl.replaceChildren()

    const optVazio = document.createElement('option')
    optVazio.value = ''
    optVazio.textContent = 'Sem motoboy atribuído'
    selectEl.appendChild(optVazio)

    let achou = false
    for (const m of ativos) {
        const opt = document.createElement('option')
        opt.value = String(m.id)
        opt.textContent = m.is_default ? `${m.name} (Padrão)` : String(m.name || `Motoboy #${m.id}`)
        if (valorAlvo && String(m.id) === valorAlvo) {
            achou = true
        }
        selectEl.appendChild(opt)
    }
    selectEl.value = valorAlvo && achou ? valorAlvo : ''
}

function abrirModalDiariaColaborador(colab) {
    if (!MODAL_DIARIA_COLABORADOR) return
    if (INPUT_DIARIA_COLAB_ID) INPUT_DIARIA_COLAB_ID.value = String(colab.id || '')
    if (TITULO_MODAL_DIARIA_COLAB) {
        TITULO_MODAL_DIARIA_COLAB.textContent = `Registrar diária e bônus — ${colab.name}`
    }
    if (INPUT_DIARIA_COLAB_DATA) INPUT_DIARIA_COLAB_DATA.value = obterDataHojeIsoBrt()
    if (INPUT_DIARIA_COLAB_VALOR) {
        INPUT_DIARIA_COLAB_VALOR.value = Number(colab.daily_rate || 0).toFixed(2).replace('.', ',')
    }
    if (INPUT_DIARIA_COLAB_BONUS) INPUT_DIARIA_COLAB_BONUS.value = '0,00'
    if (INPUT_DIARIA_COLAB_OBS) INPUT_DIARIA_COLAB_OBS.value = ''
    abrirModalAdmin(MODAL_DIARIA_COLABORADOR, MENSAGEM_MODAL_DIARIA_COLAB)
}

function abrirModalPagamentoColaborador(colab) {
    if (!MODAL_PAGAMENTO_COLABORADOR) return
    const saldos = colab.payable_summary || {}
    const pendente = Math.max(0, Number(saldos.pending_amount || 0))
    const pago = Number(saldos.paid_amount || 0)
    const ganho = Number(saldos.total_earned || 0)

    if (INPUT_PAGAMENTO_COLAB_ID) INPUT_PAGAMENTO_COLAB_ID.value = String(colab.id || '')
    if (TITULO_MODAL_PAGAMENTO_COLAB) {
        TITULO_MODAL_PAGAMENTO_COLAB.textContent = `Registrar pagamento — ${colab.name}`
    }
    if (RESUMO_SALDO_PAGAMENTO_COLAB) {
        RESUMO_SALDO_PAGAMENTO_COLAB.textContent =
            `Total ganho: ${formatarMoeda(ganho)} · Já pago: ${formatarMoeda(pago)} · Pendente (A Pagar): ${formatarMoeda(pendente)}`
    }
    if (INPUT_PAGAMENTO_COLAB_DATA) INPUT_PAGAMENTO_COLAB_DATA.value = obterDataHojeIsoBrt()
    if (INPUT_PAGAMENTO_COLAB_VALOR) {
        INPUT_PAGAMENTO_COLAB_VALOR.value = pendente > 0 ? pendente.toFixed(2).replace('.', ',') : ''
    }
    if (SELECT_PAGAMENTO_COLAB_METODO) SELECT_PAGAMENTO_COLAB_METODO.value = 'Dinheiro'
    if (INPUT_PAGAMENTO_COLAB_OBS) INPUT_PAGAMENTO_COLAB_OBS.value = ''
    abrirModalAdmin(MODAL_PAGAMENTO_COLABORADOR, MENSAGEM_MODAL_PAGAMENTO_COLAB)
}

async function abrirModalEditarMotoboy(motoboy) {
    if (INPUT_EDIT_MOTOBOY_ID) INPUT_EDIT_MOTOBOY_ID.value = String(motoboy.id || '')
    if (INPUT_EDIT_MOTOBOY_NAME) INPUT_EDIT_MOTOBOY_NAME.value = motoboy.name || ''
    if (INPUT_EDIT_MOTOBOY_ROLE) INPUT_EDIT_MOTOBOY_ROLE.value = motoboy.role_title || 'Motoboy'
    if (INPUT_EDIT_MOTOBOY_DAILY_RATE) {
        INPUT_EDIT_MOTOBOY_DAILY_RATE.value = Number(motoboy.daily_rate || 0).toFixed(2).replace('.', ',')
    }
    if (INPUT_EDIT_MOTOBOY_PHONE) INPUT_EDIT_MOTOBOY_PHONE.value = motoboy.phone || ''
    if (INPUT_EDIT_MOTOBOY_NOTES) INPUT_EDIT_MOTOBOY_NOTES.value = motoboy.notes || ''
    if (CHECK_EDIT_MOTOBOY_IS_ACTIVE) CHECK_EDIT_MOTOBOY_IS_ACTIVE.checked = motoboy.is_active !== false
    if (CHECK_EDIT_MOTOBOY_IS_DEFAULT) CHECK_EDIT_MOTOBOY_IS_DEFAULT.checked = Boolean(motoboy.is_default)
    if (TITULO_MODAL_EDITAR_MOTOBOY) {
        TITULO_MODAL_EDITAR_MOTOBOY.textContent = `Editar colaborador #${motoboy.id}`
    }
    const saldos = motoboy.payable_summary || {}
    if (RESUMO_HISTORICO_MOTOBOY_MODAL) {
        RESUMO_HISTORICO_MOTOBOY_MODAL.textContent =
            `Ganho total: ${formatarMoeda(saldos.total_earned || motoboy.total_received_amount || 0)} · Já pago: ${formatarMoeda(saldos.paid_amount || 0)} · Pendente (A Pagar): ${formatarMoeda(saldos.pending_amount || 0)}`
    }
    if (LISTA_DIARIAS_COLAB_MODAL) {
        LISTA_DIARIAS_COLAB_MODAL.replaceChildren(criarTexto('p', 'Carregando diárias...', 'admin__vazio'))
    }
    if (LISTA_PAGAMENTOS_COLAB_MODAL) {
        LISTA_PAGAMENTOS_COLAB_MODAL.replaceChildren(criarTexto('p', 'Carregando pagamentos...', 'admin__vazio'))
    }
    if (LISTA_ENTREGAS_MOTOBOY_MODAL) {
        LISTA_ENTREGAS_MOTOBOY_MODAL.replaceChildren(
            criarTexto('p', 'Carregando entregas...', 'admin__vazio')
        )
    }
    abrirModalAdmin(MODAL_EDITAR_MOTOBOY, MENSAGEM_MODAL_EDITAR_MOTOBOY)

    const res = await requisicaoApi(`/couriers/${Number(motoboy.id)}`, { method: 'GET', comAuth: true })
    if (!res.ok || !res.dados) {
        if (LISTA_DIARIAS_COLAB_MODAL) {
            LISTA_DIARIAS_COLAB_MODAL.replaceChildren(criarTexto('p', 'Não foi possível carregar as diárias.', 'admin__vazio'))
        }
        if (LISTA_PAGAMENTOS_COLAB_MODAL) {
            LISTA_PAGAMENTOS_COLAB_MODAL.replaceChildren(criarTexto('p', 'Não foi possível carregar os pagamentos.', 'admin__vazio'))
        }
        if (LISTA_ENTREGAS_MOTOBOY_MODAL) {
            LISTA_ENTREGAS_MOTOBOY_MODAL.replaceChildren(
                criarTexto('p', 'Não foi possível carregar o histórico de entregas.', 'admin__vazio')
            )
        }
        return
    }

    if (LISTA_DIARIAS_COLAB_MODAL) {
        LISTA_DIARIAS_COLAB_MODAL.replaceChildren()
        const diarias = Array.isArray(res.dados.work_logs) ? res.dados.work_logs : []
        if (diarias.length === 0) {
            LISTA_DIARIAS_COLAB_MODAL.appendChild(
                criarTexto('p', 'Nenhuma diária registrada para este colaborador ainda.', 'admin__vazio')
            )
        } else {
            for (const wl of diarias) {
                const cardWl = document.createElement('article')
                cardWl.className = 'admin__card'
                const topoWl = document.createElement('div')
                topoWl.className = 'admin__card__topo'
                topoWl.appendChild(criarTexto('strong', formatarDataBrCurta(wl.work_date)))
                const bonusTxt = Number(wl.bonus_amount || 0) > 0 ? ` + Bônus ${formatarMoeda(wl.bonus_amount)}` : ''
                topoWl.appendChild(criarTexto('span', `Diária ${formatarMoeda(wl.daily_rate)}${bonusTxt}`, 'dashboard__metrica__num'))
                cardWl.appendChild(topoWl)
                if (wl.notes) {
                    cardWl.appendChild(criarTexto('p', String(wl.notes), 'admin__card__texto'))
                }
                const acoesWl = document.createElement('div')
                acoesWl.className = 'admin__card__acoes'
                acoesWl.appendChild(
                    criarBotaoAcao('Remover diária', 'admin__btn--perigo', async () => {
                        await executarAcaoAdmin(
                            `/couriers/${Number(motoboy.id)}/work-logs/${Number(wl.id)}`,
                            { method: 'DELETE' },
                            'Diária removida com sucesso.',
                            async () => {
                                await carregarMotoboys()
                                const atualizado = motoboysEmCache.find((c) => Number(c.id) === Number(motoboy.id))
                                if (atualizado) abrirModalEditarMotoboy(atualizado)
                            }
                        )
                    })
                )
                cardWl.appendChild(acoesWl)
                LISTA_DIARIAS_COLAB_MODAL.appendChild(cardWl)
            }
        }
    }

    if (LISTA_PAGAMENTOS_COLAB_MODAL) {
        LISTA_PAGAMENTOS_COLAB_MODAL.replaceChildren()
        const pags = Array.isArray(res.dados.payments) ? res.dados.payments : []
        if (pags.length === 0) {
            LISTA_PAGAMENTOS_COLAB_MODAL.appendChild(
                criarTexto('p', 'Nenhum pagamento registrado para este colaborador ainda.', 'admin__vazio')
            )
        } else {
            for (const pg of pags) {
                const cardPg = document.createElement('article')
                cardPg.className = 'admin__card'
                const topoPg = document.createElement('div')
                topoPg.className = 'admin__card__topo'
                topoPg.appendChild(criarTexto('strong', `${formatarDataBrCurta(pg.payment_date)} · ${pg.payment_method || 'Dinheiro'}`))
                topoPg.appendChild(criarTexto('span', formatarMoeda(pg.amount || 0), 'dashboard__metrica__num'))
                cardPg.appendChild(topoPg)
                if (pg.notes) {
                    cardPg.appendChild(criarTexto('p', String(pg.notes), 'admin__card__texto'))
                }
                const acoesPg = document.createElement('div')
                acoesPg.className = 'admin__card__acoes'
                acoesPg.appendChild(
                    criarBotaoAcao('Estornar pagamento', 'admin__btn--perigo', async () => {
                        await executarAcaoAdmin(
                            `/couriers/${Number(motoboy.id)}/payments/${Number(pg.id)}`,
                            { method: 'DELETE' },
                            'Pagamento estornado. Saldo pendente atualizado.',
                            async () => {
                                await carregarMotoboys()
                                const atualizado = motoboysEmCache.find((c) => Number(c.id) === Number(motoboy.id))
                                if (atualizado) abrirModalEditarMotoboy(atualizado)
                            }
                        )
                    })
                )
                cardPg.appendChild(acoesPg)
                LISTA_PAGAMENTOS_COLAB_MODAL.appendChild(cardPg)
            }
        }
    }

    if (!LISTA_ENTREGAS_MOTOBOY_MODAL) return
    LISTA_ENTREGAS_MOTOBOY_MODAL.replaceChildren()
    const entregas = Array.isArray(res.dados.deliveries) ? res.dados.deliveries : []
    if (entregas.length === 0) {
        LISTA_ENTREGAS_MOTOBOY_MODAL.appendChild(
            criarTexto('p', 'Nenhuma entrega vinculada a este colaborador ainda.', 'admin__vazio')
        )
        return
    }
    for (const ent of entregas) {
        const cardEnt = document.createElement('article')
        cardEnt.className = 'admin__card'
        const topoEnt = document.createElement('div')
        topoEnt.className = 'admin__card__topo'
        topoEnt.appendChild(criarTexto('strong', `Pedido #${ent.id}`))
        topoEnt.appendChild(criarTexto('span', String(ent.status || ''), 'admin__badge'))
        cardEnt.appendChild(topoEnt)
        const dataFmt = ent.order_date ? formatarDataHoraCurtaBrt(ent.order_date) : '-'
        const taxaTxt = ent.delivery_fee_to_be_arranged && Number(ent.delivery_fee || 0) <= 0
            ? 'A combinar'
            : formatarMoeda(ent.delivery_fee || 0)
        cardEnt.appendChild(
            criarTexto(
                'p',
                `${dataFmt} · ${ent.neighborhood || ent.delivery_address || 'Endereço não informado'} · Taxa: ${taxaTxt}`,
                'admin__card__texto'
            )
        )
        LISTA_ENTREGAS_MOTOBOY_MODAL.appendChild(cardEnt)
    }
}

function atualizarOpcoesCargoColaboradores(lista) {
    if (!FILTRO_CARGO_COLABORADORES) return
    const atual = FILTRO_CARGO_COLABORADORES.value || ''
    const cargos = Array.from(
        new Set(
            (Array.isArray(lista) ? lista : [])
                .map((c) => String((c && c.role_title) || 'Motoboy').trim())
                .filter(Boolean)
        )
    ).sort((a, b) => a.localeCompare(b, 'pt-BR'))

    FILTRO_CARGO_COLABORADORES.replaceChildren()
    const optTodos = document.createElement('option')
    optTodos.value = ''
    optTodos.textContent = 'Todos os cargos'
    FILTRO_CARGO_COLABORADORES.appendChild(optTodos)
    for (const cargo of cargos) {
        const opt = document.createElement('option')
        opt.value = cargo
        opt.textContent = cargo
        FILTRO_CARGO_COLABORADORES.appendChild(opt)
    }
    FILTRO_CARGO_COLABORADORES.value = cargos.includes(atual) ? atual : ''
}

function renderizarResumoETabelaAPagar(lista) {
    const itens = Array.isArray(lista) ? lista : []

    if (RESUMO_COLABORADORES_CARDS) {
        RESUMO_COLABORADORES_CARDS.replaceChildren()
        let totalDias = 0
        let totalDiarias = 0
        let totalTaxas = 0
        let totalBonus = 0
        let totalPeriodo = 0
        let totalPendente = 0
        let totalPago = 0

        for (const c of itens) {
            const per = c.period_summary || {}
            const pay = c.payable_summary || {}
            totalDias += Number(per.worked_days || 0)
            totalDiarias += Number(per.daily_total || 0)
            totalTaxas += Number(per.delivery_fees_total !== undefined ? per.delivery_fees_total : (c.total_received_amount || 0))
            totalBonus += Number(per.bonus_total || 0)
            totalPeriodo += Number(per.total_earnings !== undefined ? per.total_earnings : (c.total_received_amount || 0))
            totalPendente += Number(pay.pending_amount || 0)
            totalPago += Number(pay.paid_amount || 0)
        }

        RESUMO_COLABORADORES_CARDS.appendChild(
            criarCardMetricaDashboard(
                'Pendente (A Pagar)',
                formatarMoeda(totalPendente),
                `Já pago no histórico: ${formatarMoeda(totalPago)}`,
                totalPendente > 0 ? 'warn' : 'hero'
            )
        )
        RESUMO_COLABORADORES_CARDS.appendChild(
            criarCardMetricaDashboard(
                'Ganhos no período',
                formatarMoeda(totalPeriodo),
                `${totalDias} dia(s) trabalhado(s) na equipe`,
                'hero'
            )
        )
        RESUMO_COLABORADORES_CARDS.appendChild(
            criarCardMetricaDashboard(
                'Diárias no período',
                formatarMoeda(totalDiarias),
                `Bônus: ${formatarMoeda(totalBonus)}`
            )
        )
        RESUMO_COLABORADORES_CARDS.appendChild(
            criarCardMetricaDashboard(
                'Taxas de entrega',
                formatarMoeda(totalTaxas),
                'Entregas confirmadas no período'
            )
        )
    }

    if (TABELA_A_PAGAR_COLABORADORES) {
        TABELA_A_PAGAR_COLABORADORES.replaceChildren()
        if (itens.length === 0) {
            const trVazio = document.createElement('tr')
            const tdVazio = document.createElement('td')
            tdVazio.setAttribute('colspan', '8')
            tdVazio.textContent = 'Nenhum colaborador encontrado para os filtros selecionados.'
            trVazio.appendChild(tdVazio)
            TABELA_A_PAGAR_COLABORADORES.appendChild(trVazio)
            return
        }

        for (const c of itens) {
            const per = c.period_summary || {}
            const pay = c.payable_summary || {}
            const pendente = Number(pay.pending_amount || 0)

            const tr = document.createElement('tr')
            const colunas = [
                String(c.name || ''),
                String(c.role_title || 'Motoboy'),
                formatarMoeda(c.daily_rate || 0),
                formatarMoeda(per.total_earnings || 0),
                formatarMoeda(pay.total_earned || 0),
                formatarMoeda(pay.paid_amount || 0),
            ]
            for (const texto of colunas) {
                const td = document.createElement('td')
                td.textContent = texto
                tr.appendChild(td)
            }

            const tdPendente = document.createElement('td')
            tdPendente.className = pendente > 0 ? 'colab__saldo--pendente' : 'colab__saldo--quitado'
            tdPendente.textContent = formatarMoeda(pendente)
            tr.appendChild(tdPendente)

            const tdAcao = document.createElement('td')
            const btnPagar = document.createElement('button')
            btnPagar.type = 'button'
            btnPagar.className = 'container__botao container__botao--secundario btn-registrar-pagamento colab__btn-tabela'
            btnPagar.textContent = pendente > 0 ? 'Registrar pagamento' : 'Lançar adiantamento'
            btnPagar.addEventListener('click', () => abrirModalPagamentoColaborador(c))
            tdAcao.appendChild(btnPagar)
            tr.appendChild(tdAcao)

            TABELA_A_PAGAR_COLABORADORES.appendChild(tr)
        }
    }
}

function renderizarMotoboys(lista) {
    renderizarResumoETabelaAPagar(lista)
    if (!LISTA_MOTOBOYS) return
    LISTA_MOTOBOYS.replaceChildren()

    if (!Array.isArray(lista) || lista.length === 0) {
        LISTA_MOTOBOYS.appendChild(
            criarTexto(
                'p',
                'Nenhum colaborador encontrado. Use "+ Cadastrar novo colaborador" acima para adicionar.',
                'admin__vazio'
            )
        )
        return
    }

    for (const m of lista) {
        const ativo = m.is_active !== false
        const per = m.period_summary || {}
        const pay = m.payable_summary || {}
        const ehEntrega = ehCargoEntregaAdmin(m.role_title)
        const card = document.createElement('article')
        card.className = 'admin__card admin__card--clicavel'
        card.dataset.courierId = String(m.id)
        card.addEventListener('click', (evento) => {
            if (eventoVeioDeAcaoCard(evento, card)) return
            abrirModalEditarMotoboy(m)
        })

        const topo = document.createElement('div')
        topo.className = 'admin__card__topo'
        topo.appendChild(criarTexto('h4', `#${m.id} — ${m.name}`, 'admin__card__titulo'))
        topo.appendChild(criarTexto('span', String(m.role_title || 'Motoboy'), 'dashboard__tag__categoria'))
        if (m.is_default) {
            topo.appendChild(criarTexto('span', 'Padrão entregas', 'admin__badge admin__badge--confirmado'))
        }
        topo.appendChild(
            criarTexto(
                'span',
                ativo ? 'Ativo' : 'Inativo',
                ativo ? 'admin__badge admin__badge--confirmado' : 'admin__badge admin__badge--cancelado'
            )
        )
        card.appendChild(topo)

        const taxasMostrar = per.delivery_fees_total !== undefined ? per.delivery_fees_total : (m.total_received_amount || 0)
        const totalPerMostrar = per.total_earnings !== undefined ? per.total_earnings : (m.total_received_amount || 0)
        card.appendChild(
            criarTexto(
                'p',
                `Diária: ${formatarMoeda(m.daily_rate || 0)} | Dias trab.: ${Number(per.worked_days || 0)} (${formatarMoeda(per.daily_total || 0)}) | Taxas: ${formatarMoeda(taxasMostrar)} | Bônus: ${formatarMoeda(per.bonus_total || 0)} | Ganho no período: ${formatarMoeda(totalPerMostrar)}`,
                'admin__card__texto'
            )
        )
        card.appendChild(
            criarTexto(
                'p',
                `A Pagar (Pendente): ${formatarMoeda(pay.pending_amount || 0)} | Já pago: ${formatarMoeda(pay.paid_amount || 0)} | Entregas históricas: ${Number(m.total_deliveries || 0)}`,
                'admin__card__texto'
            )
        )
        if (m.phone || m.notes) {
            const detalhes = []
            if (m.phone) detalhes.push(`Tel: ${m.phone}`)
            if (m.notes) detalhes.push(m.notes)
            card.appendChild(criarTexto('p', detalhes.join(' · '), 'admin__card__texto'))
        }

        const acoes = document.createElement('div')
        acoes.className = 'admin__card__acoes'

        const btnPresenca = criarBotaoAcao(
            per.worked_today ? 'Presença marcada hoje' : 'Marcar presença hoje',
            'admin__btn--destaque btn-presenca-hoje',
            () => {
                executarAcaoAdmin(
                    `/couriers/${m.id}/work-logs`,
                    { method: 'POST', body: { work_date: obterDataHojeIsoBrt() } },
                    `Presença de hoje registrada para "${m.name}" (${formatarMoeda(m.daily_rate || 0)}).`,
                    async () => {
                        await carregarMotoboys()
                    }
                )
            }
        )
        if (per.worked_today || !ativo) {
            btnPresenca.disabled = true
        }
        acoes.appendChild(btnPresenca)

        acoes.appendChild(
            criarBotaoAcao('Diária / Bônus', '', () => {
                abrirModalDiariaColaborador(m)
            })
        )
        acoes.appendChild(
            criarBotaoAcao('Registrar pagamento', '', () => {
                abrirModalPagamentoColaborador(m)
            })
        )
        acoes.appendChild(
            criarBotaoAcao('Editar / Histórico', '', () => {
                abrirModalEditarMotoboy(m)
            })
        )
        if (ativo && ehEntrega && !m.is_default) {
            acoes.appendChild(
                criarBotaoAcao('Definir como padrão', '', () => {
                    executarAcaoAdmin(
                        `/couriers/${m.id}/default`,
                        { method: 'PATCH', body: { is_default: true } },
                        `"${m.name}" definido como motoboy padrão.`,
                        async () => {
                            await Promise.all([carregarMotoboys(), carregarPedidos()])
                        }
                    )
                })
            )
        }
        acoes.appendChild(
            criarBotaoAcao(ativo ? 'Pausar' : 'Reativar', '', () => {
                executarAcaoAdmin(
                    `/couriers/${m.id}/toggle`,
                    { method: 'PATCH', body: { is_active: !ativo } },
                    `Colaborador "${m.name}" ${ativo ? 'pausado' : 'reativado'}.`,
                    async () => {
                        await Promise.all([carregarMotoboys(), carregarPedidos()])
                    }
                )
            })
        )
        acoes.appendChild(
            criarBotaoAcao('Excluir', 'admin__btn--perigo', () => {
                executarAcaoAdmin(
                    `/couriers/${m.id}`,
                    { method: 'DELETE' },
                    `Colaborador #${m.id} removido. Histórico de pedidos preservado.`,
                    async () => {
                        await Promise.all([carregarMotoboys(), carregarPedidos(), carregarDashboard()])
                    }
                )
            })
        )
        card.appendChild(acoes)
        LISTA_MOTOBOYS.appendChild(card)
    }
}

function mostrarErroFiltroColaboradores(texto) {
    if (!MSG_ERRO_FILTRO_COLABORADORES) return
    if (!texto) {
        MSG_ERRO_FILTRO_COLABORADORES.textContent = ''
        MSG_ERRO_FILTRO_COLABORADORES.hidden = true
        return
    }
    MSG_ERRO_FILTRO_COLABORADORES.textContent = String(texto)
    MSG_ERRO_FILTRO_COLABORADORES.hidden = false
}

async function carregarMotoboys() {
    const params = []
    const periodo = FILTRO_PERIODO_COLABORADORES ? FILTRO_PERIODO_COLABORADORES.value : 'this_month'
    const dtIni = FILTRO_DATA_INICIO_COLABORADORES ? FILTRO_DATA_INICIO_COLABORADORES.value.trim() : ''
    const dtFim = FILTRO_DATA_FIM_COLABORADORES ? FILTRO_DATA_FIM_COLABORADORES.value.trim() : ''
    const statusSel = FILTRO_STATUS_COLABORADORES ? FILTRO_STATUS_COLABORADORES.value : 'all'

    if (dtIni && dtFim && dtIni > dtFim) {
        mostrarErroFiltroColaboradores('A data inicial (De) não pode ser maior que a data final (Até).')
        return
    }
    mostrarErroFiltroColaboradores('')

    if (dtIni || dtFim) {
        params.push('period=custom')
        params.push(`start_date=${encodeURIComponent(dtIni || dtFim)}`)
        params.push(`end_date=${encodeURIComponent(dtFim || dtIni)}`)
    } else if (periodo === 'custom') {
        mostrarErroFiltroColaboradores('Selecione ao menos uma data (De ou Até) para o período personalizado.')
        return
    } else if (periodo) {
        params.push(`period=${encodeURIComponent(periodo)}`)
    }
    if (statusSel === 'active') {
        params.push('active_only=true')
    }

    const sufixoQuery = params.length > 0 ? `?${params.join('&')}` : ''
    const res = await requisicaoApi(`/couriers${sufixoQuery}`, { method: 'GET', comAuth: true })
    if (!res.ok) {
        return
    }
    const todos = extrairLista(res.dados)
    motoboysEmCache = todos
    atualizarOpcoesCargoColaboradores(todos)

    const cargoFiltro = FILTRO_CARGO_COLABORADORES ? FILTRO_CARGO_COLABORADORES.value.trim() : ''
    const listaFiltrada = cargoFiltro
        ? todos.filter((c) => String(c.role_title || 'Motoboy').trim().toLowerCase() === cargoFiltro.toLowerCase())
        : todos

    renderizarMotoboys(listaFiltrada)
    preencherSelectMotoboyAdmin(
        SELECT_MOTOBOY_MODAL_PEDIDO_ADMIN,
        SELECT_MOTOBOY_MODAL_PEDIDO_ADMIN && SELECT_MOTOBOY_MODAL_PEDIDO_ADMIN.value
            ? SELECT_MOTOBOY_MODAL_PEDIDO_ADMIN.value
            : obterIdMotoboyPadraoAdmin()
    )
    if (pedidosEmCache.length > 0) {
        renderizarPedidos(pedidosEmCache)
    }
}

if (FILTRO_PERIODO_COLABORADORES) {
    FILTRO_PERIODO_COLABORADORES.addEventListener('change', () => {
        if (FILTRO_PERIODO_COLABORADORES.value !== 'custom') {
            if (FILTRO_DATA_INICIO_COLABORADORES) FILTRO_DATA_INICIO_COLABORADORES.value = ''
            if (FILTRO_DATA_FIM_COLABORADORES) FILTRO_DATA_FIM_COLABORADORES.value = ''
            carregarMotoboys()
        }
    })
}
if (FILTRO_DATA_INICIO_COLABORADORES) {
    FILTRO_DATA_INICIO_COLABORADORES.addEventListener('change', () => {
        if (FILTRO_PERIODO_COLABORADORES) FILTRO_PERIODO_COLABORADORES.value = 'custom'
        carregarMotoboys()
    })
}
if (FILTRO_DATA_FIM_COLABORADORES) {
    FILTRO_DATA_FIM_COLABORADORES.addEventListener('change', () => {
        if (FILTRO_PERIODO_COLABORADORES) FILTRO_PERIODO_COLABORADORES.value = 'custom'
        carregarMotoboys()
    })
}
if (FILTRO_CARGO_COLABORADORES) {
    FILTRO_CARGO_COLABORADORES.addEventListener('change', carregarMotoboys)
}
if (FILTRO_STATUS_COLABORADORES) {
    FILTRO_STATUS_COLABORADORES.addEventListener('change', carregarMotoboys)
}
if (BTN_RECARREGAR_MOTOBOYS) {
    BTN_RECARREGAR_MOTOBOYS.addEventListener('click', carregarMotoboys)
}
if (BTN_LIMPAR_MOTOBOY) {
    BTN_LIMPAR_MOTOBOY.addEventListener('click', () => {
        if (FORM_MOTOBOY && typeof FORM_MOTOBOY.reset === 'function') FORM_MOTOBOY.reset()
    })
}
if (FORM_MOTOBOY) {
    FORM_MOTOBOY.addEventListener('submit', async (evento) => {
        evento.preventDefault()
        const nome = lerTexto(INPUT_MOTOBOY_NAME)
        if (!nome) {
            mostrarMensagemAdmin('Informe o nome do colaborador.', 'erro')
            return
        }
        const cargo = lerTexto(INPUT_MOTOBOY_ROLE) || 'Motoboy'
        const diaria = converterValorMonetarioInput(lerTexto(INPUT_MOTOBOY_DAILY_RATE))
        if (!Number.isFinite(diaria) || diaria < 0) {
            mostrarMensagemAdmin('Informe um valor de diária válido (ex.: 100,00).', 'erro')
            return
        }
        const corpo = {
            name: nome,
            role_title: cargo,
            daily_rate: diaria,
            is_default: Boolean(CHECK_MOTOBOY_IS_DEFAULT && CHECK_MOTOBOY_IS_DEFAULT.checked),
        }
        adicionarSeDefinido(corpo, 'phone', lerTexto(INPUT_MOTOBOY_PHONE))
        adicionarSeDefinido(corpo, 'notes', lerTexto(INPUT_MOTOBOY_NOTES))

        await executarAcaoAdmin(
            '/couriers',
            { method: 'POST', body: corpo },
            `Colaborador "${nome}" cadastrado com sucesso!`,
            async () => {
                if (typeof FORM_MOTOBOY.reset === 'function') FORM_MOTOBOY.reset()
                if (GAVETA_FORM_MOTOBOY) GAVETA_FORM_MOTOBOY.open = false
                await Promise.all([carregarMotoboys(), carregarPedidos()])
            }
        )
    })
}
if (BTN_FECHAR_MODAL_EDITAR_MOTOBOY) {
    BTN_FECHAR_MODAL_EDITAR_MOTOBOY.addEventListener('click', () => {
        fecharModalAdmin(MODAL_EDITAR_MOTOBOY)
    })
}
if (FORM_EDITAR_MOTOBOY) {
    FORM_EDITAR_MOTOBOY.addEventListener('submit', async (evento) => {
        evento.preventDefault()
        mostrarMensagemElemento(MENSAGEM_MODAL_EDITAR_MOTOBOY, '', null)
        const idEdicao = lerTexto(INPUT_EDIT_MOTOBOY_ID)
        if (!ehIdPositivo(idEdicao)) {
            mostrarMensagemElemento(MENSAGEM_MODAL_EDITAR_MOTOBOY, 'Colaborador inválido para edição.', 'erro')
            return
        }
        const nome = lerTexto(INPUT_EDIT_MOTOBOY_NAME)
        if (!nome) {
            mostrarMensagemElemento(MENSAGEM_MODAL_EDITAR_MOTOBOY, 'Informe o nome do colaborador.', 'erro')
            return
        }
        const cargo = lerTexto(INPUT_EDIT_MOTOBOY_ROLE) || 'Motoboy'
        const diaria = converterValorMonetarioInput(lerTexto(INPUT_EDIT_MOTOBOY_DAILY_RATE))
        if (!Number.isFinite(diaria) || diaria < 0) {
            mostrarMensagemElemento(MENSAGEM_MODAL_EDITAR_MOTOBOY, 'Informe um valor de diária válido.', 'erro')
            return
        }
        const corpo = {
            name: nome,
            role_title: cargo,
            daily_rate: diaria,
            phone: lerTexto(INPUT_EDIT_MOTOBOY_PHONE) || null,
            notes: lerTexto(INPUT_EDIT_MOTOBOY_NOTES) || null,
            is_active: Boolean(CHECK_EDIT_MOTOBOY_IS_ACTIVE && CHECK_EDIT_MOTOBOY_IS_ACTIVE.checked),
            is_default: Boolean(CHECK_EDIT_MOTOBOY_IS_DEFAULT && CHECK_EDIT_MOTOBOY_IS_DEFAULT.checked),
        }
        const res = await requisicaoApi(`/couriers/${Number(idEdicao)}`, {
            method: 'PUT',
            body: corpo,
            comAuth: true,
        })
        if (!res.ok) {
            mostrarMensagemElemento(
                MENSAGEM_MODAL_EDITAR_MOTOBOY,
                res.erro || 'Não foi possível atualizar o colaborador.',
                'erro'
            )
            return
        }
        fecharModalAdmin(MODAL_EDITAR_MOTOBOY)
        mostrarMensagemAdmin(`Colaborador #${Number(idEdicao)} atualizado.`, 'sucesso')
        await Promise.all([carregarMotoboys(), carregarPedidos(), carregarDashboard()])
    })
}
if (BTN_FECHAR_MODAL_DIARIA_COLAB) {
    BTN_FECHAR_MODAL_DIARIA_COLAB.addEventListener('click', () => {
        fecharModalAdmin(MODAL_DIARIA_COLABORADOR)
    })
}
if (FORM_DIARIA_COLABORADOR) {
    FORM_DIARIA_COLABORADOR.addEventListener('submit', async (evento) => {
        evento.preventDefault()
        mostrarMensagemElemento(MENSAGEM_MODAL_DIARIA_COLAB, '', null)
        const cid = lerTexto(INPUT_DIARIA_COLAB_ID)
        if (!ehIdPositivo(cid)) return
        const dataTrab = lerTexto(INPUT_DIARIA_COLAB_DATA) || obterDataHojeIsoBrt()
        const valorDiaria = converterValorMonetarioInput(lerTexto(INPUT_DIARIA_COLAB_VALOR))
        const valorBonus = converterValorMonetarioInput(lerTexto(INPUT_DIARIA_COLAB_BONUS))
        if (!Number.isFinite(valorDiaria) || valorDiaria < 0 || !Number.isFinite(valorBonus) || valorBonus < 0) {
            mostrarMensagemElemento(MENSAGEM_MODAL_DIARIA_COLAB, 'Informe valores numéricos válidos para diária e bônus.', 'erro')
            return
        }
        const res = await requisicaoApi(`/couriers/${Number(cid)}/work-logs`, {
            method: 'POST',
            body: {
                work_date: dataTrab,
                daily_rate: valorDiaria,
                bonus_amount: valorBonus,
                notes: lerTexto(INPUT_DIARIA_COLAB_OBS) || null,
            },
            comAuth: true,
        })
        if (!res.ok) {
            mostrarMensagemElemento(MENSAGEM_MODAL_DIARIA_COLAB, res.erro || 'Não foi possível registrar a diária.', 'erro')
            return
        }
        fecharModalAdmin(MODAL_DIARIA_COLABORADOR)
        mostrarMensagemAdmin('Diária registrada com sucesso.', 'sucesso')
        await carregarMotoboys()
    })
}
if (BTN_FECHAR_MODAL_PAGAMENTO_COLAB) {
    BTN_FECHAR_MODAL_PAGAMENTO_COLAB.addEventListener('click', () => {
        fecharModalAdmin(MODAL_PAGAMENTO_COLABORADOR)
    })
}
if (FORM_PAGAMENTO_COLABORADOR) {
    FORM_PAGAMENTO_COLABORADOR.addEventListener('submit', async (evento) => {
        evento.preventDefault()
        mostrarMensagemElemento(MENSAGEM_MODAL_PAGAMENTO_COLAB, '', null)
        const cid = lerTexto(INPUT_PAGAMENTO_COLAB_ID)
        if (!ehIdPositivo(cid)) return
        const valorPago = converterValorMonetarioInput(lerTexto(INPUT_PAGAMENTO_COLAB_VALOR))
        if (!Number.isFinite(valorPago) || valorPago <= 0) {
            mostrarMensagemElemento(MENSAGEM_MODAL_PAGAMENTO_COLAB, 'Informe um valor de pagamento maior que zero.', 'erro')
            return
        }
        const res = await requisicaoApi(`/couriers/${Number(cid)}/payments`, {
            method: 'POST',
            body: {
                payment_date: lerTexto(INPUT_PAGAMENTO_COLAB_DATA) || obterDataHojeIsoBrt(),
                amount: valorPago,
                payment_method: SELECT_PAGAMENTO_COLAB_METODO ? SELECT_PAGAMENTO_COLAB_METODO.value : 'Dinheiro',
                notes: lerTexto(INPUT_PAGAMENTO_COLAB_OBS) || null,
            },
            comAuth: true,
        })
        if (!res.ok) {
            mostrarMensagemElemento(MENSAGEM_MODAL_PAGAMENTO_COLAB, res.erro || 'Não foi possível registrar o pagamento.', 'erro')
            return
        }
        fecharModalAdmin(MODAL_PAGAMENTO_COLABORADOR)
        mostrarMensagemAdmin(`Pagamento de ${formatarMoeda(valorPago)} registrado. Saldo pendente atualizado.`, 'sucesso')
        await carregarMotoboys()
    })
}

async function buscarCepAdmin(cepBruto, campos, chaveAlvo, elementoMensagemErro) {
    const cepLimpo = limparDigitos(cepBruto)
    if (cepLimpo.length !== 8) return null

    let reqAtual = 0
    if (chaveAlvo === true || chaveAlvo === 'cliente') {
        reqAtual = ++sequenciaCepCliente
    } else if (chaveAlvo === 'editCliente') {
        reqAtual = ++sequenciaCepEditCliente
    } else if (chaveAlvo === 'editEndereco') {
        reqAtual = ++sequenciaCepEditEndereco
    } else if (chaveAlvo === 'pdv') {
        reqAtual = ++sequenciaCepPdv
    } else if (chaveAlvo === 'pdvCliente') {
        reqAtual = ++sequenciaCepPdvCliente
    } else {
        reqAtual = ++sequenciaCepEndereco
    }

    const res = await requisicaoApi(`/cep/${cepLimpo}`, { method: 'GET' })
    let sequenciaAtual = sequenciaCepEndereco
    if (chaveAlvo === true || chaveAlvo === 'cliente') {
        sequenciaAtual = sequenciaCepCliente
    } else if (chaveAlvo === 'editCliente') {
        sequenciaAtual = sequenciaCepEditCliente
    } else if (chaveAlvo === 'editEndereco') {
        sequenciaAtual = sequenciaCepEditEndereco
    } else if (chaveAlvo === 'pdv') {
        sequenciaAtual = sequenciaCepPdv
    } else if (chaveAlvo === 'pdvCliente') {
        sequenciaAtual = sequenciaCepPdvCliente
    }
    if (reqAtual !== sequenciaAtual) return null
    if (campos.cep && limparDigitos(campos.cep.value) !== cepLimpo) return null

    const destinoMensagem = elementoMensagemErro || MENSAGEM_ADMIN
    if (!res.ok || !res.dados) {
        mostrarMensagemElemento(
            destinoMensagem,
            res.erro || 'CEP não encontrado. Preencha o endereço manualmente.',
            'erro'
        )
        return null
    }

    if (campos.estado) campos.estado.value = String(res.dados.estado || '').toUpperCase()
    if (campos.rua) campos.rua.value = String(res.dados.rua || '')
    if (campos.bairro) campos.bairro.value = String(res.dados.bairro || '')
    if (campos.cidade) campos.cidade.value = String(res.dados.cidade || '')
    mostrarMensagemElemento(destinoMensagem, '', null)
    return res.dados
}

if (INPUT_CLIENTE_CPF) {
    INPUT_CLIENTE_CPF.addEventListener('input', () => {
        INPUT_CLIENTE_CPF.value = mascaraCpf(INPUT_CLIENTE_CPF.value)
    })
}
if (INPUT_CLIENTE_PHONE) {
    INPUT_CLIENTE_PHONE.addEventListener('input', () => {
        INPUT_CLIENTE_PHONE.value = mascaraTelefone(INPUT_CLIENTE_PHONE.value)
    })
}
if (INPUT_CLIENTE_CEP) {
    const camposCepCliente = {
        cep: INPUT_CLIENTE_CEP,
        estado: INPUT_CLIENTE_ESTADO,
        rua: INPUT_CLIENTE_RUA,
        bairro: INPUT_CLIENTE_BAIRRO,
        cidade: INPUT_CLIENTE_CIDADE,
    }
    INPUT_CLIENTE_CEP.addEventListener('input', async () => {
        INPUT_CLIENTE_CEP.value = mascaraCep(INPUT_CLIENTE_CEP.value)
        if (limparDigitos(INPUT_CLIENTE_CEP.value).length === 8) {
            await buscarCepAdmin(INPUT_CLIENTE_CEP.value, camposCepCliente, true)
        }
    })
    INPUT_CLIENTE_CEP.addEventListener('blur', async () => {
        if (limparDigitos(INPUT_CLIENTE_CEP.value).length === 8) {
            await buscarCepAdmin(INPUT_CLIENTE_CEP.value, camposCepCliente, true)
        }
    })
}

if (FORM_BUSCA_CLIENTES) {
    FORM_BUSCA_CLIENTES.addEventListener('submit', (evento) => {
        evento.preventDefault()
        if (timerBuscaClientes) {
            clearTimeout(timerBuscaClientes)
            timerBuscaClientes = null
        }
        carregarClientes()
    })
}
if (INPUT_BUSCA_CLIENTES) {
    INPUT_BUSCA_CLIENTES.addEventListener('input', () => {
        if (timerBuscaClientes) {
            clearTimeout(timerBuscaClientes)
        }
        timerBuscaClientes = setTimeout(() => {
            timerBuscaClientes = null
            carregarClientes()
        }, DEBOUNCE_BUSCA_MS)
    })
}
if (BTN_LIMPAR_BUSCA_CLIENTES) {
    BTN_LIMPAR_BUSCA_CLIENTES.addEventListener('click', () => {
        if (timerBuscaClientes) {
            clearTimeout(timerBuscaClientes)
            timerBuscaClientes = null
        }
        if (INPUT_BUSCA_CLIENTES) INPUT_BUSCA_CLIENTES.value = ''
        carregarClientes()
    })
}
if (BTN_RECARREGAR_CLIENTES) BTN_RECARREGAR_CLIENTES.addEventListener('click', carregarClientes)
if (BTN_LIMPAR_CLIENTE) {
    BTN_LIMPAR_CLIENTE.addEventListener('click', () => {
        if (FORM_CLIENTE && typeof FORM_CLIENTE.reset === 'function') FORM_CLIENTE.reset()
    })
}

if (FORM_CLIENTE) {
    FORM_CLIENTE.addEventListener('submit', async (evento) => {
        evento.preventDefault()
        const corpo = {}

        adicionarSeDefinido(corpo, 'name', lerTexto(INPUT_CLIENTE_NAME))
        const cpfLimpo = limparDigitos(INPUT_CLIENTE_CPF ? INPUT_CLIENTE_CPF.value : '')
        adicionarSeDefinido(corpo, 'cpf', cpfLimpo)
        const foneLimpo = normalizarTelefone(INPUT_CLIENTE_PHONE ? INPUT_CLIENTE_PHONE.value : '')
        adicionarSeDefinido(corpo, 'phone', foneLimpo)

        const senha = INPUT_CLIENTE_PASSWORD ? INPUT_CLIENTE_PASSWORD.value : ''
        const repetirSenha = INPUT_CLIENTE_REPEAT ? INPUT_CLIENTE_REPEAT.value : ''
        adicionarSeDefinido(corpo, 'password', senha)

        const endereco = {}
        adicionarSeDefinido(endereco, 'CEP', limparDigitos(INPUT_CLIENTE_CEP ? INPUT_CLIENTE_CEP.value : ''))
        adicionarSeDefinido(endereco, 'estado', lerTexto(INPUT_CLIENTE_ESTADO).toUpperCase())
        adicionarSeDefinido(endereco, 'rua', lerTexto(INPUT_CLIENTE_RUA))
        adicionarSeDefinido(endereco, 'numero_casa', lerTexto(INPUT_CLIENTE_NUMERO))
        adicionarSeDefinido(endereco, 'bairro', lerTexto(INPUT_CLIENTE_BAIRRO))
        adicionarSeDefinido(endereco, 'cidade', lerTexto(INPUT_CLIENTE_CIDADE))
        adicionarSeDefinido(endereco, 'referencia', lerTexto(INPUT_CLIENTE_REFERENCIA))

        adicionarSeDefinido(corpo, 'repeatPassword', repetirSenha)
        corpo.address = endereco
        await executarAcaoAdmin(
            '/users',
            { method: 'POST', body: corpo },
            'Cliente cadastrado com sucesso!',
            async () => {
                if (typeof FORM_CLIENTE.reset === 'function') FORM_CLIENTE.reset()
                await carregarClientes()
            }
        )
    })
}

if (INPUT_EDIT_CLIENTE_CPF) {
    INPUT_EDIT_CLIENTE_CPF.addEventListener('input', () => {
        INPUT_EDIT_CLIENTE_CPF.value = mascaraCpf(INPUT_EDIT_CLIENTE_CPF.value)
    })
}
if (INPUT_EDIT_CLIENTE_PHONE) {
    INPUT_EDIT_CLIENTE_PHONE.addEventListener('input', () => {
        INPUT_EDIT_CLIENTE_PHONE.value = mascaraTelefone(INPUT_EDIT_CLIENTE_PHONE.value)
    })
}
if (INPUT_EDIT_CLIENTE_CEP) {
    const camposCepEditCliente = {
        cep: INPUT_EDIT_CLIENTE_CEP,
        estado: INPUT_EDIT_CLIENTE_ESTADO,
        rua: INPUT_EDIT_CLIENTE_RUA,
        bairro: INPUT_EDIT_CLIENTE_BAIRRO,
        cidade: INPUT_EDIT_CLIENTE_CIDADE,
    }
    INPUT_EDIT_CLIENTE_CEP.addEventListener('input', async () => {
        INPUT_EDIT_CLIENTE_CEP.value = mascaraCep(INPUT_EDIT_CLIENTE_CEP.value)
        if (limparDigitos(INPUT_EDIT_CLIENTE_CEP.value).length === 8) {
            await buscarCepAdmin(
                INPUT_EDIT_CLIENTE_CEP.value,
                camposCepEditCliente,
                'editCliente',
                MENSAGEM_MODAL_EDITAR_CLIENTE
            )
        }
    })
    INPUT_EDIT_CLIENTE_CEP.addEventListener('blur', async () => {
        if (limparDigitos(INPUT_EDIT_CLIENTE_CEP.value).length === 8) {
            await buscarCepAdmin(
                INPUT_EDIT_CLIENTE_CEP.value,
                camposCepEditCliente,
                'editCliente',
                MENSAGEM_MODAL_EDITAR_CLIENTE
            )
        }
    })
}
if (BTN_FECHAR_MODAL_EDITAR_CLIENTE) {
    BTN_FECHAR_MODAL_EDITAR_CLIENTE.addEventListener('click', () => {
        fecharModalAdmin(MODAL_EDITAR_CLIENTE)
    })
}
if (FORM_EDITAR_CLIENTE) {
    FORM_EDITAR_CLIENTE.addEventListener('submit', async (evento) => {
        evento.preventDefault()
        mostrarMensagemElemento(MENSAGEM_MODAL_EDITAR_CLIENTE, '', null)
        mostrarMensagemAdmin('', null)

        const idEdicao = lerTexto(INPUT_EDIT_CLIENTE_ID)
        if (!ehIdPositivo(idEdicao)) {
            mostrarMensagemElemento(MENSAGEM_MODAL_EDITAR_CLIENTE, 'Cliente inválido para edição.', 'erro')
            return
        }

        const corpo = {}
        adicionarSeDefinido(corpo, 'name', lerTexto(INPUT_EDIT_CLIENTE_NAME))
        const cpfLimpo = limparDigitos(INPUT_EDIT_CLIENTE_CPF ? INPUT_EDIT_CLIENTE_CPF.value : '')
        adicionarSeDefinido(corpo, 'cpf', cpfLimpo)
        const foneLimpo = normalizarTelefone(INPUT_EDIT_CLIENTE_PHONE ? INPUT_EDIT_CLIENTE_PHONE.value : '')
        adicionarSeDefinido(corpo, 'phone', foneLimpo)
        const senha = INPUT_EDIT_CLIENTE_PASSWORD ? INPUT_EDIT_CLIENTE_PASSWORD.value : ''
        adicionarSeDefinido(corpo, 'password', senha)

        const endereco = {}
        adicionarSeDefinido(endereco, 'CEP', limparDigitos(INPUT_EDIT_CLIENTE_CEP ? INPUT_EDIT_CLIENTE_CEP.value : ''))
        adicionarSeDefinido(endereco, 'estado', lerTexto(INPUT_EDIT_CLIENTE_ESTADO).toUpperCase())
        adicionarSeDefinido(endereco, 'rua', lerTexto(INPUT_EDIT_CLIENTE_RUA))
        adicionarSeDefinido(endereco, 'numero_casa', lerTexto(INPUT_EDIT_CLIENTE_NUMERO))
        adicionarSeDefinido(endereco, 'bairro', lerTexto(INPUT_EDIT_CLIENTE_BAIRRO))
        adicionarSeDefinido(endereco, 'cidade', lerTexto(INPUT_EDIT_CLIENTE_CIDADE))
        adicionarSeDefinido(endereco, 'referencia', lerTexto(INPUT_EDIT_CLIENTE_REFERENCIA))
        if (Object.keys(endereco).length > 0) {
            corpo.address = endereco
        }

        const res = await requisicaoApi(`/users/${Number(idEdicao)}`, {
            method: 'PUT',
            body: corpo,
            comAuth: true,
        })
        if (!res.ok) {
            mostrarMensagemElemento(
                MENSAGEM_MODAL_EDITAR_CLIENTE,
                res.erro || 'Não foi possível atualizar o cliente.',
                'erro'
            )
            return
        }

        fecharModalAdmin(MODAL_EDITAR_CLIENTE)
        mostrarMensagemAdmin(`Cliente #${Number(idEdicao)} atualizado.`, 'sucesso')
        await carregarClientes()
    })
}

if (INPUT_ENDERECO_CEP) {
    const camposCepEndereco = {
        cep: INPUT_ENDERECO_CEP,
        estado: INPUT_ENDERECO_ESTADO,
        rua: INPUT_ENDERECO_RUA,
        bairro: INPUT_ENDERECO_BAIRRO,
        cidade: INPUT_ENDERECO_CIDADE,
    }
    INPUT_ENDERECO_CEP.addEventListener('input', async () => {
        INPUT_ENDERECO_CEP.value = mascaraCep(INPUT_ENDERECO_CEP.value)
        if (limparDigitos(INPUT_ENDERECO_CEP.value).length === 8) {
            await buscarCepAdmin(INPUT_ENDERECO_CEP.value, camposCepEndereco, false)
        }
    })
    INPUT_ENDERECO_CEP.addEventListener('blur', async () => {
        if (limparDigitos(INPUT_ENDERECO_CEP.value).length === 8) {
            await buscarCepAdmin(INPUT_ENDERECO_CEP.value, camposCepEndereco, false)
        }
    })
}

if (BTN_RECARREGAR_ENDERECOS) BTN_RECARREGAR_ENDERECOS.addEventListener('click', carregarEnderecos)
if (BTN_LIMPAR_ENDERECO) {
    BTN_LIMPAR_ENDERECO.addEventListener('click', () => {
        if (FORM_ENDERECO && typeof FORM_ENDERECO.reset === 'function') FORM_ENDERECO.reset()
    })
}

if (FORM_ENDERECO) {
    FORM_ENDERECO.addEventListener('submit', async (evento) => {
        evento.preventDefault()
        const corpo = {}

        adicionarSeDefinido(corpo, 'customer_id', lerValorInteiro(INPUT_ENDERECO_CUSTOMER_ID))
        adicionarSeDefinido(corpo, 'CEP', limparDigitos(INPUT_ENDERECO_CEP ? INPUT_ENDERECO_CEP.value : ''))
        adicionarSeDefinido(corpo, 'estado', lerTexto(INPUT_ENDERECO_ESTADO).toUpperCase())
        adicionarSeDefinido(corpo, 'rua', lerTexto(INPUT_ENDERECO_RUA))
        adicionarSeDefinido(corpo, 'numero_casa', lerTexto(INPUT_ENDERECO_NUMERO))
        adicionarSeDefinido(corpo, 'bairro', lerTexto(INPUT_ENDERECO_BAIRRO))
        adicionarSeDefinido(corpo, 'cidade', lerTexto(INPUT_ENDERECO_CIDADE))
        adicionarSeDefinido(corpo, 'referencia', lerTexto(INPUT_ENDERECO_REFERENCIA))

        await executarAcaoAdmin(
            '/addresses',
            { method: 'POST', body: corpo },
            'Endereço cadastrado com sucesso!',
            async () => {
                if (typeof FORM_ENDERECO.reset === 'function') FORM_ENDERECO.reset()
                await carregarEnderecos()
            }
        )
    })
}

if (INPUT_EDIT_ENDERECO_CEP) {
    const camposCepEditEndereco = {
        cep: INPUT_EDIT_ENDERECO_CEP,
        estado: INPUT_EDIT_ENDERECO_ESTADO,
        rua: INPUT_EDIT_ENDERECO_RUA,
        bairro: INPUT_EDIT_ENDERECO_BAIRRO,
        cidade: INPUT_EDIT_ENDERECO_CIDADE,
    }
    INPUT_EDIT_ENDERECO_CEP.addEventListener('input', async () => {
        INPUT_EDIT_ENDERECO_CEP.value = mascaraCep(INPUT_EDIT_ENDERECO_CEP.value)
        if (limparDigitos(INPUT_EDIT_ENDERECO_CEP.value).length === 8) {
            await buscarCepAdmin(
                INPUT_EDIT_ENDERECO_CEP.value,
                camposCepEditEndereco,
                'editEndereco',
                MENSAGEM_MODAL_EDITAR_ENDERECO
            )
        }
    })
    INPUT_EDIT_ENDERECO_CEP.addEventListener('blur', async () => {
        if (limparDigitos(INPUT_EDIT_ENDERECO_CEP.value).length === 8) {
            await buscarCepAdmin(
                INPUT_EDIT_ENDERECO_CEP.value,
                camposCepEditEndereco,
                'editEndereco',
                MENSAGEM_MODAL_EDITAR_ENDERECO
            )
        }
    })
}
if (BTN_FECHAR_MODAL_EDITAR_ENDERECO) {
    BTN_FECHAR_MODAL_EDITAR_ENDERECO.addEventListener('click', () => {
        fecharModalAdmin(MODAL_EDITAR_ENDERECO)
    })
}
if (FORM_EDITAR_ENDERECO) {
    FORM_EDITAR_ENDERECO.addEventListener('submit', async (evento) => {
        evento.preventDefault()
        mostrarMensagemElemento(MENSAGEM_MODAL_EDITAR_ENDERECO, '', null)
        mostrarMensagemAdmin('', null)

        const idEdicao = lerTexto(INPUT_EDIT_ENDERECO_ID)
        if (!ehIdPositivo(idEdicao)) {
            mostrarMensagemElemento(MENSAGEM_MODAL_EDITAR_ENDERECO, 'Endereço inválido para edição.', 'erro')
            return
        }

        const corpo = {}
        adicionarSeDefinido(corpo, 'name', lerTexto(INPUT_EDIT_ENDERECO_NAME))
        adicionarSeDefinido(corpo, 'CEP', limparDigitos(INPUT_EDIT_ENDERECO_CEP ? INPUT_EDIT_ENDERECO_CEP.value : ''))
        adicionarSeDefinido(corpo, 'estado', lerTexto(INPUT_EDIT_ENDERECO_ESTADO).toUpperCase())
        adicionarSeDefinido(corpo, 'rua', lerTexto(INPUT_EDIT_ENDERECO_RUA))
        adicionarSeDefinido(corpo, 'numero_casa', lerTexto(INPUT_EDIT_ENDERECO_NUMERO))
        adicionarSeDefinido(corpo, 'bairro', lerTexto(INPUT_EDIT_ENDERECO_BAIRRO))
        adicionarSeDefinido(corpo, 'cidade', lerTexto(INPUT_EDIT_ENDERECO_CIDADE))
        adicionarSeDefinido(corpo, 'referencia', lerTexto(INPUT_EDIT_ENDERECO_REFERENCIA))

        const res = await requisicaoApi(`/addresses/${Number(idEdicao)}`, {
            method: 'PUT',
            body: corpo,
            comAuth: true,
        })
        if (!res.ok) {
            mostrarMensagemElemento(
                MENSAGEM_MODAL_EDITAR_ENDERECO,
                res.erro || 'Não foi possível atualizar o endereço.',
                'erro'
            )
            return
        }

        fecharModalAdmin(MODAL_EDITAR_ENDERECO)
        mostrarMensagemAdmin(`Endereço #${Number(idEdicao)} atualizado.`, 'sucesso')
        await Promise.allSettled([carregarEnderecos(), carregarClientes()])
    })
}

function obterPassoUnit(unit) {
    if (Number(unit.quantity_step) === 5 || String(unit.category || '').toLowerCase() === 'hot') {
        return 5
    }
    return 1
}

function extrairIngredientesPdv(texto) {
    return String(texto || '')
        .split(/,|;|\s+e\s+|\s+com\s+/i)
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(0, 20)
}

function atualizarVisibilidadeModalidadePdv() {
    const modalidade = PDV_MODALIDADE ? PDV_MODALIDADE.value : 'delivery'
    if (PDV_GRUPO_ENTREGA) {
        PDV_GRUPO_ENTREGA.hidden = modalidade !== 'delivery'
    }
    if (PDV_GRUPO_MESA) {
        PDV_GRUPO_MESA.hidden = modalidade !== 'dine_in'
    }
    atualizarPreviewTotalPdv()
}

function mostrarOpcoesClientePdv() {
    if (PDV_CLIENTE_OPCOES) PDV_CLIENTE_OPCOES.hidden = false
    if (PDV_CLIENTE_MODO_BUSCA) PDV_CLIENTE_MODO_BUSCA.hidden = true
    if (PDV_RESULTADOS_CLIENTE) {
        PDV_RESULTADOS_CLIENTE.replaceChildren()
        PDV_RESULTADOS_CLIENTE.hidden = true
    }
    if (BTN_PDV_CADASTRAR_TERMO) {
        BTN_PDV_CADASTRAR_TERMO.hidden = true
        BTN_PDV_CADASTRAR_TERMO.textContent = ''
    }
}

function atualizarResumoClientePdv() {
    if (!PDV_CLIENTE_SELECIONADO) return
    PDV_CLIENTE_SELECIONADO.replaceChildren()
    if (!clientePdvSelecionado) {
        PDV_CLIENTE_SELECIONADO.hidden = true
        return
    }

    const fone = clientePdvSelecionado.phone ? mascaraTelefone(clientePdvSelecionado.phone) : 'Sem telefone'
    PDV_CLIENTE_SELECIONADO.appendChild(
        criarTexto('span', `Cliente selecionado: ${clientePdvSelecionado.name || 'Cliente'} (${fone})`, 'admin__card__texto')
    )
    const btnLimpar = document.createElement('button')
    btnLimpar.type = 'button'
    btnLimpar.className = 'admin__btn'
    btnLimpar.textContent = 'Trocar cliente'
    btnLimpar.addEventListener('click', () => {
        clientePdvSelecionado = null
        atualizarResumoClientePdv()
        preencherSelectEnderecosPdv([])
        mostrarOpcoesClientePdv()
    })
    PDV_CLIENTE_SELECIONADO.appendChild(btnLimpar)
    PDV_CLIENTE_SELECIONADO.hidden = false
}

function preencherSelectEnderecosPdv(enderecos) {
    if (!PDV_SELECT_ENDERECO) return
    PDV_SELECT_ENDERECO.replaceChildren()
    const optPadrao = document.createElement('option')
    optPadrao.value = ''
    optPadrao.textContent = 'Informar novo endereço abaixo'
    PDV_SELECT_ENDERECO.appendChild(optPadrao)

    const lista = Array.isArray(enderecos) ? enderecos : []
    for (const end of lista) {
        const opt = document.createElement('option')
        opt.value = String(end.id)
        const nomeLabel = end.name ? `${end.name}: ` : ''
        opt.textContent = `${nomeLabel}${end.rua || ''}, ${end.numero_casa || 'S/N'} — ${end.bairro || ''}`
        PDV_SELECT_ENDERECO.appendChild(opt)
    }
}

function aplicarEnderecoPdv(end) {
    if (!end) return
    if (PDV_CEP) PDV_CEP.value = mascaraCep(end.CEP || '')
    if (PDV_ESTADO) PDV_ESTADO.value = String(end.estado || 'ES').toUpperCase()
    if (PDV_RUA) PDV_RUA.value = String(end.rua || '')
    if (PDV_NUMERO) PDV_NUMERO.value = String(end.numero_casa || '')
    if (PDV_BAIRRO) PDV_BAIRRO.value = String(end.bairro || '')
    if (PDV_CIDADE) PDV_CIDADE.value = String(end.cidade || '')
    if (PDV_REFERENCIA) PDV_REFERENCIA.value = String(end.referencia || '')
    if (limparDigitos(end.CEP || '').length === 8) {
        consultarCepPdv()
    }
}

function selecionarClientePdv(cli) {
    clientePdvSelecionado = cli
    if (PDV_CLIENTE_OPCOES) PDV_CLIENTE_OPCOES.hidden = true
    if (PDV_CLIENTE_MODO_BUSCA) PDV_CLIENTE_MODO_BUSCA.hidden = true
    if (PDV_RESULTADOS_CLIENTE) {
        PDV_RESULTADOS_CLIENTE.replaceChildren()
        PDV_RESULTADOS_CLIENTE.hidden = true
    }
    if (BTN_PDV_CADASTRAR_TERMO) BTN_PDV_CADASTRAR_TERMO.hidden = true

    atualizarResumoClientePdv()
    const enderecos = Array.isArray(cli && cli.addresses) ? cli.addresses : []
    preencherSelectEnderecosPdv(enderecos)
    if (enderecos.length > 0) {
        if (PDV_SELECT_ENDERECO) PDV_SELECT_ENDERECO.value = String(enderecos[0].id)
        aplicarEnderecoPdv(enderecos[0])
    }
}

function calcularTaxaManualPdv() {
    const bruto = lerTexto(PDV_TAXA_MANUAL).replace(/R\$/gi, '').replace(/\s+/g, '').replace(',', '.')
    if (!bruto) return undefined
    const num = Number(bruto)
    return Number.isFinite(num) && num >= 0 ? num : NaN
}

function calcularTotalLinhaPdv(item) {
    let total = Number(item.price || 0) * Number(item.quantity || 0)
    if (Array.isArray(item.addons)) {
        for (const addon of item.addons) {
            total += Number(addon.price || 0) * Number(addon.quantity || 0)
        }
    }
    return total
}

function atualizarCriadoPorPdv() {
    const nome = String(nomeAdminLogado || 'Admin')
    if (PDV_CRIADO_POR_NOME) {
        PDV_CRIADO_POR_NOME.textContent = nome
    }
    if (PDV_CRIADO_POR_SELECT) {
        PDV_CRIADO_POR_SELECT.replaceChildren()
        const opt = document.createElement('option')
        opt.value = nome
        opt.textContent = nome
        PDV_CRIADO_POR_SELECT.appendChild(opt)
    }
}

function parseValorMonetarioPdv(texto) {
    const limpo = String(texto || '')
        .replace(/R\$/gi, '')
        .replace(/[^\d,.-]/g, '')
        .replace(/\.(?=\d{3}(?:[,.]|$))/g, '')
        .replace(',', '.')
    const num = Number(limpo)
    return Number.isFinite(num) && num >= 0 ? num : NaN
}

function formatarNumeroBr(valor) {
    const num = Number(valor)
    const seguro = Number.isFinite(num) ? num : 0
    return seguro.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

function calcularSubtotalComandaPdv() {
    let subtotal = 0
    for (const item of comandaPdvItens) {
        subtotal += calcularTotalLinhaPdv(item)
    }
    return Math.round(subtotal * 100) / 100
}

function calcularTaxaEntregaComandaPdv() {
    const modalidade = PDV_MODALIDADE ? PDV_MODALIDADE.value : 'delivery'
    if (modalidade !== 'delivery') return 0
    const manual = calcularTaxaManualPdv()
    if (manual !== undefined && Number.isFinite(manual)) {
        return manual
    }
    return taxaEntregaACombinarPdv ? 0 : taxaEntregaPdvCalculada
}

function calcularTotalComandaPdv() {
    return Math.round((calcularSubtotalComandaPdv() + calcularTaxaEntregaComandaPdv()) * 100) / 100
}

function atualizarPreviewTotalPdv() {
    const subtotal = calcularSubtotalComandaPdv()
    const total = Math.round((subtotal + calcularTaxaEntregaComandaPdv()) * 100) / 100
    if (PDV_SUBTOTAL_PREVIEW) {
        PDV_SUBTOTAL_PREVIEW.textContent = formatarMoeda(subtotal)
    }
    if (PDV_TOTAL_PREVIEW) {
        PDV_TOTAL_PREVIEW.textContent = formatarMoeda(total)
    }
    if (PDV_NUMERO_MESA_HEADER) {
        const modalidade = PDV_MODALIDADE ? PDV_MODALIDADE.value : 'delivery'
        const mesa = lerTexto(PDV_MESA)
        PDV_NUMERO_MESA_HEADER.textContent = modalidade === 'dine_in' && mesa ? mesa.padStart(2, '0') : 'PDV'
    }
}

function somarQuantidadeMenuNaComandaPdv(menuId) {
    return comandaPdvItens
        .filter((c) => c.tipo === 'menu' && Number(c.id) === Number(menuId))
        .reduce((acc, c) => acc + Number(c.quantity || 0), 0)
}

function renderizarComandaPdv() {
    if (!PDV_LISTA_COMANDA) return
    PDV_LISTA_COMANDA.replaceChildren()

    const totalItens = comandaPdvItens.reduce((acc, item) => acc + Number(item.quantity || 0), 0)
    if (PDV_TITULO_ITENS_PEDIDO) {
        PDV_TITULO_ITENS_PEDIDO.textContent = `Itens do Pedido (${totalItens})`
    }

    if (comandaPdvItens.length === 0) {
        PDV_LISTA_COMANDA.appendChild(criarTexto('p', 'Nenhum item adicionado à comanda.', 'admin__vazio'))
        atualizarPreviewTotalPdv()
        return
    }

    comandaPdvItens.forEach((item, idx) => {
        const linha = document.createElement('div')
        linha.className = 'pdv__comanda__linha order-item-row'

        const badgeQtd = criarTexto('span', `${item.quantity}x`, 'order-item-qty order-money')
        linha.appendChild(badgeQtd)

        const info = document.createElement('div')
        info.className = 'pdv__comanda__info'
        info.appendChild(criarTexto('strong', String(item.name || 'Item')))
        if (exibicaoCompletaPdv && item.notes) {
            info.appendChild(criarTexto('small', `Obs: ${item.notes}`, 'pdv__comanda__detalhe'))
        }
        if (exibicaoCompletaPdv && Array.isArray(item.addons)) {
            for (const addon of item.addons) {
                info.appendChild(
                    criarTexto(
                        'small',
                        `+ ${addon.quantity}x ${addon.name} (${formatarMoeda(Number(addon.price) * Number(addon.quantity))})`,
                        'pdv__comanda__detalhe'
                    )
                )
            }
        }
        linha.appendChild(info)

        const precoLinha = criarTexto(
            'span',
            formatarMoeda(calcularTotalLinhaPdv(item)),
            'order-item-price order-money'
        )
        linha.appendChild(precoLinha)

        const iconeImpresso = criarTexto('span', '🖨', 'order-item-printer')
        iconeImpresso.setAttribute('aria-hidden', 'true')
        linha.appendChild(iconeImpresso)

        const controles = document.createElement('div')
        controles.className = 'pdv__comanda__controles'

        const btnMenos = document.createElement('button')
        btnMenos.type = 'button'
        btnMenos.className = 'admin__btn'
        btnMenos.textContent = '-'
        btnMenos.disabled = pedidoPdvBloqueado
        btnMenos.addEventListener('click', () => {
            if (pedidoPdvBloqueado) return
            item.quantity -= item.step
            if (item.quantity <= 0) {
                comandaPdvItens.splice(idx, 1)
            }
            renderizarComandaPdv()
        })

        const btnMais = document.createElement('button')
        btnMais.type = 'button'
        btnMais.className = 'admin__btn'
        btnMais.textContent = '+'
        btnMais.disabled = pedidoPdvBloqueado
        btnMais.addEventListener('click', () => {
            if (pedidoPdvBloqueado) return
            if (item.tipo === 'menu' && item.stock !== null) {
                const totalAtual = somarQuantidadeMenuNaComandaPdv(item.id)
                if (totalAtual + item.step > item.stock) {
                    mostrarMensagemElemento(
                        MENSAGEM_PDV,
                        `Estoque máximo disponível para ${item.name}: ${item.stock}.`,
                        'erro'
                    )
                    return
                }
            }
            item.quantity += item.step
            renderizarComandaPdv()
        })

        const btnRemover = document.createElement('button')
        btnRemover.type = 'button'
        btnRemover.className = 'admin__btn admin__btn--perigo pdv__comanda__remover'
        btnRemover.textContent = 'Remover'
        btnRemover.disabled = pedidoPdvBloqueado
        btnRemover.addEventListener('click', () => {
            if (pedidoPdvBloqueado) return
            comandaPdvItens.splice(idx, 1)
            renderizarComandaPdv()
        })

        controles.appendChild(btnMenos)
        controles.appendChild(btnMais)
        controles.appendChild(btnRemover)
        linha.appendChild(controles)
        PDV_LISTA_COMANDA.appendChild(linha)
    })

    atualizarPreviewTotalPdv()
}

function atualizarSubtotalItemPdv() {
    if (!itemPdvEmEdicao) return
    if (PDV_ITEM_QTD) {
        PDV_ITEM_QTD.textContent = String(itemPdvEmEdicao.quantity)
    }
    let total = Number(itemPdvEmEdicao.item.price || 0) * Number(itemPdvEmEdicao.quantity || 0)
    for (const [nomeAddon, qtdAddon] of itemPdvEmEdicao.addons.entries()) {
        if (qtdAddon <= 0) continue
        const ref = ADICIONAIS_PDV.find((a) => a.name === nomeAddon)
        if (ref) total += Number(ref.price) * qtdAddon
    }
    if (PDV_ITEM_SUBTOTAL) {
        PDV_ITEM_SUBTOTAL.textContent = formatarMoeda(total)
    }
}

function abrirModalItemPdv(origemTipo, item) {
    if (pedidoPdvBloqueado) {
        mostrarMensagemElemento(MENSAGEM_PDV, 'Pedido bloqueado (F8). Desbloqueie para alterar itens.', 'erro')
        return
    }
    if (origemTipo === 'menu' && item.stock != null && Number(item.stock) <= 0) {
        return
    }
    const step = origemTipo === 'unit' ? obterPassoUnit(item) : 1
    itemPdvEmEdicao = {
        tipo: origemTipo,
        item,
        step,
        quantity: step,
        addons: new Map(),
    }

    if (PDV_ITEM_NOME) {
        PDV_ITEM_NOME.textContent = String(item.name || 'Item')
    }

    if (PDV_ITEM_OBS_RAPIDAS) {
        PDV_ITEM_OBS_RAPIDAS.replaceChildren()
        for (const obs of OBS_RAPIDAS_PDV) {
            const label = document.createElement('label')
            label.className = 'pdv__check__label'
            const chk = document.createElement('input')
            chk.type = 'checkbox'
            chk.value = obs
            label.appendChild(chk)
            label.appendChild(document.createTextNode(obs))
            PDV_ITEM_OBS_RAPIDAS.appendChild(label)
        }
    }

    if (PDV_ITEM_OBS_LIVRE) {
        PDV_ITEM_OBS_LIVRE.value = ''
    }

    if (PDV_ITEM_FICHA_TECNICA) {
        PDV_ITEM_FICHA_TECNICA.replaceChildren()
        const ingredientes = extrairIngredientesPdv(item.ingredients)
        if (ingredientes.length === 0) {
            PDV_ITEM_FICHA_TECNICA.appendChild(criarTexto('p', 'Sem ficha técnica cadastrada.', 'admin__vazio'))
        } else {
            for (const ing of ingredientes) {
                const label = document.createElement('label')
                label.className = 'pdv__check__label'
                const chk = document.createElement('input')
                chk.type = 'checkbox'
                chk.value = ing
                chk.checked = true
                label.appendChild(chk)
                label.appendChild(document.createTextNode(ing))
                PDV_ITEM_FICHA_TECNICA.appendChild(label)
            }
        }
    }

    if (PDV_ITEM_COMPLEMENTOS) {
        PDV_ITEM_COMPLEMENTOS.replaceChildren()
        for (const addon of ADICIONAIS_PDV) {
            const row = document.createElement('div')
            row.className = 'pdv__complemento__linha'
            row.appendChild(criarTexto('span', `${addon.name} (${formatarMoeda(addon.price)})`, 'admin__card__texto'))

            const ctrl = document.createElement('div')
            ctrl.className = 'pdv__complemento__controles'

            const btnMenos = document.createElement('button')
            btnMenos.type = 'button'
            btnMenos.className = 'admin__btn'
            btnMenos.textContent = '-'
            btnMenos.dataset.addon = addon.name
            btnMenos.setAttribute('data-addon', addon.name)
            btnMenos.dataset.acao = 'menos'
            btnMenos.setAttribute('data-acao', 'menos')

            const qtdSpan = criarTexto('span', '0', 'pdv__complemento__qtd')

            const btnMais = document.createElement('button')
            btnMais.type = 'button'
            btnMais.className = 'admin__btn'
            btnMais.textContent = '+'
            btnMais.dataset.addon = addon.name
            btnMais.setAttribute('data-addon', addon.name)
            btnMais.dataset.acao = 'mais'
            btnMais.setAttribute('data-acao', 'mais')

            const atualizarQtdAddon = (delta) => {
                const atual = itemPdvEmEdicao ? (itemPdvEmEdicao.addons.get(addon.name) || 0) : 0
                const proximo = Math.max(0, atual + delta)
                if (itemPdvEmEdicao) {
                    if (proximo === 0) {
                        itemPdvEmEdicao.addons.delete(addon.name)
                    } else {
                        itemPdvEmEdicao.addons.set(addon.name, proximo)
                    }
                }
                qtdSpan.textContent = String(proximo)
                atualizarSubtotalItemPdv()
            }

            btnMenos.addEventListener('click', () => atualizarQtdAddon(-1))
            btnMais.addEventListener('click', () => atualizarQtdAddon(1))

            ctrl.appendChild(btnMenos)
            ctrl.appendChild(qtdSpan)
            ctrl.appendChild(btnMais)
            row.appendChild(ctrl)
            PDV_ITEM_COMPLEMENTOS.appendChild(row)
        }
    }

    atualizarSubtotalItemPdv()
    abrirModalAdmin(MODAL_PDV_ITEM)
}

function confirmarItemPdv() {
    if (!itemPdvEmEdicao) return
    if (pedidoPdvBloqueado) {
        fecharModalAdmin(MODAL_PDV_ITEM)
        itemPdvEmEdicao = null
        mostrarMensagemElemento(MENSAGEM_PDV, 'Pedido bloqueado (F8). Desbloqueie para alterar itens.', 'erro')
        return
    }
    const { tipo, item, step, quantity, addons } = itemPdvEmEdicao
    const idNum = Number(item.id)
    const estoqueNum = item.stock != null && Number.isFinite(Number(item.stock)) ? Number(item.stock) : null

    if (tipo === 'menu' && estoqueNum !== null) {
        const jaNaComanda = somarQuantidadeMenuNaComandaPdv(idNum)
        if (jaNaComanda + quantity > estoqueNum) {
            mostrarMensagemElemento(MENSAGEM_PDV, `Estoque insuficiente para ${item.name}.`, 'erro')
            return
        }
    }

    const partesObs = []
    if (PDV_ITEM_OBS_RAPIDAS) {
        const chksObs = PDV_ITEM_OBS_RAPIDAS.querySelectorAll('input[type="checkbox"]')
        for (const chk of chksObs) {
            if (chk.checked && chk.value) {
                partesObs.push(String(chk.value).trim())
            }
        }
    }
    if (PDV_ITEM_FICHA_TECNICA) {
        const chksFicha = PDV_ITEM_FICHA_TECNICA.querySelectorAll('input[type="checkbox"]')
        for (const chk of chksFicha) {
            if (!chk.checked && chk.value) {
                partesObs.push(`Sem ${String(chk.value).trim()}`)
            }
        }
    }
    const obsLivre = lerTexto(PDV_ITEM_OBS_LIVRE)
    if (obsLivre) {
        partesObs.push(obsLivre)
    }
    const notes = partesObs.join(', ').slice(0, 255)

    const addonsLista = []
    for (const [nomeAddon, qtdAddon] of addons.entries()) {
        if (qtdAddon <= 0) continue
        const ref = ADICIONAIS_PDV.find((a) => a.name === nomeAddon)
        if (ref) {
            addonsLista.push({ name: ref.name, price: ref.price, quantity: qtdAddon })
        }
    }
    addonsLista.sort((a, b) => a.name.localeCompare(b.name))
    const assinaturaAddons = addonsLista.map((a) => `${a.name}:${a.quantity}`).join('|')

    const existente = comandaPdvItens.find((c) => {
        if (c.tipo !== tipo || c.id !== idNum || (c.notes || '') !== notes) return false
        const sigC = (c.addons || [])
            .slice()
            .sort((a, b) => a.name.localeCompare(b.name))
            .map((a) => `${a.name}:${a.quantity}`)
            .join('|')
        return sigC === assinaturaAddons
    })

    if (existente) {
        existente.quantity += quantity
    } else {
        comandaPdvItens.push({
            tipo,
            id: idNum,
            name: String(item.name || 'Item'),
            price: Number(item.price || 0),
            step,
            stock: estoqueNum,
            quantity,
            notes,
            addons: addonsLista,
        })
    }

    mostrarMensagemElemento(MENSAGEM_PDV, '', null)
    fecharModalAdmin(MODAL_PDV_ITEM)
    itemPdvEmEdicao = null
    if (PDV_BUSCA_ITEM) PDV_BUSCA_ITEM.value = ''
    renderizarCatalogoPdv()
    renderizarComandaPdv()
}

function renderizarCategoriasPdv() {
    if (!PDV_CATEGORIAS) return
    PDV_CATEGORIAS.replaceChildren()
    const categorias = ['Todas']
    for (const item of menuItemsEmCache) {
        const cat = String(item.category || '').trim()
        if (cat && !categorias.includes(cat)) {
            categorias.push(cat)
        }
    }
    categorias.push('Monte seu Combo (Peças)')

    for (const cat of categorias) {
        const btn = document.createElement('button')
        btn.type = 'button'
        btn.className = categoriaPdvAtual === cat ? 'admin__btn admin__btn--destaque' : 'admin__btn'
        btn.textContent = cat
        btn.addEventListener('click', () => {
            categoriaPdvAtual = cat
            renderizarCategoriasPdv()
            renderizarCatalogoPdv()
        })
        PDV_CATEGORIAS.appendChild(btn)
    }
}

function renderizarCatalogoPdv() {
    if (!PDV_DROPDOWN_ITENS) return
    const termo = lerTexto(PDV_BUSCA_ITEM).toLowerCase()
    if (!termo && categoriaPdvAtual === 'Todas') {
        PDV_DROPDOWN_ITENS.replaceChildren()
        PDV_DROPDOWN_ITENS.hidden = true
        return
    }

    PDV_DROPDOWN_ITENS.replaceChildren()
    const listaExibicao = []

    if (categoriaPdvAtual === 'Monte seu Combo (Peças)') {
        for (const u of unidadesEmCache) {
            const texto = `${u.name || ''} ${u.category || ''}`.toLowerCase()
            if (!termo || texto.includes(termo)) {
                listaExibicao.push({ origemTipo: 'unit', item: u })
            }
        }
    } else {
        const menuNomeMatch = []
        const menuOutrosMatch = []
        for (const m of menuItemsEmCache) {
            if (categoriaPdvAtual !== 'Todas' && String(m.category || '').trim() !== categoriaPdvAtual) {
                continue
            }
            const nomeLower = String(m.name || '').toLowerCase()
            const texto = `${nomeLower} ${String(m.category || '').toLowerCase()} ${String(m.ingredients || '').toLowerCase()}`
            if (!termo || nomeLower.includes(termo)) {
                menuNomeMatch.push({ origemTipo: 'menu', item: m })
            } else if (texto.includes(termo)) {
                menuOutrosMatch.push({ origemTipo: 'menu', item: m })
            }
        }
        listaExibicao.push(...menuNomeMatch, ...menuOutrosMatch)
        if (categoriaPdvAtual === 'Todas' && termo) {
            for (const u of unidadesEmCache) {
                const texto = `${u.name || ''} ${u.category || ''}`.toLowerCase()
                if (texto.includes(termo)) {
                    listaExibicao.push({ origemTipo: 'unit', item: u })
                }
            }
        }
    }

    if (listaExibicao.length === 0) {
        PDV_DROPDOWN_ITENS.appendChild(criarTexto('p', 'Nenhum item encontrado para este filtro.', 'admin__vazio'))
        PDV_DROPDOWN_ITENS.hidden = false
        return
    }

    for (const entry of listaExibicao) {
        const { origemTipo, item } = entry
        const esgotado = origemTipo === 'menu' && item.stock != null && Number(item.stock) <= 0
        const btn = document.createElement('button')
        btn.type = 'button'
        btn.className = 'pdv__dropdown__item'
        let rotulo = `${item.name || 'Item'} — ${formatarMoeda(item.price)}`
        if (origemTipo === 'unit') {
            rotulo += ` — Peça ${item.category || 'Avulsa'} (passo ${obterPassoUnit(item)})`
        } else if (esgotado) {
            rotulo += ' — Indisponível'
            btn.disabled = true
        }
        btn.textContent = rotulo
        btn.addEventListener('click', () => {
            if (btn.disabled || esgotado) return
            abrirModalItemPdv(origemTipo, item)
        })
        PDV_DROPDOWN_ITENS.appendChild(btn)
    }
    PDV_DROPDOWN_ITENS.hidden = false
}

function abrirModalNovoClientePdv(prefill) {
    const dados = prefill || {}
    if (PDV_CAD_NOME) PDV_CAD_NOME.value = String(dados.nome || '')
    if (PDV_CAD_TELEFONE) PDV_CAD_TELEFONE.value = String(dados.telefone || '')
    if (PDV_CAD_CPF) PDV_CAD_CPF.value = ''
    if (PDV_CAD_CEP) PDV_CAD_CEP.value = ''
    if (PDV_CAD_ESTADO) PDV_CAD_ESTADO.value = 'ES'
    if (PDV_CAD_RUA) PDV_CAD_RUA.value = ''
    if (PDV_CAD_NUMERO) PDV_CAD_NUMERO.value = ''
    if (PDV_CAD_BAIRRO) PDV_CAD_BAIRRO.value = ''
    if (PDV_CAD_CIDADE) PDV_CAD_CIDADE.value = ''
    if (PDV_CAD_REFERENCIA) PDV_CAD_REFERENCIA.value = ''
    if (PDV_CAD_APELIDO) PDV_CAD_APELIDO.value = ''
    abrirModalAdmin(MODAL_PDV_NOVO_CLIENTE, MENSAGEM_MODAL_PDV_NOVO_CLIENTE)
}

async function buscarClientesPdv() {
    if (!PDV_RESULTADOS_CLIENTE) return
    const termo = lerTexto(PDV_BUSCA_CLIENTE)
    if (!termo) {
        PDV_RESULTADOS_CLIENTE.replaceChildren()
        PDV_RESULTADOS_CLIENTE.hidden = true
        if (BTN_PDV_CADASTRAR_TERMO) BTN_PDV_CADASTRAR_TERMO.hidden = true
        return
    }

    const seqAtual = ++sequenciaBuscaClientePdv
    const res = await requisicaoApi(`/admin/customers/search?q=${encodeURIComponent(termo)}`, {
        method: 'GET',
        comAuth: true,
    })
    if (seqAtual !== sequenciaBuscaClientePdv) return

    PDV_RESULTADOS_CLIENTE.replaceChildren()
    const lista = res.ok ? extrairLista(res.dados) : []
    if (lista.length === 0) {
        PDV_RESULTADOS_CLIENTE.appendChild(
            criarTexto('p', `Nenhum cliente encontrado para "${termo}".`, 'admin__sugestao__vazia')
        )
        PDV_RESULTADOS_CLIENTE.hidden = false
        if (BTN_PDV_CADASTRAR_TERMO) {
            BTN_PDV_CADASTRAR_TERMO.textContent = `Cadastrar "${termo}"`
            BTN_PDV_CADASTRAR_TERMO.hidden = false
        }
        return
    }

    if (BTN_PDV_CADASTRAR_TERMO) BTN_PDV_CADASTRAR_TERMO.hidden = true
    for (const cli of lista) {
        const btn = document.createElement('button')
        btn.type = 'button'
        btn.className = 'admin__sugestao__item'
        const fone = cli.phone ? mascaraTelefone(cli.phone) : 'Sem telefone'
        btn.textContent = `${cli.name || 'Cliente'} — ${fone}`
        btn.addEventListener('click', () => {
            selecionarClientePdv(cli)
        })
        PDV_RESULTADOS_CLIENTE.appendChild(btn)
    }
    PDV_RESULTADOS_CLIENTE.hidden = false
}

async function consultarCepPdv() {
    if (!PDV_CEP) return
    const camposCepPdv = {
        cep: PDV_CEP,
        estado: PDV_ESTADO,
        rua: PDV_RUA,
        bairro: PDV_BAIRRO,
        cidade: PDV_CIDADE,
    }
    const dadosCep = await buscarCepAdmin(PDV_CEP.value, camposCepPdv, 'pdv', MENSAGEM_PDV)
    if (!dadosCep) return

    if (dadosCep.delivery && dadosCep.delivery.to_be_arranged) {
        taxaEntregaPdvCalculada = 0
        taxaEntregaACombinarPdv = true
        if (PDV_TAXA_INFO) PDV_TAXA_INFO.textContent = 'Taxa de entrega: A combinar para este endereço.'
    } else if (dadosCep.delivery && dadosCep.delivery.fee !== undefined && dadosCep.delivery.fee !== null) {
        taxaEntregaPdvCalculada = Number(dadosCep.delivery.fee) || 0
        taxaEntregaACombinarPdv = false
        if (PDV_TAXA_INFO) {
            PDV_TAXA_INFO.textContent = `Taxa de entrega calculada: ${formatarMoeda(taxaEntregaPdvCalculada)}`
        }
    } else {
        taxaEntregaPdvCalculada = 0
        taxaEntregaACombinarPdv = false
        if (PDV_TAXA_INFO) PDV_TAXA_INFO.textContent = ''
    }
    atualizarPreviewTotalPdv()
}

function abrirPainelVincularClientePdv() {
    if (PDV_CLIENTE_OPCOES) PDV_CLIENTE_OPCOES.hidden = true
    if (PDV_CLIENTE_MODO_BUSCA) PDV_CLIENTE_MODO_BUSCA.hidden = false
    if (PDV_BUSCA_CLIENTE && typeof PDV_BUSCA_CLIENTE.focus === 'function') {
        PDV_BUSCA_CLIENTE.focus()
    }
}

function alternarBloqueioComandaPdv(forcarEstado) {
    pedidoPdvBloqueado = forcarEstado !== undefined ? Boolean(forcarEstado) : !pedidoPdvBloqueado
    if (PDV_BLOQUEAR_PEDIDO) {
        PDV_BLOQUEAR_PEDIDO.checked = pedidoPdvBloqueado
    }
    if (pedidoPdvBloqueado) {
        mostrarMensagemElemento(MENSAGEM_PDV, 'Pedido bloqueado (F8). Desbloqueie para editar itens.', null)
    } else {
        mostrarMensagemElemento(MENSAGEM_PDV, '', null)
    }
    renderizarComandaPdv()
}

function renderizarResumoItensPagamentoPdv() {
    if (!PDV_PAGAMENTO_RESUMO_ITENS) return
    PDV_PAGAMENTO_RESUMO_ITENS.replaceChildren()
    const mostrarObs = PDV_PAGAMENTO_MOSTRAR_OBS ? Boolean(PDV_PAGAMENTO_MOSTRAR_OBS.checked) : true

    for (const item of comandaPdvItens) {
        const row = document.createElement('div')
        row.className = 'payment-summary__row'

        const esq = document.createElement('div')
        esq.appendChild(document.createTextNode(`${item.quantity}x ${item.name}`))
        if (mostrarObs && item.notes) {
            esq.appendChild(criarTexto('small', `Obs: ${item.notes}`, 'payment-summary__obs'))
        }
        if (mostrarObs && Array.isArray(item.addons) && item.addons.length > 0) {
            const listaAddons = item.addons.map((a) => `+ ${a.quantity}x ${a.name}`).join(', ')
            esq.appendChild(criarTexto('small', listaAddons, 'payment-summary__obs'))
        }
        row.appendChild(esq)
        row.appendChild(criarTexto('span', formatarMoeda(calcularTotalLinhaPdv(item)), 'order-money'))
        PDV_PAGAMENTO_RESUMO_ITENS.appendChild(row)
    }

    const taxa = calcularTaxaEntregaComandaPdv()
    if (taxa > 0) {
        const rowTaxa = document.createElement('div')
        rowTaxa.className = 'payment-summary__row'
        rowTaxa.appendChild(criarTexto('span', 'Taxa de entrega'))
        rowTaxa.appendChild(criarTexto('span', formatarMoeda(taxa), 'order-money'))
        PDV_PAGAMENTO_RESUMO_ITENS.appendChild(rowTaxa)
    }
}

function calcularTotaisPagamentoPdv() {
    const totalPagar = calcularTotalComandaPdv()
    const totalPagoRaw = pagamentosPdv.reduce((acc, p) => acc + Number(p.valor || 0), 0)
    const totalPago = Math.round(totalPagoRaw * 100) / 100
    const falta = Math.max(0, Math.round((totalPagar - totalPago) * 100) / 100)
    const troco = Math.max(0, Math.round((totalPago - totalPagar) * 100) / 100)
    return { totalPagar, totalPago, falta, troco }
}

function renderizarPagamentosPdv() {
    const { totalPagar, totalPago, falta, troco } = calcularTotaisPagamentoPdv()

    if (PDV_PAGAMENTO_TOTAL_PAGAR) {
        PDV_PAGAMENTO_TOTAL_PAGAR.textContent = formatarMoeda(totalPagar)
    }
    if (PDV_PAGAMENTO_FALTA) {
        PDV_PAGAMENTO_FALTA.textContent = formatarMoeda(falta)
    }
    if (PDV_PAGAMENTO_TOTAL_PAGO) {
        PDV_PAGAMENTO_TOTAL_PAGO.textContent = formatarMoeda(totalPago)
    }
    if (PDV_PAGAMENTO_TROCO_INFO) {
        PDV_PAGAMENTO_TROCO_INFO.textContent = troco > 0 ? `Troco: ${formatarMoeda(troco)}` : ''
    }
    if (PDV_VALOR_POR_PESSOA) {
        const pessoas = PDV_DIVIDIR_PESSOAS ? Math.max(1, Number.parseInt(PDV_DIVIDIR_PESSOAS.value, 10) || 1) : 1
        PDV_VALOR_POR_PESSOA.textContent = pessoas > 1 ? `${formatarMoeda(totalPagar / pessoas)} / pessoa` : ''
    }

    const quitado = totalPagar > 0 && falta <= 0.001
    if (MODAL_PDV_PAGAMENTO) {
        MODAL_PDV_PAGAMENTO.classList.toggle('is-paid', quitado)
    }

    if (!PDV_LISTA_PAGAMENTOS) return
    PDV_LISTA_PAGAMENTOS.replaceChildren()

    if (pagamentosPdv.length === 0) {
        const vazio = document.createElement('div')
        vazio.className = 'payment-entries__empty'
        vazio.appendChild(criarTexto('strong', 'Nenhum Pagamento Adicionado.'))
        vazio.appendChild(criarTexto('p', 'Escolha uma forma de pagamento acima para lançar.'))
        PDV_LISTA_PAGAMENTOS.appendChild(vazio)
        return
    }

    pagamentosPdv.forEach((pag, idx) => {
        const row = document.createElement('div')
        row.className = 'payment-entry'

        const main = document.createElement('div')
        main.className = 'payment-entry__main'
        main.appendChild(criarTexto('strong', pag.rotuloExibicao))

        const detalhes = ['Caixa #6']
        if (pag.pos) detalhes.push(pag.pos)
        if (pag.aut) detalhes.push(`Aut: ${pag.aut}`)
        if (pag.nsu) detalhes.push(`NSU: ${pag.nsu}`)
        if (pag.obs) detalhes.push(pag.obs)
        main.appendChild(criarTexto('span', detalhes.join(' | ')))
        row.appendChild(main)

        row.appendChild(criarTexto('span', `Pago: R$ ${formatarNumeroBr(pag.valor)}`, 'payment-entry__amount'))

        const btnExcluir = document.createElement('button')
        btnExcluir.type = 'button'
        btnExcluir.className = 'payment-entry__remover'
        btnExcluir.textContent = '🗑'
        btnExcluir.setAttribute('aria-label', `Remover pagamento ${pag.rotuloExibicao}`)
        btnExcluir.addEventListener('click', () => {
            pagamentosPdv.splice(idx, 1)
            renderizarPagamentosPdv()
        })
        row.appendChild(btnExcluir)

        PDV_LISTA_PAGAMENTOS.appendChild(row)
    })
}

function atualizarBotoesBandeiraSubmodal() {
    if (!PDV_SUBMODAL_PAGAMENTO) return
    const botoes = PDV_SUBMODAL_PAGAMENTO.querySelectorAll('.btn-card-brand')
    for (const btn of botoes) {
        const marca = btn.getAttribute('data-bandeira') || btn.dataset.bandeira || ''
        btn.classList.toggle('ativa', marca === bandeiraSubmodalAtual)
    }
}

function abrirSubmodalPagamentoPdv(metodoChave) {
    const meta = METODOS_PAGAMENTO_PDV[metodoChave]
    if (!meta || !PDV_SUBMODAL_PAGAMENTO) return

    metodoSubmodalAtual = metodoChave
    bandeiraSubmodalAtual = ''
    mostrarMensagemElemento(MENSAGEM_SUBMODAL_PAGAMENTO, '', null)

    if (PDV_SUBMODAL_TITULO) {
        PDV_SUBMODAL_TITULO.textContent = `Lançar ${meta.rotulo}`
    }
    if (PDV_SUBMODAL_VALOR) {
        PDV_SUBMODAL_VALOR.value = '0,00'
    }
    if (PDV_SUBMODAL_OBS) {
        PDV_SUBMODAL_OBS.value = ''
    }
    if (PDV_SUBMODAL_POS) {
        PDV_SUBMODAL_POS.value = ''
    }
    if (PDV_SUBMODAL_AUT) {
        PDV_SUBMODAL_AUT.value = ''
    }
    if (PDV_SUBMODAL_NSU) {
        PDV_SUBMODAL_NSU.value = ''
    }
    if (PDV_SUBMODAL_BLOCO_CARTAO) {
        PDV_SUBMODAL_BLOCO_CARTAO.hidden = !meta.exigeBandeira
    }
    atualizarBotoesBandeiraSubmodal()

    const { falta } = calcularTotaisPagamentoPdv()
    if (BTN_PDV_SUBMODAL_FALTANDO) {
        BTN_PDV_SUBMODAL_FALTANDO.textContent = `[B] ${formatarNumeroBr(falta)} (Faltando)`
    }

    PDV_SUBMODAL_PAGAMENTO.hidden = false
    PDV_SUBMODAL_PAGAMENTO.classList.add('is-open')
}

function salvarLancamentoPagamentoPdv() {
    if (!metodoSubmodalAtual) return
    const meta = METODOS_PAGAMENTO_PDV[metodoSubmodalAtual]
    if (!meta) return

    const valor = parseValorMonetarioPdv(PDV_SUBMODAL_VALOR ? PDV_SUBMODAL_VALOR.value : '')
    if (!Number.isFinite(valor) || valor <= 0) {
        mostrarMensagemElemento(MENSAGEM_SUBMODAL_PAGAMENTO, 'Informe um valor maior que zero.', 'erro')
        return
    }

    const bandeira = meta.exigeBandeira ? bandeiraSubmodalAtual : ''
    const rotuloExibicao = bandeira ? `${meta.rotulo} (${bandeira})` : meta.rotulo

    pagamentosPdv.push({
        id: proximoIdPagamentoPdv++,
        metodoChave: metodoSubmodalAtual,
        metodoApi: meta.metodoApi,
        rotulo: meta.rotulo,
        rotuloExibicao,
        bandeira,
        valor: Math.round(valor * 100) / 100,
        obs: lerTexto(PDV_SUBMODAL_OBS).slice(0, 160),
        pos: PDV_SUBMODAL_POS ? String(PDV_SUBMODAL_POS.value || '').trim() : '',
        aut: lerTexto(PDV_SUBMODAL_AUT).slice(0, 40),
        nsu: lerTexto(PDV_SUBMODAL_NSU).slice(0, 40),
    })

    fecharSubmodalPagamentoPdv()
    renderizarPagamentosPdv()
}

function abrirModalPagamentoPdv() {
    mostrarMensagemElemento(MENSAGEM_PDV, '', null)
    if (comandaPdvItens.length === 0) {
        mostrarMensagemElemento(MENSAGEM_PDV, 'Adicione ao menos um item à comanda do PDV.', 'erro')
        return
    }

    if (TITULO_MODAL_PDV_PAGAMENTO) {
        const qtd = comandaPdvItens.reduce((acc, i) => acc + Number(i.quantity || 0), 0)
        TITULO_MODAL_PDV_PAGAMENTO.textContent = `Pagamento — Comanda PDV (${qtd} un.)`
    }
    if (PDV_PAGAMENTO_CLIENTE_FAIXA) {
        const modalidadeAtual = PDV_MODALIDADE ? PDV_MODALIDADE.value : 'delivery'
        if (clientePdvSelecionado) {
            const fone = clientePdvSelecionado.phone ? mascaraTelefone(clientePdvSelecionado.phone) : 'Sem telefone'
            PDV_PAGAMENTO_CLIENTE_FAIXA.textContent = `Cliente: ${clientePdvSelecionado.name || 'Cliente'} (${fone})`
        } else if (modalidadeAtual === 'dine_in') {
            const mesaNum = lerTexto(PDV_MESA) || '01'
            const mesaFmt = /^\d+$/.test(mesaNum) ? mesaNum.padStart(2, '0') : mesaNum
            PDV_PAGAMENTO_CLIENTE_FAIXA.textContent = `Mesa ${mesaFmt} (nome opcional no PDV)`
        } else {
            PDV_PAGAMENTO_CLIENTE_FAIXA.textContent = 'Nenhum Cliente Selecionado.'
        }
    }

    fecharSubmodalPagamentoPdv()
    renderizarResumoItensPagamentoPdv()
    renderizarPagamentosPdv()
    abrirModalAdmin(MODAL_PDV_PAGAMENTO, MENSAGEM_MODAL_PDV_PAGAMENTO)
}

function consolidarPagamentoModalPdv() {
    const { totalPagar, totalPago } = calcularTotaisPagamentoPdv()
    const temDebito = pagamentosPdv.some((p) => p.metodoChave === 'debito')
    const temCredito = pagamentosPdv.some((p) => p.metodoChave === 'credito')

    let metodoApi = 'Pix'
    if (temDebito && temCredito) {
        metodoApi = 'Cartão Crédito e Débito'
    } else if (pagamentosPdv.length > 0) {
        const ordenados = pagamentosPdv.slice().sort((a, b) => b.valor - a.valor)
        metodoApi = ordenados[0].metodoApi
    }

    const temDinheiro = pagamentosPdv.some((p) => p.metodoChave === 'dinheiro')
    const changeFor = temDinheiro && totalPago > totalPagar ? Math.round(totalPago * 100) / 100 : undefined

    const resumoParcelas = pagamentosPdv.map((p) => {
        const extras = []
        if (p.aut) extras.push(`Aut:${p.aut}`)
        if (p.obs) extras.push(p.obs)
        const sufixo = extras.length > 0 ? ` (${extras.join(', ')})` : ''
        return `${p.rotuloExibicao} R$ ${formatarNumeroBr(p.valor)}${sufixo}`
    })

    return {
        metodoApi,
        changeFor,
        resumoTexto: resumoParcelas.length > 0 ? `Pagamentos PDV: ${resumoParcelas.join(' + ')}` : '',
    }
}

function resetarFormularioPdv() {
    categoriaPdvAtual = 'Todas'
    comandaPdvItens = []
    itemPdvEmEdicao = null
    clientePdvSelecionado = null
    taxaEntregaPdvCalculada = 0
    taxaEntregaACombinarPdv = false
    pedidoPdvBloqueado = false
    exibicaoCompletaPdv = true
    pagamentosPdv = []
    fecharSubmodalPagamentoPdv()
    if (MODAL_PDV_PAGAMENTO) MODAL_PDV_PAGAMENTO.classList.remove('is-paid')

    if (PDV_BLOQUEAR_PEDIDO) PDV_BLOQUEAR_PEDIDO.checked = false
    if (PDV_EXIBICAO_COMPLETA) PDV_EXIBICAO_COMPLETA.checked = true
    if (PDV_DIVIDIR_PESSOAS) PDV_DIVIDIR_PESSOAS.value = '1'
    if (PDV_BUSCA_ITEM) PDV_BUSCA_ITEM.value = ''
    if (PDV_BUSCA_CLIENTE) PDV_BUSCA_CLIENTE.value = ''
    if (PDV_DROPDOWN_ITENS) {
        PDV_DROPDOWN_ITENS.replaceChildren()
        PDV_DROPDOWN_ITENS.hidden = true
    }
    if (PDV_OBSERVACOES) PDV_OBSERVACOES.value = ''
    if (PDV_CEP) PDV_CEP.value = ''
    if (PDV_RUA) PDV_RUA.value = ''
    if (PDV_NUMERO) PDV_NUMERO.value = ''
    if (PDV_BAIRRO) PDV_BAIRRO.value = ''
    if (PDV_CIDADE) PDV_CIDADE.value = ''
    if (PDV_REFERENCIA) PDV_REFERENCIA.value = ''
    if (PDV_TAXA_INFO) PDV_TAXA_INFO.textContent = ''
    if (PDV_TAXA_MANUAL) PDV_TAXA_MANUAL.value = ''
    if (PDV_MESA) PDV_MESA.value = ''
    if (PDV_TROCO_PARA) PDV_TROCO_PARA.value = ''
    if (PDV_ENCOMENDA) PDV_ENCOMENDA.checked = false
    if (PDV_ENCOMENDA_NOTA) PDV_ENCOMENDA_NOTA.value = ''
    if (PDV_HORA_INICIO_COMANDA) {
        PDV_HORA_INICIO_COMANDA.textContent = `Iniciado em ${formatarDataHoraBrtPedido(new Date())}`
    }
    atualizarCriadoPorPdv()
    mostrarMensagemElemento(MENSAGEM_PDV, '', null)
    mostrarMensagemElemento(MENSAGEM_MODAL_PDV_PAGAMENTO, '', null)
    preencherSelectEnderecosPdv([])
    atualizarResumoClientePdv()
    mostrarOpcoesClientePdv()
    renderizarComandaPdv()
}

function obterDataBrtIso(valor) {
    const dt = valor ? new Date(valor) : new Date()
    if (Number.isNaN(dt.getTime())) return ''
    return new Intl.DateTimeFormat('sv-SE', {
        timeZone: 'America/Sao_Paulo',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
    }).format(dt)
}

function renderizarPedidosAtivosPdv() {
    if (!PDV_LISTA_PEDIDOS_ATIVOS) return
    PDV_LISTA_PEDIDOS_ATIVOS.replaceChildren()
    const hojeIso = obterDataBrtIso(new Date())
    const filtroModalidade = PDV_FILTRO_MODALIDADE ? PDV_FILTRO_MODALIDADE.value : 'all'

    const ativos = pedidosEmCache.filter((p) => {
        const status = String(p.status || '')
        if (status === 'Entregue' || status === 'Cancelado') return false
        const dataPedido = obterDataBrtIso(p.order_date || p.createdAt)
        if (dataPedido && dataPedido !== hojeIso) return false
        if (filtroModalidade && filtroModalidade !== 'all' && resolverTipoPedidoAdmin(p) !== filtroModalidade) {
            return false
        }
        return true
    })

    if (ativos.length === 0) {
        PDV_LISTA_PEDIDOS_ATIVOS.appendChild(
            criarTexto('p', 'Nenhum pedido ativo hoje para este filtro.', 'admin__vazio')
        )
        return
    }

    for (const pedido of ativos) {
        const card = document.createElement('article')
        card.className = 'admin__card pdv__pedido__ativo'

        const topo = document.createElement('div')
        topo.className = 'admin__card__topo'
        topo.appendChild(criarTexto('h4', `Pedido #${pedido.id}`, 'admin__card__titulo'))
        topo.appendChild(criarTexto('span', String(pedido.status || 'Pendente'), classeBadgeStatus(pedido.status)))
        card.appendChild(topo)

        const cliente = pedido.Customer || {}
        const nomeCliente = cliente.name ? String(cliente.name) : `Cliente #${pedido.customer_id}`
        const hora = formatarHoraBrtPedido(pedido.order_date || pedido.createdAt) || '--:--'
        card.appendChild(criarTexto('p', `${nomeCliente} — ${hora}`, 'admin__card__texto'))
        card.appendChild(
            criarTexto('p', `${pedido.payment_method || 'Pix'} | Total: ${formatarMoeda(pedido.total_amount)}`, 'admin__card__texto')
        )
        PDV_LISTA_PEDIDOS_ATIVOS.appendChild(card)
    }
}

function renderizarResumoCaixaPdv() {
    if (!PDV_RESUMO_CAIXA) return
    PDV_RESUMO_CAIXA.replaceChildren()
    PDV_RESUMO_CAIXA.appendChild(criarTexto('h4', 'Resumo do caixa (hoje)', 'admin__card__titulo'))

    const hojeIso = obterDataBrtIso(new Date())
    const pedidosHoje = pedidosEmCache.filter((p) => {
        if (String(p.status || '') === 'Cancelado') return false
        const dataPedido = obterDataBrtIso(p.order_date || p.createdAt)
        return !dataPedido || dataPedido === hojeIso
    })

    let faturamento = 0
    const totaisPorPagamento = new Map()
    for (const pedido of pedidosHoje) {
        const valor = Number(pedido.total_amount || 0)
        if (!Number.isFinite(valor)) continue
        faturamento += valor
        const forma = String(pedido.payment_method || 'Outros')
        totaisPorPagamento.set(forma, (totaisPorPagamento.get(forma) || 0) + valor)
    }

    PDV_RESUMO_CAIXA.appendChild(
        criarTexto('p', `Pedidos ativos/confirmados hoje: ${pedidosHoje.length}`, 'admin__card__texto')
    )
    PDV_RESUMO_CAIXA.appendChild(
        criarTexto('p', `Total movimentado: ${formatarMoeda(faturamento)}`, 'pdv__item__preco')
    )

    if (totaisPorPagamento.size > 0) {
        const listaFormas = document.createElement('div')
        listaFormas.className = 'pdv__caixa__formas'
        for (const [forma, valor] of totaisPorPagamento.entries()) {
            listaFormas.appendChild(
                criarTexto('p', `${forma}: ${formatarMoeda(valor)}`, 'admin__card__texto')
            )
        }
        PDV_RESUMO_CAIXA.appendChild(listaFormas)
    }
}

async function finalizarPedidoPdv(opcoes = {}) {
    if (
        enviandoPdv ||
        (BTN_PDV_FINALIZAR && BTN_PDV_FINALIZAR.disabled) ||
        (BTN_PDV_PAGAMENTO_FINALIZAR && BTN_PDV_PAGAMENTO_FINALIZAR.disabled) ||
        (BTN_PDV_PAGAMENTO_FINALIZAR_IMPRIMIR && BTN_PDV_PAGAMENTO_FINALIZAR_IMPRIMIR.disabled)
    ) {
        return
    }
    const viaModalPag = Boolean(opcoes && opcoes.viaModalPagamento)
    const alvoMensagem = viaModalPag ? MENSAGEM_MODAL_PDV_PAGAMENTO : MENSAGEM_PDV
    mostrarMensagemElemento(MENSAGEM_PDV, '', null)
    mostrarMensagemElemento(MENSAGEM_MODAL_PDV_PAGAMENTO, '', null)

    if (comandaPdvItens.length === 0) {
        mostrarMensagemElemento(alvoMensagem, 'Adicione ao menos um item à comanda do PDV.', 'erro')
        return
    }

    const modalidade = PDV_MODALIDADE ? PDV_MODALIDADE.value : 'delivery'

    if (!clientePdvSelecionado && modalidade !== 'dine_in') {
        mostrarMensagemElemento(alvoMensagem, 'Selecione ou cadastre um cliente no painel à direita.', 'erro')
        return
    }

    if (viaModalPag && pagamentosPdv.length === 0) {
        mostrarMensagemElemento(MENSAGEM_MODAL_PDV_PAGAMENTO, 'Lance ao menos um pagamento antes de finalizar.', 'erro')
        return
    }

    const orderItems = comandaPdvItens
        .filter((i) => i.tipo === 'menu')
        .map((i) => {
            const payloadItem = { menu_item_id: i.id, quantity: i.quantity }
            if (i.notes) payloadItem.notes = i.notes
            return payloadItem
        })
    const unitItems = comandaPdvItens
        .filter((i) => i.tipo === 'unit')
        .map((i) => ({ unit_id: i.id, quantity: i.quantity }))

    const obsUnidades = comandaPdvItens
        .filter((i) => i.tipo === 'unit' && i.notes)
        .map((i) => `${i.quantity}x ${i.name}: ${i.notes}`)

    const addonsMapa = new Map()
    for (const item of comandaPdvItens) {
        if (!Array.isArray(item.addons)) continue
        for (const addon of item.addons) {
            addonsMapa.set(addon.name, (addonsMapa.get(addon.name) || 0) + Number(addon.quantity || 0))
        }
    }

    const encomendaAtiva = Boolean(PDV_ENCOMENDA && PDV_ENCOMENDA.checked)
    const pixConfirmado = Boolean(PDV_PIX_CONFIRMADO && PDV_PIX_CONFIRMADO.checked)

    const consolidado = viaModalPag && pagamentosPdv.length > 0 ? consolidarPagamentoModalPdv() : null
    const pagamento = consolidado ? consolidado.metodoApi : (PDV_PAGAMENTO ? PDV_PAGAMENTO.value : 'Pix')

    const corpo = {
        origin: 'pdv',
        order_type: modalidade,
        payment_method: pagamento,
        status:
            encomendaAtiva || (!viaModalPag && pagamento === 'Pix' && !pixConfirmado)
                ? 'Pendente'
                : 'Confirmado',
    }
    if (clientePdvSelecionado && clientePdvSelecionado.id !== undefined && clientePdvSelecionado.id !== null) {
        corpo.customer_id = Number(clientePdvSelecionado.id)
    }

    if (orderItems.length > 0) {
        corpo.order_items = orderItems
    }
    if (unitItems.length > 0) {
        corpo.unit_items = unitItems
    }
    if (addonsMapa.size > 0) {
        corpo.addons = Array.from(addonsMapa.entries()).map(([name, quantity]) => ({ name, quantity }))
    }

    const partesObsGeral = []
    const obsTexto = lerTexto(PDV_OBSERVACOES)
    if (obsTexto) partesObsGeral.push(obsTexto)
    if (obsUnidades.length > 0) partesObsGeral.push(...obsUnidades)
    if (consolidado && consolidado.resumoTexto) partesObsGeral.push(consolidado.resumoTexto)
    if (partesObsGeral.length > 0) {
        corpo.notes = partesObsGeral.join(' | ').slice(0, 1000)
    }

    if (modalidade === 'dine_in') {
        const mesa = lerTexto(PDV_MESA)
        if (!mesa) {
            mostrarMensagemElemento(alvoMensagem, 'Informe o número da mesa.', 'erro')
            return
        }
        corpo.table_number = mesa
    } else if (modalidade === 'delivery') {
        const addressIdSelecionado = PDV_SELECT_ENDERECO ? Number(PDV_SELECT_ENDERECO.value) : 0
        if (Number.isInteger(addressIdSelecionado) && addressIdSelecionado > 0) {
            corpo.address_id = addressIdSelecionado
        } else {
            const cepLimpo = limparDigitos(PDV_CEP ? PDV_CEP.value : '')
            const rua = lerTexto(PDV_RUA)
            const numeroCasa = lerTexto(PDV_NUMERO) || 'S/N'
            const bairro = lerTexto(PDV_BAIRRO)
            const cidade = lerTexto(PDV_CIDADE)
            const estado = lerTexto(PDV_ESTADO).toUpperCase() || 'ES'
            const referencia = lerTexto(PDV_REFERENCIA)
            if (cepLimpo.length !== 8 && !rua) {
                mostrarMensagemElemento(
                    alvoMensagem,
                    'Informe o CEP ou o endereço completo para entrega.',
                    'erro'
                )
                return
            }
            const enderecoData = { numero_casa: numeroCasa, estado }
            if (cepLimpo.length === 8) enderecoData.CEP = cepLimpo
            if (rua) enderecoData.rua = rua
            if (bairro) enderecoData.bairro = bairro
            if (cidade) enderecoData.cidade = cidade
            if (referencia) enderecoData.referencia = referencia
            corpo.delivery_address_data = enderecoData
        }

        const taxaManual = calcularTaxaManualPdv()
        if (Number.isNaN(taxaManual)) {
            mostrarMensagemElemento(alvoMensagem, 'Informe uma taxa de entrega válida.', 'erro')
            return
        }
        if (taxaManual !== undefined) {
            corpo.delivery_fee = taxaManual
        }
    }

    if (consolidado && consolidado.changeFor !== undefined) {
        corpo.change_for = consolidado.changeFor
    } else if (pagamento === 'Dinheiro') {
        const trocoBruto = lerTexto(PDV_TROCO_PARA).replace(',', '.')
        if (trocoBruto) {
            const trocoNum = Number(trocoBruto)
            if (!Number.isFinite(trocoNum) || trocoNum <= 0) {
                mostrarMensagemElemento(alvoMensagem, 'Informe um valor válido para o troco.', 'erro')
                return
            }
            corpo.change_for = trocoNum
        }
    }

    if (encomendaAtiva) {
        corpo.is_preorder = true
        const notaEnc = lerTexto(PDV_ENCOMENDA_NOTA)
        if (notaEnc) corpo.preorder_note = notaEnc
    }
    if (opcoes && opcoes.imprimir === true) {
        corpo.skip_auto_print = true
    }

    enviandoPdv = true
    if (BTN_PDV_FINALIZAR) BTN_PDV_FINALIZAR.disabled = true
    if (BTN_PDV_PAGAMENTO_FINALIZAR) BTN_PDV_PAGAMENTO_FINALIZAR.disabled = true
    if (BTN_PDV_PAGAMENTO_FINALIZAR_IMPRIMIR) BTN_PDV_PAGAMENTO_FINALIZAR_IMPRIMIR.disabled = true

    try {
        const res = await requisicaoApi('/pedidos', {
            method: 'POST',
            comAuth: true,
            body: corpo,
        })
        if (!res.ok || !res.dados) {
            mostrarMensagemElemento(alvoMensagem, res.erro || 'Não foi possível finalizar o pedido no PDV.', 'erro')
            return
        }
        const idNovo = res.dados.id
        let avisoImpressao = ''
        if (opcoes && opcoes.imprimir === true && idNovo) {
            let tipoTicketAdmin = 'both'
            if (modalidade === 'dine_in') {
                tipoTicketAdmin = 'kitchen'
            }
            const resPrint = await requisicaoApi(`/pedidos/${Number(idNovo)}/imprimir`, {
                method: 'POST',
                comAuth: true,
                body: { ticketType: tipoTicketAdmin, reprint: false },
            })
            if (!resPrint.ok) {
                avisoImpressao = ` (Pedido salvo; impressão pendente: ${resPrint.erro || 'verifique a impressora.'})`
            }
        }
        resetarFormularioPdv()
        fecharModalAdmin(MODAL_PDV_PAGAMENTO)
        fecharModalAdmin(MODAL_PDV_CRIAR)
        mostrarMensagemAdmin(`Pedido #${idNovo} criado com sucesso pelo PDV!${avisoImpressao}`, 'sucesso')
        await Promise.all([carregarPedidos(), carregarDashboard(), carregarMenuItems(), carregarClientes()])
        renderizarPedidosAtivosPdv()
        renderizarResumoCaixaPdv()
    } finally {
        enviandoPdv = false
        if (BTN_PDV_FINALIZAR) BTN_PDV_FINALIZAR.disabled = false
        if (BTN_PDV_PAGAMENTO_FINALIZAR) BTN_PDV_PAGAMENTO_FINALIZAR.disabled = false
        if (BTN_PDV_PAGAMENTO_FINALIZAR_IMPRIMIR) BTN_PDV_PAGAMENTO_FINALIZAR_IMPRIMIR.disabled = false
    }
}

function normalizarGradeHorariosEstado(bruto) {
    const padrao = criarGradeHorariosPadrao()
    if (!bruto || typeof bruto !== 'object') return padrao
    for (const item of DIAS_SEMANA_HORARIOS) {
        const entrada = bruto[item.dia]
        if (!entrada || typeof entrada !== 'object') continue
        const turnosBrutos = Array.isArray(entrada.shifts) ? entrada.shifts : []
        const turnosLimpos = turnosBrutos
            .filter((t) => t && typeof t === 'object')
            .slice(0, 5)
            .map((t) => ({
                open: String(t.open || '18:30'),
                close: String(t.close || '22:30'),
            }))
        padrao[item.dia] = {
            enabled: Boolean(entrada.enabled),
            shifts: turnosLimpos,
        }
    }
    return padrao
}

function lerHorariosDoDom() {
    if (!LISTA_HORARIOS_SEMANA) return normalizarGradeHorariosEstado(gradeHorariosAtual)
    const linhasDias = LISTA_HORARIOS_SEMANA.querySelectorAll('.horarios__dia')
    if (linhasDias.length === 0) return normalizarGradeHorariosEstado(gradeHorariosAtual)

    const grade = {}
    for (const linha of linhasDias) {
        const dia = String(linha.dataset.dia || '')
        if (!dia) continue
        const checkAtivo = linha.querySelector('.horarios__dia__ativo')
        const rowsTurnos = linha.querySelectorAll('.horarios__turno')
        const shifts = []
        for (const rowTurno of rowsTurnos) {
            const inputOpen = rowTurno.querySelector('.horarios__input__open')
            const inputClose = rowTurno.querySelector('.horarios__input__close')
            shifts.push({
                open: inputOpen ? String(inputOpen.value || '').trim() : '18:30',
                close: inputClose ? String(inputClose.value || '').trim() : '22:30',
            })
        }
        grade[dia] = {
            enabled: Boolean(checkAtivo && checkAtivo.checked),
            shifts,
        }
    }
    return normalizarGradeHorariosEstado(grade)
}

function criarLinhaTurnoHorario(turno, listaTurnos) {
    const rowTurno = document.createElement('div')
    rowTurno.className = 'horarios__turno'

    const lblAbre = document.createElement('label')
    lblAbre.appendChild(document.createTextNode('Abre '))
    const inputOpen = document.createElement('input')
    inputOpen.type = 'time'
    inputOpen.className = 'horarios__input__open'
    inputOpen.value = turno.open || '18:30'
    lblAbre.appendChild(inputOpen)

    const lblFecha = document.createElement('label')
    lblFecha.appendChild(document.createTextNode('Fecha '))
    const inputClose = document.createElement('input')
    inputClose.type = 'time'
    inputClose.className = 'horarios__input__close'
    inputClose.value = turno.close || '22:30'
    lblFecha.appendChild(inputClose)

    const btnRemover = document.createElement('button')
    btnRemover.type = 'button'
    btnRemover.className = 'admin__btn admin__btn--perigo'
    btnRemover.textContent = 'Remover turno'
    btnRemover.addEventListener('click', () => {
        if (listaTurnos && rowTurno.parentNode === listaTurnos) {
            listaTurnos.removeChild(rowTurno)
        }
        gradeHorariosAtual = lerHorariosDoDom()
    })

    rowTurno.appendChild(lblAbre)
    rowTurno.appendChild(lblFecha)
    rowTurno.appendChild(btnRemover)
    return rowTurno
}

function renderizarHorariosSemana() {
    if (!LISTA_HORARIOS_SEMANA) return
    LISTA_HORARIOS_SEMANA.replaceChildren()

    for (const item of DIAS_SEMANA_HORARIOS) {
        const configDia = gradeHorariosAtual[item.dia] || {
            enabled: true,
            shifts: [{ open: '18:30', close: '22:30' }],
        }
        const linhaDia = document.createElement('div')
        linhaDia.className = 'admin__card horarios__dia'
        linhaDia.dataset.dia = item.dia
        linhaDia.setAttribute('data-dia', item.dia)

        const topoDia = document.createElement('div')
        topoDia.className = 'horarios__dia__topo'

        const labelAtivo = document.createElement('label')
        labelAtivo.className = 'admin__check'
        const checkAtivo = document.createElement('input')
        checkAtivo.type = 'checkbox'
        checkAtivo.className = 'horarios__dia__ativo'
        checkAtivo.checked = Boolean(configDia.enabled)

        const listaTurnos = document.createElement('div')
        listaTurnos.className = 'horarios__turnos'

        checkAtivo.addEventListener('change', () => {
            if (checkAtivo.checked && listaTurnos.querySelectorAll('.horarios__turno').length === 0) {
                listaTurnos.appendChild(criarLinhaTurnoHorario({ open: '18:30', close: '22:30' }, listaTurnos))
            }
            gradeHorariosAtual = lerHorariosDoDom()
        })
        labelAtivo.appendChild(checkAtivo)
        labelAtivo.appendChild(document.createTextNode(` ${item.nome}`))
        topoDia.appendChild(labelAtivo)

        const btnAdd = document.createElement('button')
        btnAdd.type = 'button'
        btnAdd.className = 'admin__btn horarios__btn__add'
        btnAdd.textContent = '+ Adicionar turno'
        btnAdd.addEventListener('click', () => {
            if (listaTurnos.querySelectorAll('.horarios__turno').length >= 5) {
                mostrarMensagemElemento(MENSAGEM_HORARIOS, 'Informe no máximo 5 turnos por dia.', 'erro')
                return
            }
            listaTurnos.appendChild(criarLinhaTurnoHorario({ open: '11:00', close: '14:30' }, listaTurnos))
            gradeHorariosAtual = lerHorariosDoDom()
        })
        topoDia.appendChild(btnAdd)
        linhaDia.appendChild(topoDia)

        for (const turno of configDia.shifts) {
            listaTurnos.appendChild(criarLinhaTurnoHorario(turno, listaTurnos))
        }
        linhaDia.appendChild(listaTurnos)
        LISTA_HORARIOS_SEMANA.appendChild(linhaDia)
    }
}

async function salvarHorariosFuncionamento() {
    if (salvandoHorarios || (BTN_SALVAR_HORARIOS && BTN_SALVAR_HORARIOS.disabled)) return
    mostrarMensagemElemento(MENSAGEM_HORARIOS, '', null)

    const gradeAtualizada = lerHorariosDoDom()
    const autoAtivo = CHECK_HORARIO_AUTOMATICO ? Boolean(CHECK_HORARIO_AUTOMATICO.checked) : true

    for (const item of DIAS_SEMANA_HORARIOS) {
        const cfgDia = gradeAtualizada[item.dia]
        if (cfgDia.enabled && cfgDia.shifts.length === 0) {
            mostrarMensagemElemento(
                MENSAGEM_HORARIOS,
                'Adicione ao menos um turno para cada dia marcado como aberto.',
                'erro'
            )
            return
        }
        for (const turno of cfgDia.shifts) {
            if (!turno.open || !turno.close) {
                mostrarMensagemElemento(MENSAGEM_HORARIOS, 'Revise os dias e horários informados antes de salvar.', 'erro')
                return
            }
            if (turno.open === turno.close) {
                mostrarMensagemElemento(
                    MENSAGEM_HORARIOS,
                    'Horário de fechamento não pode ser igual ao de abertura.',
                    'erro'
                )
                return
            }
        }
    }

    salvandoHorarios = true
    if (BTN_SALVAR_HORARIOS) BTN_SALVAR_HORARIOS.disabled = true

    try {
        const res = await requisicaoApi('/store/schedule', {
            method: 'PUT',
            comAuth: true,
            body: {
                auto_schedule_enabled: autoAtivo,
                business_hours: gradeAtualizada,
            },
        })
        if (!res.ok || !res.dados) {
            mostrarMensagemElemento(
                MENSAGEM_HORARIOS,
                res.erro || 'Não foi possível salvar os horários de funcionamento.',
                'erro'
            )
            return
        }
        horarioAutomaticoAtivo = Boolean(res.dados.auto_schedule_enabled)
        gradeHorariosAtual = normalizarGradeHorariosEstado(res.dados.business_hours || gradeAtualizada)
        if (res.dados.is_open !== undefined) {
            atualizarUiStatusLoja(res.dados.is_open)
        }
        renderizarHorariosSemana()
        mostrarMensagemElemento(MENSAGEM_HORARIOS, 'Horários de funcionamento salvos com sucesso.', 'sucesso')
    } finally {
        salvandoHorarios = false
        if (BTN_SALVAR_HORARIOS) BTN_SALVAR_HORARIOS.disabled = false
    }
}

if (BTN_SAIR_PDV) {
    BTN_SAIR_PDV.addEventListener('click', sairDoPdv)
}
if (PDV_FILTRO_MODALIDADE) {
    PDV_FILTRO_MODALIDADE.addEventListener('change', renderizarPedidosAtivosPdv)
    PDV_FILTRO_MODALIDADE.addEventListener('input', renderizarPedidosAtivosPdv)
}
if (BTN_PDV_CRIAR_PEDIDO) {
    BTN_PDV_CRIAR_PEDIDO.addEventListener('click', () => {
        resetarFormularioPdv()
        renderizarCategoriasPdv()
        atualizarVisibilidadeModalidadePdv()
        abrirModalAdmin(MODAL_PDV_CRIAR, MENSAGEM_PDV)
    })
}
if (BTN_FECHAR_MODAL_PDV_CRIAR) {
    BTN_FECHAR_MODAL_PDV_CRIAR.addEventListener('click', () => fecharModalAdmin(MODAL_PDV_CRIAR))
}
if (BTN_FECHAR_MODAL_PDV_CRIAR_TOPO) {
    BTN_FECHAR_MODAL_PDV_CRIAR_TOPO.addEventListener('click', () => fecharModalAdmin(MODAL_PDV_CRIAR))
}
if (BTN_PDV_PRODUTOS_F3) {
    BTN_PDV_PRODUTOS_F3.addEventListener('click', () => {
        renderizarCategoriasPdv()
        if (PDV_DROPDOWN_ITENS) {
            categoriaPdvAtual = 'Promoções'
            renderizarCategoriasPdv()
            renderizarCatalogoPdv()
        }
        if (PDV_BUSCA_ITEM && typeof PDV_BUSCA_ITEM.focus === 'function') {
            PDV_BUSCA_ITEM.focus()
        }
    })
}
if (PDV_BLOQUEAR_PEDIDO) {
    PDV_BLOQUEAR_PEDIDO.addEventListener('change', () => {
        alternarBloqueioComandaPdv(Boolean(PDV_BLOQUEAR_PEDIDO.checked))
    })
}
if (PDV_EXIBICAO_COMPLETA) {
    PDV_EXIBICAO_COMPLETA.addEventListener('change', () => {
        exibicaoCompletaPdv = Boolean(PDV_EXIBICAO_COMPLETA.checked)
        renderizarComandaPdv()
    })
}
if (BTN_PDV_VINCULAR_CLIENTE_F11) {
    BTN_PDV_VINCULAR_CLIENTE_F11.addEventListener('click', abrirPainelVincularClientePdv)
}
if (BTN_PDV_MAIS_OPCOES_F12) {
    BTN_PDV_MAIS_OPCOES_F12.addEventListener('click', () => {
        if (PDV_DETALHES_OPCOES) {
            PDV_DETALHES_OPCOES.open = !PDV_DETALHES_OPCOES.open
        }
        if (
            (!PDV_DETALHES_OPCOES || PDV_DETALHES_OPCOES.open) &&
            PDV_BLOCO_TAXAS_MODALIDADE &&
            typeof PDV_BLOCO_TAXAS_MODALIDADE.scrollIntoView === 'function'
        ) {
            PDV_BLOCO_TAXAS_MODALIDADE.scrollIntoView({ block: 'nearest' })
        }
    })
}
if (BTN_PDV_IMPRIMIR_F9) {
    BTN_PDV_IMPRIMIR_F9.addEventListener('click', () => {
        finalizarPedidoPdv({ viaModalPagamento: false, imprimir: true })
    })
}
if (BTN_PDV_ABRIR_PAGAMENTO) {
    BTN_PDV_ABRIR_PAGAMENTO.addEventListener('click', abrirModalPagamentoPdv)
}
if (BTN_FECHAR_MODAL_PDV_PAGAMENTO) {
    BTN_FECHAR_MODAL_PDV_PAGAMENTO.addEventListener('click', () => {
        fecharSubmodalPagamentoPdv()
        fecharModalAdmin(MODAL_PDV_PAGAMENTO)
    })
}
if (BTN_PDV_PAGAMENTO_VOLTAR) {
    BTN_PDV_PAGAMENTO_VOLTAR.addEventListener('click', () => {
        fecharSubmodalPagamentoPdv()
        fecharModalAdmin(MODAL_PDV_PAGAMENTO)
    })
}
if (BTN_PDV_SELECIONAR_DIVIDIR && PDV_DIVIDIR_PESSOAS) {
    BTN_PDV_SELECIONAR_DIVIDIR.addEventListener('click', () => {
        if (typeof PDV_DIVIDIR_PESSOAS.focus === 'function') PDV_DIVIDIR_PESSOAS.focus()
        renderizarPagamentosPdv()
    })
}
if (PDV_DIVIDIR_PESSOAS) {
    PDV_DIVIDIR_PESSOAS.addEventListener('input', renderizarPagamentosPdv)
    PDV_DIVIDIR_PESSOAS.addEventListener('change', renderizarPagamentosPdv)
}
if (PDV_PAGAMENTO_MOSTRAR_OBS) {
    PDV_PAGAMENTO_MOSTRAR_OBS.addEventListener('change', renderizarResumoItensPagamentoPdv)
}
if (BTN_PDV_PAGAMENTO_TAXAS_F10) {
    BTN_PDV_PAGAMENTO_TAXAS_F10.addEventListener('click', () => {
        fecharSubmodalPagamentoPdv()
        fecharModalAdmin(MODAL_PDV_PAGAMENTO)
        if (PDV_DETALHES_OPCOES) {
            PDV_DETALHES_OPCOES.open = true
        }
        if (PDV_MODALIDADE && typeof PDV_MODALIDADE.focus === 'function') {
            PDV_MODALIDADE.focus()
        }
    })
}
if (BTN_PDV_PAGAMENTO_IMPRIMIR_F6) {
    BTN_PDV_PAGAMENTO_IMPRIMIR_F6.addEventListener('click', () => {
        mostrarMensagemElemento(
            MENSAGEM_MODAL_PDV_PAGAMENTO,
            'Use Finalizar e Imprimir (F9) para gravar o pedido e emitir na impressora térmica.',
            null
        )
    })
}
if (PDV_METODOS_GRID) {
    const botoesMetodo = PDV_METODOS_GRID.querySelectorAll('.payment-method-btn')
    for (const btn of botoesMetodo) {
        btn.addEventListener('click', () => {
            const chave = btn.getAttribute('data-metodo') || btn.dataset.metodo || ''
            if (chave) abrirSubmodalPagamentoPdv(chave)
        })
    }
}
if (PDV_SUBMODAL_PAGAMENTO) {
    const botoesCedulas = PDV_SUBMODAL_PAGAMENTO.querySelectorAll('.btn-cash-bill')
    for (const btn of botoesCedulas) {
        btn.addEventListener('click', (evento) => {
            const valorCedula = Number(btn.getAttribute('data-valor') || btn.dataset.valor || 0)
            if (!Number.isFinite(valorCedula) || valorCedula <= 0) return
            const atual = parseValorMonetarioPdv(PDV_SUBMODAL_VALOR ? PDV_SUBMODAL_VALOR.value : '0')
            const base = Number.isFinite(atual) ? atual : 0
            const novoValor = evento && evento.shiftKey ? base + valorCedula : valorCedula
            if (PDV_SUBMODAL_VALOR) {
                PDV_SUBMODAL_VALOR.value = formatarNumeroBr(novoValor)
            }
        })
    }
    const botoesBandeiras = PDV_SUBMODAL_PAGAMENTO.querySelectorAll('.btn-card-brand')
    for (const btn of botoesBandeiras) {
        btn.addEventListener('click', () => {
            bandeiraSubmodalAtual = btn.getAttribute('data-bandeira') || btn.dataset.bandeira || ''
            atualizarBotoesBandeiraSubmodal()
        })
    }
}
if (BTN_PDV_SUBMODAL_FALTANDO) {
    BTN_PDV_SUBMODAL_FALTANDO.addEventListener('click', () => {
        const { falta } = calcularTotaisPagamentoPdv()
        if (PDV_SUBMODAL_VALOR) {
            PDV_SUBMODAL_VALOR.value = formatarNumeroBr(falta)
        }
    })
}
if (BTN_PDV_SUBMODAL_LIMPAR) {
    BTN_PDV_SUBMODAL_LIMPAR.addEventListener('click', () => {
        if (PDV_SUBMODAL_VALOR) {
            PDV_SUBMODAL_VALOR.value = '0,00'
        }
    })
}
if (BTN_PDV_SUBMODAL_VOLTAR) {
    BTN_PDV_SUBMODAL_VOLTAR.addEventListener('click', fecharSubmodalPagamentoPdv)
}
if (BTN_PDV_SUBMODAL_SALVAR) {
    BTN_PDV_SUBMODAL_SALVAR.addEventListener('click', salvarLancamentoPagamentoPdv)
}
if (BTN_PDV_PAGAMENTO_FINALIZAR) {
    BTN_PDV_PAGAMENTO_FINALIZAR.addEventListener('click', () => {
        finalizarPedidoPdv({ viaModalPagamento: true, imprimir: false })
    })
}
if (BTN_PDV_PAGAMENTO_FINALIZAR_IMPRIMIR) {
    BTN_PDV_PAGAMENTO_FINALIZAR_IMPRIMIR.addEventListener('click', () => {
        finalizarPedidoPdv({ viaModalPagamento: true, imprimir: true })
    })
}
if (PDV_BUSCA_ITEM) {
    PDV_BUSCA_ITEM.addEventListener('input', renderizarCatalogoPdv)
}
if (BTN_PDV_MODO_PESQUISA_CLIENTE) {
    BTN_PDV_MODO_PESQUISA_CLIENTE.addEventListener('click', () => {
        if (PDV_CLIENTE_OPCOES) PDV_CLIENTE_OPCOES.hidden = true
        if (PDV_CLIENTE_MODO_BUSCA) PDV_CLIENTE_MODO_BUSCA.hidden = false
        if (PDV_BUSCA_CLIENTE && typeof PDV_BUSCA_CLIENTE.focus === 'function') {
            PDV_BUSCA_CLIENTE.focus()
        }
    })
}
if (BTN_PDV_VOLTAR_OPCOES_CLIENTE) {
    BTN_PDV_VOLTAR_OPCOES_CLIENTE.addEventListener('click', mostrarOpcoesClientePdv)
}
if (PDV_BUSCA_CLIENTE) {
    PDV_BUSCA_CLIENTE.addEventListener('input', () => {
        if (timerBuscaClientePdv) clearTimeout(timerBuscaClientePdv)
        timerBuscaClientePdv = setTimeout(buscarClientesPdv, 180)
    })
}
if (BTN_PDV_ABRIR_NOVO_CLIENTE) {
    BTN_PDV_ABRIR_NOVO_CLIENTE.addEventListener('click', () => abrirModalNovoClientePdv({}))
}
if (BTN_PDV_CADASTRAR_TERMO) {
    BTN_PDV_CADASTRAR_TERMO.addEventListener('click', () => {
        const termo = lerTexto(PDV_BUSCA_CLIENTE)
        const digitos = limparDigitos(termo)
        const ehFone = !/[A-Za-zÀ-ÿ]/.test(termo) && digitos.length >= 8
        abrirModalNovoClientePdv(ehFone ? { telefone: mascaraTelefone(digitos) } : { nome: termo })
    })
}
if (BTN_FECHAR_MODAL_PDV_NOVO_CLIENTE) {
    BTN_FECHAR_MODAL_PDV_NOVO_CLIENTE.addEventListener('click', () => fecharModalAdmin(MODAL_PDV_NOVO_CLIENTE))
}
if (PDV_CAD_TELEFONE) {
    PDV_CAD_TELEFONE.addEventListener('input', () => {
        PDV_CAD_TELEFONE.value = mascaraTelefone(PDV_CAD_TELEFONE.value)
    })
}
if (PDV_CAD_CPF) {
    PDV_CAD_CPF.addEventListener('input', () => {
        PDV_CAD_CPF.value = mascaraCpf(PDV_CAD_CPF.value)
    })
}
if (PDV_CAD_CEP) {
    const camposCepPdvCli = {
        cep: PDV_CAD_CEP,
        estado: PDV_CAD_ESTADO,
        rua: PDV_CAD_RUA,
        bairro: PDV_CAD_BAIRRO,
        cidade: PDV_CAD_CIDADE,
    }
    PDV_CAD_CEP.addEventListener('input', () => {
        PDV_CAD_CEP.value = mascaraCep(PDV_CAD_CEP.value)
        if (limparDigitos(PDV_CAD_CEP.value).length === 8) {
            buscarCepAdmin(PDV_CAD_CEP.value, camposCepPdvCli, 'pdvCliente', MENSAGEM_MODAL_PDV_NOVO_CLIENTE)
        }
    })
}
if (BTN_PDV_CAD_SEM_NUMERO && PDV_CAD_NUMERO) {
    BTN_PDV_CAD_SEM_NUMERO.addEventListener('click', () => {
        PDV_CAD_NUMERO.value = 'S/N'
    })
}
if (FORM_PDV_NOVO_CLIENTE) {
    FORM_PDV_NOVO_CLIENTE.addEventListener('submit', async (evento) => {
        evento.preventDefault()
        if (enviandoNovoClientePdv || (BTN_SALVAR_PDV_NOVO_CLIENTE && BTN_SALVAR_PDV_NOVO_CLIENTE.disabled)) return
        mostrarMensagemElemento(MENSAGEM_MODAL_PDV_NOVO_CLIENTE, '', null)

        const nome = lerTexto(PDV_CAD_NOME)
        const fone = normalizarTelefone(PDV_CAD_TELEFONE ? PDV_CAD_TELEFONE.value : '')
        if (nome.length < 2 || (fone && fone.length < 10)) {
            mostrarMensagemElemento(
                MENSAGEM_MODAL_PDV_NOVO_CLIENTE,
                'Informe nome completo (mínimo 2 letras) e, se desejar informar WhatsApp, inclua DDD válido.',
                'erro'
            )
            return
        }

        const corpo = { name: nome }
        if (fone) {
            corpo.phone = fone
        }
        const cpfLimpo = limparDigitos(PDV_CAD_CPF ? PDV_CAD_CPF.value : '')
        if (cpfLimpo) corpo.cpf = cpfLimpo

        const cepLimpo = limparDigitos(PDV_CAD_CEP ? PDV_CAD_CEP.value : '')
        const rua = lerTexto(PDV_CAD_RUA)
        if (cepLimpo.length === 8 || rua) {
            const endereco = {
                name: lerTexto(PDV_CAD_APELIDO) || 'Principal',
                estado: lerTexto(PDV_CAD_ESTADO).toUpperCase() || 'ES',
                numero_casa: lerTexto(PDV_CAD_NUMERO) || 'S/N',
            }
            if (cepLimpo.length === 8) endereco.CEP = cepLimpo
            if (rua) endereco.rua = rua
            const bairro = lerTexto(PDV_CAD_BAIRRO)
            const cidade = lerTexto(PDV_CAD_CIDADE)
            const referencia = lerTexto(PDV_CAD_REFERENCIA)
            if (bairro) endereco.bairro = bairro
            if (cidade) endereco.cidade = cidade
            if (referencia) endereco.referencia = referencia
            corpo.address = endereco
        }

        enviandoNovoClientePdv = true
        if (BTN_SALVAR_PDV_NOVO_CLIENTE) BTN_SALVAR_PDV_NOVO_CLIENTE.disabled = true
        try {
            const res = await requisicaoApi('/admin/customers/soft', {
                method: 'POST',
                comAuth: true,
                body: corpo,
            })
            if (!res.ok || !res.dados) {
                mostrarMensagemElemento(
                    MENSAGEM_MODAL_PDV_NOVO_CLIENTE,
                    res.erro || 'Não foi possível cadastrar o cliente.',
                    'erro'
                )
                return
            }
            const cli = res.dados.customer || res.dados
            cli.addresses = res.dados.addresses || cli.addresses || []
            fecharModalAdmin(MODAL_PDV_NOVO_CLIENTE)
            selecionarClientePdv(cli)
            carregarClientes()
        } finally {
            enviandoNovoClientePdv = false
            if (BTN_SALVAR_PDV_NOVO_CLIENTE) BTN_SALVAR_PDV_NOVO_CLIENTE.disabled = false
        }
    })
}
if (BTN_PDV_ITEM_MENOS) {
    BTN_PDV_ITEM_MENOS.addEventListener('click', () => {
        if (!itemPdvEmEdicao) return
        itemPdvEmEdicao.quantity = Math.max(itemPdvEmEdicao.step, itemPdvEmEdicao.quantity - itemPdvEmEdicao.step)
        atualizarSubtotalItemPdv()
    })
}
if (BTN_PDV_ITEM_MAIS) {
    BTN_PDV_ITEM_MAIS.addEventListener('click', () => {
        if (!itemPdvEmEdicao) return
        itemPdvEmEdicao.quantity += itemPdvEmEdicao.step
        atualizarSubtotalItemPdv()
    })
}
if (BTN_PDV_ITEM_CANCELAR) {
    BTN_PDV_ITEM_CANCELAR.addEventListener('click', () => {
        fecharModalAdmin(MODAL_PDV_ITEM)
        itemPdvEmEdicao = null
    })
}
if (BTN_PDV_ITEM_CONFIRMAR) {
    BTN_PDV_ITEM_CONFIRMAR.addEventListener('click', confirmarItemPdv)
}
document.addEventListener('keydown', (evento) => {
    if (!evento) return
    const key = String(evento.key || '')
    const tag = evento.target && evento.target.tagName ? String(evento.target.tagName).toUpperCase() : ''
    const emCampoTexto = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT'
    const submodalAberto = Boolean(PDV_SUBMODAL_PAGAMENTO && PDV_SUBMODAL_PAGAMENTO.classList.contains('is-open'))

    if (key === 'Escape') {
        if (MODAL_PDV_NOVO_CLIENTE && MODAL_PDV_NOVO_CLIENTE.open) {
            if (typeof evento.preventDefault === 'function') evento.preventDefault()
            fecharModalAdmin(MODAL_PDV_NOVO_CLIENTE)
            return
        }
        if (MODAL_PDV_ITEM && MODAL_PDV_ITEM.open) {
            if (typeof evento.preventDefault === 'function') evento.preventDefault()
            fecharModalAdmin(MODAL_PDV_ITEM)
            itemPdvEmEdicao = null
            return
        }
        if (submodalAberto) {
            if (typeof evento.preventDefault === 'function') evento.preventDefault()
            fecharSubmodalPagamentoPdv()
            return
        }
        if (MODAL_PDV_PAGAMENTO && MODAL_PDV_PAGAMENTO.open) {
            if (typeof evento.preventDefault === 'function') evento.preventDefault()
            fecharModalAdmin(MODAL_PDV_PAGAMENTO)
            return
        }
        if (MODAL_PDV_CRIAR && MODAL_PDV_CRIAR.open) {
            if (typeof evento.preventDefault === 'function') evento.preventDefault()
            fecharModalAdmin(MODAL_PDV_CRIAR)
            return
        }
        if (document.body && document.body.classList && document.body.classList.contains('modo-pdv-ativo')) {
            if (typeof evento.preventDefault === 'function') evento.preventDefault()
            sairDoPdv()
        }
        return
    }

    if (key === 'Enter') {
        if (submodalAberto && MODAL_PDV_PAGAMENTO && MODAL_PDV_PAGAMENTO.open) {
            if (tag === 'TEXTAREA' || tag === 'BUTTON') return
            if (typeof evento.preventDefault === 'function') evento.preventDefault()
            salvarLancamentoPagamentoPdv()
            return
        }
        if (
            MODAL_PDV_ITEM &&
            MODAL_PDV_ITEM.open &&
            !(MODAL_PDV_NOVO_CLIENTE && MODAL_PDV_NOVO_CLIENTE.open)
        ) {
            if (tag === 'TEXTAREA' || tag === 'BUTTON') return
            if (typeof evento.preventDefault === 'function') evento.preventDefault()
            confirmarItemPdv()
        }
        return
    }

    if (MODAL_PDV_PAGAMENTO && MODAL_PDV_PAGAMENTO.open) {
        if (submodalAberto) {
            if (!emCampoTexto) {
                const lower = key.toLowerCase()
                if (lower === 'b' && BTN_PDV_SUBMODAL_FALTANDO) {
                    if (typeof evento.preventDefault === 'function') evento.preventDefault()
                    BTN_PDV_SUBMODAL_FALTANDO.click()
                } else if (lower === 'l' && BTN_PDV_SUBMODAL_LIMPAR) {
                    if (typeof evento.preventDefault === 'function') evento.preventDefault()
                    BTN_PDV_SUBMODAL_LIMPAR.click()
                } else if (['v', 'x', 'm', 's'].includes(lower)) {
                    const mapaBandeiras = { v: 'Visa', x: 'Amex', m: 'Master', s: 'Outra' }
                    if (typeof evento.preventDefault === 'function') evento.preventDefault()
                    bandeiraSubmodalAtual = mapaBandeiras[lower]
                    atualizarBotoesBandeiraSubmodal()
                }
            }
            return
        }

        if (key === 'F7') {
            if (typeof evento.preventDefault === 'function') evento.preventDefault()
            finalizarPedidoPdv({ viaModalPagamento: true, imprimir: false })
            return
        }
        if (key === 'F9') {
            if (typeof evento.preventDefault === 'function') evento.preventDefault()
            finalizarPedidoPdv({ viaModalPagamento: true, imprimir: true })
            return
        }
        if (key === 'F10' && BTN_PDV_PAGAMENTO_TAXAS_F10) {
            if (typeof evento.preventDefault === 'function') evento.preventDefault()
            BTN_PDV_PAGAMENTO_TAXAS_F10.click()
            return
        }
        if (!emCampoTexto) {
            const mapaAtalhos = {
                a: 'dinheiro',
                b: 'debito',
                c: 'credito',
                p: 'pix',
                d: 'vale_refeicao',
                e: 'vale_alimentacao',
                f: 'fiado',
                o: 'outros',
            }
            const metodo = mapaAtalhos[key.toLowerCase()]
            if (metodo) {
                if (typeof evento.preventDefault === 'function') evento.preventDefault()
                abrirSubmodalPagamentoPdv(metodo)
            }
        }
        return
    }

    if (
        MODAL_PDV_CRIAR &&
        MODAL_PDV_CRIAR.open &&
        !(MODAL_PDV_ITEM && MODAL_PDV_ITEM.open) &&
        !(MODAL_PDV_NOVO_CLIENTE && MODAL_PDV_NOVO_CLIENTE.open)
    ) {
        if (key === 'F3' && BTN_PDV_PRODUTOS_F3) {
            if (typeof evento.preventDefault === 'function') evento.preventDefault()
            BTN_PDV_PRODUTOS_F3.click()
        } else if (key === 'F5') {
            if (typeof evento.preventDefault === 'function') evento.preventDefault()
            abrirModalPagamentoPdv()
        } else if (key === 'F8') {
            if (typeof evento.preventDefault === 'function') evento.preventDefault()
            alternarBloqueioComandaPdv()
        } else if (key === 'F9') {
            if (typeof evento.preventDefault === 'function') evento.preventDefault()
            finalizarPedidoPdv({ viaModalPagamento: false, imprimir: true })
        } else if (key === 'F11') {
            if (typeof evento.preventDefault === 'function') evento.preventDefault()
            abrirPainelVincularClientePdv()
        }
    }
})
if (PDV_MODALIDADE) {
    PDV_MODALIDADE.addEventListener('change', atualizarVisibilidadeModalidadePdv)
    PDV_MODALIDADE.addEventListener('input', atualizarVisibilidadeModalidadePdv)
}
if (PDV_SELECT_ENDERECO) {
    PDV_SELECT_ENDERECO.addEventListener('change', () => {
        if (!clientePdvSelecionado || !Array.isArray(clientePdvSelecionado.addresses)) return
        const end = clientePdvSelecionado.addresses.find((a) => String(a.id) === String(PDV_SELECT_ENDERECO.value))
        if (!end) return
        aplicarEnderecoPdv(end)
    })
}
if (PDV_CEP) {
    PDV_CEP.addEventListener('input', () => {
        PDV_CEP.value = mascaraCep(PDV_CEP.value)
        if (limparDigitos(PDV_CEP.value).length === 8) {
            consultarCepPdv()
        }
    })
}
if (BTN_PDV_SEM_NUMERO && PDV_NUMERO) {
    BTN_PDV_SEM_NUMERO.addEventListener('click', () => {
        PDV_NUMERO.value = 'S/N'
    })
}
if (PDV_TAXA_MANUAL) {
    PDV_TAXA_MANUAL.addEventListener('input', atualizarPreviewTotalPdv)
}
if (BTN_PDV_FINALIZAR) {
    BTN_PDV_FINALIZAR.addEventListener('click', () => finalizarPedidoPdv({ viaModalPagamento: false }))
}
if (BTN_SALVAR_HORARIOS) {
    BTN_SALVAR_HORARIOS.addEventListener('click', salvarHorariosFuncionamento)
}

if (BTN_SAIR) {
    BTN_SAIR.addEventListener('click', () => {
        bloquearPainel('Sessão encerrada. Entre com uma conta de administrador para continuar.')
    })
}

async function verificarAcessoAdmin() {
    let token = buscarToken()
    let candidatoId = null

    if (token && !tokenExpirado(token)) {
        const payload = lerPayloadToken(token)
        if (payload && payload.user && typeof payload.user === 'object') {
            candidatoId = payload.user.id
        } else if (payload) {
            candidatoId = payload.id
        }
        if (!ehIdPositivo(candidatoId)) {
            limparSessao()
            bloquearPainel('Sessão inválida. Entre novamente para continuar.')
            return
        }
    } else if (localStorage.getItem(CHAVE_USUARIO) !== null) {
        const usuarioSalvo = buscarUsuarioSalvo()
        if (!usuarioSalvo) {
            limparSessao()
            bloquearPainel('Sessão inválida. Entre novamente para continuar.')
            return
        }
        candidatoId = usuarioSalvo.id
    } else {
        const renovado = await renovarToken()
        if (!renovado.ok || !renovado.token) {
            bloquearPainel('Entre com uma conta de administrador para gerenciar o restaurante.')
            return
        }
        token = renovado.token
        const payload = lerPayloadToken(token)
        if (payload && payload.user && typeof payload.user === 'object') {
            candidatoId = payload.user.id
        } else if (payload) {
            candidatoId = payload.id
        }
    }

    if (!ehIdPositivo(candidatoId)) {
        limparSessao()
        bloquearPainel('Sessão inválida. Entre novamente para continuar.')
        return
    }

    const [resPerfil, configAmbiente] = await Promise.all([
        requisicaoApi(`/users/${Number(candidatoId)}`, {
            method: 'GET',
            comAuth: true,
        }),
        buscarConfigAmbiente(),
    ])

    if (!resPerfil.ok || !resPerfil.dados || resPerfil.dados.role !== 'admin') {
        bloquearPainel('Acesso exclusivo para administradores.')
        return
    }

    nomeAdminLogado = String(resPerfil.dados.name || 'Admin')
    atualizarCriadoPorPdv()

    if (ADMIN_CARREGANDO) ADMIN_CARREGANDO.hidden = true
    if (ADMIN_BLOQUEADO) ADMIN_BLOQUEADO.hidden = true
    if (ADMIN_CONTEUDO) ADMIN_CONTEUDO.hidden = false

    const relatosAtivos = Boolean(configAmbiente && configAmbiente.errorReportsEnabled === true)
    if (TAB_RELATOS) {
        TAB_RELATOS.hidden = !relatosAtivos
    }

    const tarefas = [
        carregarStatusLoja(),
        carregarStatusImpressora(),
        carregarDashboard(),
        carregarConfiguracaoDestaques(),
        carregarPedidos(),
        carregarMenuItems(),
        carregarMenuImages(),
        carregarUnidades(),
        carregarCatalogOptions(),
        carregarMotoboys(),
        carregarClientes(),
        carregarEnderecos(),
    ]
    if (relatosAtivos) {
        tarefas.push(carregarRelatos())
    }
    renderizarItensModalPedido()
    renderizarComandaPdv()
    atualizarVisibilidadeModalidadePdv()
    renderizarHorariosSemana()
    await Promise.all(tarefas)
    if (window.location && window.location.hash === '#pdv') {
        ativarAba('pdv')
    }
}

verificarAcessoAdmin()
})();
