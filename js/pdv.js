"use strict";

// Rota dedicada do PDV em tela cheia (/html/pdv.html) sem dependência de style.css/admin.js
(function () {
const {
    API_URL,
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
    aoRenovarSessao,
    montarHeaders,
    requisicaoApi,
} = window.SHIMA_API

const PDV_CARREGANDO = document.querySelector('#pdvCarregando')
const PDV_BLOQUEADO = document.querySelector('#pdvBloqueado')
const MENSAGEM_BLOQUEIO = document.querySelector('#mensagemBloqueioPdv')
const PDV_APP = document.querySelector('#pdvApp')

const PDV_TOPBAR = document.querySelector('#pdvTopbar')
const BTN_PDV_MENU_DROPDOWN = document.querySelector('#btnPdvMenuDropdown')
const PDV_MENU_DROPDOWN = document.querySelector('#pdvMenuDropdown')
const BTN_NAV_PDV_PEDIDOS = document.querySelector('#btnNavPdvPedidos')
const BTN_NAV_PDV_CAIXA = document.querySelector('#btnNavPdvCaixa')
const BTN_NAV_PDV_MESAS = document.querySelector('#btnNavPdvMesas')
const BTN_NAV_PDV_KDS = document.querySelector('#btnNavPdvKds')
const BTN_NAV_PDV_QR = document.querySelector('#btnNavPdvQr')
const BTN_NAV_PDV_ADMIN = document.querySelector('#btnNavPdvAdmin')
const BTN_PDV_ABRIR_COMANDOS = document.querySelector('#btnPdvAbrirComandos')

const PDV_PEDIDOS_BUSCA = document.querySelector('#pdvPedidosBusca')
const BTN_LIMPAR_BUSCA_PDV = document.querySelector('#btnLimparBuscaPdv')
const PDV_CONEXAO_STATUS_PILL = document.querySelector('#pdvConexaoStatusPill')
const PDV_IMPRESSORA_STATUS_PILL = document.querySelector('#pdvImpressoraStatusPill')
const BTN_PDV_ALTERNAR_SOM = document.querySelector('#btnPdvAlternarSom')
const PDV_SSE_TOAST = document.querySelector('#pdvSseToast')
const PDV_SSE_TOAST_TEXTO = document.querySelector('#pdvSseToastTexto')
const BTN_VER_PEDIDO_SSE_TOAST = document.querySelector('#btnVerPedidoSseToast')
const BTN_FECHAR_PDV_SSE_TOAST = document.querySelector('#btnFecharPdvSseToast')
const PDV_BANNER_COMANDA_ATUALIZADA = document.querySelector('#pdvBannerComandaAtualizada')
const PDV_BANNER_COMANDA_TEXTO = document.querySelector('#pdvBannerComandaTexto')
const BTN_PDV_RECARREGAR_COMANDA = document.querySelector('#btnPdvRecarregarComanda')
const BTN_PDV_CAIXA_STATUS_PILL = document.querySelector('#btnPdvCaixaStatusPill')
const BTN_DROP_PDV_ATALHOS = document.querySelector('#btnDropPdvAtalhos')
const MODAL_PDV_ATALHOS = document.querySelector('#modalPdvAtalhos')
const BTN_FECHAR_MODAL_PDV_ATALHOS = document.querySelector('#btnFecharModalPdvAtalhos')
const BTN_PDV_ALTERNAR_TEMA = document.querySelector('#btnPdvAlternarTema')
const PDV_TEMA_LABEL = document.querySelector('#pdvTemaLabel')
const BTN_DROP_PDV_BALCAO = document.querySelector('#btnDropPdvBalcao')
const BTN_DROP_PDV_HISTORICO_CAIXA = document.querySelector('#btnDropPdvHistoricoCaixa')
const BTN_DROP_PDV_TEMA = document.querySelector('#btnDropPdvTema')
const BTN_DROP_PDV_ADMIN = document.querySelector('#btnDropPdvAdmin')
const BTN_PDV_EDITAR_PEDIDO_F6 = document.querySelector('#btnPdvEditarPedidoF6')
const BTN_PDV_NOVO_PEDIDO_F2 = document.querySelector('#btnPdvNovoPedidoF2')
const PDV_NAV_BADGE_PEDIDOS = document.querySelector('#pdvNavBadgePedidos')
const PDV_NAV_BADGE_MESAS = document.querySelector('#pdvNavBadgeMesas')
const PDV_NAV_BADGE_KDS = document.querySelector('#pdvNavBadgeKds')

const PDV_VIEW_KDS = document.querySelector('#pdvViewKds')
const PDV_KDS_RESUMO_ATIVOS = document.querySelector('#pdvKdsResumoAtivos')
const PDV_KDS_BUSCA = document.querySelector('#pdvKdsBusca')
const PDV_KDS_FILTROS_TIPO = document.querySelector('#pdvKdsFiltrosTipo')
const BTN_PDV_KDS_FILTRO_ATRASADOS = document.querySelector('#btnPdvKdsFiltroAtrasados')
const BTN_PDV_KDS_ATUALIZAR = document.querySelector('#btnPdvKdsAtualizar')
const BTN_PDV_KDS_TELA_CHEIA = document.querySelector('#btnPdvKdsTelaCheia')
const PDV_KDS_BANCADA_LISTA = document.querySelector('#pdvKdsBancadaLista')
const BTN_PDV_KDS_LIMPAR_FILTRO_BANCADA = document.querySelector('#btnPdvKdsLimparFiltroBancada')
const BTN_PDV_KDS_TOGGLE_BANCADA = document.querySelector('#btnPdvKdsToggleBancada')
const MENSAGEM_PDV_KDS = document.querySelector('#mensagemPdvKds')
const PDV_KDS_COUNT_NOVOS = document.querySelector('#pdvKdsCountNovos')
const PDV_KDS_COL_NOVOS = document.querySelector('#pdvKdsColNovos')
const PDV_KDS_COUNT_PREPARO = document.querySelector('#pdvKdsCountPreparo')
const PDV_KDS_COL_PREPARO = document.querySelector('#pdvKdsColPreparo')
const PDV_KDS_COUNT_ROTA = document.querySelector('#pdvKdsCountRota')
const PDV_KDS_COL_ROTA = document.querySelector('#pdvKdsColRota')
const BTN_PDV_KDS_VOLTAR = document.querySelector('#btnPdvKdsVoltar')

const PDV_VIEW_PEDIDOS = document.querySelector('#pdvViewPedidos')
const PDV_KPI_EM_ANDAMENTO = document.querySelector('#pdvKpiEmAndamento')
const PDV_KPI_A_PAGAR = document.querySelector('#pdvKpiAPagar')
const PDV_KPI_EM_ROTA = document.querySelector('#pdvKpiEmRota')
const PDV_KPI_ENCOMENDAS = document.querySelector('#pdvKpiEncomendas')
const PDV_KPI_FATURAMENTO = document.querySelector('#pdvKpiFaturamento')
const BTN_PDV_KPI_EM_ANDAMENTO = document.querySelector('#btnPdvKpiEmAndamento')
const BTN_PDV_KPI_EM_ROTA = document.querySelector('#btnPdvKpiEmRota')
const BTN_PDV_KPI_ENCOMENDAS = document.querySelector('#btnPdvKpiEncomendas')
const BTN_PDV_FILTRO_NAO_PAGOS = document.querySelector('#btnPdvFiltroNaoPagos')
const PDV_SUBFILTRO_ENCOMENDAS = document.querySelector('#pdvSubfiltroEncomendas')

const PDV_PEDIDO_DRAWER = document.querySelector('#pdvPedidoDrawer')
const PDV_DRAWER_TITULO = document.querySelector('#pdvDrawerTitulo')
const PDV_DRAWER_STATUS_BADGE = document.querySelector('#pdvDrawerStatusBadge')
const BTN_FECHAR_PDV_DRAWER = document.querySelector('#btnFecharPdvDrawer')
const PDV_DRAWER_ENCOMENDA = document.querySelector('#pdvDrawerEncomenda')
const PDV_DRAWER_CLIENTE = document.querySelector('#pdvDrawerCliente')
const PDV_DRAWER_ENDERECO = document.querySelector('#pdvDrawerEndereco')
const PDV_DRAWER_MOTOBOY_BOX = document.querySelector('#pdvDrawerMotoboyBox')
const PDV_DRAWER_SELECT_MOTOBOY = document.querySelector('#pdvDrawerSelectMotoboy')
const PDV_DRAWER_ITENS = document.querySelector('#pdvDrawerItens')
const BTN_PDV_DRAWER_AVANCAR = document.querySelector('#btnPdvDrawerAvancar')
const BTN_PDV_DRAWER_COBRAR = document.querySelector('#btnPdvDrawerCobrar')
const BTN_PDV_DRAWER_IMPRIMIR = document.querySelector('#btnPdvDrawerImprimir')
const BTN_PDV_DRAWER_EDITAR = document.querySelector('#btnPdvDrawerEditar')

const PDV_MODALIDADE_SEGMENTED = document.querySelector('#pdvModalidadeSegmented')
const PDV_CATALOGO_BACKDROP = document.querySelector('#pdvCatalogoBackdrop')
const PDV_POPOVER_TITULO = document.querySelector('#pdvPopoverTitulo')
const PDV_CATALOGO_MODAL_BUSCA = document.querySelector('#pdvCatalogoModalBusca')

const PDV_PRINT_DROPUP = document.querySelector('#pdvPrintDropup')
const MENU_PDV_IMPRIMIR_OPCOES = document.querySelector('#menuPdvImprimirOpcoes')
const BTN_PDV_IMPRIMIR_ESCOLHA_COZINHA = document.querySelector('#btnPdvImprimirEscolhaCozinha')
const BTN_PDV_IMPRIMIR_ESCOLHA_MOTOBOY = document.querySelector('#btnPdvImprimirEscolhaMotoboy')
const BTN_PDV_IMPRIMIR_ESCOLHA_AMBAS = document.querySelector('#btnPdvImprimirEscolhaAmbas')
const PDV_PEDIDOS_PERIODO_BADGE = document.querySelector('#pdvPedidosPeriodoBadge')
const PDV_PERIODO_SELECT = document.querySelector('#pdvPeriodoSelect')
const PDV_HORAS_INPUT = document.querySelector('#pdvHorasInput')
const PDV_DATA_INPUT = document.querySelector('#pdvDataInput')
const BTN_PDV_ATUALIZAR_PEDIDOS = document.querySelector('#btnPdvAtualizarPedidos')
const PDV_FILTROS_TIPO = document.querySelector('#pdvFiltrosTipo')
const PDV_FILTROS_STATUS = document.querySelector('#pdvFiltrosStatus')
const PDV_PEDIDOS_SELECIONAR_TODOS = document.querySelector('#pdvPedidosSelecionarTodos')
const MENSAGEM_PDV_PEDIDOS = document.querySelector('#mensagemPdvPedidos')
const PDV_PEDIDOS_TABELA_BODY = document.querySelector('#pdvPedidosTabelaBody')
const BTN_PDV_ACAO_EDITAR = document.querySelector('#btnPdvAcaoEditar')
const BTN_PDV_ACAO_DESPACHAR = document.querySelector('#btnPdvAcaoDespachar')
const BTN_PDV_ACAO_IMPRIMIR = document.querySelector('#btnPdvAcaoImprimir')
const BTN_PDV_ACAO_FINALIZAR_LOTE = document.querySelector('#btnPdvAcaoFinalizarLote')
const BTN_PDV_ACAO_CANCELAR_RASCUNHO = document.querySelector('#btnPdvAcaoCancelarRascunho')
const PDV_PEDIDOS_RESUMO_QTD = document.querySelector('#pdvPedidosResumoQtd')
const PDV_PEDIDOS_RESUMO_TOTAL = document.querySelector('#pdvPedidosResumoTotal')
const BTN_PDV_PAG_ANTERIOR = document.querySelector('#btnPdvPagAnterior')
const PDV_PAG_INDICATOR = document.querySelector('#pdvPagIndicator')
const BTN_PDV_PAG_PROXIMA = document.querySelector('#btnPdvPagProxima')

const PDV_VIEW_CAIXA = document.querySelector('#pdvViewCaixa')
const PDV_CAIXA_HEADER_BAR = document.querySelector('#pdvCaixaHeaderBar')
const PDV_CAIXA_HEADER_TITULO = document.querySelector('#pdvCaixaHeaderTitulo')
const PDV_CAIXA_HEADER_SUB = document.querySelector('#pdvCaixaHeaderSub')
const BTN_PDV_CAIXA_TAB_ATUAL = document.querySelector('#btnPdvCaixaTabAtual')
const BTN_PDV_CAIXA_TAB_BALCAO = document.querySelector('#btnPdvCaixaTabBalcao')
const BTN_PDV_CAIXA_TAB_HISTORICO = document.querySelector('#btnPdvCaixaTabHistorico')
const PDV_CAIXA_SUB_ATUAL = document.querySelector('#pdvCaixaSubAtual')
const PDV_CAIXA_BALCAO_PANEL = document.querySelector('#pdvCaixaBalcaoPanel')
const PDV_CAIXA_HISTORICO_PANEL = document.querySelector('#pdvCaixaHistoricoPanel')
const MENSAGEM_PDV_CAIXA = document.querySelector('#mensagemPdvCaixa')
const PDV_CAIXA_FECHADO_PANEL = document.querySelector('#pdvCaixaFechadoPanel')
const PDV_CAIXA_SALDO_INICIAL = document.querySelector('#pdvCaixaSaldoInicial')
const PDV_CAIXA_OBS_ABERTURA = document.querySelector('#pdvCaixaObsAbertura')
const BTN_PDV_ABRIR_CAIXA_F2 = document.querySelector('#btnPdvAbrirCaixaF2')
const PDV_CAIXA_ABERTO_PANEL = document.querySelector('#pdvCaixaAbertoPanel')
const PDV_CAIXA_INFO_OPERADOR = document.querySelector('#pdvCaixaInfoOperador')
const PDV_CAIXA_INFO_INICIAL = document.querySelector('#pdvCaixaInfoInicial')
const PDV_CAIXA_INFO_OBS = document.querySelector('#pdvCaixaInfoObs')
const PDV_CAIXA_INFO_ABERTURA = document.querySelector('#pdvCaixaInfoAbertura')
const BTN_PDV_SUPRIMENTO_RAPIDO = document.querySelector('#btnPdvSuprimentoRapido')
const BTN_PDV_IFOOD_RAPIDO = document.querySelector('#btnPdvIfoodRapido')
const BTN_PDV_SANGRIA_RAPIDA = document.querySelector('#btnPdvSangriaRapida')
const PDV_CAIXA_BUSCA_MOV = document.querySelector('#pdvCaixaBuscaMov')
const PDV_CAIXA_FILTRO_METODO = document.querySelector('#pdvCaixaFiltroMetodo')
const PDV_CAIXA_MOSTRAR_ESTORNADOS = document.querySelector('#pdvCaixaMostrarEstornados')
const BTN_PDV_NOVO_LANCAMENTO = document.querySelector('#btnPdvNovoLancamento')
const FORM_PDV_MOVIMENTO = document.querySelector('#formPdvMovimento')
const PDV_MOV_TIPO = document.querySelector('#pdvMovTipo')
const PDV_MOV_VALOR = document.querySelector('#pdvMovValor')
const PDV_MOV_DESC = document.querySelector('#pdvMovDesc')
const PDV_MOV_METODO = document.querySelector('#pdvMovMetodo')
const BTN_PDV_SALVAR_MOVIMENTO = document.querySelector('#btnPdvSalvarMovimento')
const PDV_CAIXA_MOVIMENTOS_BODY = document.querySelector('#pdvCaixaMovimentosBody')
const PDV_CAIXA_RESUMO_INICIAL = document.querySelector('#pdvCaixaResumoInicial')
const PDV_CAIXA_RESUMO_ENTRADAS = document.querySelector('#pdvCaixaResumoEntradas')
const PDV_CAIXA_RESUMO_METODOS = document.querySelector('#pdvCaixaResumoMetodos')
const PDV_CAIXA_RESUMO_SAIDAS = document.querySelector('#pdvCaixaResumoSaidas')
const PDV_CAIXA_RESUMO_DINHEIRO = document.querySelector('#pdvCaixaResumoDinheiro')
const PDV_CAIXA_RESUMO_TUDO = document.querySelector('#pdvCaixaResumoTudo')
const PDV_CAIXA_BALCAO_STATUS = document.querySelector('#pdvCaixaBalcaoStatus')
const PDV_CAIXA_BALCAO_SUB = document.querySelector('#pdvCaixaBalcaoSub')
const BTN_PDV_BALCAO_CANCELAR = document.querySelector('#btnPdvBalcaoCancelar')
const BTN_PDV_BALCAO_NOVO_PEDIDO = document.querySelector('#btnPdvBalcaoNovoPedido')
const BTN_PDV_ATUALIZAR_HISTORICO_CAIXA = document.querySelector('#btnPdvAtualizarHistoricoCaixa')
const PDV_CAIXA_HISTORICO_BODY = document.querySelector('#pdvCaixaHistoricoBody')
const BTN_PDV_CAIXA_VOLTAR = document.querySelector('#btnPdvCaixaVoltar')
const BTN_PDV_CAIXA_IMPRIMIR_RESUMO = document.querySelector('#btnPdvCaixaImprimirResumo')
const BTN_PDV_CAIXA_IMPRIMIR_MOV = document.querySelector('#btnPdvCaixaImprimirMov')
const BTN_PDV_FECHAR_CAIXA_F3 = document.querySelector('#btnPdvFecharCaixaF3')

const PDV_VIEW_MESAS = document.querySelector('#pdvViewMesas')
const PDV_MESAS_BUSCA = document.querySelector('#pdvMesasBusca')
const BTN_PDV_MESAS_ATUALIZAR = document.querySelector('#btnPdvMesasAtualizar')
const BTN_PDV_MESAS_NOVO_BALCAO = document.querySelector('#btnPdvMesasNovoBalcao')
const PDV_MESAS_FILTROS = document.querySelector('#pdvMesasFiltros')
const MENSAGEM_PDV_MESAS = document.querySelector('#mensagemPdvMesas')
const PDV_MESAS_GRID = document.querySelector('#pdvMesasGrid')
const BTN_PDV_MESAS_VOLTAR = document.querySelector('#btnPdvMesasVoltar')

const PDV_VIEW_QR = document.querySelector('#pdvViewQr')
const FORM_PDV_CONFIG_MESAS = document.querySelector('#formPdvConfigMesas')
const PDV_CONFIG_QTD_MESAS = document.querySelector('#pdvConfigQtdMesas')
const BTN_PDV_SALVAR_MESAS = document.querySelector('#btnPdvSalvarMesas')
const BTN_PDV_IMPRIMIR_PLACAS = document.querySelector('#btnPdvImprimirPlacas')
const MENSAGEM_PDV_QR = document.querySelector('#mensagemPdvQr')
const PDV_QR_GRID = document.querySelector('#pdvQrGrid')
const BTN_PDV_QR_VOLTAR = document.querySelector('#btnPdvQrVoltar')

const PDV_VIEW_COMANDA = document.querySelector('#pdvViewComanda')
const PDV_COMANDA_TITULO_TOPO = document.querySelector('#pdvComandaTituloTopo')
const BTN_VOLTAR_COMANDA_TOPO = document.querySelector('#btnVoltarComandaTopo')

const PDV_STATUS_LOJA_BADGE = document.querySelector('#pdvStatusLojaBadge')
const BTN_VOLTAR_ADMIN_TOPO = document.querySelector('#btnVoltarAdminTopo')
const BTN_VOLTAR_ADMIN_ESC = document.querySelector('#btnVoltarAdminEsc')
const BTN_PDV_CANCELAR_RASCUNHO_COMANDA = document.querySelector('#btnPdvCancelarRascunhoComanda')

const PDV_NUMERO_MESA_HEADER = document.querySelector('#pdvNumeroMesaHeader')
const PDV_NUMERO_PEDIDO_HEADER = document.querySelector('#pdvNumeroPedidoHeader')
const PDV_STATUS_PEDIDO_HEADER = document.querySelector('#pdvStatusPedidoHeader')
const PDV_BADGE_PAGO_HEADER = document.querySelector('#pdvBadgePagoHeader')
const PDV_HORA_INICIO_COMANDA = document.querySelector('#pdvHoraInicioComanda')
const PDV_BUSCA_ITEM = document.querySelector('#pdvBuscaItem')
const BTN_LIMPAR_BUSCA_ITEM_PDV = document.querySelector('#btnLimparBuscaItemPdv')
const BTN_PDV_PRODUTOS_F3 = document.querySelector('#btnPdvProdutosF3')
const PDV_POPOVER_PRODUTOS = document.querySelector('#pdvPopoverProdutos')
const BTN_FECHAR_POPOVER_PRODUTOS = document.querySelector('#btnFecharPopoverProdutos')
const PDV_CATEGORIAS = document.querySelector('#pdvCategorias')
const PDV_SUBCATEGORIAS_PECAS = document.querySelector('#pdvSubcategoriasPecas')
const PDV_DROPDOWN_ITENS = document.querySelector('#pdvDropdownItens')

const PDV_CRIADO_POR_NOME = document.querySelector('#pdvCriadoPorNome')
const PDV_CRIADO_POR_SELECT = document.querySelector('#pdvCriadoPorSelect')
const PDV_OBSERVACOES = document.querySelector('#pdvObservacoes')
const PDV_BLOQUEAR_PEDIDO = document.querySelector('#pdvBloquearPedido')
const PDV_BUSCA_CLIENTE_BOX = document.querySelector('#pdvBuscaClienteBox')
const PDV_RESUMO_CLIENTE_PILL = document.querySelector('#pdvResumoClientePill')
const PDV_RESUMO_CLIENTE_TEXTO = document.querySelector('#pdvResumoClienteTexto')
const BTN_PDV_TROCAR_CLIENTE = document.querySelector('#btnPdvTrocarCliente')
const PDV_CLIENTE_MEMORIA_BOX = document.querySelector('#pdvClienteMemoriaBox')
const PDV_CLIENTE_MEMORIA_RESUMO = document.querySelector('#pdvClienteMemoriaResumo')
const PDV_CLIENTE_MEMORIA_ITENS = document.querySelector('#pdvClienteMemoriaItens')
const BTN_PDV_REPETIR_ULTIMO_PEDIDO = document.querySelector('#btnPdvRepetirUltimoPedido')
const PDV_REPETIR_CONFIRMACAO = document.querySelector('#pdvRepetirConfirmacao')
const BTN_PDV_REPETIR_SUBSTITUIR = document.querySelector('#btnPdvRepetirSubstituir')
const BTN_PDV_REPETIR_SOMAR = document.querySelector('#btnPdvRepetirSomar')
const BTN_PDV_REPETIR_CANCELAR = document.querySelector('#btnPdvRepetirCancelar')
const PDV_GRUPO_ENTREGA_SIDEBAR = document.querySelector('#pdvGrupoEntregaSidebar')
const PDV_RESUMO_ENTREGA_PILL = document.querySelector('#pdvResumoEntregaPill')
const BTN_PDV_MAIS_OPCOES_F12 = document.querySelector('#btnPdvMaisOpcoesF12')

const PDV_TITULO_ITENS_PEDIDO = document.querySelector('#pdvTituloItensPedido')
const PDV_EXIBICAO_COMPLETA = document.querySelector('#pdvExibicaoCompleta')
const PDV_LISTA_COMANDA = document.querySelector('#pdvListaComanda')
const PDV_SUBTOTAL_PREVIEW = document.querySelector('#pdvSubtotalPreview')
const PDV_LINHA_TAXA_PREVIEW = document.querySelector('#pdvLinhaTaxaPreview')
const PDV_TAXA_PREVIEW = document.querySelector('#pdvTaxaPreview')
const PDV_TOTAL_PREVIEW = document.querySelector('#pdvTotalPreview')
const MENSAGEM_PDV = document.querySelector('#mensagemPdv')
const BTN_PDV_IMPRIMIR_F9 = document.querySelector('#btnPdvImprimirF9')
const BTN_PDV_SALVAR_MESA_ABERTO = document.querySelector('#btnPdvSalvarMesaAberto')
const BTN_PDV_SALVAR_ENCOMENDA = document.querySelector('#btnPdvSalvarEncomenda')
const BTN_PDV_ABRIR_PAGAMENTO = document.querySelector('#btnPdvAbrirPagamento')
const PDV_BLOCO_ENCOMENDA_SIDEBAR = document.querySelector('#pdvBlocoEncomendaSidebar')
const BTN_PDV_MODO_AGORA = document.querySelector('#btnPdvModoAgora')
const BTN_PDV_MODO_ENCOMENDA = document.querySelector('#btnPdvModoEncomenda')
const PDV_CAMPOS_ENCOMENDA_BOX = document.querySelector('#pdvCamposEncomendaBox')
const BTN_PDV_ENCOMENDA_HOJE = document.querySelector('#btnPdvEncomendaHoje')
const BTN_PDV_ENCOMENDA_AMANHA = document.querySelector('#btnPdvEncomendaAmanha')
const PDV_ENCOMENDA_DATA = document.querySelector('#pdvEncomendaData')
const PDV_ENCOMENDA_HORA = document.querySelector('#pdvEncomendaHora')

const MODAL_PDV_ITEM = document.querySelector('#modalPdvItem')
const BTN_FECHAR_MODAL_PDV_ITEM = document.querySelector('#btnFecharModalPdvItem')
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

const PDV_BUSCA_CLIENTE = document.querySelector('#pdvBuscaCliente')
const BTN_PDV_ABRIR_NOVO_CLIENTE = document.querySelector('#btnPdvAbrirNovoCliente')
const PDV_RESULTADOS_CLIENTE = document.querySelector('#pdvResultadosCliente')
const BTN_PDV_CADASTRAR_TERMO = document.querySelector('#btnPdvCadastrarTermo')

const MODAL_PDV_NOVO_CLIENTE = document.querySelector('#modalPdvNovoCliente')
const BTN_FECHAR_MODAL_PDV_NOVO_CLIENTE = document.querySelector('#btnFecharModalPdvNovoCliente')
const BTN_PDV_CANCELAR_NOVO_CLIENTE = document.querySelector('#btnPdvCancelarNovoCliente')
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

const MODAL_PDV_NOVO_ENDERECO = document.querySelector('#modalPdvNovoEndereco')
const TITULO_MODAL_PDV_NOVO_ENDERECO = document.querySelector('#tituloModalPdvNovoEndereco')
const BTN_FECHAR_MODAL_PDV_NOVO_ENDERECO = document.querySelector('#btnFecharModalPdvNovoEndereco')
const BTN_PDV_CANCELAR_NOVO_ENDERECO = document.querySelector('#btnPdvCancelarNovoEndereco')
const FORM_PDV_NOVO_ENDERECO = document.querySelector('#formPdvNovoEndereco')
const MENSAGEM_MODAL_PDV_NOVO_ENDERECO = document.querySelector('#mensagemModalPdvNovoEndereco')
const PDV_END_APELIDO = document.querySelector('#pdvEndApelido')
const PDV_END_CEP = document.querySelector('#pdvEndCep')
const PDV_END_ESTADO = document.querySelector('#pdvEndEstado')
const PDV_END_NUMERO = document.querySelector('#pdvEndNumero')
const BTN_PDV_END_SEM_NUMERO = document.querySelector('#btnPdvEndSemNumero')
const PDV_END_RUA = document.querySelector('#pdvEndRua')
const PDV_END_BAIRRO = document.querySelector('#pdvEndBairro')
const PDV_END_CIDADE = document.querySelector('#pdvEndCidade')
const PDV_END_REFERENCIA = document.querySelector('#pdvEndReferencia')
const BTN_SALVAR_PDV_NOVO_ENDERECO = document.querySelector('#btnSalvarPdvNovoEndereco')

const MODAL_PDV_OPCOES = document.querySelector('#modalPdvOpcoes')
const BTN_FECHAR_MODAL_PDV_OPCOES = document.querySelector('#btnFecharModalPdvOpcoes')
const BTN_PDV_CANCELAR_OPCOES = document.querySelector('#btnPdvCancelarOpcoes')
const BTN_PDV_APLICAR_OPCOES = document.querySelector('#btnPdvAplicarOpcoes')
const MENSAGEM_MODAL_PDV_OPCOES = document.querySelector('#mensagemModalPdvOpcoes')
const PDV_MODALIDADE = document.querySelector('#pdvModalidade')
const PDV_SELECT_ENDERECO = document.querySelector('#pdvSelectEndereco')
const PDV_SELECT_MOTOBOY = document.querySelector('#pdvSelectMotoboy')
const BTN_PDV_ABRIR_NOVO_ENDERECO = document.querySelector('#btnPdvAbrirNovoEndereco')
const BTN_PDV_EDITAR_ENDERECO = document.querySelector('#btnPdvEditarEndereco')
const PDV_TAXA_INFO = document.querySelector('#pdvTaxaInfo')
const PDV_GRUPO_TAXA_MANUAL = document.querySelector('#pdvGrupoTaxaManual')
const PDV_TAXA_MANUAL = document.querySelector('#pdvTaxaManual')
const PDV_GRUPO_MESA = document.querySelector('#pdvGrupoMesa')
const PDV_MESA = document.querySelector('#pdvMesa')
const PDV_TROCO_PARA = document.querySelector('#pdvTrocoPara')
const PDV_ENCOMENDA = document.querySelector('#pdvEncomenda')
const PDV_ENCOMENDA_NOTA = document.querySelector('#pdvEncomendaNota')
const BTN_PDV_EXCLUIR_PEDIDO_OPCOES = document.querySelector('#btnPdvExcluirPedidoOpcoes')
const PDV_CONFIRMACAO_EXCLUIR_PEDIDO = document.querySelector('#pdvConfirmacaoExcluirPedido')
const PDV_TEXTO_CONFIRMACAO_EXCLUIR = document.querySelector('#pdvTextoConfirmacaoExcluir')
const BTN_PDV_CANCELAR_EXCLUIR_PEDIDO = document.querySelector('#btnPdvCancelarExcluirPedido')
const BTN_PDV_CONFIRMAR_EXCLUIR_PEDIDO = document.querySelector('#btnPdvConfirmarExcluirPedido')

const MODAL_PDV_PAGAMENTO = document.querySelector('#modalPdvPagamento')
const TITULO_MODAL_PDV_PAGAMENTO = document.querySelector('#tituloModalPdvPagamento')
const BTN_FECHAR_MODAL_PDV_PAGAMENTO = document.querySelector('#btnFecharModalPdvPagamento')
const BTN_PDV_SELECIONAR_DIVIDIR = document.querySelector('#btnPdvSelecionarDividir')
const PDV_PAGAMENTO_MOSTRAR_OBS = document.querySelector('#pdvPagamentoMostrarObs')
const PDV_PAGAMENTO_RESUMO_ITENS = document.querySelector('#pdvPagamentoResumoItens')
const PDV_DIVIDIR_ITENS_BARRA = document.querySelector('#pdvDividirItensBarra')
const PDV_DIVIDIR_ITENS_RESUMO = document.querySelector('#pdvDividirItensResumo')
const PDV_DIVIDIR_METODO_SELECT = document.querySelector('#pdvDividirMetodoSelect')
const BTN_PDV_DIVIDIR_LANCAR = document.querySelector('#btnPdvDividirLancar')
const BTN_PDV_DIVIDIR_RESETAR = document.querySelector('#btnPdvDividirResetar')

const MODAL_PDV_FECHAR_CAIXA = document.querySelector('#modalPdvFecharCaixa')
const BTN_FECHAR_MODAL_PDV_FECHAR_CAIXA = document.querySelector('#btnFecharModalPdvFecharCaixa')
const MENSAGEM_MODAL_PDV_FECHAR_CAIXA = document.querySelector('#mensagemModalPdvFecharCaixa')
const PDV_FECHAR_CAIXA_ESPERADO = document.querySelector('#pdvFecharCaixaEsperado')
const PDV_FECHAR_CAIXA_TOTAL = document.querySelector('#pdvFecharCaixaTotal')
const PDV_FECHAR_CAIXA_IFOOD_BOX = document.querySelector('#pdvFecharCaixaIfoodBox')
const PDV_FECHAR_CAIXA_IFOOD = document.querySelector('#pdvFecharCaixaIfood')
const PDV_FECHAR_CAIXA_MOEDAS = document.querySelector('#pdvFecharCaixaMoedas')
const PDV_FECHAR_CAIXA_CONTADO = document.querySelector('#pdvFecharCaixaContado')
const PDV_FECHAR_CAIXA_DIFERENCA = document.querySelector('#pdvFecharCaixaDiferenca')
const PDV_FECHAR_CAIXA_OBS = document.querySelector('#pdvFecharCaixaObs')
const BTN_PDV_FECHAR_CAIXA_CANCELAR = document.querySelector('#btnPdvFecharCaixaCancelar')
const BTN_PDV_FECHAR_CAIXA_CONFIRMAR = document.querySelector('#btnPdvFecharCaixaConfirmar')

const MODAL_PDV_TRANSFERIR_MESA = document.querySelector('#modalPdvTransferirMesa')
const TITULO_MODAL_PDV_TRANSFERIR_MESA = document.querySelector('#tituloModalPdvTransferirMesa')
const BTN_FECHAR_MODAL_PDV_TRANSFERIR_MESA = document.querySelector('#btnFecharModalPdvTransferirMesa')
const MENSAGEM_MODAL_PDV_TRANSFERIR_MESA = document.querySelector('#mensagemModalPdvTransferirMesa')
const PDV_TRANSFERIR_MESA_RESUMO = document.querySelector('#pdvTransferirMesaResumo')
const PDV_TRANSFERIR_MESA_DESTINO = document.querySelector('#pdvTransferirMesaDestino')
const PDV_TRANSFERIR_MESA_ALERTA_JUNCAO = document.querySelector('#pdvTransferirMesaAlertaJuncao')
const BTN_PDV_TRANSFERIR_MESA_CANCELAR = document.querySelector('#btnPdvTransferirMesaCancelar')
const BTN_PDV_TRANSFERIR_MESA_CONFIRMAR = document.querySelector('#btnPdvTransferirMesaConfirmar')

const MODAL_PDV_COMANDOS = document.querySelector('#modalPdvComandos')
const BTN_FECHAR_MODAL_PDV_COMANDOS = document.querySelector('#btnFecharModalPdvComandos')
const PDV_COMANDOS_BUSCA = document.querySelector('#pdvComandosBusca')
const PDV_COMANDOS_LOJA_CONFIRM = document.querySelector('#pdvComandosLojaConfirm')
const PDV_COMANDOS_LOJA_CONFIRM_TEXTO = document.querySelector('#pdvComandosLojaConfirmTexto')
const BTN_PDV_COMANDOS_LOJA_CANCELAR = document.querySelector('#btnPdvComandosLojaCancelar')
const BTN_PDV_COMANDOS_LOJA_CONFIRMAR = document.querySelector('#btnPdvComandosLojaConfirmar')
const MENSAGEM_MODAL_PDV_COMANDOS = document.querySelector('#mensagemModalPdvComandos')
const PDV_COMANDOS_LISTA = document.querySelector('#pdvComandosLista')
const PDV_DIVIDIR_PESSOAS = document.querySelector('#pdvDividirPessoas')
const PDV_VALOR_POR_PESSOA = document.querySelector('#pdvValorPorPessoa')
const PDV_PAGAMENTO_TOTAL_PAGAR = document.querySelector('#pdvPagamentoTotalPagar')
const PDV_DESCONTO_TIPO = document.querySelector('#pdvDescontoTipo')
const PDV_DESCONTO_VALOR = document.querySelector('#pdvDescontoValor')
const BTN_PDV_APLICAR_DESCONTO = document.querySelector('#btnPdvAplicarDesconto')
const BTN_PDV_LIMPAR_DESCONTO = document.querySelector('#btnPdvLimparDesconto')
const PDV_LINHA_DESCONTO_RESUMO = document.querySelector('#pdvLinhaDescontoResumo')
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

const PDV_ITEM_GRUPOS_SECTION = document.querySelector('#pdvItemGruposSection')
const PDV_ITEM_GRUPOS = document.querySelector('#pdvItemGrupos')
const PDV_ITEM_YAKISOBA_SECTION = document.querySelector('#pdvItemYakisobaSection')
const PDV_ITEM_YAKISOBA = document.querySelector('#pdvItemYakisoba')
const PDV_ITEM_BIGHOT_SECTION = document.querySelector('#pdvItemBigHotSection')
const PDV_ITEM_BIGHOT = document.querySelector('#pdvItemBigHot')
const PDV_ITEM_FICHA_SECTION = document.querySelector('#pdvItemFichaSection')
const PDV_ITEM_COMPLEMENTOS_SECTION = document.querySelector('#pdvItemComplementosSection')
const PDV_ITEM_ERRO = document.querySelector('#pdvItemErro')

const OPCOES_CATALOGO_PDV_FALLBACK = [
    { id: 1, type: 'piece_complement', name: 'Cream cheese', price: 1.0, is_active: true },
    { id: 2, type: 'piece_complement', name: 'Açúcar mascavo', price: 1.0, is_active: true },
    { id: 3, type: 'piece_complement', name: 'Alho-poró', price: 1.0, is_active: true },
    { id: 4, type: 'piece_complement', name: 'Cenoura frita', price: 1.0, is_active: true },
    { id: 5, type: 'piece_complement', name: 'Gambei', price: 1.0, is_active: true },
    { id: 6, type: 'piece_complement', name: 'Geleia de morango', price: 1.0, is_active: true },
    { id: 7, type: 'piece_complement', name: 'Geleia de pimenta', price: 1.0, is_active: true },
    { id: 8, type: 'piece_complement', name: 'Doritos', price: 1.0, is_active: true },
    { id: 9, type: 'standalone_addon', name: 'Molho tarê', price: 3.0, is_active: true },
    { id: 10, type: 'standalone_addon', name: 'Molho shoyo', price: 3.0, is_active: true },
    { id: 11, type: 'standalone_addon', name: 'Gengibre', price: 4.0, is_active: true },
    { id: 12, type: 'standalone_addon', name: 'Wasabi', price: 4.0, is_active: true },
    { id: 13, type: 'yakisoba_vegetable', name: 'Brócolis', price: 0.0, is_active: true },
    { id: 14, type: 'yakisoba_vegetable', name: 'Couve-flor', price: 0.0, is_active: true },
    { id: 15, type: 'yakisoba_vegetable', name: 'Repolho', price: 0.0, is_active: true },
    { id: 16, type: 'yakisoba_vegetable', name: 'Cenoura', price: 0.0, is_active: true },
    { id: 17, type: 'yakisoba_protein', name: 'Frango', price: 0.0, is_active: true },
    { id: 18, type: 'yakisoba_protein', name: 'Carne', price: 0.0, is_active: true },
    { id: 19, type: 'big_hot_jelly', name: 'Geleia de morango', price: 0.0, is_active: true },
    { id: 20, type: 'big_hot_jelly', name: 'Geleia de pimenta', price: 0.0, is_active: true },
    { id: 21, type: 'big_hot_jelly', name: 'Geleia de menta com hortelã', price: 0.0, is_active: true },
]

let catalogOptionsPdv = OPCOES_CATALOGO_PDV_FALLBACK.slice()
let ADICIONAIS_PDV = OPCOES_CATALOGO_PDV_FALLBACK
    .filter((o) => o.type === 'piece_complement')
    .map((o) => ({ id: o.id, name: o.name, price: o.price, type: o.type }))
const imprimindoPreContaMesasPdv = new Set()

const OBS_RAPIDAS_PDV = [
    'Molhos separados',
    'Sem cebolinha',
    'Hashi normal',
    'Hashi adaptador',
    'Sem gengibre',
    'Sem wasabi',
]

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

const IMAGEM_PADRAO_PDV = '../img/image_combinado_tela_inicial.png'
const IMAGEM_YAKISOBA_PDV = '../img/image_yakisoba.jpg'
const IMAGEM_TEMAKI_PDV = '../img/image_temaki.png'
const MAPA_IMAGENS_COMBOS_PDV = {
    'combo shima start': '../img/imagens_combos/combo_shima_start.jpg',
    'combo shima uno': '../img/imagens_combos/combo_shima_uno.jpg',
    'combo shima mix': '../img/imagens_combos/combo_shima_mix.jpg',
    'combo shima fresh': '../img/imagens_combos/combo_shima_fresh.jpg',
}
let modoCatalogoPdv = 'busca'
let menuItemsEmCache = []
let unidadesEmCache = []
let carregandoUnidadesPdv = false
let drawerPedidoAtualId = null
let dragMesaOrigemPdv = null
let dragKdsPedidoIdPdv = null
let kdsDropListenersBoundPdv = false
let nomeAdminLogado = 'Admin'
let categoriaPdvAtual = 'Todas'
let subcategoriaPecaPdvAtual = 'Todas'
let comandaPdvItens = []
let itemPdvEmEdicao = null
let clientePdvSelecionado = null
let enderecoAtualPdv = null
let ultimoEnderecoSelecionadoIdPdv = ''
let enderecoEmEdicaoIdPdv = null
let pedidoPdvBloqueado = false
let exibicaoCompletaPdv = true
let pagamentosPdv = []
let metodoSubmodalAtual = null
let bandeiraSubmodalAtual = ''
let proximoIdPagamentoPdv = 1
let taxaEntregaPdvCalculada = 0
let taxaEntregaACombinarPdv = false
let enviandoPdv = false
let enviandoNovoClientePdv = false
let enviandoNovoEnderecoPdv = false
let excluindoPedidoPdv = false
let sequenciaCepPdv = 0
let sequenciaCepPdvCliente = 0
let sequenciaCepNovoEnderecoPdv = 0
let sequenciaEnderecosClientePdv = 0
let sequenciaBuscaClientePdv = 0
let timerBuscaClientePdv = null

const CHAVE_TEMA_PDV = 'shima_pdv_tema'
const CHAVE_RASCUNHOS_PDV = 'shima_pdv_rascunhos'
let temaAtualPdv = 'dark'
let vistaAtualPdv = 'pedidos'
let vistaRetornoComandaPdv = 'pedidos'
let mesaAgrupadaPagamentoPdv = null
let pedidoEmEdicaoId = null
let pedidoEmEdicaoPagoOriginalPdv = false
let pedidoEmEdicaoTotalOriginalPdv = 0
let pedidoEmEdicaoMetodoOriginalPdv = 'Pix'
let pedidoEmEdicaoPagamentosPreCarregadosPdv = false
let rascunhoAtivoIdPdv = null
let rascunhoAtivoSeqPdv = null
let restaurandoComandaPdv = false
let descontoPagamentoPdv = { tipo: 'amount', valor: 0 }
let descontoEditadoOriginalPdv = 0
let pedidoSelecionadoListaId = null
let pedidosListaCache = []
let paginaPedidosAtual = 1
const LIMITE_PEDIDOS_POR_PAGINA = 12
let timerBuscaPedidosLista = null
let filtroTipoPedidoPdv = ''
let filtroStatusPedidoPdv = ''
let filtroApenasNaoPagosPdv = false
let filtroModoEncomendasPdv = false
let filtroSubEscopoEncomendaPdv = 'today'
let totalEncomendasAtivasKpiPdv = 0
let pedidoEmEdicaoEraEncomendaPdv = false
const pedidosSelecionadosLote = new Set()
let acaoListaEmAndamento = false
const imprimindoMesaIdsPdv = new Set()

let caixaAtualEstado = { is_open: false, cashRegister: null, movements: [], summary: {} }
let subAbaCaixaAtual = 'atual'
let mesasCachePdv = []
let pedidosMesasCachePdv = []
let filtroMesaPdv = 'all'
let buscaMesaPdv = ''
const qrSvgDataUrlCache = new Map()

let kdsFiltroTipoPdv = ''
let kdsBuscaTermoPdv = ''
let kdsApenasAtrasadosPdv = false
let kdsBancadaRecolhidaPdv = false
let kdsItemDestaquePdv = ''
let kdsTelaCheiaAtiva = false
let kdsAcaoEmAndamento = false
const kdsChecklistPorPedidoPdv = new Map()
let kdsRelogioTimerPdv = null
let timerTransicaoLojaPdv = null
let lojaAbertaAtualPdv = true
let acaoLojaPendentePdv = null
let alterandoLojaPdv = false
let sequenciaMemoriaClientePdv = 0
let ultimoPedidoClienteMemoriaPdv = null
let modoDividirItensPdv = false
let selecaoDividirItensPdv = new Map()
let alocadosDividirItensPdv = new Map()
let valorSugeridoSubmodalPdv = null
let alocacaoPendenteSubmodalPdv = null
let fechandoCaixaPdv = false
let mesaOrigemTransferenciaPdv = null
let mesasOcupadasMapaTransferenciaPdv = new Map()
let transferindoMesaPdv = false
let sseTimerDebounceMenu = null
let motoboysAtivosPdv = []

function lerTemaSalvoPdv() {
    try {
        const salvo = localStorage.getItem(CHAVE_TEMA_PDV)
        if (salvo === 'light' || salvo === 'dark') {
            return salvo
        }
    } catch (_err) {
        return 'dark'
    }
    return 'dark'
}

function aplicarTemaPdv(tema, salvar = true) {
    const proximo = tema === 'light' ? 'light' : 'dark'
    temaAtualPdv = proximo

    if (document.documentElement) {
        if (proximo === 'light') {
            document.documentElement.setAttribute('data-theme', 'light')
        } else {
            document.documentElement.removeAttribute('data-theme')
        }
    }
    if (document.body) {
        if (proximo === 'light') {
            document.body.setAttribute('data-theme', 'light')
        } else {
            document.body.removeAttribute('data-theme')
        }
    }

    if (BTN_PDV_ALTERNAR_TEMA) {
        BTN_PDV_ALTERNAR_TEMA.setAttribute('aria-pressed', proximo === 'light' ? 'true' : 'false')
    }
    if (PDV_TEMA_LABEL) {
        PDV_TEMA_LABEL.textContent = proximo === 'light' ? 'Tema Escuro' : 'Tema Claro'
    }

    if (salvar) {
        try {
            localStorage.setItem(CHAVE_TEMA_PDV, proximo)
        } catch (_err) {
            // Sem persistência caso o navegador bloqueie storage
        }
    }
}

function ehRascunhoIdPdv(valor) {
    return typeof valor === 'string' && valor.startsWith('draft_')
}

function lerRascunhosPdv() {
    try {
        const bruto = localStorage.getItem(CHAVE_RASCUNHOS_PDV)
        if (!bruto) return []
        const lista = JSON.parse(bruto)
        if (!Array.isArray(lista)) return []
        return lista.filter(
            (item) =>
                item &&
                typeof item === 'object' &&
                typeof item.draft_id === 'string' &&
                Array.isArray(item.items) &&
                item.items.length > 0
        )
    } catch (_err) {
        return []
    }
}

function gravarRascunhosPdv(lista) {
    try {
        const segura = Array.isArray(lista) ? lista : []
        localStorage.setItem(CHAVE_RASCUNHOS_PDV, JSON.stringify(segura))
    } catch (_err) {
        // Ignora caso localStorage esteja indisponível
    }
}

function proximoSeqRascunhoPdv(lista) {
    let maior = 0
    for (const rasc of lista) {
        const seq = Number(rasc && rasc.draft_seq)
        if (Number.isInteger(seq) && seq > maior) {
            maior = seq
        }
    }
    return maior + 1
}

function calcularTotalRascunhoPdv(rasc) {
    const itens = Array.isArray(rasc && rasc.items) ? rasc.items : []
    let subtotal = 0
    for (const it of itens) {
        const qtd = Number(it.quantity !== undefined ? it.quantity : it.quantidade) || 0
        const preco = Number(it.price !== undefined ? it.price : it.precoUnitario) || 0
        let extraUnit = Number(it.unitExtraPrice || 0)
        if (!extraUnit && Array.isArray(it.customizations) && it.customizations.length > 0) {
            const menuRef = menuItemsEmCache.find((m) => Number(m.id) === Number(it.id)) || {
                name: it.name || it.nome || '',
                category: String(it.name || it.nome || '').toLowerCase().includes('yakisoba') ? 'Yakisoba' : '',
            }
            for (const c of it.customizations) {
                if (c && c.customization_type === 'yakisoba_flavor') {
                    extraUnit += obterAdicionalSaborYakisobaPdv(menuRef, c.selected_option_name || c.option_name || c.value)
                }
            }
        }
        let addonsSoma = 0
        const listaAddons = Array.isArray(it.addons) ? it.addons : (Array.isArray(it.adicionais) ? it.adicionais : [])
        for (const ad of listaAddons) {
            addonsSoma += (Number(ad.price || 0) * Number(ad.quantity || 0))
        }
        subtotal += (preco + extraUnit) * qtd + addonsSoma
    }
    const taxa = rasc && rasc.order_type === 'delivery' ? Number(rasc.delivery_fee || 0) : 0
    const bruto = Math.round((subtotal + taxa) * 100) / 100
    const dVal = Number((rasc && rasc.discount_value) || 0)
    let desconto = 0
    if (dVal > 0) {
        if (rasc && rasc.discount_type === 'percent') {
            desconto = Math.round(((subtotal * dVal) / 100) * 100) / 100
        } else {
            desconto = Math.round(dVal * 100) / 100
        }
    }
    return Math.max(0, Math.round((bruto - desconto) * 100) / 100)
}

function resolverTipoEIdItemComandaPdv(it) {
    const nome = String((it && (it.name !== undefined ? it.name : it.nome)) || '').trim()
    const nomeNorm = normalizarTextoPdv(nome)
    const avulsos = obterOpcoesPdvPorTipo('standalone_addon', false)
    const todosAddons =
        avulsos.length > 0
            ? avulsos
            : OPCOES_CATALOGO_PDV_FALLBACK.filter((o) => o.type === 'standalone_addon')

    if (it && it.tipo === 'unit') {
        const idUnit = Number(it.id !== undefined ? it.id : it.unit_id) || 0
        return { tipo: 'unit', id: idUnit, catalog_option_id: null, healed: false }
    }

    const temCatalogOptionId = Boolean(it && Number(it.catalog_option_id) > 0)
    if ((it && it.tipo === 'addon') || temCatalogOptionId) {
        const idRaw = Number((it && (it.catalog_option_id || it.id)) || 0)
        const optMatch =
            todosAddons.find((o) => Number(o.id) === idRaw && (!nomeNorm || normalizarTextoPdv(o.name) === nomeNorm)) ||
            todosAddons.find((o) => nomeNorm && normalizarTextoPdv(o.name) === nomeNorm) ||
            todosAddons.find((o) => Number(o.id) === idRaw) ||
            null
        const resolvedId = optMatch ? Number(optMatch.id) : idRaw
        return {
            tipo: 'addon',
            id: resolvedId,
            catalog_option_id: resolvedId > 0 ? resolvedId : null,
            healed: !(it && it.tipo === 'addon' && Number(it.catalog_option_id) === resolvedId),
        }
    }

    // Autocura rascunho legado que salvou adicional avulso (ex.: Gengibre id=11) com tipo: 'menu'
    const idRaw = Number((it && (it.id !== undefined ? it.id : it.menu_item_id)) || 0)
    const addonPorNome = nomeNorm
        ? todosAddons.find((o) => normalizarTextoPdv(o.name) === nomeNorm) || null
        : null
    if (addonPorNome) {
        const menuRef = menuItemsEmCache.find((m) => Number(m.id) === idRaw) || null
        const menuTemMesmoNome = Boolean(menuRef && normalizarTextoPdv(menuRef.name) === nomeNorm)
        if (!menuTemMesmoNome) {
            const addonId = Number(addonPorNome.id)
            return {
                tipo: 'addon',
                id: addonId,
                catalog_option_id: addonId > 0 ? addonId : null,
                healed: true,
            }
        }
    }

    return { tipo: 'menu', id: idRaw, catalog_option_id: null, healed: false }
}

function montarObjetoRascunhoAtualPdv(existente) {
    const agora = new Date().toISOString()
    const modalidade = PDV_MODALIDADE ? PDV_MODALIDADE.value : 'delivery'
    const addressIdVal = clientePdvSelecionado && PDV_SELECT_ENDERECO ? Number(PDV_SELECT_ENDERECO.value) : 0
    const taxa = modalidade === 'delivery' ? calcularTaxaEntregaComandaPdv() : 0
    // Nunca persiste PII (cpf, phone, password, role, token) no localStorage
    let clienteSeguro = null
    if (clientePdvSelecionado && clientePdvSelecionado.id !== undefined && clientePdvSelecionado.id !== null) {
        clienteSeguro = {
            id: Number(clientePdvSelecionado.id),
            name: String(clientePdvSelecionado.name || 'Cliente'),
        }
    }
    return {
        draft_id: rascunhoAtivoIdPdv,
        draft_seq: rascunhoAtivoSeqPdv || 1,
        created_at: (existente && existente.created_at) || agora,
        updated_at: agora,
        order_type: modalidade,
        table_number: modalidade === 'dine_in' && PDV_MESA ? lerTexto(PDV_MESA) : '',
        customer: clienteSeguro,
        address_id: modalidade === 'delivery' && Number.isInteger(addressIdVal) && addressIdVal > 0 ? addressIdVal : null,
        delivery_fee: taxa,
        delivery_fee_to_be_arranged: Boolean(taxaEntregaACombinarPdv),
        notes: PDV_OBSERVACOES ? lerTexto(PDV_OBSERVACOES).slice(0, 500) : '',
        is_preorder: Boolean(PDV_ENCOMENDA && PDV_ENCOMENDA.checked && modalidade !== 'dine_in'),
        scheduled_date: PDV_ENCOMENDA && PDV_ENCOMENDA.checked && PDV_ENCOMENDA_DATA ? String(PDV_ENCOMENDA_DATA.value || '') : '',
        scheduled_time: PDV_ENCOMENDA && PDV_ENCOMENDA.checked && PDV_ENCOMENDA_HORA ? String(PDV_ENCOMENDA_HORA.value || '') : '',
        preorder_note: PDV_ENCOMENDA && PDV_ENCOMENDA.checked && PDV_ENCOMENDA_NOTA ? lerTexto(PDV_ENCOMENDA_NOTA).slice(0, 255) : '',
        discount_type: descontoPagamentoPdv.tipo === 'percent' ? 'percent' : 'amount',
        discount_value: Number(descontoPagamentoPdv.valor || 0),
        items: comandaPdvItens.map((it) => {
            const infoTipo = resolverTipoEIdItemComandaPdv(it)
            return {
                tipo: infoTipo.tipo,
                id: infoTipo.id,
                ...(infoTipo.catalog_option_id ? { catalog_option_id: infoTipo.catalog_option_id } : {}),
                name: String(it.name || 'Item'),
                price: Number(it.price || 0),
                unitExtraPrice: Number(it.unitExtraPrice || 0),
                step: Number(it.step || 1),
                stock: it.stock !== undefined && it.stock !== null ? Number(it.stock) : null,
                quantity: Number(it.quantity || 1),
                notes: String(it.notes || ''),
                customizations: Array.isArray(it.customizations) ? it.customizations.map((c) => ({ ...c })) : [],
                customizationsResumo: Array.isArray(it.customizationsResumo) ? it.customizationsResumo.slice() : [],
                addons: Array.isArray(it.addons)
                    ? it.addons.map((a) => ({
                          ...(a.id ? { id: Number(a.id) } : {}),
                          name: String(a.name || ''),
                          price: Number(a.price || 0),
                          quantity: Number(a.quantity || 0),
                      }))
                    : [],
            }
        }),
    }
}

function removerRascunhoPdvPorId(draftId) {
    if (!draftId) return
    const lista = lerRascunhosPdv().filter((r) => r.draft_id !== draftId)
    gravarRascunhosPdv(lista)
    if (rascunhoAtivoIdPdv === draftId) {
        rascunhoAtivoIdPdv = null
        rascunhoAtivoSeqPdv = null
    }
    if (pedidoSelecionadoListaId === draftId) {
        pedidoSelecionadoListaId = null
    }
    if (BTN_PDV_CANCELAR_RASCUNHO_COMANDA && !rascunhoAtivoIdPdv) {
        BTN_PDV_CANCELAR_RASCUNHO_COMANDA.hidden = true
    }
}

function sincronizarRascunhoComandaAtualPdv() {
    if (restaurandoComandaPdv) return
    const estaEditandoServidor = Number.isInteger(pedidoEmEdicaoId) && pedidoEmEdicaoId >= 1
    if (estaEditandoServidor) {
        if (BTN_PDV_CANCELAR_RASCUNHO_COMANDA) BTN_PDV_CANCELAR_RASCUNHO_COMANDA.hidden = true
        return
    }
    if (comandaPdvItens.length === 0) {
        if (rascunhoAtivoIdPdv) {
            removerRascunhoPdvPorId(rascunhoAtivoIdPdv)
        }
        if (BTN_PDV_CANCELAR_RASCUNHO_COMANDA) BTN_PDV_CANCELAR_RASCUNHO_COMANDA.hidden = true
        return
    }

    const lista = lerRascunhosPdv()
    if (!rascunhoAtivoIdPdv) {
        rascunhoAtivoIdPdv = `draft_${Date.now()}_${Math.floor(Math.random() * 100000)}`
        rascunhoAtivoSeqPdv = proximoSeqRascunhoPdv(lista)
    }
    const idx = lista.findIndex((r) => r.draft_id === rascunhoAtivoIdPdv)
    const existente = idx >= 0 ? lista[idx] : null
    const atualizado = montarObjetoRascunhoAtualPdv(existente)
    if (idx >= 0) {
        lista[idx] = atualizado
    } else {
        lista.unshift(atualizado)
    }
    gravarRascunhosPdv(lista)

    if (PDV_NUMERO_PEDIDO_HEADER) {
        PDV_NUMERO_PEDIDO_HEADER.textContent = `Rascunho #${atualizado.draft_seq}`
    }
    if (BTN_PDV_CANCELAR_RASCUNHO_COMANDA) {
        BTN_PDV_CANCELAR_RASCUNHO_COMANDA.hidden = false
    }
}

function converterRascunhoParaLinhaPedido(rasc) {
    const seq = Number(rasc.draft_seq || 1)
    const cli = rasc.customer && typeof rasc.customer === 'object' ? rasc.customer : null
    const nomesItens = (Array.isArray(rasc.items) ? rasc.items : [])
        .map((it) => String(it.name || it.nome || ''))
        .join(' ')
    return {
        id: rasc.draft_id,
        draft_id: rasc.draft_id,
        draft_seq: seq,
        is_draft: true,
        order_date: rasc.created_at || rasc.updated_at || new Date().toISOString(),
        updated_at: rasc.updated_at || rasc.created_at || new Date().toISOString(),
        Customer: cli
            ? { id: cli.id, name: String(cli.name || 'Cliente'), phone: null }
            : { id: null, name: 'Sem cliente', phone: null },
        origin: 'pdv',
        order_type: rasc.order_type || 'delivery',
        table_number: rasc.table_number || null,
        status: 'Não Confirmado',
        paid: false,
        notes: rasc.notes || '',
        total_amount: calcularTotalRascunhoPdv(rasc),
        _draftSearchText: `rascunho #${seq} ${cli ? cli.name : ''} ${rasc.notes || ''} ${nomesItens}`.toLowerCase(),
    }
}

function mapearMetodoApiParaChavePdv(metodoApi) {
    const texto = String(metodoApi || '').trim().toLowerCase()
    if (texto.includes('dinheiro')) return 'dinheiro'
    if (texto.includes('débito') || texto.includes('debito')) return 'debito'
    if (texto.includes('crédito') || texto.includes('credito')) return 'credito'
    if (texto.includes('voucher') || texto.includes('refei')) return 'vale_refeicao'
    return 'pix'
}

function alternarTemaPdv() {
    const proximo = temaAtualPdv === 'light' ? 'dark' : 'light'
    aplicarTemaPdv(proximo, true)
}

aplicarTemaPdv(lerTemaSalvoPdv(), false)

function mostrarMensagemElemento(elemento, texto, tipo) {
    if (!elemento) return
    elemento.textContent = texto || ''
    elemento.classList.remove('erro', 'sucesso')
    if (tipo) {
        elemento.classList.add(tipo)
    }
}

function abrirModalPdv(modal, elementoMensagem) {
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

function fecharModalPdv(modal) {
    if (!modal) return
    if (typeof modal.close === 'function') {
        if (modal.open) {
            modal.close()
        }
    } else {
        modal.open = false
    }
}

function bloquearPdv(mensagem) {
    if (PDV_CARREGANDO) PDV_CARREGANDO.hidden = true
    if (PDV_APP) PDV_APP.hidden = true
    if (PDV_BLOQUEADO) PDV_BLOQUEADO.hidden = false
    if (MENSAGEM_BLOQUEIO && mensagem) {
        MENSAGEM_BLOQUEIO.textContent = mensagem
    }
}

function irParaAdmin() {
    window.location.assign('admin.html')
}

function lerTexto(elemento) {
    if (!elemento || typeof elemento.value !== 'string') return ''
    return elemento.value.trim()
}

function extrairLista(dados) {
    if (Array.isArray(dados)) return dados
    if (dados && Array.isArray(dados.data)) return dados.data
    return []
}

function criarTexto(tag, texto, classe) {
    const el = document.createElement(tag)
    if (classe) el.className = classe
    el.textContent = texto
    return el
}

function formatarMoeda(valor) {
    const num = Number(valor)
    const seguro = Number.isFinite(num) ? num : 0
    return seguro.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
}

function formatarNumeroBr(valor) {
    const num = Number(valor)
    const seguro = Number.isFinite(num) ? num : 0
    return seguro.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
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
    const horaTexto = new Intl.DateTimeFormat('pt-BR', {
        timeZone: 'America/Sao_Paulo',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
    }).format(data)
    return `${dataTexto} às ${horaTexto}`
}

function obterPassoUnit(unit) {
    if (
        Number(unit && unit.quantity_step) === 5 ||
        normalizarTextoPdv(unit && unit.category).includes('hot')
    ) {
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

function calcularTaxaManualPdv() {
    const bruto = lerTexto(PDV_TAXA_MANUAL).replace(/R\$/gi, '').replace(/\s+/g, '').replace(',', '.')
    if (!bruto) return undefined
    const num = Number(bruto)
    return Number.isFinite(num) && num >= 0 ? num : NaN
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

function normalizarTextoPdv(texto) {
    return String(texto || '')
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .trim()
}

function obterOpcoesPdvPorTipo(tipo, apenasAtivas) {
    return catalogOptionsPdv.filter((o) => {
        if (!o || o.type !== tipo) return false
        if (apenasAtivas && o.is_active === false) return false
        return true
    })
}

function ehYakisobaPuroPdv(item) {
    if (!item) return false
    const cat = normalizarTextoPdv(item.category)
    return cat === 'yakisoba' || cat === 'yakisobas'
}

function ehPromoYakisobaPdv(item) {
    if (!item) return false
    const cat = normalizarTextoPdv(item.category)
    const nome = normalizarTextoPdv(item.name)
    return (cat === 'promocoes' || cat === 'promocao') && nome.startsWith('yakisoba')
}

function ehYakisobaUnificadoPdv(item) {
    if (!ehYakisobaPuroPdv(item)) return false
    const nome = normalizarTextoPdv(item.name)
    if (nome.includes('frango') || nome.includes('carne') || nome.includes('misto')) {
        return false
    }
    return (
        nome.includes('pequeno') ||
        nome.includes('medio') ||
        nome.includes('grande') ||
        nome.includes('familia')
    )
}

function ehYakisobaComSaborNoModalPdv(item) {
    return ehPromoYakisobaPdv(item) || ehYakisobaUnificadoPdv(item)
}

function obterAdicionalSaborYakisobaPdv(item, sabor) {
    if (!ehYakisobaUnificadoPdv(item)) return 0
    const saborLimpo = String(sabor || '').replace(/^\s*sabor\s*:\s*/i, '')
    const s = normalizarTextoPdv(saborLimpo)
    if (!s || s === 'frango') return 0
    const nome = normalizarTextoPdv(item.name)
    if (nome.includes('familia')) return 0
    if (nome.includes('pequeno')) {
        return s === 'carne' || s === 'misto' ? 2.0 : 0
    }
    if (nome.includes('medio') || nome.includes('grande')) {
        if (s === 'carne') return 2.0
        if (s === 'misto') return 4.0
    }
    return 0
}

function extrairCustomizacoesEResumoDeOrderItemPdv(row, menu) {
    const baseMenuPrice = Number((menu && menu.price) || (row && row.unit_price) || 0)
    const custList = Array.isArray(row && row.customizations) ? row.customizations : []
    let unitExtraFromCust = 0
    const custResumo = []
    const custNormalizadas = []

    for (const c of custList) {
        if (!c || !c.customization_type) continue
        const tipoC = String(c.customization_type)
        const nomeBruto = String(c.selected_option_name || c.option_name || c.value || '').trim()
        const nomeLimpo = tipoC === 'yakisoba_flavor'
            ? nomeBruto.replace(/^\s*sabor\s*:\s*/i, '').trim()
            : nomeBruto
        let subC = Number(c.subtotal || 0)
        if (tipoC === 'yakisoba_flavor' && subC <= 0 && menu) {
            subC = obterAdicionalSaborYakisobaPdv(menu, nomeLimpo)
        }
        unitExtraFromCust += subC

        if (tipoC === 'swap') {
            custResumo.push(`${c.group_label || ''} -> TROCAR p/ ${nomeLimpo}`.trim())
        } else if (tipoC === 'remove') {
            custResumo.push(`${c.group_label || ''} -> SEM ${c.original_option_name || 'complemento'}`.trim())
        } else if (tipoC === 'paid_group_topping') {
            custResumo.push(`${c.group_label || ''} -> + ${nomeLimpo}${subC > 0 ? ` (+${formatarMoeda(subC)})` : ''}`.trim())
        } else if (tipoC === 'extra_piece') {
            custResumo.push(`+ ${c.quantity || 1}x ${nomeLimpo} (extra)`)
        } else if (tipoC === 'yakisoba_flavor') {
            custResumo.push(subC > 0 ? `Sabor: ${nomeLimpo} (+${formatarMoeda(subC)})` : `Sabor: ${nomeLimpo}`)
        } else if (tipoC === 'yakisoba_remove_veg') {
            custResumo.push(`Sem ${nomeLimpo}`)
        }

        custNormalizadas.push({
            ...(c.group_id ? { group_id: Number(c.group_id) } : {}),
            customization_type: tipoC,
            ...(c.selected_option_id ? { option_id: Number(c.selected_option_id) } : {}),
            ...(nomeLimpo ? { option_name: nomeLimpo } : {}),
            ...(tipoC === 'yakisoba_flavor' && nomeLimpo ? { value: nomeLimpo } : {}),
            ...(c.quantity ? { quantity: Number(c.quantity) } : {}),
        })
    }

    const rowUnitPrice = Number((row && row.unit_price) || 0)
    if (unitExtraFromCust <= 0 && rowUnitPrice > baseMenuPrice) {
        unitExtraFromCust = rowUnitPrice - baseMenuPrice
    }

    return {
        baseMenuPrice,
        unitExtraPrice: Number(Math.max(0, unitExtraFromCust).toFixed(2)),
        customizations: custNormalizadas,
        customizationsResumo: custResumo,
    }
}

function obterProteinaPausadaYakisobaPdv(item) {
    const proteinas = obterOpcoesPdvPorTipo('yakisoba_protein', false)
    const pausadas = new Map(
        proteinas.filter((p) => p.is_active === false).map((p) => [normalizarTextoPdv(p.name), p.name])
    )
    if (pausadas.size === 0) return null
    if (ehYakisobaComSaborNoModalPdv(item)) {
        const ativas = proteinas.filter((p) => p.is_active !== false)
        if (proteinas.length > 0 && ativas.length === 0) return 'Frango/Carne'
        return null
    }
    if (ehYakisobaPuroPdv(item)) {
        const nome = normalizarTextoPdv(item.name)
        if (nome.includes('misto')) return pausadas.get('frango') || pausadas.get('carne') || null
        if (nome.includes('frango')) return pausadas.get('frango') || null
        if (nome.includes('carne')) return pausadas.get('carne') || null
    }
    return null
}

function calcularTotalLinhaPdv(item) {
    const unitTotal = Number(item.price || 0) + Number(item.unitExtraPrice || 0)
    let total = unitTotal * Number(item.quantity || 0)
    if (Array.isArray(item.addons)) {
        for (const addon of item.addons) {
            total += Number(addon.price || 0) * Number(addon.quantity || 0)
        }
    }
    return Number(total.toFixed(2))
}

function calcularSubtotalComandaPdv() {
    let subtotal = 0
    for (const item of comandaPdvItens) {
        subtotal += calcularTotalLinhaPdv(item)
    }
    return Math.round(subtotal * 100) / 100
}

function calcularTotalComandaPdv() {
    return Math.round((calcularSubtotalComandaPdv() + calcularTaxaEntregaComandaPdv()) * 100) / 100
}

function atualizarBadgePagoComandaPdv(pago) {
    if (!PDV_BADGE_PAGO_HEADER) return
    const estaPago = pago === true
    PDV_BADGE_PAGO_HEADER.textContent = estaPago ? 'Pago: Sim' : 'Pago: Não'
    PDV_BADGE_PAGO_HEADER.classList.toggle('is-sim', estaPago)
    PDV_BADGE_PAGO_HEADER.classList.toggle('is-nao', !estaPago)
}

function atualizarBadgeStatusComandaPdv(statusTexto) {
    if (!PDV_STATUS_PEDIDO_HEADER) return
    const texto = String(statusTexto || 'Novo')
    PDV_STATUS_PEDIDO_HEADER.textContent = texto
    PDV_STATUS_PEDIDO_HEADER.className = texto === 'Novo' ? 'badge-open' : obterClasseStatusPedido(texto)
}

function obterDataBrtIsoPdv(deltaDias = 0) {
    const base = new Date(Date.now() + Number(deltaDias || 0) * 24 * 60 * 60 * 1000)
    return new Intl.DateTimeFormat('en-CA', {
        timeZone: 'America/Sao_Paulo',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
    }).format(base)
}

function extrairDataHoraBrtDeIsoPdv(valorIso) {
    if (!valorIso) return { data: '', hora: '' }
    const dt = new Date(valorIso)
    if (Number.isNaN(dt.getTime())) return { data: '', hora: '' }
    const data = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'America/Sao_Paulo',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
    }).format(dt)
    const hora = new Intl.DateTimeFormat('pt-BR', {
        timeZone: 'America/Sao_Paulo',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
    }).format(dt)
    return { data, hora }
}

function formatarAgendamentoCurtoBrtPdv(valorIso) {
    if (!valorIso) return ''
    const dt = new Date(valorIso)
    if (Number.isNaN(dt.getTime())) return ''
    const diaMes = new Intl.DateTimeFormat('pt-BR', {
        timeZone: 'America/Sao_Paulo',
        day: '2-digit',
        month: '2-digit',
    }).format(dt)
    const hora = new Intl.DateTimeFormat('pt-BR', {
        timeZone: 'America/Sao_Paulo',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
    }).format(dt)
    return `${diaMes} ${hora}`
}

function formatarHoraBrtCurtaPdv(valorIso) {
    if (!valorIso) return ''
    const dt = new Date(valorIso)
    if (Number.isNaN(dt.getTime())) return ''
    return new Intl.DateTimeFormat('pt-BR', {
        timeZone: 'America/Sao_Paulo',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
    }).format(dt)
}

function montarScheduledForBrtIsoPdv() {
    const dataStr = PDV_ENCOMENDA_DATA ? String(PDV_ENCOMENDA_DATA.value || '').trim() : ''
    const horaStr = PDV_ENCOMENDA_HORA ? String(PDV_ENCOMENDA_HORA.value || '').trim() : ''
    if (!dataStr || !horaStr) return null
    return `${dataStr}T${horaStr}:00-03:00`
}

function atualizarAtalhosDiaEncomendaPdv() {
    const valAtual = PDV_ENCOMENDA_DATA ? String(PDV_ENCOMENDA_DATA.value || '').trim() : ''
    const hoje = obterDataBrtIsoPdv(0)
    const amanha = obterDataBrtIsoPdv(1)
    if (BTN_PDV_ENCOMENDA_HOJE) {
        BTN_PDV_ENCOMENDA_HOJE.classList.toggle('is-active', Boolean(valAtual && valAtual === hoje))
    }
    if (BTN_PDV_ENCOMENDA_AMANHA) {
        BTN_PDV_ENCOMENDA_AMANHA.classList.toggle('is-active', Boolean(valAtual && valAtual === amanha))
    }
}

function definirModoEncomendaComandaPdv(ativo, opcoes = {}) {
    const modalidade = PDV_MODALIDADE ? PDV_MODALIDADE.value : 'delivery'
    const permitir = Boolean(ativo) && modalidade !== 'dine_in'
    if (PDV_ENCOMENDA) {
        PDV_ENCOMENDA.checked = permitir
    }
    if (BTN_PDV_MODO_AGORA) {
        BTN_PDV_MODO_AGORA.classList.toggle('is-active', !permitir)
        BTN_PDV_MODO_AGORA.setAttribute('aria-pressed', !permitir ? 'true' : 'false')
    }
    if (BTN_PDV_MODO_ENCOMENDA) {
        BTN_PDV_MODO_ENCOMENDA.classList.toggle('is-active', permitir)
        BTN_PDV_MODO_ENCOMENDA.setAttribute('aria-pressed', permitir ? 'true' : 'false')
    }
    if (PDV_CAMPOS_ENCOMENDA_BOX) {
        PDV_CAMPOS_ENCOMENDA_BOX.hidden = !permitir
    }
    if (BTN_PDV_SALVAR_ENCOMENDA) {
        BTN_PDV_SALVAR_ENCOMENDA.hidden = !permitir
    }
    if (!permitir && !opcoes.preservarCampos) {
        if (PDV_ENCOMENDA_DATA) PDV_ENCOMENDA_DATA.value = ''
        if (PDV_ENCOMENDA_HORA) PDV_ENCOMENDA_HORA.value = ''
        if (PDV_ENCOMENDA_NOTA) PDV_ENCOMENDA_NOTA.value = ''
    }
    atualizarAtalhosDiaEncomendaPdv()
    atualizarResumoEntregaSidebarPdv()
    if (!opcoes.silencioso) {
        sincronizarRascunhoComandaAtualPdv()
    }
}

function encomendaDeveEntrarNoKdsPdv(order) {
    if (!order || !order.is_preorder) return true
    const st = String(order.status || '')
    if (st === 'Em preparo' || st === 'Saiu para entrega') return true
    if (st === 'Pendente' || st === 'Confirmado') {
        if (!order.scheduled_for) return false
        const schedMs = new Date(order.scheduled_for).getTime()
        if (!Number.isFinite(schedMs)) return false
        return schedMs - Date.now() <= 60 * 60 * 1000
    }
    return false
}

function atualizarResumoEntregaSidebarPdv() {
    const modalidade = PDV_MODALIDADE ? PDV_MODALIDADE.value : 'delivery'
    const taxa = calcularTaxaEntregaComandaPdv()
    const mesa = lerTexto(PDV_MESA)
    const ehEncomenda = Boolean(PDV_ENCOMENDA && PDV_ENCOMENDA.checked && modalidade !== 'dine_in')
    const agendamentoIso = ehEncomenda ? montarScheduledForBrtIsoPdv() : null
    const sufixoEncomenda = ehEncomenda
        ? (agendamentoIso ? ` · Encomenda ${formatarAgendamentoCurtoBrtPdv(agendamentoIso)}` : ' · Encomenda')
        : ''
    if (PDV_RESUMO_ENTREGA_PILL) {
        if (modalidade === 'delivery') {
            let textoTaxa = taxaEntregaACombinarPdv ? 'Taxa a combinar' : formatarMoeda(taxa)
            if (calcularTaxaManualPdv() !== undefined) {
                textoTaxa = formatarMoeda(taxa)
            }
            const bairro = enderecoAtualPdv && enderecoAtualPdv.bairro ? String(enderecoAtualPdv.bairro).trim() : ''
            const localTxt = bairro ? ` (${bairro})` : ''
            PDV_RESUMO_ENTREGA_PILL.textContent = `Modalidade: Delivery${localTxt} · Frete: ${textoTaxa}${sufixoEncomenda}`
        } else if (modalidade === 'pickup') {
            PDV_RESUMO_ENTREGA_PILL.textContent = `Modalidade: Retirada no balcão${sufixoEncomenda}`
        } else {
            PDV_RESUMO_ENTREGA_PILL.textContent = `Modalidade: Consumo na mesa (${mesa || '01'})`
        }
    }
    if (PDV_NUMERO_MESA_HEADER) {
        PDV_NUMERO_MESA_HEADER.textContent = modalidade === 'dine_in' && mesa ? mesa.padStart(2, '0') : '01'
    }
}

function atualizarPreviewTotalPdv() {
    const subtotal = calcularSubtotalComandaPdv()
    const taxa = calcularTaxaEntregaComandaPdv()
    const total = Math.round((subtotal + taxa) * 100) / 100

    if (PDV_SUBTOTAL_PREVIEW) {
        PDV_SUBTOTAL_PREVIEW.textContent = formatarMoeda(subtotal)
    }
    if (PDV_LINHA_TAXA_PREVIEW && PDV_TAXA_PREVIEW) {
        PDV_LINHA_TAXA_PREVIEW.hidden = taxa <= 0
        PDV_TAXA_PREVIEW.textContent = formatarMoeda(taxa)
    }
    if (PDV_TOTAL_PREVIEW) {
        PDV_TOTAL_PREVIEW.textContent = formatarMoeda(total)
    }
    atualizarResumoEntregaSidebarPdv()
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
        const emptyBox = document.createElement('div')
        emptyBox.className = 'pdv-empty-state pdv-empty-state--comanda'
        emptyBox.appendChild(
            criarTexto('p', 'Nenhum item adicionado à comanda. Clique em Produtos (F3) ou digite na busca.', 'pdv-empty-text')
        )
        const btnAbrirCatalogo = criarTexto('button', 'Abrir Catálogo (F3)', 'btn-secondary-solid btn-abrir-catalogo-vazio')
        btnAbrirCatalogo.type = 'button'
        btnAbrirCatalogo.disabled = pedidoPdvBloqueado
        btnAbrirCatalogo.addEventListener('click', () => {
            if (pedidoPdvBloqueado) return
            abrirPopoverProdutosPdv({ modo: 'modal' })
            if (PDV_CATALOGO_MODAL_BUSCA && typeof PDV_CATALOGO_MODAL_BUSCA.focus === 'function') {
                PDV_CATALOGO_MODAL_BUSCA.focus()
            }
        })
        emptyBox.appendChild(btnAbrirCatalogo)
        PDV_LISTA_COMANDA.appendChild(emptyBox)
        atualizarPreviewTotalPdv()
        sincronizarRascunhoComandaAtualPdv()
        return
    }

    comandaPdvItens.forEach((item, idx) => {
        const linha = document.createElement('div')
        linha.className = 'pdv__comanda__linha order-item-row'

        linha.appendChild(criarTexto('span', `${item.quantity}x`, 'order-item-qty order-money'))

        const info = document.createElement('div')
        info.className = 'pdv__comanda__info'
        info.appendChild(criarTexto('strong', String(item.name || 'Item')))
        if (Array.isArray(item.customizationsResumo) && item.customizationsResumo.length > 0) {
            for (const resumo of item.customizationsResumo) {
                const ehSaborObrigatorio = /^Sabor:/i.test(String(resumo || '').trim())
                if (exibicaoCompletaPdv || ehSaborObrigatorio) {
                    info.appendChild(criarTexto('small', `• ${resumo}`, 'pdv__comanda__detalhe'))
                }
            }
        }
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

        linha.appendChild(
            criarTexto('span', formatarMoeda(calcularTotalLinhaPdv(item)), 'order-item-price order-money')
        )

        const seloImpresso = criarTexto(
            'span',
            item.impressoNoServidor ? 'Impresso' : '',
            item.impressoNoServidor ? 'order-item-printer' : 'order-item-printer order-item-printer--pending'
        )
        if (!item.impressoNoServidor) {
            seloImpresso.setAttribute('aria-hidden', 'true')
        }
        linha.appendChild(seloImpresso)

        const controles = document.createElement('div')
        controles.className = 'pdv__comanda__controles'

        const btnMenos = document.createElement('button')
        btnMenos.type = 'button'
        btnMenos.className = 'btn-mini'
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
        btnMais.className = 'btn-mini'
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
        btnRemover.className = 'btn-mini btn-mini--danger pdv__comanda__remover'
        btnRemover.textContent = '×'
        btnRemover.setAttribute('aria-label', `Remover ${item.name}`)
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
    sincronizarRascunhoComandaAtualPdv()
    if (PDV_POPOVER_PRODUTOS && !PDV_POPOVER_PRODUTOS.hidden) {
        renderizarCatalogoPdv()
    }
}

function calcularExtraGruposModalPdv() {
    let extraUnit = 0
    if (PDV_ITEM_GRUPOS) {
        const selsPagos = PDV_ITEM_GRUPOS.querySelectorAll('select.pdv-grupo-cobertura-paga')
        for (const sel of selsPagos) {
            if (sel.value) {
                const count = Number(sel.dataset.pieceCount || 1)
                const unitPrice = Number(sel.dataset.unitPrice || 1)
                extraUnit += unitPrice * count
            }
        }
    }
    if (PDV_ITEM_YAKISOBA && PDV_ITEM_YAKISOBA_SECTION && !PDV_ITEM_YAKISOBA_SECTION.hidden && itemPdvEmEdicao && itemPdvEmEdicao.item) {
        const selSabor = PDV_ITEM_YAKISOBA.querySelector('#pdvYakisobaSaborSelect')
        if (selSabor && selSabor.value) {
            extraUnit += obterAdicionalSaborYakisobaPdv(itemPdvEmEdicao.item, selSabor.value)
        }
    }
    if (PDV_ITEM_BIGHOT && PDV_ITEM_BIGHOT_SECTION && !PDV_ITEM_BIGHOT_SECTION.hidden) {
        const selGeleia = PDV_ITEM_BIGHOT.querySelector('#pdvBigHotGeleiaSelect')
        if (selGeleia && selGeleia.value && selGeleia.value !== '__none__') {
            const optGel = catalogOptionsPdv.find(
                (o) => o.type === 'big_hot_jelly' && String(o.id) === String(selGeleia.value)
            )
            if (optGel && Number(optGel.price) > 0) {
                extraUnit += Number(optGel.price)
            }
        }
    }
    return Number(extraUnit.toFixed(2))
}

function atualizarSubtotalItemPdv() {
    if (!itemPdvEmEdicao) return
    if (PDV_ITEM_QTD) {
        PDV_ITEM_QTD.textContent = String(itemPdvEmEdicao.quantity)
    }
    const extraGrupos = calcularExtraGruposModalPdv()
    let total = (Number(itemPdvEmEdicao.item.price || 0) + extraGrupos) * Number(itemPdvEmEdicao.quantity || 0)
    for (const [nomeAddon, qtdAddon] of itemPdvEmEdicao.addons.entries()) {
        if (qtdAddon <= 0) continue
        const ref = catalogOptionsPdv.find((a) => a.name === nomeAddon) || ADICIONAIS_PDV.find((a) => a.name === nomeAddon)
        if (ref) total += Number(ref.price) * qtdAddon * (itemPdvEmEdicao.tipo === 'menu' ? Number(itemPdvEmEdicao.quantity || 1) : 1)
    }
    if (PDV_ITEM_SUBTOTAL) {
        PDV_ITEM_SUBTOTAL.textContent = formatarMoeda(total)
    }
}

function adicionarAdicionalAvulsoComandaPdv(opt) {
    if (pedidoPdvBloqueado) {
        mostrarMensagemElemento(MENSAGEM_PDV, 'Pedido bloqueado (F8). Desbloqueie para alterar itens.', 'erro')
        return
    }
    fecharPopoverProdutosPdv()
    const optId = Number(opt.id || 0)
    const nome = String(opt.name || 'Adicional')
    const preco = Number(opt.price || 0)
    const existente = comandaPdvItens.find(
        (c) => c.tipo === 'addon' && normalizarTextoPdv(c.name) === normalizarTextoPdv(nome)
    )
    if (existente) {
        existente.quantity += 1
    } else {
        comandaPdvItens.push({
            tipo: 'addon',
            id: optId,
            catalog_option_id: optId || null,
            name: nome,
            price: preco,
            unitExtraPrice: 0,
            step: 1,
            stock: null,
            quantity: 1,
            notes: '',
            addons: [],
            customizations: [],
            customizationsResumo: [],
        })
    }
    mostrarMensagemElemento(MENSAGEM_PDV, '', null)
    if (PDV_BUSCA_ITEM) PDV_BUSCA_ITEM.value = ''
    renderizarComandaPdv()
}

function abrirModalItemPdv(origemTipo, item) {
    if (pedidoPdvBloqueado) {
        mostrarMensagemElemento(MENSAGEM_PDV, 'Pedido bloqueado (F8). Desbloqueie para alterar itens.', 'erro')
        return
    }
    if (origemTipo === 'addon') {
        adicionarAdicionalAvulsoComandaPdv(item)
        return
    }
    if (origemTipo === 'menu' && ((item.stock != null && Number(item.stock) <= 0) || Boolean(item.is_paused_by_unit) || obterProteinaPausadaYakisobaPdv(item))) {
        return
    }
    fecharPopoverProdutosPdv()

    const step = origemTipo === 'unit' ? obterPassoUnit(item) : 1
    itemPdvEmEdicao = {
        tipo: origemTipo,
        item,
        step,
        quantity: step,
        addons: new Map(),
    }

    if (PDV_ITEM_ERRO) {
        PDV_ITEM_ERRO.textContent = ''
        PDV_ITEM_ERRO.hidden = true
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

    const ehYakPuro = origemTipo === 'menu' && ehYakisobaPuroPdv(item)
    const ehYakPromo = origemTipo === 'menu' && ehPromoYakisobaPdv(item)
    const ehBigHot =
        origemTipo === 'menu' &&
        /\bbig\s+hot\b/.test(normalizarTextoPdv(item && item.name).replace(/-/g, ' '))
    const complementosAtivos = obterOpcoesPdvPorTipo('piece_complement', true)

    // Grupos de complementos do combo (Combo Shima Hot / Joy Cream Cheese / custom admin groups)
    if (PDV_ITEM_GRUPOS && PDV_ITEM_GRUPOS_SECTION) {
        PDV_ITEM_GRUPOS.replaceChildren()
        const grupos = !ehBigHot && origemTipo === 'menu' && Array.isArray(item.complement_groups) ? item.complement_groups : []
        if (grupos.length > 0) {
            PDV_ITEM_GRUPOS_SECTION.hidden = false
            for (const grupo of grupos) {
                const box = document.createElement('div')
                box.className = 'pdv__complemento__grupo'
                const defOptLocal = grupo.default_option_id
                    ? catalogOptionsPdv.find((o) => Number(o.id) === Number(grupo.default_option_id))
                    : null
                const defOpt = defOptLocal || grupo.defaultOption || null
                const padraoPausado = Boolean(defOpt && defOpt.is_active === false)

                if (grupo.group_mode === 'base_paid_topping') {
                    box.appendChild(criarTexto('strong', String(grupo.label || 'Peças')))
                    if (grupo.allow_remove !== false && defOpt) {
                        const lblChk = document.createElement('label')
                        lblChk.className = 'pdv__check__label'
                        const chk = document.createElement('input')
                        chk.type = 'checkbox'
                        chk.className = 'pdv-grupo-manter-base'
                        chk.checked = true
                        chk.dataset.groupId = String(grupo.id)
                        chk.dataset.groupLabel = String(grupo.label || '')
                        chk.dataset.originalName = String(defOpt.name || 'Cream cheese')
                        lblChk.appendChild(chk)
                        lblChk.appendChild(document.createTextNode(` Manter ${defOpt.name}`))
                        box.appendChild(lblChk)
                    }
                    const pieceCount = Number(grupo.piece_count || 1)
                    const unitExtra = grupo.extra_unit_price != null ? Number(grupo.extra_unit_price) : 1.0
                    const custo = Number((pieceCount * unitExtra).toFixed(2))
                    const selCob = document.createElement('select')
                    selCob.className = 'pdv-grupo-cobertura-paga'
                    selCob.dataset.groupId = String(grupo.id)
                    selCob.dataset.groupLabel = String(grupo.label || '')
                    selCob.dataset.pieceCount = String(pieceCount)
                    selCob.dataset.unitPrice = String(unitExtra)
                    const opt0 = document.createElement('option')
                    opt0.value = ''
                    opt0.textContent = `Sem cobertura extra nas ${pieceCount} peças`
                    selCob.appendChild(opt0)
                    for (const comp of complementosAtivos) {
                        if (defOpt && normalizarTextoPdv(comp.name) === normalizarTextoPdv(defOpt.name)) continue
                        const oEl = document.createElement('option')
                        oEl.value = String(comp.id)
                        oEl.textContent = `+ ${comp.name} (+${formatarMoeda(custo)})`
                        selCob.appendChild(oEl)
                    }
                    selCob.value = ''
                    selCob.addEventListener('change', atualizarSubtotalItemPdv)
                    box.appendChild(selCob)
                } else {
                    box.appendChild(criarTexto('strong', `${grupo.label}${padraoPausado ? ` (Padrão ${defOpt.name} PAUSADO!)` : ''}`))
                    const sel = document.createElement('select')
                    sel.className = 'pdv-grupo-select'
                    sel.dataset.groupId = String(grupo.id)
                    sel.dataset.groupLabel = String(grupo.label || '')
                    sel.dataset.defaultId = defOpt ? String(defOpt.id) : ''
                    sel.dataset.defaultPaused = padraoPausado ? 'true' : 'false'
                    if (padraoPausado) {
                        const oPh = document.createElement('option')
                        oPh.value = ''
                        oPh.textContent = '-- Escolha substituto --'
                        sel.appendChild(oPh)
                    }
                    for (const comp of complementosAtivos) {
                        const oEl = document.createElement('option')
                        oEl.value = String(comp.id)
                        oEl.textContent = defOpt && Number(comp.id) === Number(defOpt.id)
                            ? `${comp.name} (Padrão)`
                            : comp.name
                        sel.appendChild(oEl)
                    }
                    if (grupo.allow_remove !== false) {
                        const oRem = document.createElement('option')
                        oRem.value = '__remove__'
                        oRem.textContent = 'Sem complemento'
                        sel.appendChild(oRem)
                    }
                    sel.value = padraoPausado ? '' : (defOpt ? String(defOpt.id) : '')
                    box.appendChild(sel)
                }
                PDV_ITEM_GRUPOS.appendChild(box)
            }
        } else {
            PDV_ITEM_GRUPOS_SECTION.hidden = true
        }
    }

    // Opções do Yakisoba (legumes + sabor para Promoções)
    if (PDV_ITEM_YAKISOBA && PDV_ITEM_YAKISOBA_SECTION) {
        PDV_ITEM_YAKISOBA.replaceChildren()
        if (ehYakPuro || ehYakPromo) {
            PDV_ITEM_YAKISOBA_SECTION.hidden = false
            const legumes = obterOpcoesPdvPorTipo('yakisoba_vegetable', false)
            const proteinas = obterOpcoesPdvPorTipo('yakisoba_protein', false)
            if (ehYakisobaComSaborNoModalPdv(item)) {
                const pausadasProt = new Set(
                    proteinas.filter((p) => p.is_active === false).map((p) => normalizarTextoPdv(p.name))
                )
                const selSabor = document.createElement('select')
                selSabor.setAttribute('id', 'pdvYakisobaSaborSelect')
                const precoBasePdv = Number(item.price || 0)
                const ehUnifPdv = ehYakisobaUnificadoPdv(item)
                let primeiroDisp = ''
                for (const s of [
                    { nome: 'Frango', req: ['frango'] },
                    { nome: 'Carne', req: ['carne'] },
                    { nome: 'Misto', req: ['frango', 'carne'] },
                ]) {
                    const bloq = s.req.some((r) => pausadasProt.has(r))
                    const extraSabor = obterAdicionalSaborYakisobaPdv(item, s.nome)
                    const precoSabor = Number((precoBasePdv + extraSabor).toFixed(2))
                    const oEl = document.createElement('option')
                    oEl.value = bloq ? '' : s.nome
                    oEl.disabled = bloq
                    if (bloq) {
                        oEl.textContent = `${s.nome} (Indisponível)`
                    } else if (ehUnifPdv) {
                        oEl.textContent =
                            extraSabor > 0
                                ? `Sabor: ${s.nome} (${formatarMoeda(precoSabor)} | +${formatarMoeda(extraSabor)})`
                                : `Sabor: ${s.nome} (${formatarMoeda(precoSabor)})`
                    } else {
                        oEl.textContent = `Sabor: ${s.nome}`
                    }
                    selSabor.appendChild(oEl)
                    if (!bloq && !primeiroDisp) primeiroDisp = s.nome
                }
                selSabor.value = primeiroDisp
                const pillsWrap = document.createElement('div')
                pillsWrap.className = 'pdv-yakisoba-flavor-pills'
                const botoesSabor = []
                const sincronizarPillsSabor = () => {
                    for (const b of botoesSabor) {
                        const ativo = !b.disabled && b.getAttribute('data-sabor') === selSabor.value
                        b.classList.toggle('is-active', ativo)
                        b.setAttribute('aria-pressed', ativo ? 'true' : 'false')
                    }
                }
                for (const s of [
                    { nome: 'Frango', req: ['frango'] },
                    { nome: 'Carne', req: ['carne'] },
                    { nome: 'Misto', req: ['frango', 'carne'] },
                ]) {
                    const bloq = s.req.some((r) => pausadasProt.has(r))
                    const extraSabor = obterAdicionalSaborYakisobaPdv(item, s.nome)
                    const precoSabor = Number((precoBasePdv + extraSabor).toFixed(2))
                    const btnSabor = document.createElement('button')
                    btnSabor.type = 'button'
                    btnSabor.className = 'pdv-yakisoba-flavor-btn'
                    btnSabor.setAttribute('data-sabor', s.nome)
                    btnSabor.disabled = bloq
                    if (bloq) {
                        btnSabor.textContent = `${s.nome} (Indisp.)`
                    } else if (ehUnifPdv) {
                        btnSabor.textContent = `${s.nome} · ${formatarMoeda(precoSabor)}`
                    } else {
                        btnSabor.textContent = s.nome
                    }
                    btnSabor.addEventListener('click', () => {
                        if (btnSabor.disabled) return
                        selSabor.value = s.nome
                        sincronizarPillsSabor()
                        atualizarSubtotalItemPdv()
                    })
                    botoesSabor.push(btnSabor)
                    pillsWrap.appendChild(btnSabor)
                }
                selSabor.addEventListener('change', () => {
                    sincronizarPillsSabor()
                    atualizarSubtotalItemPdv()
                })
                selSabor.addEventListener('input', () => {
                    sincronizarPillsSabor()
                    atualizarSubtotalItemPdv()
                })
                sincronizarPillsSabor()
                PDV_ITEM_YAKISOBA.appendChild(pillsWrap)
                PDV_ITEM_YAKISOBA.appendChild(selSabor)
            }
            const pausadosLeg = legumes.filter((l) => l.is_active === false)
            if (pausadosLeg.length > 0) {
                PDV_ITEM_YAKISOBA.appendChild(
                    criarTexto('p', `Indisponível hoje (vai sem): ${pausadosLeg.map((l) => l.name).join(', ')}`, 'pdv-msg erro')
                )
            }
            for (const leg of legumes.filter((l) => l.is_active !== false)) {
                const lbl = document.createElement('label')
                lbl.className = 'pdv__check__label'
                const chk = document.createElement('input')
                chk.type = 'checkbox'
                chk.className = 'pdv-yakisoba-leg-check'
                chk.checked = true
                chk.dataset.optionId = String(leg.id)
                chk.dataset.optionName = String(leg.name)
                lbl.appendChild(chk)
                lbl.appendChild(document.createTextNode(leg.name))
                PDV_ITEM_YAKISOBA.appendChild(lbl)
            }
        } else {
            PDV_ITEM_YAKISOBA_SECTION.hidden = true
        }
    }

    if (PDV_ITEM_FICHA_SECTION) {
        PDV_ITEM_FICHA_SECTION.hidden = ehYakPuro || ehYakPromo
    }
    if (PDV_ITEM_FICHA_TECNICA) {
        PDV_ITEM_FICHA_TECNICA.replaceChildren()
        if (!ehYakPuro && !ehYakPromo) {
            const ingredientes = extrairIngredientesPdv(item.ingredients)
            if (ingredientes.length === 0) {
                PDV_ITEM_FICHA_TECNICA.appendChild(criarTexto('p', 'Sem ficha técnica cadastrada.', 'pdv-empty-text'))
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
    }

    if (PDV_ITEM_BIGHOT && PDV_ITEM_BIGHOT_SECTION) {
        PDV_ITEM_BIGHOT.replaceChildren()
        if (ehBigHot) {
            PDV_ITEM_BIGHOT_SECTION.hidden = false
            const geleiasAtivas = obterOpcoesPdvPorTipo('big_hot_jelly', true)
            if (geleiasAtivas.length === 0) {
                PDV_ITEM_BIGHOT.appendChild(
                    criarTexto('p', 'Geleias indisponíveis hoje — sairá sem geleia.', 'pdv-msg erro')
                )
            } else {
                const selGeleia = document.createElement('select')
                selGeleia.setAttribute('id', 'pdvBigHotGeleiaSelect')

                const optPh = document.createElement('option')
                optPh.value = ''
                optPh.textContent = '-- Escolha a geleia (ou Sem geleia) --'
                selGeleia.appendChild(optPh)

                for (const gel of geleiasAtivas) {
                    const oEl = document.createElement('option')
                    oEl.value = String(gel.id)
                    const precoGel = Number(gel.price || 0)
                    oEl.textContent = precoGel > 0 ? `${gel.name} (+${formatarMoeda(precoGel)})` : String(gel.name)
                    selGeleia.appendChild(oEl)
                }

                const optSem = document.createElement('option')
                optSem.value = '__none__'
                optSem.textContent = 'Sem geleia'
                selGeleia.appendChild(optSem)

                selGeleia.value = ''

                const pillsWrap = document.createElement('div')
                pillsWrap.className = 'pdv-yakisoba-flavor-pills'
                const botoesGeleia = []
                const sincronizarPillsGeleia = () => {
                    for (const b of botoesGeleia) {
                        const ativo = b.getAttribute('data-geleia-val') === selGeleia.value
                        b.classList.toggle('is-active', ativo)
                        b.setAttribute('aria-pressed', ativo ? 'true' : 'false')
                    }
                }

                const opcoesPills = [
                    ...geleiasAtivas.map((g) => ({
                        val: String(g.id),
                        label: Number(g.price || 0) > 0 ? `${g.name} (+${formatarMoeda(g.price)})` : String(g.name),
                    })),
                    { val: '__none__', label: 'Sem geleia' },
                ]
                for (const itemPill of opcoesPills) {
                    const btn = document.createElement('button')
                    btn.type = 'button'
                    btn.className = 'pdv-yakisoba-flavor-btn'
                    btn.setAttribute('data-geleia-val', itemPill.val)
                    btn.textContent = itemPill.label
                    btn.addEventListener('click', () => {
                        selGeleia.value = itemPill.val
                        sincronizarPillsGeleia()
                        atualizarSubtotalItemPdv()
                    })
                    botoesGeleia.push(btn)
                    pillsWrap.appendChild(btn)
                }

                selGeleia.addEventListener('change', () => {
                    sincronizarPillsGeleia()
                    atualizarSubtotalItemPdv()
                })
                selGeleia.addEventListener('input', () => {
                    sincronizarPillsGeleia()
                    atualizarSubtotalItemPdv()
                })

                sincronizarPillsGeleia()
                PDV_ITEM_BIGHOT.appendChild(pillsWrap)
                PDV_ITEM_BIGHOT.appendChild(selGeleia)
            }
        } else {
            PDV_ITEM_BIGHOT_SECTION.hidden = true
        }
    }

    if (PDV_ITEM_COMPLEMENTOS_SECTION) {
        PDV_ITEM_COMPLEMENTOS_SECTION.hidden = ehYakPuro || ehBigHot
    }
    if (PDV_ITEM_COMPLEMENTOS) {
        PDV_ITEM_COMPLEMENTOS.replaceChildren()
        if (!ehYakPuro && !ehBigHot) {
            for (const addon of complementosAtivos) {
                const row = document.createElement('div')
                row.className = 'pdv__complemento__linha'
                row.appendChild(criarTexto('span', `${addon.name} (${formatarMoeda(addon.price)})`))

                const ctrl = document.createElement('div')
                ctrl.className = 'pdv__complemento__controles'

                const btnMenos = document.createElement('button')
                btnMenos.type = 'button'
                btnMenos.className = 'btn-mini'
                btnMenos.textContent = '-'
                btnMenos.dataset.addon = addon.name
                btnMenos.setAttribute('data-addon', addon.name)

                const qtdSpan = criarTexto('span', '0', 'order-money')

                const btnMais = document.createElement('button')
                btnMais.type = 'button'
                btnMais.className = 'btn-mini'
                btnMais.textContent = '+'
                btnMais.dataset.addon = addon.name
                btnMais.setAttribute('data-addon', addon.name)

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
    }

    atualizarSubtotalItemPdv()
    abrirModalPdv(MODAL_PDV_ITEM)
}

function confirmarItemPdv() {
    if (!itemPdvEmEdicao) return
    if (pedidoPdvBloqueado) {
        fecharModalPdv(MODAL_PDV_ITEM)
        itemPdvEmEdicao = null
        mostrarMensagemElemento(MENSAGEM_PDV, 'Pedido bloqueado (F8). Desbloqueie para alterar itens.', 'erro')
        return
    }
    if (PDV_ITEM_ERRO) {
        PDV_ITEM_ERRO.textContent = ''
        PDV_ITEM_ERRO.hidden = true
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

    const customizations = []
    const customizationsResumo = []
    let unitExtraPrice = 0

    if (PDV_ITEM_GRUPOS && PDV_ITEM_GRUPOS_SECTION && !PDV_ITEM_GRUPOS_SECTION.hidden) {
        for (const sel of PDV_ITEM_GRUPOS.querySelectorAll('select.pdv-grupo-select')) {
            const val = String(sel.value || '')
            const gid = Number(sel.dataset.groupId)
            const gLabel = sel.dataset.groupLabel || ''
            const defId = sel.dataset.defaultId || ''
            const defPaused = sel.dataset.defaultPaused === 'true'
            if (!val) {
                if (PDV_ITEM_ERRO) {
                    PDV_ITEM_ERRO.textContent = `Escolha um substituto ou "Sem complemento" para ${gLabel}.`
                    PDV_ITEM_ERRO.hidden = false
                }
                return
            }
            if (val === '__remove__') {
                customizations.push({ group_id: gid, customization_type: 'remove' })
                customizationsResumo.push(`${gLabel} -> SEM complemento`)
            } else if (defPaused || val !== defId) {
                const opt = catalogOptionsPdv.find((o) => String(o.id) === val)
                const optName = opt ? opt.name : val
                customizations.push({ group_id: gid, customization_type: 'swap', option_id: Number(val), option_name: optName })
                customizationsResumo.push(`${gLabel} -> TROCAR p/ ${optName}`)
            }
        }
        for (const chk of PDV_ITEM_GRUPOS.querySelectorAll('input.pdv-grupo-manter-base')) {
            if (!chk.checked) {
                customizations.push({ group_id: Number(chk.dataset.groupId), customization_type: 'remove' })
                customizationsResumo.push(`${chk.dataset.groupLabel} -> SEM ${chk.dataset.originalName || 'Cream cheese'}`)
            }
        }
        for (const selCob of PDV_ITEM_GRUPOS.querySelectorAll('select.pdv-grupo-cobertura-paga')) {
            const val = String(selCob.value || '')
            if (!val) continue
            const gid = Number(selCob.dataset.groupId)
            const gLabel = selCob.dataset.groupLabel || ''
            const count = Number(selCob.dataset.pieceCount || 1)
            const unitPrice = Number(selCob.dataset.unitPrice || 1)
            const opt = catalogOptionsPdv.find((o) => String(o.id) === val)
            const optName = opt ? opt.name : val
            const sub = Number((count * unitPrice).toFixed(2))
            unitExtraPrice = Number((unitExtraPrice + sub).toFixed(2))
            customizations.push({ group_id: gid, customization_type: 'paid_group_topping', option_id: Number(val), option_name: optName })
            customizationsResumo.push(`${gLabel} -> + ${optName} (+${formatarMoeda(sub)})`)
        }
    }

    if (PDV_ITEM_YAKISOBA && PDV_ITEM_YAKISOBA_SECTION && !PDV_ITEM_YAKISOBA_SECTION.hidden) {
        const selSabor = PDV_ITEM_YAKISOBA.querySelector('#pdvYakisobaSaborSelect')
        if (selSabor) {
            if (!selSabor.value) {
                if (PDV_ITEM_ERRO) {
                    PDV_ITEM_ERRO.textContent = 'Selecione um sabor disponível para o Yakisoba.'
                    PDV_ITEM_ERRO.hidden = false
                }
                return
            }
            const extraSabor = obterAdicionalSaborYakisobaPdv(item, selSabor.value)
            unitExtraPrice = Number((unitExtraPrice + extraSabor).toFixed(2))
            customizations.push({ customization_type: 'yakisoba_flavor', value: selSabor.value, option_name: selSabor.value })
            customizationsResumo.push(
                extraSabor > 0
                    ? `Sabor: ${selSabor.value} (+${formatarMoeda(extraSabor)})`
                    : `Sabor: ${selSabor.value}`
            )
        }
        for (const chk of PDV_ITEM_YAKISOBA.querySelectorAll('input.pdv-yakisoba-leg-check')) {
            if (!chk.checked) {
                customizations.push({
                    customization_type: 'yakisoba_remove_veg',
                    option_id: Number(chk.dataset.optionId),
                    option_name: chk.dataset.optionName,
                })
                customizationsResumo.push(`Sem ${chk.dataset.optionName}`)
            }
        }
    }

    if (PDV_ITEM_BIGHOT && PDV_ITEM_BIGHOT_SECTION && !PDV_ITEM_BIGHOT_SECTION.hidden) {
        const selGeleia = PDV_ITEM_BIGHOT.querySelector('#pdvBigHotGeleiaSelect')
        if (!selGeleia) {
            customizations.push({
                customization_type: 'big_hot_jelly',
                value: 'Sem geleia',
                option_name: 'Sem geleia',
            })
            customizationsResumo.push('Sem geleia')
        } else {
            const valGel = String(selGeleia.value || '')
            if (!valGel) {
                if (PDV_ITEM_ERRO) {
                    PDV_ITEM_ERRO.textContent = 'Selecione uma opção de geleia ou "Sem geleia" para o Big Hot.'
                    PDV_ITEM_ERRO.hidden = false
                }
                return
            }
            if (valGel === '__none__') {
                customizations.push({
                    customization_type: 'big_hot_jelly',
                    value: 'Sem geleia',
                    option_name: 'Sem geleia',
                })
                customizationsResumo.push('Sem geleia')
            } else {
                const optGel = catalogOptionsPdv.find(
                    (o) => o.type === 'big_hot_jelly' && String(o.id) === valGel
                )
                const nomeGel = optGel ? optGel.name : valGel
                const precoGel = optGel ? Number(optGel.price || 0) : 0
                unitExtraPrice = Number((unitExtraPrice + precoGel).toFixed(2))
                customizations.push({
                    customization_type: 'big_hot_jelly',
                    option_id: Number(valGel),
                    option_name: nomeGel,
                    value: nomeGel,
                })
                customizationsResumo.push(
                    precoGel > 0 ? `Geleia: ${nomeGel} (+${formatarMoeda(precoGel)})` : `Geleia: ${nomeGel}`
                )
            }
        }
    }

    const partesObs = []
    if (PDV_ITEM_OBS_RAPIDAS) {
        for (const chk of PDV_ITEM_OBS_RAPIDAS.querySelectorAll('input[type="checkbox"]')) {
            if (chk.checked && chk.value) {
                partesObs.push(String(chk.value).trim())
            }
        }
    }
    if (PDV_ITEM_FICHA_TECNICA && (!PDV_ITEM_FICHA_SECTION || !PDV_ITEM_FICHA_SECTION.hidden)) {
        for (const chk of PDV_ITEM_FICHA_TECNICA.querySelectorAll('input[type="checkbox"]')) {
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
        const ref = catalogOptionsPdv.find((a) => a.name === nomeAddon) || ADICIONAIS_PDV.find((a) => a.name === nomeAddon)
        if (!ref) continue
        if (tipo === 'menu') {
            const subExtra = Number((Number(ref.price || 1) * qtdAddon).toFixed(2))
            unitExtraPrice = Number((unitExtraPrice + subExtra).toFixed(2))
            customizations.push({
                customization_type: 'extra_piece',
                ...(ref.id ? { option_id: Number(ref.id) } : {}),
                option_name: ref.name,
                quantity: qtdAddon,
            })
            customizationsResumo.push(`+ ${qtdAddon}x ${ref.name} (extra)`)
        } else {
            addonsLista.push({ id: ref.id || null, name: ref.name, price: ref.price, quantity: qtdAddon })
        }
    }
    addonsLista.sort((a, b) => a.name.localeCompare(b.name))
    const assinaturaAddons = addonsLista.map((a) => `${a.name}:${a.quantity}`).join('|')
    const assinaturaCustom = JSON.stringify(customizations)

    const existente = comandaPdvItens.find((c) => {
        if (c.tipo !== tipo || c.id !== idNum || (c.notes || '') !== notes) return false
        if (JSON.stringify(c.customizations || []) !== assinaturaCustom) return false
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
            unitExtraPrice,
            step,
            stock: estoqueNum,
            quantity,
            notes,
            addons: addonsLista,
            customizations,
            customizationsResumo,
        })
    }

    mostrarMensagemElemento(MENSAGEM_PDV, '', null)
    fecharModalPdv(MODAL_PDV_ITEM)
    itemPdvEmEdicao = null
    if (PDV_BUSCA_ITEM) PDV_BUSCA_ITEM.value = ''
    renderizarComandaPdv()
}

function renderizarCategoriasPdv() {
    if (!PDV_CATEGORIAS) return
    PDV_CATEGORIAS.replaceChildren()
    const categorias = ['Todas', 'Monte seu Combo (Peças)']
    for (const item of menuItemsEmCache) {
        const cat = String(item.category || '').trim()
        if (cat && !categorias.includes(cat)) {
            categorias.push(cat)
        }
    }
    categorias.push('Molhos e Adicionais')

    const termoBuscaAtivo = Boolean(lerTexto(PDV_BUSCA_ITEM))
    for (const cat of categorias) {
        const btn = document.createElement('button')
        btn.type = 'button'
        const catAtiva = termoBuscaAtivo ? cat === 'Todas' : categoriaPdvAtual === cat
        btn.className = catAtiva ? 'cat-pill active' : 'cat-pill'
        if (cat === 'Monte seu Combo (Peças)') {
            btn.textContent =
                unidadesEmCache.length > 0
                    ? `Monte seu Combo (Peças · ${unidadesEmCache.length})`
                    : 'Monte seu Combo (Peças)'
        } else {
            btn.textContent = cat
        }
        btn.addEventListener('click', () => {
            categoriaPdvAtual = cat
            subcategoriaPecaPdvAtual = 'Todas'
            renderizarCategoriasPdv()
            renderizarCatalogoPdv()
        })
        PDV_CATEGORIAS.appendChild(btn)
    }
}

function renderizarSubcategoriasPecasPdv(termo) {
    if (!PDV_SUBCATEGORIAS_PECAS) return
    PDV_SUBCATEGORIAS_PECAS.replaceChildren()
    const mostrar =
        categoriaPdvAtual === 'Monte seu Combo (Peças)' &&
        unidadesEmCache.length > 0 &&
        !termo
    if (!mostrar) {
        PDV_SUBCATEGORIAS_PECAS.hidden = true
        return
    }

    const subcats = ['Todas']
    for (const u of unidadesEmCache) {
        const sub = String((u && u.category) || '').trim()
        if (sub && !subcats.includes(sub)) {
            subcats.push(sub)
        }
    }
    if (!subcats.includes(subcategoriaPecaPdvAtual)) {
        subcategoriaPecaPdvAtual = 'Todas'
    }

    for (const sub of subcats) {
        const btn = document.createElement('button')
        btn.type = 'button'
        btn.className = subcategoriaPecaPdvAtual === sub ? 'subcat-pill active' : 'subcat-pill'
        btn.textContent = sub
        btn.addEventListener('click', () => {
            subcategoriaPecaPdvAtual = sub
            renderizarCatalogoPdv()
        })
        PDV_SUBCATEGORIAS_PECAS.appendChild(btn)
    }
    PDV_SUBCATEGORIAS_PECAS.hidden = false
}

function unidadeCorrespondeBuscaPdv(unit, termo) {
    if (!termo) return true
    const texto = normalizarTextoPdv(
        `${(unit && unit.name) || ''} ${(unit && unit.category) || ''} peca pecas unitaria unitario avulsa monte seu combo`
    )
    return texto.includes(termo)
}

function temExtensaoImagemSeguraPdv(caminho) {
    return /\.(jpe?g|png|webp|avif)$/i.test(String(caminho || '').trim())
}

function ehHostPrivadoOuInternoPdv(hostname, permitirLocalhost) {
    const h = String(hostname || '').toLowerCase().replace(/^\[|\]$/g, '')
    if (!h) return true
    if (permitirLocalhost && (h === 'localhost' || h === '127.0.0.1' || h === '::1')) return false
    if (h === 'localhost' || h.endsWith('.local') || h.endsWith('.internal')) return true
    if (h === '0.0.0.0' || h === '::1' || h === '169.254.169.254') return true
    if (/^127\./.test(h) || /^10\./.test(h) || /^192\.168\./.test(h)) return true
    if (/^172\.(1[6-9]|2\d|3[0-1])\./.test(h)) return true
    return false
}

function resolverMiniaturaItemPdv(origemTipo, item) {
    if (!item) return ''
    if (origemTipo === 'unit') {
        if (typeof item.image_url !== 'string' || !item.image_url.trim()) return ''
        const urlUnit = item.image_url.trim()
        if (/[\x00-\x1F\x7F\\]/.test(urlUnit) || urlUnit.includes('..') || /%2e%2e|%5c/i.test(urlUnit)) {
            return ''
        }
        if (urlUnit.startsWith('/') && !urlUnit.startsWith('//')) {
            const semQ = urlUnit.split(/[?#]/)[0]
            try {
                const dec = decodeURIComponent(semQ)
                if (/[\x00-\x1F\x7F\\]/.test(dec)) return ''
                const segs = dec.split('/')
                if (segs.includes('.') || segs.includes('..')) return ''
                if (!temExtensaoImagemSeguraPdv(dec)) return ''
                return `${API_URL}${urlUnit}`
            } catch (_err) {
                return ''
            }
        }
        try {
            const parsed = new URL(urlUnit)
            if (parsed.username || parsed.password) return ''
            const hostPagina = typeof window !== 'undefined' && window.location ? String(window.location.hostname || '').toLowerCase() : ''
            const local = hostPagina === 'localhost' || hostPagina === '127.0.0.1' || hostPagina === ''
            if (local) {
                if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return ''
                if (ehHostPrivadoOuInternoPdv(parsed.hostname, true)) return ''
            } else {
                if (parsed.protocol !== 'https:') return ''
                if (ehHostPrivadoOuInternoPdv(parsed.hostname, false)) return ''
            }
            const decPath = decodeURIComponent(parsed.pathname || '')
            if (/[\x00-\x1F\x7F\\]/.test(decPath)) return ''
            const segs = decPath.split('/')
            if (segs.includes('.') || segs.includes('..')) return ''
            if (!temExtensaoImagemSeguraPdv(decPath)) return ''
            return parsed.href
        } catch (_err) {
            return ''
        }
    }
    if (origemTipo !== 'menu') return ''
    const catNorm = normalizarTextoPdv(item.category)
    const nomeNorm = normalizarTextoPdv(item.name)
    const ehBebida = catNorm.includes('bebida')
    const fallback = nomeNorm.startsWith('yakisoba')
        ? IMAGEM_YAKISOBA_PDV
        : nomeNorm.startsWith('temaki')
          ? IMAGEM_TEMAKI_PDV
          : IMAGEM_PADRAO_PDV

    let urlBruta = ''
    if (Array.isArray(item.images) && item.images.length > 0 && item.images[0] && typeof item.images[0].url === 'string') {
        urlBruta = item.images[0].url.trim()
    }

    if (!urlBruta) {
        if (ehBebida) return ''
        for (const [chave, caminho] of Object.entries(MAPA_IMAGENS_COMBOS_PDV)) {
            if (nomeNorm.startsWith(chave)) return caminho
        }
        return fallback
    }

    if (/[\x00-\x1F\x7F\\]/.test(urlBruta) || urlBruta.includes('..') || /%2e%2e|%5c/i.test(urlBruta)) {
        return ehBebida ? '' : fallback
    }
    if (urlBruta.startsWith('/') && !urlBruta.startsWith('//')) {
        const apenasCaminho = urlBruta.split(/[?#]/)[0]
        try {
            const dec = decodeURIComponent(apenasCaminho)
            if (/[\x00-\x1F\x7F\\]/.test(dec)) return ehBebida ? '' : fallback
            const segs = dec.split('/')
            if (segs.includes('.') || segs.includes('..')) return ehBebida ? '' : fallback
            if (!temExtensaoImagemSeguraPdv(dec)) return ehBebida ? '' : fallback
            return `${API_URL}${urlBruta}`
        } catch (_err) {
            return ehBebida ? '' : fallback
        }
    }
    try {
        const parsed = new URL(urlBruta)
        if (parsed.username || parsed.password) return ehBebida ? '' : fallback
        const hostPagina = typeof window !== 'undefined' && window.location ? String(window.location.hostname || '').toLowerCase() : ''
        const local = hostPagina === 'localhost' || hostPagina === '127.0.0.1' || hostPagina === ''
        if (local) {
            if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return ehBebida ? '' : fallback
            if (ehHostPrivadoOuInternoPdv(parsed.hostname, true)) return ehBebida ? '' : fallback
        } else {
            if (parsed.protocol !== 'https:') return ehBebida ? '' : fallback
            if (ehHostPrivadoOuInternoPdv(parsed.hostname, false)) return ehBebida ? '' : fallback
        }
        const decPath = decodeURIComponent(parsed.pathname || '')
        if (/[\x00-\x1F\x7F\\]/.test(decPath)) return ehBebida ? '' : fallback
        const segsUrl = decPath.split('/')
        if (segsUrl.includes('.') || segsUrl.includes('..')) return ehBebida ? '' : fallback
        if (!temExtensaoImagemSeguraPdv(decPath)) return ehBebida ? '' : fallback
        return parsed.href
    } catch (_err) {
        return ehBebida ? '' : fallback
    }
}

function preencherTextoComDestaquePdv(container, textoOriginal, termoBuscaRaw) {
    const texto = String(textoOriginal || '')
    const termoNorm = normalizarTextoPdv(termoBuscaRaw)
    if (!termoNorm) {
        container.appendChild(document.createTextNode(texto))
        return
    }
    // Mapeia cada caractere normalizado ao índice original (suporta acentos)
    let norm = ''
    const indices = []
    for (let i = 0; i < texto.length; i += 1) {
        const ch = texto[i].normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
        for (let k = 0; k < ch.length; k += 1) {
            norm += ch[k]
            indices.push(i)
        }
    }
    let pos = 0
    let match = norm.indexOf(termoNorm, pos)
    if (match === -1) {
        container.appendChild(document.createTextNode(texto))
        return
    }
    let cursorOrig = 0
    while (match !== -1) {
        const origStart = indices[match]
        const lastNormIdx = match + termoNorm.length - 1
        const origEnd = indices[lastNormIdx] + 1
        if (origStart > cursorOrig) {
            container.appendChild(document.createTextNode(texto.slice(cursorOrig, origStart)))
        }
        const mark = document.createElement('mark')
        mark.className = 'pdv-search-mark'
        mark.textContent = texto.slice(origStart, origEnd)
        container.appendChild(mark)
        cursorOrig = origEnd
        pos = match + termoNorm.length
        match = norm.indexOf(termoNorm, pos)
    }
    if (cursorOrig < texto.length) {
        container.appendChild(document.createTextNode(texto.slice(cursorOrig)))
    }
}

function renderizarCatalogoPdv() {
    if (!PDV_DROPDOWN_ITENS) return
    PDV_DROPDOWN_ITENS.replaceChildren()
    const termo = normalizarTextoPdv(lerTexto(PDV_BUSCA_ITEM))
    renderizarSubcategoriasPecasPdv(termo)
    const listaExibicao = []
    const avulsosAtivos = obterOpcoesPdvPorTipo('standalone_addon', true)

    if (termo) {
        // Busca global sem acento entre cardápio, peças unitárias e adicionais, independente da categoria ativa
        const menuNomeMatch = []
        const menuOutrosMatch = []
        for (const m of menuItemsEmCache) {
            const nomeNorm = normalizarTextoPdv(m.name)
            const idStr = `#${m.id}`
            const texto = normalizarTextoPdv(`${m.name || ''} ${idStr} ${m.category || ''} ${m.ingredients || ''}`)
            if (nomeNorm.includes(termo) || idStr === termo) {
                menuNomeMatch.push({ origemTipo: 'menu', item: m })
            } else if (texto.includes(termo)) {
                menuOutrosMatch.push({ origemTipo: 'menu', item: m })
            }
        }
        listaExibicao.push(...menuNomeMatch, ...menuOutrosMatch)
        for (const u of unidadesEmCache) {
            if (unidadeCorrespondeBuscaPdv(u, termo)) {
                listaExibicao.push({ origemTipo: 'unit', item: u })
            }
        }
        for (const a of avulsosAtivos) {
            if (normalizarTextoPdv(a.name).includes(termo)) {
                listaExibicao.push({ origemTipo: 'addon', item: a })
            }
        }
    } else if (categoriaPdvAtual === 'Monte seu Combo (Peças)') {
        if (unidadesEmCache.length === 0) {
            if (carregandoUnidadesPdv) {
                PDV_DROPDOWN_ITENS.appendChild(
                    criarTexto('p', 'Carregando peças unitárias...', 'pdv-empty-text')
                )
                return
            }
            const emptyBox = document.createElement('div')
            emptyBox.className = 'pdv-empty-state'
            emptyBox.appendChild(
                criarTexto('p', 'Não foi possível carregar as peças unitárias.', 'pdv-empty-text')
            )
            const btnRecarregar = document.createElement('button')
            btnRecarregar.type = 'button'
            btnRecarregar.setAttribute('id', 'btnPdvRecarregarPecas')
            btnRecarregar.className = 'btn-secondary-solid'
            btnRecarregar.textContent = 'Recarregar peças'
            btnRecarregar.addEventListener('click', () => {
                btnRecarregar.disabled = true
                carregarUnidadesPdv().then(() => {
                    renderizarCategoriasPdv()
                    renderizarCatalogoPdv()
                })
            })
            emptyBox.appendChild(btnRecarregar)
            PDV_DROPDOWN_ITENS.appendChild(emptyBox)
            return
        }
        for (const u of unidadesEmCache) {
            if (
                subcategoriaPecaPdvAtual !== 'Todas' &&
                String((u && u.category) || '').trim() !== subcategoriaPecaPdvAtual
            ) {
                continue
            }
            listaExibicao.push({ origemTipo: 'unit', item: u })
        }
    } else if (categoriaPdvAtual === 'Molhos e Adicionais') {
        for (const a of avulsosAtivos) {
            listaExibicao.push({ origemTipo: 'addon', item: a })
        }
    } else {
        for (const m of menuItemsEmCache) {
            if (categoriaPdvAtual !== 'Todas' && String(m.category || '').trim() !== categoriaPdvAtual) {
                continue
            }
            listaExibicao.push({ origemTipo: 'menu', item: m })
        }
        if (categoriaPdvAtual === 'Todas') {
            for (const u of unidadesEmCache) {
                listaExibicao.push({ origemTipo: 'unit', item: u })
            }
            for (const a of avulsosAtivos) {
                listaExibicao.push({ origemTipo: 'addon', item: a })
            }
        }
    }

    if (listaExibicao.length === 0) {
        PDV_DROPDOWN_ITENS.appendChild(criarTexto('p', 'Nenhum item encontrado para este filtro.', 'pdv-empty-text'))
        return
    }

    for (const entry of listaExibicao) {
        const { origemTipo, item } = entry
        const protPausada = origemTipo === 'menu' ? obterProteinaPausadaYakisobaPdv(item) : null
        const pecaPausada = origemTipo === 'menu' && Boolean(item.is_paused_by_unit)
        const esgotado = origemTipo === 'menu' && ((item.stock != null && Number(item.stock) <= 0) || pecaPausada || Boolean(protPausada))
        const stepRapido = origemTipo === 'unit' ? obterPassoUnit(item) : 1
        const qtdNaComanda = somarQuantidadeCatalogoComandaPdv(origemTipo, item.id)

        const row = document.createElement('div')
        row.className = 'pdv__dropdown__row'
        if (origemTipo === 'unit') {
            row.classList.add('is-unit-card')
        }

        const btn = document.createElement('button')
        btn.type = 'button'
        btn.className = 'pdv__dropdown__item'

        const info = document.createElement('div')
        info.className = 'pdv__dropdown__info'

        const titleEl = document.createElement('span')
        titleEl.className = 'pdv__dropdown__title'
        preencherTextoComDestaquePdv(titleEl, String(item.name || 'Item'), lerTexto(PDV_BUSCA_ITEM))
        info.appendChild(titleEl)

        const metaEl = document.createElement('span')
        metaEl.className = 'pdv__dropdown__meta'
        let metaTexto = ''
        if (origemTipo === 'unit') {
            metaTexto = `Peça ${item.category || 'Avulsa'} (passo ${stepRapido})`
        } else if (origemTipo === 'addon') {
            metaTexto = 'Adicional avulso'
        } else if (esgotado) {
            if (pecaPausada) {
                const nomesPausadas = Array.isArray(item.paused_unit_names) && item.paused_unit_names.length > 0
                    ? item.paused_unit_names.join(', ')
                    : 'peça pausada'
                metaTexto = `Indisponível (${nomesPausadas})`
            } else if (protPausada) {
                metaTexto = `Indisponível (${protPausada})`
            } else {
                metaTexto = 'Indisponível'
            }
            btn.disabled = true
        } else if (item.category) {
            metaTexto = String(item.category)
        }
        if (metaTexto) {
            metaEl.appendChild(document.createTextNode(metaTexto))
        }
        if (qtdNaComanda > 0) {
            metaEl.appendChild(criarTexto('span', `${qtdNaComanda}x na comanda`, 'pdv__dropdown__qty-pill order-money'))
        }
        if (metaEl.children.length > 0 || metaTexto) {
            info.appendChild(metaEl)
        }

        const priceEl = criarTexto('strong', formatarMoeda(item.price), 'pdv__dropdown__price order-money')
        const thumbUrl = resolverMiniaturaItemPdv(origemTipo, item)

        btn.appendChild(info)
        btn.appendChild(priceEl)
        if (thumbUrl) {
            const img = document.createElement('img')
            img.className = 'pdv-item-thumb'
            img.setAttribute('src', thumbUrl)
            img.src = thumbUrl
            img.setAttribute('alt', '')
            img.setAttribute('loading', 'lazy')
            btn.appendChild(img)
        } else {
            row.classList.add('is-no-thumb')
        }

        btn.addEventListener('click', () => {
            if (btn.disabled || esgotado) return
            abrirModalItemPdv(origemTipo, item)
        })
        row.appendChild(btn)

        if (!esgotado) {
            const btnQuick = criarTexto('button', `+${stepRapido}`, 'btn-dropdown-quick-add order-money')
            btnQuick.type = 'button'
            btnQuick.disabled = pedidoPdvBloqueado
            btnQuick.setAttribute('aria-label', `Adicionar ${stepRapido} ${item.name || 'item'}`)
            btnQuick.addEventListener('click', (evento) => {
                if (evento && typeof evento.stopPropagation === 'function') evento.stopPropagation()
                adicionarItemRapidoComandaPdv(origemTipo, item)
            })
            row.appendChild(btnQuick)
        }

        PDV_DROPDOWN_ITENS.appendChild(row)
    }
}

function abrirPopoverProdutosPdv(opcoes = {}) {
    const modoSolicitado = opcoes && opcoes.modo
    if (modoSolicitado === 'modal' || modoSolicitado === 'busca') {
        modoCatalogoPdv = modoSolicitado
    }
    if (PDV_CATALOGO_MODAL_BUSCA && PDV_BUSCA_ITEM && PDV_CATALOGO_MODAL_BUSCA.value !== PDV_BUSCA_ITEM.value) {
        PDV_CATALOGO_MODAL_BUSCA.value = PDV_BUSCA_ITEM.value
    }
    if (PDV_POPOVER_TITULO) {
        PDV_POPOVER_TITULO.textContent = modoCatalogoPdv === 'modal' ? 'Catálogo de Produtos · F3' : 'Resultados da busca'
    }
    renderizarCategoriasPdv()
    renderizarCatalogoPdv()
    if (PDV_POPOVER_PRODUTOS) {
        PDV_POPOVER_PRODUTOS.classList.toggle('is-catalog-modal', modoCatalogoPdv === 'modal')
        PDV_POPOVER_PRODUTOS.hidden = false
    }
    if (PDV_CATALOGO_BACKDROP) {
        PDV_CATALOGO_BACKDROP.hidden = modoCatalogoPdv !== 'modal'
    }
    if (unidadesEmCache.length === 0 && !carregandoUnidadesPdv) {
        carregarUnidadesPdv().then(() => {
            if (PDV_POPOVER_PRODUTOS && !PDV_POPOVER_PRODUTOS.hidden) {
                renderizarCategoriasPdv()
                renderizarCatalogoPdv()
            }
        })
    }
}

function fecharPopoverProdutosPdv() {
    modoCatalogoPdv = 'busca'
    if (PDV_POPOVER_PRODUTOS) {
        PDV_POPOVER_PRODUTOS.classList.remove('is-catalog-modal')
        PDV_POPOVER_PRODUTOS.hidden = true
    }
    if (PDV_CATALOGO_BACKDROP) {
        PDV_CATALOGO_BACKDROP.hidden = true
    }
}

function obterEnderecoSelecionadoPdv() {
    if (!clientePdvSelecionado || !Array.isArray(clientePdvSelecionado.addresses) || !PDV_SELECT_ENDERECO) {
        return null
    }
    const valor = String(PDV_SELECT_ENDERECO.value || '')
    if (!ehIdPositivo(valor)) return null
    return clientePdvSelecionado.addresses.find((a) => String(a.id) === valor) || null
}

function atualizarEstadoBotaoEditarEnderecoPdv() {
    if (!BTN_PDV_EDITAR_ENDERECO) return
    BTN_PDV_EDITAR_ENDERECO.disabled = !obterEnderecoSelecionadoPdv()
}

function preencherSelectEnderecosPdv(enderecos) {
    if (!PDV_SELECT_ENDERECO) return
    PDV_SELECT_ENDERECO.replaceChildren()

    if (!clientePdvSelecionado) {
        const optSemCliente = document.createElement('option')
        optSemCliente.value = ''
        optSemCliente.textContent = 'Selecione um cliente para ver os endereços'
        PDV_SELECT_ENDERECO.appendChild(optSemCliente)
        PDV_SELECT_ENDERECO.value = ''
        PDV_SELECT_ENDERECO.disabled = true
        if (BTN_PDV_ABRIR_NOVO_ENDERECO) BTN_PDV_ABRIR_NOVO_ENDERECO.disabled = true
        atualizarEstadoBotaoEditarEnderecoPdv()
        return
    }

    PDV_SELECT_ENDERECO.disabled = false
    if (BTN_PDV_ABRIR_NOVO_ENDERECO) BTN_PDV_ABRIR_NOVO_ENDERECO.disabled = false
    const lista = Array.isArray(enderecos) ? enderecos : []
    if (lista.length === 0) {
        const optVazio = document.createElement('option')
        optVazio.value = ''
        optVazio.textContent = 'Nenhum endereço cadastrado'
        PDV_SELECT_ENDERECO.appendChild(optVazio)
        PDV_SELECT_ENDERECO.value = ''
    }

    for (const end of lista) {
        const opt = document.createElement('option')
        opt.value = String(end.id)
        const nomeLabel = end.name ? `${end.name}: ` : ''
        opt.textContent = `${nomeLabel}${end.rua || ''}, ${end.numero_casa || 'S/N'} — ${end.bairro || ''}`
        PDV_SELECT_ENDERECO.appendChild(opt)
    }

    const optNovo = document.createElement('option')
    optNovo.value = '__new__'
    optNovo.textContent = '+ Adicionar novo endereço...'
    PDV_SELECT_ENDERECO.appendChild(optNovo)
    atualizarEstadoBotaoEditarEnderecoPdv()
}

async function buscarCepPdv(cepBruto, campos, chaveAlvo, elementoMensagemErro) {
    const cepLimpo = limparDigitos(cepBruto)
    if (cepLimpo.length !== 8) return null

    let reqAtual = 0
    if (chaveAlvo === 'pdvCliente') {
        reqAtual = ++sequenciaCepPdvCliente
    } else if (chaveAlvo === 'pdvNovoEndereco') {
        reqAtual = ++sequenciaCepNovoEnderecoPdv
    } else {
        reqAtual = ++sequenciaCepPdv
    }

    const res = await requisicaoApi(`/cep/${cepLimpo}`, { method: 'GET' })
    let seqAtual = sequenciaCepPdv
    if (chaveAlvo === 'pdvCliente') {
        seqAtual = sequenciaCepPdvCliente
    } else if (chaveAlvo === 'pdvNovoEndereco') {
        seqAtual = sequenciaCepNovoEnderecoPdv
    }
    if (reqAtual !== seqAtual) return null
    if (campos && campos.cep && limparDigitos(campos.cep.value) !== cepLimpo) return null

    const destino = elementoMensagemErro || MENSAGEM_PDV
    if (!res.ok || !res.dados) {
        mostrarMensagemElemento(destino, res.erro || 'CEP não encontrado. Preencha o endereço manualmente.', 'erro')
        return null
    }

    if (campos && campos.estado) campos.estado.value = String(res.dados.estado || 'ES').toUpperCase()
    if (campos && campos.rua) campos.rua.value = String(res.dados.rua || '')
    if (campos && campos.bairro) campos.bairro.value = String(res.dados.bairro || '')
    if (campos && campos.cidade) campos.cidade.value = String(res.dados.cidade || '')
    mostrarMensagemElemento(destino, '', null)
    return res.dados
}

async function consultarTaxaPorCepPdv(cepBruto) {
    const cepLimpo = limparDigitos(cepBruto)
    if (cepLimpo.length !== 8) {
        atualizarPreviewTotalPdv()
        return
    }
    const reqAtual = ++sequenciaCepPdv
    const res = await requisicaoApi(`/cep/${cepLimpo}`, { method: 'GET' })
    if (reqAtual !== sequenciaCepPdv) return
    if (!res.ok || !res.dados) {
        atualizarPreviewTotalPdv()
        return
    }
    const dadosCep = res.dados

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
    sincronizarRascunhoComandaAtualPdv()
}

function aplicarEnderecoPdv(end) {
    if (!end) {
        enderecoAtualPdv = null
        ultimoEnderecoSelecionadoIdPdv = ''
        taxaEntregaPdvCalculada = 0
        taxaEntregaACombinarPdv = false
        if (PDV_TAXA_INFO) PDV_TAXA_INFO.textContent = ''
        atualizarEstadoBotaoEditarEnderecoPdv()
        atualizarPreviewTotalPdv()
        return
    }
    enderecoAtualPdv = end
    ultimoEnderecoSelecionadoIdPdv = String(end.id || '')
    atualizarEstadoBotaoEditarEnderecoPdv()
    if (limparDigitos(end.CEP || '').length === 8) {
        consultarTaxaPorCepPdv(end.CEP)
    } else {
        atualizarPreviewTotalPdv()
    }
}

async function carregarEnderecosClientePdv(customerId, opcoes = {}) {
    if (!ehIdPositivo(customerId)) return
    const seqAtual = ++sequenciaEnderecosClientePdv
    const res = await requisicaoApi(`/users/${Number(customerId)}`, {
        method: 'GET',
        comAuth: true,
    })
    if (seqAtual !== sequenciaEnderecosClientePdv) return
    if (!res.ok || !res.dados) return
    if (!clientePdvSelecionado || Number(clientePdvSelecionado.id) !== Number(customerId)) return

    const enderecos = Array.isArray(res.dados.addresses) ? res.dados.addresses : []
    clientePdvSelecionado.addresses = enderecos
    if (res.dados.phone && !clientePdvSelecionado.phone) {
        clientePdvSelecionado.phone = res.dados.phone
        atualizarResumoClientePdv()
    }

    preencherSelectEnderecosPdv(enderecos)
    const alvoId = opcoes.addressIdSelecionar ? String(opcoes.addressIdSelecionar) : ''
    if (alvoId && enderecos.some((e) => String(e.id) === alvoId)) {
        if (PDV_SELECT_ENDERECO) PDV_SELECT_ENDERECO.value = alvoId
        const endAlvo = enderecos.find((e) => String(e.id) === alvoId)
        enderecoAtualPdv = endAlvo || null
        ultimoEnderecoSelecionadoIdPdv = alvoId
        if (!opcoes.preservarEntrega && endAlvo) {
            aplicarEnderecoPdv(endAlvo)
        } else {
            atualizarResumoEntregaSidebarPdv()
        }
    } else if (!opcoes.preservarEntrega && enderecos.length > 0) {
        if (PDV_SELECT_ENDERECO) PDV_SELECT_ENDERECO.value = String(enderecos[0].id)
        aplicarEnderecoPdv(enderecos[0])
    } else if (alvoId && PDV_SELECT_ENDERECO) {
        const optSalvo = document.createElement('option')
        optSalvo.value = alvoId
        optSalvo.textContent = `Endereço #${alvoId}`
        PDV_SELECT_ENDERECO.appendChild(optSalvo)
        PDV_SELECT_ENDERECO.value = alvoId
        ultimoEnderecoSelecionadoIdPdv = alvoId
    }
    atualizarEstadoBotaoEditarEnderecoPdv()
}

function atualizarResumoClientePdv() {
    const resumo = clientePdvSelecionado
        ? `Cliente: ${clientePdvSelecionado.name || 'Cliente'} (${
              clientePdvSelecionado.phone ? mascaraTelefone(clientePdvSelecionado.phone) : 'Sem telefone'
          })`
        : ''

    if (PDV_RESUMO_CLIENTE_TEXTO) {
        PDV_RESUMO_CLIENTE_TEXTO.textContent = resumo
    } else if (PDV_RESUMO_CLIENTE_PILL) {
        PDV_RESUMO_CLIENTE_PILL.textContent = resumo
    }
    if (PDV_RESUMO_CLIENTE_PILL) {
        PDV_RESUMO_CLIENTE_PILL.hidden = !resumo
    }
    if (PDV_BUSCA_CLIENTE_BOX) {
        PDV_BUSCA_CLIENTE_BOX.hidden = Boolean(resumo)
    }
}

function trocarClientePdv(focarBusca = true) {
    clientePdvSelecionado = null
    enderecoAtualPdv = null
    ultimoEnderecoSelecionadoIdPdv = ''
    taxaEntregaPdvCalculada = 0
    taxaEntregaACombinarPdv = false
    if (PDV_TAXA_INFO) PDV_TAXA_INFO.textContent = ''
    if (PDV_BUSCA_CLIENTE) PDV_BUSCA_CLIENTE.value = ''
    if (PDV_RESULTADOS_CLIENTE) {
        PDV_RESULTADOS_CLIENTE.replaceChildren()
        PDV_RESULTADOS_CLIENTE.hidden = true
    }
    if (BTN_PDV_CADASTRAR_TERMO) {
        BTN_PDV_CADASTRAR_TERMO.hidden = true
    }
    preencherSelectEnderecosPdv([])
    limparMemoriaClientePdv()
    atualizarResumoClientePdv()
    atualizarPreviewTotalPdv()
    sincronizarRascunhoComandaAtualPdv()
    if (focarBusca && PDV_BUSCA_CLIENTE && typeof PDV_BUSCA_CLIENTE.focus === 'function') {
        PDV_BUSCA_CLIENTE.focus()
    }
}

function ehTermoTelefonePdv(termo) {
    const texto = String(termo || '').trim()
    if (!texto) return false
    const semLetras = !/[A-Za-zÀ-ÿ]/.test(texto)
    const digitos = limparDigitos(texto)
    return semLetras && digitos.length >= 1
}

function selecionarClientePdv(cli, opcoes = {}) {
    clientePdvSelecionado = cli
    if (PDV_BUSCA_CLIENTE) PDV_BUSCA_CLIENTE.value = ''
    if (PDV_RESULTADOS_CLIENTE) {
        PDV_RESULTADOS_CLIENTE.replaceChildren()
        PDV_RESULTADOS_CLIENTE.hidden = true
    }
    if (BTN_PDV_CADASTRAR_TERMO) {
        BTN_PDV_CADASTRAR_TERMO.hidden = true
    }
    atualizarResumoClientePdv()

    const temListaEnderecos = Array.isArray(cli && cli.addresses)
    const enderecos = temListaEnderecos ? cli.addresses : []
    preencherSelectEnderecosPdv(enderecos)
    if (!opcoes.preservarEntrega) {
        if (enderecos.length > 0) {
            if (PDV_SELECT_ENDERECO) PDV_SELECT_ENDERECO.value = String(enderecos[0].id)
            aplicarEnderecoPdv(enderecos[0])
        } else {
            aplicarEnderecoPdv(null)
        }
    } else if (opcoes.addressIdSelecionar && enderecos.length > 0) {
        const alvoStr = String(opcoes.addressIdSelecionar)
        const endAlvo = enderecos.find((e) => String(e.id) === alvoStr)
        if (endAlvo && PDV_SELECT_ENDERECO) {
            PDV_SELECT_ENDERECO.value = alvoStr
            enderecoAtualPdv = endAlvo
            ultimoEnderecoSelecionadoIdPdv = alvoStr
        }
    }

    if (!temListaEnderecos && cli && ehIdPositivo(cli.id)) {
        carregarEnderecosClientePdv(cli.id, opcoes)
    }
    atualizarEstadoBotaoEditarEnderecoPdv()
    sincronizarRascunhoComandaAtualPdv()
    if (cli && ehIdPositivo(cli.id)) {
        carregarMemoriaClientePdv(cli.id)
    } else {
        limparMemoriaClientePdv()
    }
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
            BTN_PDV_CADASTRAR_TERMO.textContent = `+ Criar novo cliente "${termo}"`
            BTN_PDV_CADASTRAR_TERMO.hidden = false
        }
        return
    }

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
    if (BTN_PDV_CADASTRAR_TERMO) {
        BTN_PDV_CADASTRAR_TERMO.textContent = `+ Criar novo cliente "${termo}"`
        BTN_PDV_CADASTRAR_TERMO.hidden = false
    }
}

function abrirModalNovoEnderecoPdv() {
    if (!clientePdvSelecionado) return
    if (MODAL_PDV_NOVO_ENDERECO && MODAL_PDV_NOVO_ENDERECO.open) return
    enderecoEmEdicaoIdPdv = null
    if (TITULO_MODAL_PDV_NOVO_ENDERECO) TITULO_MODAL_PDV_NOVO_ENDERECO.textContent = 'Adicionar Novo Endereço'
    if (BTN_SALVAR_PDV_NOVO_ENDERECO) BTN_SALVAR_PDV_NOVO_ENDERECO.textContent = 'Salvar Endereço'
    if (PDV_END_APELIDO) PDV_END_APELIDO.value = 'Casa'
    if (PDV_END_CEP) PDV_END_CEP.value = ''
    if (PDV_END_ESTADO) PDV_END_ESTADO.value = 'ES'
    if (PDV_END_NUMERO) PDV_END_NUMERO.value = ''
    if (PDV_END_RUA) PDV_END_RUA.value = ''
    if (PDV_END_BAIRRO) PDV_END_BAIRRO.value = ''
    if (PDV_END_CIDADE) PDV_END_CIDADE.value = ''
    if (PDV_END_REFERENCIA) PDV_END_REFERENCIA.value = ''
    abrirModalPdv(MODAL_PDV_NOVO_ENDERECO, MENSAGEM_MODAL_PDV_NOVO_ENDERECO)
}

function abrirModalEditarEnderecoPdv() {
    const end = obterEnderecoSelecionadoPdv()
    if (!clientePdvSelecionado || !end) return
    if (MODAL_PDV_NOVO_ENDERECO && MODAL_PDV_NOVO_ENDERECO.open) return
    enderecoEmEdicaoIdPdv = Number(end.id)
    if (TITULO_MODAL_PDV_NOVO_ENDERECO) TITULO_MODAL_PDV_NOVO_ENDERECO.textContent = `Editar Endereço #${end.id}`
    if (BTN_SALVAR_PDV_NOVO_ENDERECO) BTN_SALVAR_PDV_NOVO_ENDERECO.textContent = 'Salvar Alterações'
    if (PDV_END_APELIDO) PDV_END_APELIDO.value = end.name || 'Principal'
    if (PDV_END_CEP) PDV_END_CEP.value = end.CEP ? mascaraCep(end.CEP) : ''
    if (PDV_END_ESTADO) PDV_END_ESTADO.value = end.estado ? String(end.estado).toUpperCase() : 'ES'
    if (PDV_END_NUMERO) PDV_END_NUMERO.value = end.numero_casa || ''
    if (PDV_END_RUA) PDV_END_RUA.value = end.rua || ''
    if (PDV_END_BAIRRO) PDV_END_BAIRRO.value = end.bairro || ''
    if (PDV_END_CIDADE) PDV_END_CIDADE.value = end.cidade || ''
    if (PDV_END_REFERENCIA) PDV_END_REFERENCIA.value = end.referencia || ''
    abrirModalPdv(MODAL_PDV_NOVO_ENDERECO, MENSAGEM_MODAL_PDV_NOVO_ENDERECO)
}

function fecharModalNovoEnderecoComRestauracaoPdv() {
    enderecoEmEdicaoIdPdv = null
    fecharModalPdv(MODAL_PDV_NOVO_ENDERECO)
    if (PDV_SELECT_ENDERECO && PDV_SELECT_ENDERECO.value === '__new__') {
        PDV_SELECT_ENDERECO.value = ultimoEnderecoSelecionadoIdPdv || ''
    }
    atualizarEstadoBotaoEditarEnderecoPdv()
}

function resetarConfirmacaoExcluirPdv() {
    if (PDV_CONFIRMACAO_EXCLUIR_PEDIDO) {
        PDV_CONFIRMACAO_EXCLUIR_PEDIDO.hidden = true
    }
    mostrarMensagemElemento(MENSAGEM_MODAL_PDV_OPCOES, '', null)
}

function fecharModalOpcoesComLimpezaPdv() {
    resetarConfirmacaoExcluirPdv()
    fecharModalPdv(MODAL_PDV_OPCOES)
}

async function excluirPedidoAtualPdv() {
    if (excluindoPedidoPdv) return
    const estaEditandoServidor = Number.isInteger(pedidoEmEdicaoId) && pedidoEmEdicaoId >= 1

    if (!estaEditandoServidor) {
        if (rascunhoAtivoIdPdv) {
            removerRascunhoPdvPorId(rascunhoAtivoIdPdv)
        }
        fecharModalOpcoesComLimpezaPdv()
        const destino = vistaRetornoComandaPdv === 'mesas' ? 'mesas' : 'pedidos'
        resetarComandaPdv()
        alternarVistaPdv(destino)
        if (destino === 'mesas') {
            await carregarMapaMesasPdv()
            mostrarMensagemElemento(MENSAGEM_PDV_MESAS, 'Pedido não finalizado excluído.', 'sucesso')
        } else {
            await carregarPedidosDoDia()
            mostrarMensagemElemento(MENSAGEM_PDV_PEDIDOS, 'Pedido não finalizado excluído.', 'sucesso')
        }
        return
    }

    excluindoPedidoPdv = true
    if (BTN_PDV_CONFIRMAR_EXCLUIR_PEDIDO) BTN_PDV_CONFIRMAR_EXCLUIR_PEDIDO.disabled = true
    try {
        const idAlvo = Number(pedidoEmEdicaoId)
        const res = await requisicaoApi(`/pedidos/${idAlvo}`, {
            method: 'DELETE',
            comAuth: true,
        })
        if (!res.ok) {
            mostrarMensagemElemento(
                MENSAGEM_MODAL_PDV_OPCOES,
                res.erro || 'Não foi possível excluir o pedido.',
                'erro'
            )
            return
        }
        fecharModalOpcoesComLimpezaPdv()
        pedidoEmEdicaoId = null
        const destino = vistaRetornoComandaPdv === 'mesas' ? 'mesas' : 'pedidos'
        resetarComandaPdv()
        alternarVistaPdv(destino)
        await Promise.allSettled([carregarEstadoCaixaPdv(), carregarPedidosDoDia(), carregarMapaMesasPdv()])
        const msgSucesso = `Pedido #${idAlvo} excluído com sucesso.`
        if (destino === 'mesas') {
            mostrarMensagemElemento(MENSAGEM_PDV_MESAS, msgSucesso, 'sucesso')
        } else {
            mostrarMensagemElemento(MENSAGEM_PDV_PEDIDOS, msgSucesso, 'sucesso')
        }
    } finally {
        excluindoPedidoPdv = false
        if (BTN_PDV_CONFIRMAR_EXCLUIR_PEDIDO) BTN_PDV_CONFIRMAR_EXCLUIR_PEDIDO.disabled = false
    }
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
    if (PDV_CAD_APELIDO) PDV_CAD_APELIDO.value = 'Principal'
    abrirModalPdv(MODAL_PDV_NOVO_CLIENTE, MENSAGEM_MODAL_PDV_NOVO_CLIENTE)
}

function atualizarVisibilidadeModalidadePdv() {
    const modalidade = PDV_MODALIDADE ? PDV_MODALIDADE.value : 'delivery'
    if (PDV_MODALIDADE_SEGMENTED) {
        for (const btn of PDV_MODALIDADE_SEGMENTED.querySelectorAll('[data-modalidade]')) {
            const ativo = btn.getAttribute('data-modalidade') === modalidade
            btn.classList.toggle('is-active', ativo)
            btn.setAttribute('aria-pressed', ativo ? 'true' : 'false')
        }
    }
    if (PDV_GRUPO_ENTREGA_SIDEBAR) {
        PDV_GRUPO_ENTREGA_SIDEBAR.hidden = modalidade !== 'delivery'
    }
    if (PDV_GRUPO_TAXA_MANUAL) {
        PDV_GRUPO_TAXA_MANUAL.hidden = modalidade !== 'delivery'
    }
    if (PDV_GRUPO_MESA) {
        PDV_GRUPO_MESA.hidden = modalidade !== 'dine_in'
    }
    if (BTN_PDV_SALVAR_MESA_ABERTO) {
        BTN_PDV_SALVAR_MESA_ABERTO.hidden = modalidade !== 'dine_in'
    }
    if (PDV_BLOCO_ENCOMENDA_SIDEBAR) {
        PDV_BLOCO_ENCOMENDA_SIDEBAR.hidden = modalidade === 'dine_in'
    }
    if (modalidade === 'dine_in') {
        definirModoEncomendaComandaPdv(false, { silencioso: true })
    } else if (BTN_PDV_SALVAR_ENCOMENDA) {
        BTN_PDV_SALVAR_ENCOMENDA.hidden = !(PDV_ENCOMENDA && PDV_ENCOMENDA.checked)
    }
    if (PDV_BUSCA_CLIENTE) {
        PDV_BUSCA_CLIENTE.placeholder =
            modalidade === 'dine_in'
                ? 'Opcional na mesa, buscar por nome ou telefone...'
                : 'Buscar por nome ou telefone...'
    }
    atualizarPreviewTotalPdv()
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

function obterItensParaDividirPagamentoPdv() {
    if (mesaAgrupadaPagamentoPdv) {
        const itensMesa = Array.isArray(mesaAgrupadaPagamentoPdv.itensResumo) ? mesaAgrupadaPagamentoPdv.itensResumo : []
        return itensMesa.map((item, idx) => {
            const qtd = Math.max(1, Number(item.quantity || 1))
            const sub = Number(item.subtotal || 0)
            return {
                chave: `m_${idx}`,
                name: String(item.name || 'Item'),
                quantity: qtd,
                subtotal: sub,
                unitPrice: sub / qtd,
                notes: String(item.notes || ''),
                addonsText: '',
            }
        })
    }
    return comandaPdvItens.map((item, idx) => {
        const qtd = Math.max(1, Number(item.quantity || 1))
        const sub = calcularTotalLinhaPdv(item)
        const addonsText =
            Array.isArray(item.addons) && item.addons.length > 0
                ? item.addons.map((a) => `+ ${a.quantity}x ${a.name}`).join(', ')
                : ''
        const customTexto =
            Array.isArray(item.customizationsResumo) && item.customizationsResumo.length > 0
                ? item.customizationsResumo.join(' · ')
                : ''
        const obsBase = item.notes ? `Obs: ${item.notes}` : ''
        const notasCompletas = [customTexto, obsBase].filter(Boolean).join(' · ')
        return {
            chave: `c_${idx}`,
            name: String(item.name || 'Item'),
            quantity: qtd,
            subtotal: sub,
            unitPrice: sub / qtd,
            notes: notasCompletas,
            addonsText,
        }
    })
}

function calcularSelecaoDividirItensPdv() {
    const itens = obterItensParaDividirPagamentoPdv()
    let somaBrutaSelecionada = 0
    let subtotalTodosItens = 0
    for (const item of itens) {
        subtotalTodosItens += item.subtotal
        const selQtd = Number(selecaoDividirItensPdv.get(item.chave) || 0)
        if (selQtd > 0) {
            somaBrutaSelecionada += item.unitPrice * selQtd
        }
    }
    const { valorDesconto, falta } = calcularTotaisPagamentoPdv()
    let fatorDesconto = 1
    if (subtotalTodosItens > 0 && valorDesconto > 0) {
        fatorDesconto = Math.max(0, (subtotalTodosItens - valorDesconto) / subtotalTodosItens)
    }
    let valorLiquido = Math.round(somaBrutaSelecionada * fatorDesconto * 100) / 100
    if (falta > 0 && valorLiquido > falta && Math.abs(valorLiquido - falta) <= 0.05) {
        valorLiquido = falta
    }
    return { valorLiquido, temSelecao: somaBrutaSelecionada > 0 }
}

function atualizarBarraDividirItensPdv() {
    if (!PDV_DIVIDIR_ITENS_BARRA) return
    PDV_DIVIDIR_ITENS_BARRA.hidden = !modoDividirItensPdv
    if (!modoDividirItensPdv) return
    const { valorLiquido, temSelecao } = calcularSelecaoDividirItensPdv()
    if (PDV_DIVIDIR_ITENS_RESUMO) {
        PDV_DIVIDIR_ITENS_RESUMO.textContent = `Selecionado: ${formatarMoeda(valorLiquido)}`
    }
    if (BTN_PDV_DIVIDIR_LANCAR) {
        BTN_PDV_DIVIDIR_LANCAR.disabled = !temSelecao || valorLiquido <= 0
    }
}

function resetarDivisaoItensPagamentoPdv() {
    modoDividirItensPdv = false
    selecaoDividirItensPdv.clear()
    alocadosDividirItensPdv.clear()
    valorSugeridoSubmodalPdv = null
    alocacaoPendenteSubmodalPdv = null
    if (PDV_DIVIDIR_ITENS_BARRA) PDV_DIVIDIR_ITENS_BARRA.hidden = true
}

function renderizarResumoItensPagamentoPdv() {
    if (!PDV_PAGAMENTO_RESUMO_ITENS) return
    PDV_PAGAMENTO_RESUMO_ITENS.replaceChildren()
    const mostrarObs = PDV_PAGAMENTO_MOSTRAR_OBS ? Boolean(PDV_PAGAMENTO_MOSTRAR_OBS.checked) : true
    const itens = obterItensParaDividirPagamentoPdv()

    for (const item of itens) {
        const row = document.createElement('div')
        row.className = 'payment-summary__row'

        const alocado = Number(alocadosDividirItensPdv.get(item.chave) || 0)
        const disponivel = Math.max(0, item.quantity - alocado)
        const selecionado = Math.min(disponivel, Number(selecaoDividirItensPdv.get(item.chave) || 0))
        if (selecionado !== Number(selecaoDividirItensPdv.get(item.chave) || 0)) {
            if (selecionado > 0) selecaoDividirItensPdv.set(item.chave, selecionado)
            else selecaoDividirItensPdv.delete(item.chave)
        }

        if (modoDividirItensPdv) {
            const wrap = document.createElement('div')
            wrap.className = 'split-item-row'

            const esq = document.createElement('div')
            esq.className = 'split-item-left'

            const chk = document.createElement('input')
            chk.type = 'checkbox'
            chk.className = 'split-item-check'
            chk.checked = selecionado > 0
            chk.disabled = disponivel <= 0
            chk.setAttribute('aria-label', `Selecionar ${item.name} para dividir`)
            chk.addEventListener('change', () => {
                if (chk.checked && disponivel > 0) {
                    selecaoDividirItensPdv.set(item.chave, disponivel)
                } else {
                    selecaoDividirItensPdv.delete(item.chave)
                }
                renderizarResumoItensPagamentoPdv()
            })

            const info = document.createElement('div')
            info.appendChild(document.createTextNode(`${item.quantity}x ${item.name}`))
            if (alocado > 0) {
                info.appendChild(document.createTextNode(' '))
                info.appendChild(
                    criarTexto('span', `Alocado: ${alocado}/${item.quantity}`, 'split-item-badge-allocated')
                )
            }
            if (mostrarObs && item.notes) {
                info.appendChild(criarTexto('small', item.notes, 'payment-summary__obs'))
            }
            if (mostrarObs && item.addonsText) {
                info.appendChild(criarTexto('small', item.addonsText, 'payment-summary__obs'))
            }
            esq.append(chk, info)

            const dir = document.createElement('div')
            dir.className = 'split-item-stepper'
            if (selecionado > 0 && disponivel > 1) {
                const btnMenos = criarTexto('button', '-', 'btn-mini btn-split-qty-menos')
                btnMenos.type = 'button'
                btnMenos.disabled = selecionado <= 1
                btnMenos.addEventListener('click', () => {
                    if (selecionado > 1) {
                        selecaoDividirItensPdv.set(item.chave, selecionado - 1)
                        renderizarResumoItensPagamentoPdv()
                    }
                })
                const lblQtd = criarTexto('span', `${selecionado}/${disponivel}`, 'order-money')
                const btnMais = criarTexto('button', '+', 'btn-mini btn-split-qty-mais')
                btnMais.type = 'button'
                btnMais.disabled = selecionado >= disponivel
                btnMais.addEventListener('click', () => {
                    if (selecionado < disponivel) {
                        selecaoDividirItensPdv.set(item.chave, selecionado + 1)
                        renderizarResumoItensPagamentoPdv()
                    }
                })
                dir.append(btnMenos, lblQtd, btnMais)
            }
            const valorMostrado = selecionado > 0 ? item.unitPrice * selecionado : item.subtotal
            dir.appendChild(criarTexto('span', formatarMoeda(valorMostrado), 'order-money'))

            wrap.append(esq, dir)
            row.appendChild(wrap)
        } else {
            const esq = document.createElement('div')
            esq.appendChild(document.createTextNode(`${item.quantity}x ${item.name}`))
            if (alocado > 0) {
                esq.appendChild(document.createTextNode(' '))
                esq.appendChild(
                    criarTexto('span', `Alocado: ${alocado}/${item.quantity}`, 'split-item-badge-allocated')
                )
            }
            if (mostrarObs && item.notes) {
                esq.appendChild(criarTexto('small', item.notes, 'payment-summary__obs'))
            }
            if (mostrarObs && item.addonsText) {
                esq.appendChild(criarTexto('small', item.addonsText, 'payment-summary__obs'))
            }
            row.appendChild(esq)
            row.appendChild(criarTexto('span', formatarMoeda(item.subtotal), 'order-money'))
        }

        PDV_PAGAMENTO_RESUMO_ITENS.appendChild(row)
    }

    if (!mesaAgrupadaPagamentoPdv) {
        const taxa = calcularTaxaEntregaComandaPdv()
        if (taxa > 0) {
            const rowTaxa = document.createElement('div')
            rowTaxa.className = 'payment-summary__row'
            rowTaxa.appendChild(criarTexto('span', 'Taxa de entrega'))
            rowTaxa.appendChild(criarTexto('span', formatarMoeda(taxa), 'order-money'))
            PDV_PAGAMENTO_RESUMO_ITENS.appendChild(rowTaxa)
        }
    }

    atualizarBarraDividirItensPdv()
}

function sincronizarCamposDescontoPdv() {
    if (PDV_DESCONTO_TIPO) {
        PDV_DESCONTO_TIPO.value = descontoPagamentoPdv.tipo
    }
    if (PDV_DESCONTO_VALOR) {
        PDV_DESCONTO_VALOR.value = descontoPagamentoPdv.valor > 0 ? formatarNumeroBr(descontoPagamentoPdv.valor) : ''
    }
}

function limparDescontoPagamentoPdv() {
    descontoPagamentoPdv = { tipo: 'amount', valor: 0 }
    sincronizarCamposDescontoPdv()
    renderizarPagamentosPdv()
    if (!mesaAgrupadaPagamentoPdv) sincronizarRascunhoComandaAtualPdv()
}

function aplicarDescontoPagamentoPdv() {
    const tipo = PDV_DESCONTO_TIPO && PDV_DESCONTO_TIPO.value === 'percent' ? 'percent' : 'amount'
    const bruto = PDV_DESCONTO_VALOR ? String(PDV_DESCONTO_VALOR.value || '').trim() : ''
    if (!bruto) {
        limparDescontoPagamentoPdv()
        return
    }
    const numero = parseValorMonetarioPdv(bruto.replace(/%/g, ''))
    if (!Number.isFinite(numero) || numero < 0) {
        mostrarMensagemElemento(MENSAGEM_MODAL_PDV_PAGAMENTO, 'Informe um valor de desconto válido.', 'erro')
        return
    }
    mostrarMensagemElemento(MENSAGEM_MODAL_PDV_PAGAMENTO, '', null)
    descontoPagamentoPdv = {
        tipo,
        valor: Math.round(numero * 100) / 100,
    }
    renderizarPagamentosPdv()
    if (!mesaAgrupadaPagamentoPdv) sincronizarRascunhoComandaAtualPdv()
}

function calcularTotaisPagamentoPdv() {
    let subtotalItens = 0
    let totalBruto = 0
    if (mesaAgrupadaPagamentoPdv) {
        subtotalItens = Number(Number(mesaAgrupadaPagamentoPdv.totalAmount || 0).toFixed(2))
        totalBruto = subtotalItens
    } else {
        subtotalItens = calcularSubtotalComandaPdv()
        totalBruto = calcularTotalComandaPdv()
    }

    let valorDesconto = 0
    if (descontoPagamentoPdv.valor > 0) {
        if (descontoPagamentoPdv.tipo === 'percent') {
            valorDesconto = Math.round(((subtotalItens * descontoPagamentoPdv.valor) / 100) * 100) / 100
        } else {
            valorDesconto = Math.round(descontoPagamentoPdv.valor * 100) / 100
        }
    }

    const totalPagar =
        totalBruto > 0
            ? Math.max(0.01, Math.round((totalBruto - valorDesconto) * 100) / 100)
            : 0
    const totalPagoRaw = pagamentosPdv.reduce((acc, p) => acc + Number(p.valor || 0), 0)
    const totalPago = Math.round(totalPagoRaw * 100) / 100
    const falta = Math.max(0, Math.round((totalPagar - totalPago) * 100) / 100)
    const troco = Math.max(0, Math.round((totalPago - totalPagar) * 100) / 100)
    return { totalBruto, valorDesconto, totalPagar, totalPago, falta, troco }
}

function renderizarPagamentosPdv() {
    const { valorDesconto, totalPagar, totalPago, falta, troco } = calcularTotaisPagamentoPdv()

    if (PDV_LINHA_DESCONTO_RESUMO) {
        if (valorDesconto > 0) {
            const sufixoPct = descontoPagamentoPdv.tipo === 'percent' ? ` (${formatarNumeroBr(descontoPagamentoPdv.valor)}%)` : ''
            PDV_LINHA_DESCONTO_RESUMO.textContent = `Desconto${sufixoPct}: -${formatarMoeda(valorDesconto)}`
            PDV_LINHA_DESCONTO_RESUMO.hidden = false
        } else {
            PDV_LINHA_DESCONTO_RESUMO.textContent = ''
            PDV_LINHA_DESCONTO_RESUMO.hidden = true
        }
    }
    if (BTN_PDV_LIMPAR_DESCONTO) {
        BTN_PDV_LIMPAR_DESCONTO.hidden = !(descontoPagamentoPdv.valor > 0)
    }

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
    atualizarBarraDividirItensPdv()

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
        main.appendChild(criarTexto('span', detalhes.join(' | '), 'payment-entry__details'))
        row.appendChild(main)

        row.appendChild(criarTexto('span', `Pago: R$ ${formatarNumeroBr(pag.valor)}`, 'order-money'))

        const btnExcluir = document.createElement('button')
        btnExcluir.type = 'button'
        btnExcluir.className = 'payment-entry__remover'
        btnExcluir.textContent = '🗑'
        btnExcluir.setAttribute('aria-label', `Remover pagamento ${pag.rotuloExibicao}`)
        btnExcluir.addEventListener('click', () => {
            const removido = pagamentosPdv.splice(idx, 1)[0]
            if (removido && Array.isArray(removido.alocacoesSplit)) {
                for (const [chave, qtd] of removido.alocacoesSplit) {
                    const atual = Number(alocadosDividirItensPdv.get(chave) || 0)
                    const resto = Math.max(0, atual - Number(qtd || 0))
                    if (resto > 0) alocadosDividirItensPdv.set(chave, resto)
                    else alocadosDividirItensPdv.delete(chave)
                }
                renderizarResumoItensPagamentoPdv()
            }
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

function fecharSubmodalPagamentoPdv() {
    metodoSubmodalAtual = null
    valorSugeridoSubmodalPdv = null
    alocacaoPendenteSubmodalPdv = null
    if (PDV_SUBMODAL_PAGAMENTO) {
        PDV_SUBMODAL_PAGAMENTO.classList.remove('is-open')
        PDV_SUBMODAL_PAGAMENTO.hidden = true
    }
    mostrarMensagemElemento(MENSAGEM_SUBMODAL_PAGAMENTO, '', null)
}

function abrirSubmodalPagamentoPdv(metodoChave, opcoes = {}) {
    const meta = METODOS_PAGAMENTO_PDV[metodoChave]
    if (!meta || !PDV_SUBMODAL_PAGAMENTO) return

    metodoSubmodalAtual = metodoChave
    bandeiraSubmodalAtual = ''
    mostrarMensagemElemento(MENSAGEM_SUBMODAL_PAGAMENTO, '', null)

    const valorInicial =
        opcoes && Number.isFinite(Number(opcoes.valorSugerido)) && Number(opcoes.valorSugerido) > 0
            ? Number(opcoes.valorSugerido)
            : null
    valorSugeridoSubmodalPdv = valorInicial
    alocacaoPendenteSubmodalPdv = opcoes && opcoes.alocacoes instanceof Map ? new Map(opcoes.alocacoes) : null

    if (PDV_SUBMODAL_TITULO) {
        PDV_SUBMODAL_TITULO.textContent = `Lançar ${meta.rotulo}`
    }
    if (PDV_SUBMODAL_VALOR) {
        PDV_SUBMODAL_VALOR.value = valorInicial !== null ? formatarNumeroBr(valorInicial) : '0,00'
    }
    if (PDV_SUBMODAL_OBS) {
        PDV_SUBMODAL_OBS.value = opcoes && typeof opcoes.obsInicial === 'string' ? opcoes.obsInicial : ''
    }
    if (PDV_SUBMODAL_POS) PDV_SUBMODAL_POS.value = ''
    if (PDV_SUBMODAL_AUT) PDV_SUBMODAL_AUT.value = ''
    if (PDV_SUBMODAL_NSU) PDV_SUBMODAL_NSU.value = ''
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

    const alocacoesConfirmadas =
        alocacaoPendenteSubmodalPdv instanceof Map ? Array.from(alocacaoPendenteSubmodalPdv.entries()) : null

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
        alocacoesSplit: alocacoesConfirmadas,
    })

    if (alocacoesConfirmadas) {
        for (const [chave, qtd] of alocacoesConfirmadas) {
            const atual = Number(alocadosDividirItensPdv.get(chave) || 0)
            alocadosDividirItensPdv.set(chave, atual + Number(qtd || 0))
        }
        selecaoDividirItensPdv.clear()
    }

    fecharSubmodalPagamentoPdv()
    renderizarResumoItensPagamentoPdv()
    renderizarPagamentosPdv()
}

function abrirModalPagamentoPdv() {
    fecharMenuImpressaoPdv()
    mostrarMensagemElemento(MENSAGEM_PDV, '', null)
    if (comandaPdvItens.length === 0) {
        mostrarMensagemElemento(MENSAGEM_PDV, 'Adicione ao menos um item à comanda do PDV.', 'erro')
        return
    }
    mesaAgrupadaPagamentoPdv = null
    if (BTN_PDV_PAGAMENTO_TAXAS_F10) BTN_PDV_PAGAMENTO_TAXAS_F10.hidden = false
    sincronizarCamposDescontoPdv()

    // Ao reabrir pedido já pago ou parcialmente pago (após adição de item), pré-carrega os valores já pagos
    // para que o campo "Falta" exiba apenas a diferença pendente
    if (
        Number.isInteger(pedidoEmEdicaoId) &&
        pedidoEmEdicaoId >= 1 &&
        !pedidoEmEdicaoPagamentosPreCarregadosPdv &&
        pagamentosPdv.length === 0
    ) {
        const movsCaixa =
            caixaAtualEstado && Array.isArray(caixaAtualEstado.movements)
                ? caixaAtualEstado.movements.filter(
                      (m) =>
                          Number(m.order_id) === Number(pedidoEmEdicaoId) &&
                          !m.is_reversed &&
                          m.direction === 'in' &&
                          m.type === 'order_payment'
                  )
                : []
        const somaMovs = Math.round(movsCaixa.reduce((acc, m) => acc + Number(m.amount || 0), 0) * 100) / 100

        if (movsCaixa.length > 0 && somaMovs > 0) {
            for (const mov of movsCaixa) {
                const metodoApiMov = String(mov.payment_method || 'Pix')
                const chaveMov = mapearMetodoApiParaChavePdv(metodoApiMov)
                const cfgMov = METODOS_PAGAMENTO_PDV[chaveMov] || METODOS_PAGAMENTO_PDV.pix
                pagamentosPdv.push({
                    id: proximoIdPagamentoPdv++,
                    metodoChave: chaveMov,
                    metodoApi: metodoApiMov,
                    rotuloExibicao: `${cfgMov.rotulo} (Pago anteriormente)`,
                    valor: Math.round(Number(mov.amount || 0) * 100) / 100,
                    bandeira: '',
                    obs: 'Pago anteriormente',
                    pos: '',
                    aut: '',
                    nsu: '',
                })
            }
            pedidoEmEdicaoPagamentosPreCarregadosPdv = true
        } else if (pedidoEmEdicaoPagoOriginalPdv && pedidoEmEdicaoTotalOriginalPdv > 0) {
            const chaveOrig = mapearMetodoApiParaChavePdv(pedidoEmEdicaoMetodoOriginalPdv)
            const cfgOrig = METODOS_PAGAMENTO_PDV[chaveOrig] || METODOS_PAGAMENTO_PDV.pix
            pagamentosPdv.push({
                id: proximoIdPagamentoPdv++,
                metodoChave: chaveOrig,
                metodoApi: pedidoEmEdicaoMetodoOriginalPdv || cfgOrig.metodoApi,
                rotuloExibicao: `${cfgOrig.rotulo} (Pago anteriormente)`,
                valor: Math.round(pedidoEmEdicaoTotalOriginalPdv * 100) / 100,
                bandeira: '',
                obs: 'Pago anteriormente',
                pos: '',
                aut: '',
                nsu: '',
            })
            pedidoEmEdicaoPagamentosPreCarregadosPdv = true
        }
    }

    if (TITULO_MODAL_PDV_PAGAMENTO) {
        const qtd = comandaPdvItens.reduce((acc, i) => acc + Number(i.quantity || 0), 0)
        TITULO_MODAL_PDV_PAGAMENTO.textContent = `Pagamento · Comanda PDV (${qtd} un.)`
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
    resetarDivisaoItensPagamentoPdv()
    renderizarResumoItensPagamentoPdv()
    renderizarPagamentosPdv()
    abrirModalPdv(MODAL_PDV_PAGAMENTO, MENSAGEM_MODAL_PDV_PAGAMENTO)
}

function abrirModalPagamentoMesaAgrupada(tableNumber, pedidosMesa) {
    const lista = Array.isArray(pedidosMesa) ? pedidosMesa : []
    if (lista.length === 0) return

    const itensResumo = []
    let totalAmount = 0
    const nomesClientes = []

    for (const ord of lista) {
        totalAmount = Number((totalAmount + Number(ord.total_amount || 0)).toFixed(2))
        const cliNome = (ord.Customer && ord.Customer.name) || `Cliente #${ord.customer_id || '-'}`
        if (!nomesClientes.includes(cliNome)) nomesClientes.push(cliNome)

        const oItems = Array.isArray(ord.order_items) ? ord.order_items : []
        for (const row of oItems) {
            const menuRef = row.menuItem || menuItemsEmCache.find((m) => Number(m.id) === Number(row.menu_item_id))
            const nomeItem = (menuRef && menuRef.name) || `Item #${row.menu_item_id}`
            const custInfo = extrairCustomizacoesEResumoDeOrderItemPdv(row, menuRef)
            const obsParts = [`Pedido #${ord.id} (${cliNome})`]
            if (custInfo.customizationsResumo.length > 0) obsParts.push(custInfo.customizationsResumo.join(' · '))
            if (row.notes) obsParts.push(row.notes)
            itensResumo.push({
                name: nomeItem,
                quantity: Number(row.quantity || 1),
                subtotal: Number(row.subtotal || Number(row.unit_price || 0) * Number(row.quantity || 1)),
                notes: obsParts.join(' · '),
            })
        }

        const uItems = Array.isArray(ord.unit_items) ? ord.unit_items : []
        for (const u of uItems) {
            itensResumo.push({
                name: u.name || 'Peça',
                quantity: Number(u.quantity || 1),
                subtotal: Number(u.subtotal || Number(u.unit_price || 0) * Number(u.quantity || 1)),
                notes: `Pedido #${ord.id} (${cliNome})`,
            })
        }
    }

    pagamentosPdv = []
    descontoPagamentoPdv = { tipo: 'amount', valor: 0 }
    sincronizarCamposDescontoPdv()
    if (PDV_DIVIDIR_PESSOAS) PDV_DIVIDIR_PESSOAS.value = '1'
    mesaAgrupadaPagamentoPdv = {
        tableNumber: Number(tableNumber),
        pedidos: lista,
        totalAmount,
        itensResumo,
    }

    if (TITULO_MODAL_PDV_PAGAMENTO) {
        TITULO_MODAL_PDV_PAGAMENTO.textContent = `Fechar Mesa ${String(tableNumber).padStart(2, '0')} (${lista.length} pedido(s))`
    }
    if (BTN_PDV_PAGAMENTO_TAXAS_F10) BTN_PDV_PAGAMENTO_TAXAS_F10.hidden = true
    if (PDV_PAGAMENTO_CLIENTE_FAIXA) {
        PDV_PAGAMENTO_CLIENTE_FAIXA.textContent = `Mesa ${String(tableNumber).padStart(2, '0')} — ${nomesClientes.join(', ')}`
    }

    fecharSubmodalPagamentoPdv()
    resetarDivisaoItensPagamentoPdv()
    renderizarResumoItensPagamentoPdv()
    renderizarPagamentosPdv()
    abrirModalPdv(MODAL_PDV_PAGAMENTO, MENSAGEM_MODAL_PDV_PAGAMENTO)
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
    const changeFor =
        metodoApi === 'Dinheiro' && temDinheiro && totalPago > totalPagar
            ? Math.round(totalPago * 100) / 100
            : undefined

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

function resetarComandaPdv() {
    const estavaRestaurando = restaurandoComandaPdv
    restaurandoComandaPdv = true
    try {
        categoriaPdvAtual = 'Todas'
        subcategoriaPecaPdvAtual = 'Todas'
        comandaPdvItens = []
        itemPdvEmEdicao = null
        clientePdvSelecionado = null
        enderecoAtualPdv = null
        ultimoEnderecoSelecionadoIdPdv = ''
        taxaEntregaPdvCalculada = 0
        taxaEntregaACombinarPdv = false
        pedidoPdvBloqueado = false
        exibicaoCompletaPdv = true
        pagamentosPdv = []
        descontoPagamentoPdv = { tipo: 'amount', valor: 0 }
        descontoEditadoOriginalPdv = 0
        pedidoEmEdicaoPagoOriginalPdv = false
        pedidoEmEdicaoTotalOriginalPdv = 0
        pedidoEmEdicaoMetodoOriginalPdv = 'Pix'
        pedidoEmEdicaoPagamentosPreCarregadosPdv = false
        rascunhoAtivoIdPdv = null
        rascunhoAtivoSeqPdv = null
        ocultarBannerComandaAtualizadaPdv()
        if (BTN_PDV_CANCELAR_RASCUNHO_COMANDA) BTN_PDV_CANCELAR_RASCUNHO_COMANDA.hidden = true
        sincronizarCamposDescontoPdv()
        fecharSubmodalPagamentoPdv()
        fecharPopoverProdutosPdv()
        fecharMenuImpressaoPdv()
        resetarConfirmacaoExcluirPdv()
        atualizarBadgeStatusComandaPdv('Novo')
        atualizarBadgePagoComandaPdv(false)
        if (MODAL_PDV_PAGAMENTO) MODAL_PDV_PAGAMENTO.classList.remove('is-paid')
        if (PDV_BLOQUEAR_PEDIDO) PDV_BLOQUEAR_PEDIDO.checked = false
        if (PDV_EXIBICAO_COMPLETA) PDV_EXIBICAO_COMPLETA.checked = true
        if (PDV_DIVIDIR_PESSOAS) PDV_DIVIDIR_PESSOAS.value = '1'
        if (PDV_BUSCA_ITEM) PDV_BUSCA_ITEM.value = ''
        atualizarBotaoLimparBuscaItemPdv()
        if (PDV_BUSCA_CLIENTE) PDV_BUSCA_CLIENTE.value = ''
        if (PDV_RESULTADOS_CLIENTE) {
            PDV_RESULTADOS_CLIENTE.replaceChildren()
            PDV_RESULTADOS_CLIENTE.hidden = true
        }
        if (BTN_PDV_CADASTRAR_TERMO) BTN_PDV_CADASTRAR_TERMO.hidden = true
        if (PDV_OBSERVACOES) PDV_OBSERVACOES.value = ''
        if (PDV_TAXA_INFO) PDV_TAXA_INFO.textContent = ''
        if (PDV_TAXA_MANUAL) PDV_TAXA_MANUAL.value = ''
        if (PDV_TROCO_PARA) PDV_TROCO_PARA.value = ''
        if (PDV_ENCOMENDA_DATA) PDV_ENCOMENDA_DATA.value = ''
        if (PDV_ENCOMENDA_HORA) PDV_ENCOMENDA_HORA.value = ''
        if (PDV_ENCOMENDA_NOTA) PDV_ENCOMENDA_NOTA.value = ''
        pedidoEmEdicaoEraEncomendaPdv = false
        definirModoEncomendaComandaPdv(false, { silencioso: true })
        if (PDV_HORA_INICIO_COMANDA) {
            PDV_HORA_INICIO_COMANDA.textContent = `Iniciado em ${formatarDataHoraBrtPedido(new Date())}`
        }
        preencherSelectEnderecosPdv([])
        renderizarSelectMotoboyPdv(undefined)
        limparMemoriaClientePdv()
        atualizarResumoClientePdv()
        atualizarVisibilidadeModalidadePdv()
        renderizarComandaPdv()
    } finally {
        restaurandoComandaPdv = estavaRestaurando
    }
}

async function finalizarPedidoPdv(opcoes = {}) {
    if (
        enviandoPdv ||
        (BTN_PDV_IMPRIMIR_F9 && BTN_PDV_IMPRIMIR_F9.disabled) ||
        (BTN_PDV_SALVAR_MESA_ABERTO && BTN_PDV_SALVAR_MESA_ABERTO.disabled) ||
        (BTN_PDV_SALVAR_ENCOMENDA && BTN_PDV_SALVAR_ENCOMENDA.disabled) ||
        (BTN_PDV_PAGAMENTO_FINALIZAR && BTN_PDV_PAGAMENTO_FINALIZAR.disabled) ||
        (BTN_PDV_PAGAMENTO_FINALIZAR_IMPRIMIR && BTN_PDV_PAGAMENTO_FINALIZAR_IMPRIMIR.disabled)
    ) {
        return
    }
    const viaModalPag = Boolean(opcoes && opcoes.viaModalPagamento)
    const manterEmAberto = Boolean(opcoes && opcoes.manterEmAberto)
    const salvarEncomenda = Boolean(opcoes && opcoes.salvarEncomenda)
    const ticketTypeEscolhido = ['kitchen', 'delivery', 'both'].includes(opcoes && opcoes.ticketType)
        ? opcoes.ticketType
        : 'both'
    const alvoMensagem = viaModalPag ? MENSAGEM_MODAL_PDV_PAGAMENTO : MENSAGEM_PDV
    mostrarMensagemElemento(MENSAGEM_PDV, '', null)
    mostrarMensagemElemento(MENSAGEM_MODAL_PDV_PAGAMENTO, '', null)

    if (viaModalPag && mesaAgrupadaPagamentoPdv) {
        if (pagamentosPdv.length === 0) {
            mostrarMensagemElemento(MENSAGEM_MODAL_PDV_PAGAMENTO, 'Lance ao menos um pagamento antes de finalizar.', 'erro')
            return
        }
        const consolidadoMesa = consolidarPagamentoModalPdv()
        const payloadMesa = {
            payment_method: consolidadoMesa.metodoApi,
            payments: pagamentosPdv.map((p) => ({
                payment_method: p.metodoApi,
                amount: Number(p.valor || 0),
                ...(p.obs ? { notes: p.obs } : {}),
            })),
        }
        if (descontoPagamentoPdv.valor > 0) {
            payloadMesa.discount_type = descontoPagamentoPdv.tipo
            payloadMesa.discount_value = descontoPagamentoPdv.valor
        }
        if (opcoes && opcoes.imprimir === true) {
            payloadMesa.print = true
            payloadMesa.ticketType = ticketTypeEscolhido
        }

        enviandoPdv = true
        if (BTN_PDV_PAGAMENTO_FINALIZAR) BTN_PDV_PAGAMENTO_FINALIZAR.disabled = true
        if (BTN_PDV_PAGAMENTO_FINALIZAR_IMPRIMIR) BTN_PDV_PAGAMENTO_FINALIZAR_IMPRIMIR.disabled = true
        try {
            const numMesaAlvo = Number(mesaAgrupadaPagamentoPdv.tableNumber)
            const resMesa = await requisicaoApi(`/pedidos/mesa/${numMesaAlvo}/fechar`, {
                method: 'POST',
                comAuth: true,
                body: payloadMesa,
            })
            if (!resMesa.ok) {
                mostrarMensagemElemento(
                    MENSAGEM_MODAL_PDV_PAGAMENTO,
                    resMesa.erro || 'Não foi possível fechar a conta da mesa.',
                    'erro'
                )
                return
            }
            mesaAgrupadaPagamentoPdv = null
            pagamentosPdv = []
            descontoPagamentoPdv = { tipo: 'amount', valor: 0 }
            sincronizarCamposDescontoPdv()
            fecharSubmodalPagamentoPdv()
            fecharModalPdv(MODAL_PDV_PAGAMENTO)
            await Promise.allSettled([carregarEstadoCaixaPdv(), carregarMapaMesasPdv(), carregarPedidosDoDia()])
            mostrarMensagemElemento(
                MENSAGEM_PDV_MESAS,
                (resMesa.dados && resMesa.dados.msg) || `Conta da Mesa ${String(numMesaAlvo).padStart(2, '0')} fechada com sucesso!`,
                'sucesso'
            )
        } finally {
            enviandoPdv = false
            if (BTN_PDV_PAGAMENTO_FINALIZAR) BTN_PDV_PAGAMENTO_FINALIZAR.disabled = false
            if (BTN_PDV_PAGAMENTO_FINALIZAR_IMPRIMIR) BTN_PDV_PAGAMENTO_FINALIZAR_IMPRIMIR.disabled = false
        }
        return
    }

    if (comandaPdvItens.length === 0) {
        mostrarMensagemElemento(alvoMensagem, 'Adicione ao menos um item à comanda do PDV.', 'erro')
        return
    }

    const modalidade = PDV_MODALIDADE ? PDV_MODALIDADE.value : 'delivery'
    const estaEditando = Number.isInteger(pedidoEmEdicaoId) && pedidoEmEdicaoId >= 1
    const permitirSemCliente = Boolean(
        (opcoes && (opcoes.permitirSemCliente || opcoes.imprimir === true)) ||
            salvarEncomenda ||
            estaEditando ||
            modalidade === 'dine_in' ||
            modalidade === 'pickup'
    )

    if (!clientePdvSelecionado && !permitirSemCliente) {
        mostrarMensagemElemento(alvoMensagem, 'Vincule ou cadastre um cliente (F11) antes de finalizar.', 'erro')
        return
    }

    if (viaModalPag && pagamentosPdv.length === 0) {
        mostrarMensagemElemento(MENSAGEM_MODAL_PDV_PAGAMENTO, 'Lance ao menos um pagamento antes de finalizar.', 'erro')
        return
    }

    for (const item of comandaPdvItens) {
        const infoTipo = resolverTipoEIdItemComandaPdv(item)
        if (infoTipo.healed) {
            item.tipo = infoTipo.tipo
            item.id = infoTipo.id
            if (infoTipo.catalog_option_id) {
                item.catalog_option_id = infoTipo.catalog_option_id
            }
        }
    }

    const orderItems = comandaPdvItens
        .filter((i) => i.tipo === 'menu')
        .map((i) => {
            const payloadItem = { menu_item_id: i.id, quantity: i.quantity }
            if (i.notes) payloadItem.notes = i.notes
            if (Array.isArray(i.customizations) && i.customizations.length > 0) {
                payloadItem.customizations = i.customizations
            }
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
        if (item.tipo === 'addon') {
            const prev = addonsMapa.get(item.name) || { catalog_option_id: item.catalog_option_id || item.id || null, name: item.name, quantity: 0 }
            prev.quantity += Number(item.quantity || 1)
            addonsMapa.set(item.name, prev)
            continue
        }
        if (!Array.isArray(item.addons)) continue
        for (const addon of item.addons) {
            const prev = addonsMapa.get(addon.name) || { catalog_option_id: addon.id || null, name: addon.name, quantity: 0 }
            prev.quantity += Number(addon.quantity || 0)
            addonsMapa.set(addon.name, prev)
        }
    }

    if (modalidade === 'delivery' && orderItems.length === 0 && unitItems.length === 0 && addonsMapa.size > 0) {
        mostrarMensagemElemento(
            alvoMensagem,
            'Pedidos de Delivery exigem ao menos um combo, prato ou peça além dos molhos/adicionais.',
            'erro'
        )
        return
    }
    const encomendaAtiva = Boolean(PDV_ENCOMENDA && PDV_ENCOMENDA.checked && modalidade !== 'dine_in')

    // Pagamento só é considerado realizado quando o caixa conclui pela tela PAGAMENTO (F5)
    const consolidado = viaModalPag && pagamentosPdv.length > 0 ? consolidarPagamentoModalPdv() : null
    const pagamentoRealizado = Boolean(viaModalPag && consolidado && !manterEmAberto && !salvarEncomenda)
    const pagamento = pagamentoRealizado ? consolidado.metodoApi : 'Não confirmada'

    const corpo = {
        order_type: modalidade,
        payment_method: pagamento,
        status: pagamentoRealizado
            ? (encomendaAtiva ? 'Confirmado' : 'Confirmado')
            : (encomendaAtiva ? 'Confirmado' : 'Em preparo'),
        paid: pagamentoRealizado,
    }
    if (!estaEditando) {
        corpo.origin = 'pdv'
        if (clientePdvSelecionado && clientePdvSelecionado.id !== undefined && clientePdvSelecionado.id !== null) {
            corpo.customer_id = Number(clientePdvSelecionado.id)
        }
    }
    if (pagamentoRealizado) {
        corpo.require_open_cash_register = true
    }
    const somentePreConta = Boolean(opcoes && opcoes.somentePreConta)
    const imprimirCozinhaNovaMesa = Boolean(manterEmAberto && modalidade === 'dine_in' && !estaEditando)
    if ((opcoes && opcoes.imprimir === true) || somentePreConta || imprimirCozinhaNovaMesa || salvarEncomenda) {
        corpo.skip_auto_print = true
    }
    if (viaModalPag && Array.isArray(pagamentosPdv) && pagamentosPdv.length > 0) {
        corpo.payments = pagamentosPdv.map((p) => ({
            payment_method: p.metodoApi,
            amount: Number(p.valor || 0),
            ...(p.obs ? { notes: p.obs } : {}),
        }))
    }
    if (descontoPagamentoPdv.valor > 0 || (estaEditando && descontoEditadoOriginalPdv > 0)) {
        corpo.discount_type = descontoPagamentoPdv.tipo
        corpo.discount_value = descontoPagamentoPdv.valor
    }

    if (orderItems.length > 0) corpo.order_items = orderItems
    if (unitItems.length > 0) corpo.unit_items = unitItems
    if (addonsMapa.size > 0) {
        corpo.addons = Array.from(addonsMapa.values()).map((a) => ({
            ...(a.catalog_option_id ? { catalog_option_id: Number(a.catalog_option_id) } : {}),
            name: a.name,
            quantity: a.quantity,
        }))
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
        const mesa = lerTexto(PDV_MESA) || '01'
        corpo.table_number = mesa
    } else if (modalidade === 'delivery') {
        const addressIdSelecionado = clientePdvSelecionado && PDV_SELECT_ENDERECO ? Number(PDV_SELECT_ENDERECO.value) : 0
        if (Number.isInteger(addressIdSelecionado) && addressIdSelecionado > 0) {
            corpo.address_id = addressIdSelecionado
        } else if (!permitirSemCliente) {
            mostrarMensagemElemento(
                alvoMensagem,
                'Selecione ou adicione um endereço de entrega para o cliente.',
                'erro'
            )
            return
        }

        const taxaManual = calcularTaxaManualPdv()
        if (Number.isNaN(taxaManual)) {
            mostrarMensagemElemento(alvoMensagem, 'Informe uma taxa de entrega válida.', 'erro')
            return
        }
        if (taxaManual !== undefined) {
            corpo.delivery_fee = taxaManual
        }
        if (PDV_SELECT_MOTOBOY) {
            const cidBruto = String(PDV_SELECT_MOTOBOY.value || '').trim()
            if (cidBruto && /^\d+$/.test(cidBruto)) {
                corpo.courier_id = Number(cidBruto)
            } else if (estaEditando) {
                corpo.courier_id = null
            }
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
        corpo.scheduled_for = montarScheduledForBrtIsoPdv()
        const notaEnc = lerTexto(PDV_ENCOMENDA_NOTA)
        corpo.preorder_note = notaEnc || null
    } else if (estaEditando && pedidoEmEdicaoEraEncomendaPdv) {
        corpo.is_preorder = false
    }

    enviandoPdv = true
    if (BTN_PDV_IMPRIMIR_F9) BTN_PDV_IMPRIMIR_F9.disabled = true
    if (BTN_PDV_SALVAR_MESA_ABERTO) BTN_PDV_SALVAR_MESA_ABERTO.disabled = true
    if (BTN_PDV_SALVAR_ENCOMENDA) BTN_PDV_SALVAR_ENCOMENDA.disabled = true
    if (BTN_PDV_PAGAMENTO_FINALIZAR) BTN_PDV_PAGAMENTO_FINALIZAR.disabled = true
    if (BTN_PDV_PAGAMENTO_FINALIZAR_IMPRIMIR) BTN_PDV_PAGAMENTO_FINALIZAR_IMPRIMIR.disabled = true

    try {
        const endpointPedido = estaEditando ? `/pedidos/${pedidoEmEdicaoId}` : '/pedidos'
        const methodPedido = estaEditando ? 'PUT' : 'POST'
        const res = await requisicaoApi(endpointPedido, {
            method: methodPedido,
            comAuth: true,
            body: corpo,
        })
        if (!res.ok || !res.dados) {
            mostrarMensagemElemento(alvoMensagem, res.erro || 'Não foi possível finalizar o pedido no PDV.', 'erro')
            return
        }
        const idNovo = estaEditando ? pedidoEmEdicaoId : res.dados.id
        let avisoImpressao = ''
        if (somentePreConta && idNovo) {
            // Impressão F6 dentro do Modal de Pagamento: imprime SOMENTE via com valores (PAGAMENTO: Não pago), mantendo modal aberto
            pedidoEmEdicaoId = Number(idNovo)
            if (PDV_NUMERO_PEDIDO_HEADER) PDV_NUMERO_PEDIDO_HEADER.textContent = `#${idNovo}`
            const resPre = await requisicaoApi(`/pedidos/${Number(idNovo)}/imprimir`, {
                method: 'POST',
                comAuth: true,
                body: { ticketType: 'delivery', reprint: true },
            })
            await Promise.allSettled([carregarPedidosDoDia(), carregarMapaMesasPdv()])
            if (!resPre.ok) {
                mostrarMensagemElemento(
                    MENSAGEM_MODAL_PDV_PAGAMENTO,
                    resPre.erro || 'Pedido salvo em aberto, mas não foi possível imprimir a pré-conta.',
                    'erro'
                )
            } else {
                mostrarMensagemElemento(
                    MENSAGEM_MODAL_PDV_PAGAMENTO,
                    `Pré-conta com valores do pedido #${idNovo} (Não pago) enviada para impressão!`,
                    'sucesso'
                )
            }
            return
        }
        if (imprimirCozinhaNovaMesa && idNovo) {
            const resKitchen = await requisicaoApi(`/pedidos/${Number(idNovo)}/imprimir`, {
                method: 'POST',
                comAuth: true,
                body: { ticketType: 'kitchen', reprint: false },
            })
            if (!resKitchen.ok) {
                avisoImpressao = ` (Salvo na mesa; cozinha pendente: ${resKitchen.erro || 'verifique a impressora.'})`
            }
        } else if (opcoes && opcoes.imprimir === true && idNovo) {
            // F9 (comanda ou fechamento): envia a via escolhida (kitchen, delivery ou both)
            const corpoImpressaoPdv = {
                ticketType: ticketTypeEscolhido,
                reprint: Boolean(estaEditando),
            }
            const resPrint = await requisicaoApi(`/pedidos/${Number(idNovo)}/imprimir`, {
                method: 'POST',
                comAuth: true,
                body: corpoImpressaoPdv,
            })
            if (!resPrint.ok) {
                avisoImpressao = ` (Pedido salvo; impressão pendente: ${resPrint.erro || 'verifique a impressora.'})`
            }
        }
        fecharModalPdv(MODAL_PDV_PAGAMENTO)
        const eraEdicao = estaEditando
        if (!eraEdicao && rascunhoAtivoIdPdv) {
            removerRascunhoPdvPorId(rascunhoAtivoIdPdv)
        }
        pedidoEmEdicaoId = null
        resetarComandaPdv()
        await Promise.allSettled([carregarEstadoCaixaPdv(), carregarPedidosDoDia(), carregarMapaMesasPdv()])
        const msgSucesso = eraEdicao
            ? `Pedido #${idNovo} atualizado com sucesso!${avisoImpressao}`
            : `Pedido #${idNovo} criado com sucesso pelo PDV!${avisoImpressao}`
        if (vistaRetornoComandaPdv === 'mesas' && (manterEmAberto || viaModalPag)) {
            alternarVistaPdv('mesas')
            mostrarMensagemElemento(MENSAGEM_PDV_MESAS, msgSucesso, 'sucesso')
        } else if (salvarEncomenda) {
            alternarVistaPdv('pedidos')
            mostrarMensagemElemento(MENSAGEM_PDV_PEDIDOS, msgSucesso, 'sucesso')
        } else {
            mostrarMensagemElemento(MENSAGEM_PDV, msgSucesso, 'sucesso')
        }
    } finally {
        enviandoPdv = false
        if (BTN_PDV_IMPRIMIR_F9) BTN_PDV_IMPRIMIR_F9.disabled = false
        if (BTN_PDV_SALVAR_MESA_ABERTO) BTN_PDV_SALVAR_MESA_ABERTO.disabled = false
        if (BTN_PDV_SALVAR_ENCOMENDA) BTN_PDV_SALVAR_ENCOMENDA.disabled = false
        if (BTN_PDV_PAGAMENTO_FINALIZAR) BTN_PDV_PAGAMENTO_FINALIZAR.disabled = false
        if (BTN_PDV_PAGAMENTO_FINALIZAR_IMPRIMIR) BTN_PDV_PAGAMENTO_FINALIZAR_IMPRIMIR.disabled = false
    }
}

async function carregarUnidadesPdv() {
    if (carregandoUnidadesPdv) return unidadesEmCache
    carregandoUnidadesPdv = true
    try {
        let res = await requisicaoApi('/units', { method: 'GET' })
        if (!res || !res.ok) {
            res = await requisicaoApi('/menu/pecas', { method: 'GET' })
        }
        if (res && res.ok) {
            unidadesEmCache = extrairLista(res.dados)
        }
        return unidadesEmCache
    } finally {
        carregandoUnidadesPdv = false
    }
}

function obterIdMotoboyPadraoPdv() {
    const padrao = motoboysAtivosPdv.find((c) => c && c.is_default === true && c.is_active !== false)
    return padrao ? String(padrao.id) : ''
}

function renderizarSelectMotoboyPdv(courierIdPreferido) {
    if (!PDV_SELECT_MOTOBOY) return
    const valorAtual =
        courierIdPreferido !== undefined
            ? (courierIdPreferido === null ? '' : String(courierIdPreferido))
            : String(PDV_SELECT_MOTOBOY.value || '')
    PDV_SELECT_MOTOBOY.replaceChildren()

    const optVazio = document.createElement('option')
    optVazio.value = ''
    optVazio.textContent = 'Sem motoboy atribuído'
    PDV_SELECT_MOTOBOY.appendChild(optVazio)

    let encontrouPreferido = false
    for (const c of motoboysAtivosPdv) {
        const opt = document.createElement('option')
        opt.value = String(c.id)
        opt.textContent = c.is_default ? `${c.name} (Padrão)` : String(c.name || `Motoboy #${c.id}`)
        if (valorAtual && String(c.id) === valorAtual) {
            encontrouPreferido = true
        }
        PDV_SELECT_MOTOBOY.appendChild(opt)
    }

    if (valorAtual && encontrouPreferido) {
        PDV_SELECT_MOTOBOY.value = valorAtual
    } else if (courierIdPreferido === undefined) {
        PDV_SELECT_MOTOBOY.value = obterIdMotoboyPadraoPdv()
    } else {
        PDV_SELECT_MOTOBOY.value = ''
    }
}

async function carregarMotoboysPdv() {
    try {
        const res = await requisicaoApi('/couriers?active_only=true&delivery_only=true', { method: 'GET', comAuth: true })
        if (res && res.ok) {
            motoboysAtivosPdv = extrairLista(res.dados)
            renderizarSelectMotoboyPdv(pedidoEmEdicaoId ? undefined : obterIdMotoboyPadraoPdv())
        }
    } catch (_err) {
        // Falha silenciosa em ambientes antigos sem rota /couriers
    }
}

async function carregarCatalogoInicialPdv() {
    const [resStatus, resMenu, , resOptions] = await Promise.all([
        requisicaoApi('/store/status', { method: 'GET' }),
        requisicaoApi('/menu', { method: 'GET' }),
        carregarUnidadesPdv(),
        requisicaoApi('/catalog-options', { method: 'GET' }),
        carregarMotoboysPdv(),
    ])

    if (resStatus.ok && resStatus.dados) {
        const aberta = resStatus.dados.is_open !== false
        atualizarBadgeStatusLojaPdv(aberta, resStatus.dados)
    }

    if (resMenu.ok) {
        menuItemsEmCache = extrairLista(resMenu.dados)
    }
    if (resOptions && resOptions.ok && resOptions.dados) {
        const opts = extrairLista(resOptions.dados)
        if (opts.length > 0) {
            catalogOptionsPdv = opts
            ADICIONAIS_PDV = opts
                .filter((o) => o.is_active !== false && o.type === 'piece_complement')
                .map((o) => ({ id: o.id, name: o.name, price: Number(o.price || 0), type: o.type }))
        }
    }
    if (PDV_POPOVER_PRODUTOS && !PDV_POPOVER_PRODUTOS.hidden) {
        renderizarCategoriasPdv()
        renderizarCatalogoPdv()
    }
}

async function verificarAcessoAdmin() {
    let token = buscarToken()
    let candidatoId = null

    if (token && !tokenExpirado(token)) {
        const payload = lerPayloadToken(token)
        candidatoId = payload && payload.user && typeof payload.user === 'object' ? payload.user.id : payload && payload.id
        if (!ehIdPositivo(candidatoId)) {
            limparSessao()
            bloquearPdv('Sessão inválida. Entre novamente para continuar.')
            return
        }
    } else if (localStorage.getItem(CHAVE_USUARIO) !== null) {
        const usuarioSalvo = buscarUsuarioSalvo()
        if (!usuarioSalvo) {
            limparSessao()
            bloquearPdv('Sessão inválida. Entre novamente para continuar.')
            return
        }
        candidatoId = usuarioSalvo.id
    } else {
        const renovado = await renovarToken()
        if (!renovado.ok || !renovado.token) {
            bloquearPdv('Entre com uma conta de administrador para operar o PDV.')
            return
        }
        token = renovado.token
        const payload = lerPayloadToken(token)
        candidatoId = payload && payload.user && typeof payload.user === 'object' ? payload.user.id : payload && payload.id
    }

    if (!ehIdPositivo(candidatoId)) {
        limparSessao()
        bloquearPdv('Sessão inválida. Entre novamente para continuar.')
        return
    }

    const resPerfil = await requisicaoApi(`/users/${Number(candidatoId)}`, {
        method: 'GET',
        comAuth: true,
    })

    if (!resPerfil.ok || !resPerfil.dados || resPerfil.dados.role !== 'admin') {
        bloquearPdv('Acesso exclusivo para administradores.')
        return
    }

    nomeAdminLogado = String(resPerfil.dados.name || 'Admin')
    atualizarCriadoPorPdv()

    if (PDV_CARREGANDO) PDV_CARREGANDO.hidden = true
    if (PDV_BLOQUEADO) PDV_BLOQUEADO.hidden = true
    if (PDV_APP) PDV_APP.hidden = false

    resetarComandaPdv()
    alternarVistaPdv('pedidos')
    renderizarTabelaPedidosDoDia()
    await Promise.allSettled([
        carregarCatalogoInicialPdv(),
        carregarEstadoCaixaPdv(),
        carregarPedidosDoDia(),
    ])
    atualizarBotaoSomPdv()
    iniciarSsePdv()
}

function voltarDaComandaPdv() {
    // Ao sair sem finalizar (ESC / Voltar), descarta lançamentos de pagamento não concluídos
    pagamentosPdv = []
    pedidoEmEdicaoPagamentosPreCarregadosPdv = false
    sincronizarRascunhoComandaAtualPdv()
    const destino = vistaRetornoComandaPdv === 'mesas' ? 'mesas' : 'pedidos'
    alternarVistaPdv(destino)
    if (destino === 'mesas') {
        carregarMapaMesasPdv()
    } else {
        carregarPedidosDoDia()
    }
}

if (BTN_VOLTAR_ADMIN_TOPO) BTN_VOLTAR_ADMIN_TOPO.addEventListener('click', irParaAdmin)
if (BTN_VOLTAR_ADMIN_ESC) {
    BTN_VOLTAR_ADMIN_ESC.addEventListener('click', voltarDaComandaPdv)
}
if (BTN_VOLTAR_COMANDA_TOPO) {
    BTN_VOLTAR_COMANDA_TOPO.addEventListener('click', voltarDaComandaPdv)
}

if (BTN_PDV_PRODUTOS_F3) {
    BTN_PDV_PRODUTOS_F3.addEventListener('click', () => {
        if (PDV_POPOVER_PRODUTOS && !PDV_POPOVER_PRODUTOS.hidden && modoCatalogoPdv === 'modal') {
            fecharPopoverProdutosPdv()
            return
        }
        abrirPopoverProdutosPdv({ modo: 'modal' })
        if (PDV_CATALOGO_MODAL_BUSCA && typeof PDV_CATALOGO_MODAL_BUSCA.focus === 'function') {
            PDV_CATALOGO_MODAL_BUSCA.focus()
        }
    })
}
if (BTN_FECHAR_POPOVER_PRODUTOS) {
    BTN_FECHAR_POPOVER_PRODUTOS.addEventListener('click', fecharPopoverProdutosPdv)
}
if (PDV_CATALOGO_BACKDROP) {
    PDV_CATALOGO_BACKDROP.addEventListener('click', fecharPopoverProdutosPdv)
}
if (PDV_CATALOGO_MODAL_BUSCA) {
    PDV_CATALOGO_MODAL_BUSCA.addEventListener('input', () => {
        if (PDV_BUSCA_ITEM) {
            PDV_BUSCA_ITEM.value = PDV_CATALOGO_MODAL_BUSCA.value
        }
        atualizarBotaoLimparBuscaItemPdv()
        renderizarCatalogoPdv()
    })
}
function atualizarBotaoLimparBuscaItemPdv() {
    if (!BTN_LIMPAR_BUSCA_ITEM_PDV) return
    BTN_LIMPAR_BUSCA_ITEM_PDV.hidden = !lerTexto(PDV_BUSCA_ITEM)
}

if (PDV_BUSCA_ITEM) {
    PDV_BUSCA_ITEM.addEventListener('input', () => {
        if (PDV_CATALOGO_MODAL_BUSCA && PDV_CATALOGO_MODAL_BUSCA.value !== PDV_BUSCA_ITEM.value) {
            PDV_CATALOGO_MODAL_BUSCA.value = PDV_BUSCA_ITEM.value
        }
        atualizarBotaoLimparBuscaItemPdv()
        abrirPopoverProdutosPdv({ modo: 'busca' })
    })
}
if (BTN_LIMPAR_BUSCA_ITEM_PDV) {
    BTN_LIMPAR_BUSCA_ITEM_PDV.addEventListener('click', () => {
        if (PDV_BUSCA_ITEM) {
            PDV_BUSCA_ITEM.value = ''
            if (typeof PDV_BUSCA_ITEM.focus === 'function') {
                PDV_BUSCA_ITEM.focus()
            }
        }
        if (PDV_CATALOGO_MODAL_BUSCA) PDV_CATALOGO_MODAL_BUSCA.value = ''
        atualizarBotaoLimparBuscaItemPdv()
        abrirPopoverProdutosPdv({ modo: 'busca' })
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
        fecharModalPdv(MODAL_PDV_ITEM)
        itemPdvEmEdicao = null
    })
}
if (BTN_FECHAR_MODAL_PDV_ITEM) {
    BTN_FECHAR_MODAL_PDV_ITEM.addEventListener('click', () => {
        fecharModalPdv(MODAL_PDV_ITEM)
        itemPdvEmEdicao = null
    })
}
if (BTN_PDV_ITEM_CONFIRMAR) {
    BTN_PDV_ITEM_CONFIRMAR.addEventListener('click', confirmarItemPdv)
}

if (BTN_PDV_TROCAR_CLIENTE) {
    BTN_PDV_TROCAR_CLIENTE.addEventListener('click', () => trocarClientePdv(true))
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
        if (ehTermoTelefonePdv(termo)) {
            abrirModalNovoClientePdv({ telefone: mascaraTelefone(digitos) })
        } else {
            abrirModalNovoClientePdv({ nome: termo })
        }
    })
}
if (BTN_FECHAR_MODAL_PDV_NOVO_CLIENTE) {
    BTN_FECHAR_MODAL_PDV_NOVO_CLIENTE.addEventListener('click', () => fecharModalPdv(MODAL_PDV_NOVO_CLIENTE))
}
if (BTN_PDV_CANCELAR_NOVO_CLIENTE) {
    BTN_PDV_CANCELAR_NOVO_CLIENTE.addEventListener('click', () => fecharModalPdv(MODAL_PDV_NOVO_CLIENTE))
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
    PDV_CAD_CEP.addEventListener('input', () => {
        PDV_CAD_CEP.value = mascaraCep(PDV_CAD_CEP.value)
        if (limparDigitos(PDV_CAD_CEP.value).length === 8) {
            buscarCepPdv(
                PDV_CAD_CEP.value,
                {
                    cep: PDV_CAD_CEP,
                    estado: PDV_CAD_ESTADO,
                    rua: PDV_CAD_RUA,
                    bairro: PDV_CAD_BAIRRO,
                    cidade: PDV_CAD_CIDADE,
                },
                'pdvCliente',
                MENSAGEM_MODAL_PDV_NOVO_CLIENTE
            )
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
                'Informe nome completo (mínimo 2 letras) e, caso deseje informar WhatsApp, inclua DDD válido.',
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
            fecharModalPdv(MODAL_PDV_NOVO_CLIENTE)
            selecionarClientePdv(cli)
        } finally {
            enviandoNovoClientePdv = false
            if (BTN_SALVAR_PDV_NOVO_CLIENTE) BTN_SALVAR_PDV_NOVO_CLIENTE.disabled = false
        }
    })
}

if (BTN_PDV_ABRIR_NOVO_ENDERECO) {
    BTN_PDV_ABRIR_NOVO_ENDERECO.addEventListener('click', abrirModalNovoEnderecoPdv)
}
if (BTN_PDV_EDITAR_ENDERECO) {
    BTN_PDV_EDITAR_ENDERECO.addEventListener('click', abrirModalEditarEnderecoPdv)
}
if (BTN_FECHAR_MODAL_PDV_NOVO_ENDERECO) {
    BTN_FECHAR_MODAL_PDV_NOVO_ENDERECO.addEventListener('click', fecharModalNovoEnderecoComRestauracaoPdv)
}
if (BTN_PDV_CANCELAR_NOVO_ENDERECO) {
    BTN_PDV_CANCELAR_NOVO_ENDERECO.addEventListener('click', fecharModalNovoEnderecoComRestauracaoPdv)
}
if (PDV_END_CEP) {
    PDV_END_CEP.addEventListener('input', () => {
        PDV_END_CEP.value = mascaraCep(PDV_END_CEP.value)
        if (limparDigitos(PDV_END_CEP.value).length === 8) {
            buscarCepPdv(
                PDV_END_CEP.value,
                {
                    cep: PDV_END_CEP,
                    estado: PDV_END_ESTADO,
                    rua: PDV_END_RUA,
                    bairro: PDV_END_BAIRRO,
                    cidade: PDV_END_CIDADE,
                },
                'pdvNovoEndereco',
                MENSAGEM_MODAL_PDV_NOVO_ENDERECO
            )
        }
    })
    PDV_END_CEP.addEventListener('blur', () => {
        if (limparDigitos(PDV_END_CEP.value).length === 8 && PDV_END_RUA && !lerTexto(PDV_END_RUA)) {
            buscarCepPdv(
                PDV_END_CEP.value,
                {
                    cep: PDV_END_CEP,
                    estado: PDV_END_ESTADO,
                    rua: PDV_END_RUA,
                    bairro: PDV_END_BAIRRO,
                    cidade: PDV_END_CIDADE,
                },
                'pdvNovoEndereco',
                MENSAGEM_MODAL_PDV_NOVO_ENDERECO
            )
        }
    })
}
if (BTN_PDV_END_SEM_NUMERO && PDV_END_NUMERO) {
    BTN_PDV_END_SEM_NUMERO.addEventListener('click', () => {
        PDV_END_NUMERO.value = 'S/N'
    })
}
if (FORM_PDV_NOVO_ENDERECO) {
    FORM_PDV_NOVO_ENDERECO.addEventListener('submit', async (evento) => {
        evento.preventDefault()
        if (enviandoNovoEnderecoPdv || (BTN_SALVAR_PDV_NOVO_ENDERECO && BTN_SALVAR_PDV_NOVO_ENDERECO.disabled)) {
            return
        }
        if (!clientePdvSelecionado || !ehIdPositivo(clientePdvSelecionado.id)) {
            mostrarMensagemElemento(
                MENSAGEM_MODAL_PDV_NOVO_ENDERECO,
                'Selecione um cliente antes de cadastrar um endereço.',
                'erro'
            )
            return
        }
        mostrarMensagemElemento(MENSAGEM_MODAL_PDV_NOVO_ENDERECO, '', null)

        const cepLimpo = limparDigitos(PDV_END_CEP ? PDV_END_CEP.value : '')
        const apelidoTexto = lerTexto(PDV_END_APELIDO)
        if (apelidoTexto && apelidoTexto.length < 2) {
            mostrarMensagemElemento(
                MENSAGEM_MODAL_PDV_NOVO_ENDERECO,
                'O apelido do endereço deve ter pelo menos 2 caracteres.',
                'erro'
            )
            return
        }
        if (cepLimpo.length !== 8) {
            mostrarMensagemElemento(
                MENSAGEM_MODAL_PDV_NOVO_ENDERECO,
                'Informe um CEP válido com 8 dígitos.',
                'erro'
            )
            return
        }

        const estadoTexto = lerTexto(PDV_END_ESTADO).toUpperCase()
        const ruaTexto = lerTexto(PDV_END_RUA)
        const bairroTexto = lerTexto(PDV_END_BAIRRO)
        const cidadeTexto = lerTexto(PDV_END_CIDADE)

        const editandoId = ehIdPositivo(enderecoEmEdicaoIdPdv) ? Number(enderecoEmEdicaoIdPdv) : null
        const corpoEndereco = {
            name: apelidoTexto || 'Principal',
            CEP: cepLimpo,
            numero_casa: lerTexto(PDV_END_NUMERO) || 'S/N',
        }
        if (!editandoId) {
            corpoEndereco.customer_id = Number(clientePdvSelecionado.id)
        }
        if (estadoTexto) corpoEndereco.estado = estadoTexto
        if (ruaTexto) corpoEndereco.rua = ruaTexto
        if (bairroTexto) corpoEndereco.bairro = bairroTexto
        if (cidadeTexto) corpoEndereco.cidade = cidadeTexto
        const refTexto = lerTexto(PDV_END_REFERENCIA)
        if (refTexto) {
            corpoEndereco.referencia = refTexto
        } else if (editandoId) {
            corpoEndereco.referencia = null
        }

        enviandoNovoEnderecoPdv = true
        if (BTN_SALVAR_PDV_NOVO_ENDERECO) BTN_SALVAR_PDV_NOVO_ENDERECO.disabled = true
        try {
            const res = await requisicaoApi(editandoId ? `/addresses/${editandoId}` : '/addresses', {
                method: editandoId ? 'PUT' : 'POST',
                comAuth: true,
                body: corpoEndereco,
            })
            if (!res.ok || !res.dados) {
                mostrarMensagemElemento(
                    MENSAGEM_MODAL_PDV_NOVO_ENDERECO,
                    res.erro || 'Não foi possível salvar o endereço.',
                    'erro'
                )
                return
            }
            if (!Array.isArray(clientePdvSelecionado.addresses)) {
                clientePdvSelecionado.addresses = []
            }
            let endAlvo = null
            if (editandoId) {
                const idx = clientePdvSelecionado.addresses.findIndex((a) => Number(a.id) === editandoId)
                const base = idx >= 0 ? clientePdvSelecionado.addresses[idx] : { id: editandoId, customer_id: Number(clientePdvSelecionado.id) }
                endAlvo = {
                    ...base,
                    ...corpoEndereco,
                    id: editandoId,
                }
                if (idx >= 0) {
                    clientePdvSelecionado.addresses[idx] = endAlvo
                } else {
                    clientePdvSelecionado.addresses.push(endAlvo)
                }
            } else {
                endAlvo = res.dados
                clientePdvSelecionado.addresses.push(endAlvo)
            }
            enderecoEmEdicaoIdPdv = null
            preencherSelectEnderecosPdv(clientePdvSelecionado.addresses)
            if (PDV_SELECT_ENDERECO) {
                PDV_SELECT_ENDERECO.value = String(endAlvo.id)
            }
            fecharModalPdv(MODAL_PDV_NOVO_ENDERECO)
            aplicarEnderecoPdv(endAlvo)
            sincronizarRascunhoComandaAtualPdv()
        } finally {
            enviandoNovoEnderecoPdv = false
            if (BTN_SALVAR_PDV_NOVO_ENDERECO) BTN_SALVAR_PDV_NOVO_ENDERECO.disabled = false
        }
    })
}

if (BTN_PDV_MAIS_OPCOES_F12) {
    BTN_PDV_MAIS_OPCOES_F12.addEventListener('click', () => {
        resetarConfirmacaoExcluirPdv()
        atualizarVisibilidadeModalidadePdv()
        abrirModalPdv(MODAL_PDV_OPCOES, MENSAGEM_MODAL_PDV_OPCOES)
    })
}
if (BTN_FECHAR_MODAL_PDV_OPCOES) {
    BTN_FECHAR_MODAL_PDV_OPCOES.addEventListener('click', fecharModalOpcoesComLimpezaPdv)
}
if (BTN_PDV_CANCELAR_OPCOES) {
    BTN_PDV_CANCELAR_OPCOES.addEventListener('click', fecharModalOpcoesComLimpezaPdv)
}
if (BTN_PDV_APLICAR_OPCOES) {
    BTN_PDV_APLICAR_OPCOES.addEventListener('click', () => {
        atualizarVisibilidadeModalidadePdv()
        fecharModalOpcoesComLimpezaPdv()
        sincronizarRascunhoComandaAtualPdv()
    })
}
if (BTN_PDV_EXCLUIR_PEDIDO_OPCOES) {
    BTN_PDV_EXCLUIR_PEDIDO_OPCOES.addEventListener('click', () => {
        mostrarMensagemElemento(MENSAGEM_MODAL_PDV_OPCOES, '', null)
        const estaEditandoServidor = Number.isInteger(pedidoEmEdicaoId) && pedidoEmEdicaoId >= 1
        if (PDV_TEXTO_CONFIRMACAO_EXCLUIR) {
            if (estaEditandoServidor) {
                PDV_TEXTO_CONFIRMACAO_EXCLUIR.textContent = `Excluir definitivamente o pedido #${pedidoEmEdicaoId}? Se estiver pago, o valor será estornado do caixa e o estoque devolvido.`
            } else {
                PDV_TEXTO_CONFIRMACAO_EXCLUIR.textContent = 'Descartar e excluir este pedido não finalizado?'
            }
        }
        if (PDV_CONFIRMACAO_EXCLUIR_PEDIDO) {
            PDV_CONFIRMACAO_EXCLUIR_PEDIDO.hidden = false
        }
    })
}
if (BTN_PDV_CANCELAR_EXCLUIR_PEDIDO) {
    BTN_PDV_CANCELAR_EXCLUIR_PEDIDO.addEventListener('click', resetarConfirmacaoExcluirPdv)
}
if (BTN_PDV_CONFIRMAR_EXCLUIR_PEDIDO) {
    BTN_PDV_CONFIRMAR_EXCLUIR_PEDIDO.addEventListener('click', excluirPedidoAtualPdv)
}
if (PDV_OBSERVACOES) {
    PDV_OBSERVACOES.addEventListener('input', sincronizarRascunhoComandaAtualPdv)
}
if (PDV_MESA) {
    PDV_MESA.addEventListener('input', () => {
        atualizarResumoEntregaSidebarPdv()
        sincronizarRascunhoComandaAtualPdv()
    })
}
if (PDV_MODALIDADE) {
    PDV_MODALIDADE.addEventListener('change', () => {
        atualizarVisibilidadeModalidadePdv()
        sincronizarRascunhoComandaAtualPdv()
    })
    PDV_MODALIDADE.addEventListener('input', () => {
        atualizarVisibilidadeModalidadePdv()
        sincronizarRascunhoComandaAtualPdv()
    })
}
if (PDV_SELECT_ENDERECO) {
    const aoAlterarEnderecoPdv = () => {
        const valor = String(PDV_SELECT_ENDERECO.value || '')
        if (valor === '__new__') {
            abrirModalNovoEnderecoPdv()
            return
        }
        if (!valor) {
            aplicarEnderecoPdv(null)
            sincronizarRascunhoComandaAtualPdv()
            return
        }
        if (!clientePdvSelecionado || !Array.isArray(clientePdvSelecionado.addresses)) return
        const end = clientePdvSelecionado.addresses.find((a) => String(a.id) === valor)
        if (!end) return
        aplicarEnderecoPdv(end)
        sincronizarRascunhoComandaAtualPdv()
    }
    PDV_SELECT_ENDERECO.addEventListener('change', aoAlterarEnderecoPdv)
    PDV_SELECT_ENDERECO.addEventListener('input', aoAlterarEnderecoPdv)
}
if (PDV_TAXA_MANUAL) {
    PDV_TAXA_MANUAL.addEventListener('input', () => {
        atualizarPreviewTotalPdv()
        sincronizarRascunhoComandaAtualPdv()
    })
}

function estaMenuImpressaoAbertoPdv() {
    return Boolean(MENU_PDV_IMPRIMIR_OPCOES && !MENU_PDV_IMPRIMIR_OPCOES.hidden)
}

function fecharMenuImpressaoPdv() {
    if (MENU_PDV_IMPRIMIR_OPCOES) MENU_PDV_IMPRIMIR_OPCOES.hidden = true
    if (BTN_PDV_IMPRIMIR_F9) BTN_PDV_IMPRIMIR_F9.setAttribute('aria-expanded', 'false')
}

function alternarMenuImpressaoPdv(forcarEstado) {
    if (forcarEstado === false || (forcarEstado === undefined && estaMenuImpressaoAbertoPdv())) {
        fecharMenuImpressaoPdv()
        return
    }
    mostrarMensagemElemento(MENSAGEM_PDV, '', null)
    if (comandaPdvItens.length === 0) {
        mostrarMensagemElemento(MENSAGEM_PDV, 'Adicione ao menos um item à comanda do PDV.', 'erro')
        fecharMenuImpressaoPdv()
        return
    }
    if (!MENU_PDV_IMPRIMIR_OPCOES) {
        finalizarPedidoPdv({ viaModalPagamento: false, imprimir: true, ticketType: 'both', permitirSemCliente: true })
        return
    }
    MENU_PDV_IMPRIMIR_OPCOES.hidden = false
    if (BTN_PDV_IMPRIMIR_F9) BTN_PDV_IMPRIMIR_F9.setAttribute('aria-expanded', 'true')
}

function executarEscolhaImpressaoComandaPdv(ticketType) {
    fecharMenuImpressaoPdv()
    finalizarPedidoPdv({
        viaModalPagamento: false,
        imprimir: true,
        ticketType,
        permitirSemCliente: true,
    })
}

if (BTN_PDV_IMPRIMIR_ESCOLHA_COZINHA) {
    BTN_PDV_IMPRIMIR_ESCOLHA_COZINHA.addEventListener('click', () => executarEscolhaImpressaoComandaPdv('kitchen'))
}
if (BTN_PDV_IMPRIMIR_ESCOLHA_MOTOBOY) {
    BTN_PDV_IMPRIMIR_ESCOLHA_MOTOBOY.addEventListener('click', () => executarEscolhaImpressaoComandaPdv('delivery'))
}
if (BTN_PDV_IMPRIMIR_ESCOLHA_AMBAS) {
    BTN_PDV_IMPRIMIR_ESCOLHA_AMBAS.addEventListener('click', () => executarEscolhaImpressaoComandaPdv('both'))
}

if (BTN_PDV_IMPRIMIR_F9) {
    BTN_PDV_IMPRIMIR_F9.addEventListener('click', (evento) => {
        if (evento && typeof evento.stopPropagation === 'function') evento.stopPropagation()
        alternarMenuImpressaoPdv()
    })
}

document.addEventListener('click', (evento) => {
    if (!estaMenuImpressaoAbertoPdv()) return
    if (PDV_PRINT_DROPUP && evento && evento.target && typeof PDV_PRINT_DROPUP.contains === 'function' && PDV_PRINT_DROPUP.contains(evento.target)) {
        return
    }
    fecharMenuImpressaoPdv()
})
if (BTN_PDV_SALVAR_MESA_ABERTO) {
    BTN_PDV_SALVAR_MESA_ABERTO.addEventListener('click', () => {
        finalizarPedidoPdv({ viaModalPagamento: false, imprimir: false, manterEmAberto: true })
    })
}
if (BTN_PDV_ABRIR_PAGAMENTO) {
    BTN_PDV_ABRIR_PAGAMENTO.addEventListener('click', abrirModalPagamentoPdv)
}
function fecharModalPagamentoComLimpezaPdv() {
    fecharSubmodalPagamentoPdv()
    resetarDivisaoItensPagamentoPdv()
    mesaAgrupadaPagamentoPdv = null
    // Descarta lançamentos ainda não finalizados ao sair do modal de pagamento (ESC / Voltar)
    pagamentosPdv = []
    pedidoEmEdicaoPagamentosPreCarregadosPdv = false
    fecharModalPdv(MODAL_PDV_PAGAMENTO)
}
if (BTN_FECHAR_MODAL_PDV_PAGAMENTO) {
    BTN_FECHAR_MODAL_PDV_PAGAMENTO.addEventListener('click', fecharModalPagamentoComLimpezaPdv)
}
if (BTN_PDV_PAGAMENTO_VOLTAR) {
    BTN_PDV_PAGAMENTO_VOLTAR.addEventListener('click', fecharModalPagamentoComLimpezaPdv)
}
if (BTN_PDV_SELECIONAR_DIVIDIR) {
    BTN_PDV_SELECIONAR_DIVIDIR.addEventListener('click', () => {
        modoDividirItensPdv = !modoDividirItensPdv
        if (!modoDividirItensPdv) {
            selecaoDividirItensPdv.clear()
        }
        renderizarResumoItensPagamentoPdv()
        renderizarPagamentosPdv()
    })
}
if (BTN_PDV_DIVIDIR_LANCAR) {
    BTN_PDV_DIVIDIR_LANCAR.addEventListener('click', () => {
        const { valorLiquido, temSelecao } = calcularSelecaoDividirItensPdv()
        if (!temSelecao || valorLiquido <= 0) return
        const metodo = PDV_DIVIDIR_METODO_SELECT && PDV_DIVIDIR_METODO_SELECT.value ? PDV_DIVIDIR_METODO_SELECT.value : 'pix'
        abrirSubmodalPagamentoPdv(metodo, {
            valorSugerido: valorLiquido,
            alocacoes: new Map(selecaoDividirItensPdv),
            obsInicial: 'Parcela por itens',
        })
    })
}
if (BTN_PDV_DIVIDIR_RESETAR) {
    BTN_PDV_DIVIDIR_RESETAR.addEventListener('click', () => {
        selecaoDividirItensPdv.clear()
        alocadosDividirItensPdv.clear()
        renderizarResumoItensPagamentoPdv()
    })
}
if (PDV_DIVIDIR_PESSOAS) {
    PDV_DIVIDIR_PESSOAS.addEventListener('input', renderizarPagamentosPdv)
    PDV_DIVIDIR_PESSOAS.addEventListener('change', renderizarPagamentosPdv)
}
if (PDV_PAGAMENTO_MOSTRAR_OBS) {
    PDV_PAGAMENTO_MOSTRAR_OBS.addEventListener('change', renderizarResumoItensPagamentoPdv)
}
if (BTN_PDV_APLICAR_DESCONTO) {
    BTN_PDV_APLICAR_DESCONTO.addEventListener('click', aplicarDescontoPagamentoPdv)
}
if (BTN_PDV_LIMPAR_DESCONTO) {
    BTN_PDV_LIMPAR_DESCONTO.addEventListener('click', limparDescontoPagamentoPdv)
}
if (PDV_DESCONTO_VALOR) {
    PDV_DESCONTO_VALOR.addEventListener('keydown', (evento) => {
        if (evento && evento.key === 'Enter') {
            if (typeof evento.preventDefault === 'function') evento.preventDefault()
            aplicarDescontoPagamentoPdv()
        }
    })
}
if (BTN_PDV_PAGAMENTO_TAXAS_F10) {
    BTN_PDV_PAGAMENTO_TAXAS_F10.addEventListener('click', () => {
        fecharSubmodalPagamentoPdv()
        fecharModalPdv(MODAL_PDV_PAGAMENTO)
        abrirModalPdv(MODAL_PDV_OPCOES)
    })
}
async function imprimirPreContaModalPagamentoPdv() {
    mostrarMensagemElemento(MENSAGEM_MODAL_PDV_PAGAMENTO, '', null)
    if (mesaAgrupadaPagamentoPdv) {
        const numMesa = Number(mesaAgrupadaPagamentoPdv.tableNumber)
        if (!Number.isInteger(numMesa) || numMesa < 1) return
        const res = await requisicaoApi(`/pedidos/mesa/${numMesa}/imprimir-pre-conta`, {
            method: 'POST',
            comAuth: true,
        })
        if (!res.ok) {
            mostrarMensagemElemento(
                MENSAGEM_MODAL_PDV_PAGAMENTO,
                res.erro || `Não foi possível imprimir a pré-conta da Mesa ${String(numMesa).padStart(2, '0')}.`,
                'erro'
            )
            return
        }
        mostrarMensagemElemento(
            MENSAGEM_MODAL_PDV_PAGAMENTO,
            `Pré-conta consolidada da Mesa ${String(numMesa).padStart(2, '0')} (Não pago) enviada para impressão!`,
            'sucesso'
        )
        return
    }
    await finalizarPedidoPdv({ viaModalPagamento: false, imprimir: false, somentePreConta: true })
}

if (BTN_PDV_PAGAMENTO_IMPRIMIR_F6) {
    BTN_PDV_PAGAMENTO_IMPRIMIR_F6.addEventListener('click', imprimirPreContaModalPagamentoPdv)
}
if (PDV_METODOS_GRID) {
    for (const btn of PDV_METODOS_GRID.querySelectorAll('.payment-method-btn')) {
        btn.addEventListener('click', () => {
            const chave = btn.getAttribute('data-metodo') || btn.dataset.metodo || ''
            if (chave) abrirSubmodalPagamentoPdv(chave)
        })
    }
}
if (PDV_SUBMODAL_PAGAMENTO) {
    for (const btn of PDV_SUBMODAL_PAGAMENTO.querySelectorAll('.btn-cash-bill')) {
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
    for (const btn of PDV_SUBMODAL_PAGAMENTO.querySelectorAll('.btn-card-brand')) {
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
        finalizarPedidoPdv({ viaModalPagamento: true, imprimir: true, ticketType: 'both', permitirSemCliente: true })
    })
}

function alternarVistaPdv(vista) {
    fecharMenuImpressaoPdv()
    vistaAtualPdv = vista
    if (vista !== 'kds' && kdsTelaCheiaAtiva) {
        alternarTelaCheiaKdsPdv(false)
    }
    if (PDV_VIEW_PEDIDOS) PDV_VIEW_PEDIDOS.hidden = vista !== 'pedidos'
    if (PDV_VIEW_CAIXA) PDV_VIEW_CAIXA.hidden = vista !== 'caixa'
    if (PDV_VIEW_MESAS) PDV_VIEW_MESAS.hidden = vista !== 'mesas'
    if (PDV_VIEW_KDS) PDV_VIEW_KDS.hidden = vista !== 'kds'
    if (PDV_VIEW_QR) PDV_VIEW_QR.hidden = vista !== 'qr'
    if (PDV_VIEW_COMANDA) PDV_VIEW_COMANDA.hidden = vista !== 'comanda'
    if (PDV_TOPBAR) PDV_TOPBAR.hidden = vista === 'comanda' || (vista === 'kds' && kdsTelaCheiaAtiva)
    if (PDV_MENU_DROPDOWN) PDV_MENU_DROPDOWN.hidden = true

    if (vista === 'kds') {
        if (!kdsRelogioTimerPdv) {
            kdsRelogioTimerPdv = setInterval(() => {
                if (vistaAtualPdv === 'kds') {
                    renderizarKdsPdv()
                }
            }, 30000)
        }
    } else if (kdsRelogioTimerPdv) {
        clearInterval(kdsRelogioTimerPdv)
        kdsRelogioTimerPdv = null
    }

    const mapaNav = {
        pedidos: BTN_NAV_PDV_PEDIDOS,
        caixa: BTN_NAV_PDV_CAIXA,
        mesas: BTN_NAV_PDV_MESAS,
        kds: BTN_NAV_PDV_KDS,
        qr: BTN_NAV_PDV_QR,
    }
    for (const [k, btn] of Object.entries(mapaNav)) {
        if (btn) btn.classList.toggle('is-active', k === vista)
    }
}

function traduzirTipoPedidoPdv(orderType) {
    if (orderType === 'pickup') return 'Retirada'
    if (orderType === 'dine_in') return 'Mesa'
    return 'Delivery'
}

function traduzirOrigemPedido(origin) {
    if (origin === 'pdv') return { texto: 'PDV', classe: 'origin-badge origin-badge--pdv' }
    if (origin === 'whatsapp') return { texto: 'WhatsApp', classe: 'origin-badge origin-badge--whatsapp' }
    return { texto: 'Site', classe: 'origin-badge' }
}

function obterClasseStatusPedido(status) {
    const valor = String(status || 'Em preparo')
    if (valor === 'Não Confirmado') return 'status-badge status-badge--nao-confirmado'
    if (valor === 'Pendente') return 'status-badge status-badge--pendente'
    if (valor === 'Saiu para entrega') return 'status-badge status-badge--entrega'
    if (valor === 'Entregue') return 'status-badge status-badge--entregue'
    if (valor === 'Cancelado') return 'status-badge status-badge--cancelado'
    return 'status-badge status-badge--preparo'
}

function calcularMinutosDesde(valor) {
    if (!valor) return null
    const data = new Date(valor)
    if (Number.isNaN(data.getTime())) return null
    const diff = Math.floor((Date.now() - data.getTime()) / 60000)
    return diff >= 0 ? diff : 0
}

function formatarDuracaoCurta(minutos) {
    if (minutos === null || minutos === undefined) return '—'
    if (minutos < 60) return `${minutos} min`
    const horas = Math.floor(minutos / 60)
    const resto = minutos % 60
    return `${horas}h ${String(resto).padStart(2, '0')}m`
}

function calcularSlaPedido(order) {
    if (order && order.is_draft) {
        return { texto: 'Rascunho', classe: 'sla-badge sla-badge--warn' }
    }
    const status = String((order && order.status) || '')
    if (status === 'Entregue') {
        return { texto: 'Concluído', classe: 'sla-badge sla-badge--done' }
    }
    if (status === 'Cancelado') {
        return { texto: 'Cancelado', classe: 'sla-badge sla-badge--done' }
    }
    if (order && order.is_preorder && order.scheduled_for) {
        const schedMs = new Date(order.scheduled_for).getTime()
        if (Number.isFinite(schedMs)) {
            const diffMin = Math.round((schedMs - Date.now()) / 60000)
            const horaCurta = formatarHoraBrtCurtaPdv(order.scheduled_for)
            const dataHoraCurta = formatarAgendamentoCurtoBrtPdv(order.scheduled_for)
            if (diffMin > 60) {
                return { texto: dataHoraCurta || horaCurta, classe: 'sla-badge sla-badge--scheduled' }
            }
            if (diffMin >= 0) {
                return { texto: `Em ${diffMin} min · ${horaCurta}`, classe: 'sla-badge sla-badge--warn' }
            }
            return { texto: `Atrasado ${Math.abs(diffMin)} min · ${horaCurta}`, classe: 'sla-badge sla-badge--late' }
        }
    }
    const minutos = calcularMinutosDesde(order && (order.order_date || order.createdAt))
    if (minutos === null) {
        return { texto: '—', classe: 'sla-badge sla-badge--done' }
    }
    if (minutos >= 45) {
        return { texto: formatarDuracaoCurta(minutos), classe: 'sla-badge sla-badge--late' }
    }
    if (minutos >= 30) {
        return { texto: formatarDuracaoCurta(minutos), classe: 'sla-badge sla-badge--warn' }
    }
    return { texto: formatarDuracaoCurta(minutos), classe: 'sla-badge sla-badge--ok' }
}

function atualizarEstadoBotaoFiltroNaoPagosPdv() {
    if (!BTN_PDV_FILTRO_NAO_PAGOS) return
    BTN_PDV_FILTRO_NAO_PAGOS.classList.toggle('is-active', filtroApenasNaoPagosPdv)
    BTN_PDV_FILTRO_NAO_PAGOS.setAttribute('aria-pressed', filtroApenasNaoPagosPdv ? 'true' : 'false')
}

function atualizarControlesFiltroEncomendasPdv() {
    if (BTN_PDV_KPI_ENCOMENDAS) {
        BTN_PDV_KPI_ENCOMENDAS.classList.toggle('is-active', filtroModoEncomendasPdv)
        BTN_PDV_KPI_ENCOMENDAS.setAttribute('aria-pressed', filtroModoEncomendasPdv ? 'true' : 'false')
    }
    if (PDV_SUBFILTRO_ENCOMENDAS) {
        PDV_SUBFILTRO_ENCOMENDAS.hidden = !filtroModoEncomendasPdv
        for (const btn of PDV_SUBFILTRO_ENCOMENDAS.querySelectorAll('[data-preorder-scope]')) {
            const sc = btn.getAttribute('data-preorder-scope') || ''
            btn.classList.toggle('is-active', sc === filtroSubEscopoEncomendaPdv)
        }
    }
}

function temFiltroAtivoPedidosPdv() {
    return Boolean(
        lerTexto(PDV_PEDIDOS_BUSCA) ||
            filtroTipoPedidoPdv ||
            filtroStatusPedidoPdv ||
            filtroApenasNaoPagosPdv ||
            filtroModoEncomendasPdv
    )
}

function limparTodosFiltrosPedidosPdv() {
    if (timerBuscaPedidosLista) {
        clearTimeout(timerBuscaPedidosLista)
        timerBuscaPedidosLista = null
    }
    if (PDV_PEDIDOS_BUSCA) {
        PDV_PEDIDOS_BUSCA.value = ''
    }
    if (BTN_LIMPAR_BUSCA_PDV) {
        BTN_LIMPAR_BUSCA_PDV.hidden = true
    }
    filtroTipoPedidoPdv = ''
    filtroStatusPedidoPdv = ''
    filtroApenasNaoPagosPdv = false
    filtroModoEncomendasPdv = false
    filtroSubEscopoEncomendaPdv = 'today'
    paginaPedidosAtual = 1
    atualizarEstadoBotaoFiltroNaoPagosPdv()
    atualizarControlesFiltroEncomendasPdv()

    if (PDV_FILTROS_TIPO) {
        for (const btn of PDV_FILTROS_TIPO.querySelectorAll('.filter-pill')) {
            btn.classList.toggle('is-active', (btn.getAttribute('data-tipo') || '') === '')
        }
    }
    if (PDV_FILTROS_STATUS) {
        for (const btn of PDV_FILTROS_STATUS.querySelectorAll('.filter-pill')) {
            btn.classList.toggle('is-active', (btn.getAttribute('data-status') || '') === '')
        }
    }
    carregarPedidosDoDia()
}

function atualizarIndicadoresOperacionaisPedidosPdv() {
    const rascunhos = lerRascunhosPdv()
    const pedidosReais = Array.isArray(pedidosListaCache) ? pedidosListaCache : []
    let emAndamento = 0
    let aPagar = 0
    let emRota = 0
    let faturamentoAtivo = 0
    const contagemPorStatus = { 'Não Confirmado': rascunhos.length }
    const mesasOcupadasSet = new Set()

    for (const o of pedidosReais) {
        const st = String(o.status || 'Em preparo')
        contagemPorStatus[st] = (contagemPorStatus[st] || 0) + 1
        if (st !== 'Entregue' && st !== 'Cancelado') {
            emAndamento += 1
        }
        if (st !== 'Cancelado') {
            faturamentoAtivo += Number(o.total_amount || 0)
            if (o.paid !== true) {
                aPagar += 1
            }
            if (o.order_type === 'dine_in' && o.paid !== true && Number(o.table_number || 0) > 0) {
                mesasOcupadasSet.add(String(Number(o.table_number)))
            }
        }
        if (st === 'Saiu para entrega') {
            emRota += 1
        }
    }

    if (PDV_KPI_EM_ANDAMENTO) PDV_KPI_EM_ANDAMENTO.textContent = String(emAndamento)
    if (PDV_KPI_A_PAGAR) PDV_KPI_A_PAGAR.textContent = String(aPagar)
    if (PDV_KPI_EM_ROTA) PDV_KPI_EM_ROTA.textContent = String(emRota)
    if (PDV_KPI_ENCOMENDAS) PDV_KPI_ENCOMENDAS.textContent = String(totalEncomendasAtivasKpiPdv)
    if (PDV_KPI_FATURAMENTO) PDV_KPI_FATURAMENTO.textContent = formatarMoeda(faturamentoAtivo)

    if (PDV_NAV_BADGE_PEDIDOS) {
        PDV_NAV_BADGE_PEDIDOS.textContent = String(emAndamento)
        PDV_NAV_BADGE_PEDIDOS.hidden = emAndamento <= 0
    }
    if (PDV_NAV_BADGE_KDS) {
        PDV_NAV_BADGE_KDS.textContent = String(emAndamento)
        PDV_NAV_BADGE_KDS.hidden = emAndamento <= 0
    }
    if (PDV_NAV_BADGE_MESAS && mesasCachePdv.length === 0) {
        PDV_NAV_BADGE_MESAS.textContent = String(mesasOcupadasSet.size)
        PDV_NAV_BADGE_MESAS.hidden = mesasOcupadasSet.size <= 0
    }

    if (PDV_FILTROS_STATUS) {
        const totalTodos = rascunhos.length + pedidosReais.length
        for (const btn of PDV_FILTROS_STATUS.querySelectorAll('.filter-pill')) {
            if (!btn.dataset.baseLabel) {
                btn.dataset.baseLabel = btn.textContent.trim()
            }
            const st = btn.getAttribute('data-status') || ''
            const qtd = st === '' ? totalTodos : Number(contagemPorStatus[st] || 0)
            const badge = criarTexto('span', String(qtd), 'filter-pill__count order-money')
            btn.textContent = ''
            btn.replaceChildren(document.createTextNode(`${btn.dataset.baseLabel} `), badge)
        }
    }
}

function obterPedidosFiltradosPdv() {
    const termoBusca = lerTexto(PDV_PEDIDOS_BUSCA).toLowerCase()
    const rascunhosMapeados = lerRascunhosPdv()
        .slice()
        .sort((a, b) => new Date(b.updated_at || b.created_at || 0) - new Date(a.updated_at || a.created_at || 0))
        .map(converterRascunhoParaLinhaPedido)
    const combinados = [...rascunhosMapeados, ...pedidosListaCache]
    return combinados.filter((order) => {
        if (order.is_draft && termoBusca) {
            if (!String(order._draftSearchText || '').includes(termoBusca)) return false
        }
        if (filtroApenasNaoPagosPdv) {
            if (order.is_draft || order.paid === true || String(order.status || '') === 'Cancelado') {
                return false
            }
        }
        if (filtroTipoPedidoPdv) {
            const tipo = order.order_type || 'delivery'
            if (tipo !== filtroTipoPedidoPdv) return false
        }
        if (filtroStatusPedidoPdv) {
            const status = String(order.status || 'Em preparo')
            if (status !== filtroStatusPedidoPdv) return false
        }
        return true
    })
}

function atualizarBotoesAcaoPedidoLista() {
    const temSelecionado = Boolean(pedidoSelecionadoListaId)
    const ehRascunhoSelecionado = ehRascunhoIdPdv(pedidoSelecionadoListaId)
    const temPedidoRealSelecionado = temSelecionado && !ehRascunhoSelecionado
    const qtdLote = pedidosSelecionadosLote.size
    if (BTN_PDV_EDITAR_PEDIDO_F6) BTN_PDV_EDITAR_PEDIDO_F6.disabled = !temSelecionado
    if (BTN_PDV_ACAO_EDITAR) BTN_PDV_ACAO_EDITAR.disabled = !temSelecionado
    if (BTN_PDV_ACAO_DESPACHAR) BTN_PDV_ACAO_DESPACHAR.disabled = !temPedidoRealSelecionado || acaoListaEmAndamento
    if (BTN_PDV_ACAO_IMPRIMIR) BTN_PDV_ACAO_IMPRIMIR.disabled = !temPedidoRealSelecionado || acaoListaEmAndamento
    if (BTN_PDV_ACAO_CANCELAR_RASCUNHO) BTN_PDV_ACAO_CANCELAR_RASCUNHO.disabled = !ehRascunhoSelecionado || acaoListaEmAndamento
    if (BTN_PDV_ACAO_FINALIZAR_LOTE) {
        BTN_PDV_ACAO_FINALIZAR_LOTE.disabled = (qtdLote === 0 && !temPedidoRealSelecionado) || acaoListaEmAndamento
        BTN_PDV_ACAO_FINALIZAR_LOTE.textContent = qtdLote > 0 ? `Pedido Concluído (${qtdLote})` : 'Pedido Concluído'
    }
}

function renderizarTabelaPedidosDoDia() {
    if (!PDV_PEDIDOS_TABELA_BODY) return
    PDV_PEDIDOS_TABELA_BODY.replaceChildren()
    atualizarIndicadoresOperacionaisPedidosPdv()

    const idsAtivos = new Set(pedidosListaCache.map((o) => Number(o.id)))
    for (const idLote of Array.from(pedidosSelecionadosLote)) {
        if (!idsAtivos.has(Number(idLote))) {
            pedidosSelecionadosLote.delete(idLote)
        }
    }

    const listaFiltrada = obterPedidosFiltradosPdv()
    const totalRegistros = listaFiltrada.length
    const totalPaginas = Math.max(1, Math.ceil(totalRegistros / LIMITE_PEDIDOS_POR_PAGINA))
    if (paginaPedidosAtual > totalPaginas) paginaPedidosAtual = totalPaginas
    if (paginaPedidosAtual < 1) paginaPedidosAtual = 1

    const inicio = (paginaPedidosAtual - 1) * LIMITE_PEDIDOS_POR_PAGINA
    const fatia = listaFiltrada.slice(inicio, inicio + LIMITE_PEDIDOS_POR_PAGINA)

    const somaTotal = listaFiltrada.reduce((acc, o) => {
        if (o.status === 'Cancelado' || o.status === 'Não Confirmado' || o.is_draft) return acc
        return acc + Number(o.total_amount || 0)
    }, 0)

    if (PDV_PEDIDOS_RESUMO_QTD) {
        PDV_PEDIDOS_RESUMO_QTD.textContent = `${totalRegistros} ${totalRegistros === 1 ? 'pedido' : 'pedidos'}`
    }
    if (PDV_PEDIDOS_RESUMO_TOTAL) {
        PDV_PEDIDOS_RESUMO_TOTAL.textContent = `Total: ${formatarMoeda(somaTotal)}`
    }
    if (PDV_PAG_INDICATOR) {
        PDV_PAG_INDICATOR.textContent = `Página ${paginaPedidosAtual} de ${totalPaginas}`
    }
    if (BTN_PDV_PAG_ANTERIOR) BTN_PDV_PAG_ANTERIOR.disabled = paginaPedidosAtual <= 1
    if (BTN_PDV_PAG_PROXIMA) BTN_PDV_PAG_PROXIMA.disabled = paginaPedidosAtual >= totalPaginas

    const fatiaReal = fatia.filter((o) => !o.is_draft)
    if (PDV_PEDIDOS_SELECIONAR_TODOS) {
        const todosMarcados = fatiaReal.length > 0 && fatiaReal.every((o) => pedidosSelecionadosLote.has(Number(o.id)))
        PDV_PEDIDOS_SELECIONAR_TODOS.checked = todosMarcados
    }

    if (fatia.length === 0) {
        const trVazio = document.createElement('tr')
        const tdVazio = document.createElement('td')
        tdVazio.setAttribute('colspan', '11')
        const boxVazio = document.createElement('div')
        boxVazio.className = 'pdv-empty-state'
        boxVazio.appendChild(
            criarTexto(
                'p',
                filtroModoEncomendasPdv
                    ? 'Nenhuma encomenda encontrada para este período.'
                    : 'Nenhum pedido encontrado para os filtros selecionados.',
                'pdv-empty-state__text'
            )
        )
        if (filtroModoEncomendasPdv) {
            const btnNovaEnc = criarTexto('button', '+ Nova Encomenda', 'btn-primary-solid')
            btnNovaEnc.type = 'button'
            btnNovaEnc.addEventListener('click', () => {
                abrirNovaComandaPdv({ orderType: 'delivery', origem: 'pedidos' })
                definirModoEncomendaComandaPdv(true)
            })
            boxVazio.appendChild(btnNovaEnc)
        }
        if (temFiltroAtivoPedidosPdv()) {
            const btnLimpar = criarTexto('button', 'Limpar filtros', 'btn-secondary-solid btn-limpar-filtros-pdv')
            btnLimpar.type = 'button'
            btnLimpar.setAttribute('id', 'btnPdvLimparFiltrosTabela')
            btnLimpar.addEventListener('click', limparTodosFiltrosPedidosPdv)
            boxVazio.appendChild(btnLimpar)
        }
        tdVazio.appendChild(boxVazio)
        trVazio.appendChild(tdVazio)
        PDV_PEDIDOS_TABELA_BODY.appendChild(trVazio)
        pedidoSelecionadoListaId = null
        atualizarBotoesAcaoPedidoLista()
        return
    }

    for (const order of fatia) {
        const tr = document.createElement('tr')
        const ehRascunho = Boolean(order.is_draft)
        const oid = String(order.id)
        const orderIdNum = ehRascunho ? null : Number(order.id)
        tr.dataset.orderId = oid
        tr.setAttribute('data-order-id', oid)
        if (ehRascunho) {
            tr.classList.add('is-draft')
            tr.dataset.draftId = oid
            tr.setAttribute('data-draft-id', oid)
        }
        if (String(pedidoSelecionadoListaId) === oid) {
            tr.classList.add('is-selected')
        }
        if (!ehRascunho && pedidoDestaqueSseId !== null && Number(order.id) === Number(pedidoDestaqueSseId)) {
            tr.classList.add('is-highlight-sse')
        }

        const tdCheck = document.createElement('td')
        tdCheck.className = 'col-check'
        const chk = document.createElement('input')
        chk.type = 'checkbox'
        chk.className = 'pdv-row-check'
        chk.disabled = ehRascunho
        chk.checked = !ehRascunho && pedidosSelecionadosLote.has(orderIdNum)
        chk.setAttribute('aria-label', ehRascunho ? `Rascunho ${oid}` : `Selecionar pedido ${oid}`)
        chk.addEventListener('click', (evento) => {
            if (evento && typeof evento.stopPropagation === 'function') evento.stopPropagation()
        })
        chk.addEventListener('change', () => {
            if (ehRascunho) return
            if (chk.checked) {
                pedidosSelecionadosLote.add(orderIdNum)
            } else {
                pedidosSelecionadosLote.delete(orderIdNum)
            }
            if (PDV_PEDIDOS_SELECIONAR_TODOS) {
                PDV_PEDIDOS_SELECIONAR_TODOS.checked = fatiaReal.length > 0 && fatiaReal.every((o) => pedidosSelecionadosLote.has(Number(o.id)))
            }
            atualizarBotoesAcaoPedidoLista()
        })
        tdCheck.appendChild(chk)

        const tdId = criarTexto('td', ehRascunho ? `Rascunho #${order.draft_seq || 1}` : `#${order.id}`, 'order-money')
        const tdData = criarTexto('td', formatarDataHoraBrtPedido(order.order_date || order.createdAt))

        const tdSla = document.createElement('td')
        const slaInfo = calcularSlaPedido(order)
        tdSla.appendChild(criarTexto('span', slaInfo.texto, slaInfo.classe))

        const tdCli = document.createElement('td')
        const cliBox = document.createElement('div')
        cliBox.className = 'td-cliente-cell'
        const custName = (order.Customer && order.Customer.name) || `Cliente #${order.customer_id || '-'}`
        cliBox.appendChild(criarTexto('strong', custName))
        let detalheCli = 'Sem telefone'
        if (ehRascunho) {
            detalheCli = 'Salvo localmente (não confirmado)'
        } else if (order.order_type === 'dine_in' && order.table_number) {
            detalheCli = `Mesa ${String(order.table_number).padStart(2, '0')}`
        } else if (order.Customer && order.Customer.phone) {
            detalheCli = order.Customer.phone
        }
        cliBox.appendChild(criarTexto('span', detalheCli, 'td-sub'))
        tdCli.appendChild(cliBox)

        const tdOrigem = document.createElement('td')
        const origInfo = traduzirOrigemPedido(order.origin)
        tdOrigem.appendChild(criarTexto('span', origInfo.texto, origInfo.classe))

        const tdTipo = document.createElement('td')
        tdTipo.appendChild(criarTexto('div', traduzirTipoPedidoPdv(order.order_type)))
        if (order.is_preorder) {
            const horarioEnc = formatarAgendamentoCurtoBrtPdv(order.scheduled_for)
            const textoBadgeEnc = horarioEnc ? `ENCOMENDA · ${horarioEnc}` : 'ENCOMENDA · Sem data'
            tdTipo.appendChild(criarTexto('span', textoBadgeEnc, 'pdv-preorder-badge order-money'))
        }

        const tdStatus = document.createElement('td')
        const statusTexto = String(order.status || 'Em preparo')
        tdStatus.appendChild(criarTexto('span', statusTexto, obterClasseStatusPedido(statusTexto)))

        const tdPago = document.createElement('td')
        const pagoFlag = order.paid === true
        const badgePago = criarTexto('span', pagoFlag ? 'Sim' : 'Não', `badge-pago ${pagoFlag ? 'is-sim' : 'is-nao'}`)
        tdPago.appendChild(badgePago)

        const tdTotal = criarTexto('td', formatarMoeda(order.total_amount), 'col-right order-money')

        const tdAcoes = document.createElement('td')
        tdAcoes.className = 'col-actions'
        const acoesWrap = document.createElement('div')
        acoesWrap.className = 'pdv-row-actions'
        if (!ehRascunho && order.status !== 'Cancelado' && order.status !== 'Entregue') {
            let labelAv = 'Entregue'
            if (order.is_preorder && order.status === 'Pendente') {
                labelAv = 'Confirmar'
            } else if (order.is_preorder && order.status === 'Confirmado') {
                labelAv = 'Enviar p/ Preparo'
            } else if (order.status === 'Pendente' || order.status === 'Confirmado') {
                labelAv = 'Iniciar'
            } else if (order.status === 'Em preparo') {
                labelAv = order.order_type === 'delivery' ? 'Despachar' : 'Pronto'
            }
            const btnAv = criarTexto('button', labelAv, 'btn-row-quick btn-row-quick--primary btn-row-avancar')
            btnAv.type = 'button'
            btnAv.setAttribute('data-acao-status', String(order.status || ''))
            btnAv.addEventListener('click', (evento) => {
                if (evento && typeof evento.stopPropagation === 'function') evento.stopPropagation()
                avancarStatusPedidoListaRapidoPdv(order)
            })
            acoesWrap.appendChild(btnAv)
        }
        if (!ehRascunho && order.paid !== true && order.status !== 'Cancelado') {
            const btnCob = criarTexto('button', 'Cobrar', 'btn-row-quick btn-row-quick--pay btn-row-cobrar')
            btnCob.type = 'button'
            btnCob.addEventListener('click', (evento) => {
                if (evento && typeof evento.stopPropagation === 'function') evento.stopPropagation()
                cobrarPedidoDiretoPdv(order)
            })
            acoesWrap.appendChild(btnCob)
        }
        if (!ehRascunho) {
            const btnImp = criarTexto('button', 'Imprimir', 'btn-row-quick btn-row-imprimir')
            btnImp.type = 'button'
            btnImp.addEventListener('click', (evento) => {
                if (evento && typeof evento.stopPropagation === 'function') evento.stopPropagation()
                imprimirPedidoIdDiretoPdv(order.id)
            })
            acoesWrap.appendChild(btnImp)
        }
        tdAcoes.appendChild(acoesWrap)

        tr.append(tdCheck, tdId, tdData, tdSla, tdCli, tdOrigem, tdTipo, tdStatus, tdPago, tdTotal, tdAcoes)
        tr.addEventListener('click', () => {
            pedidoSelecionadoListaId = ehRascunho ? oid : orderIdNum
            renderizarTabelaPedidosDoDia()
            atualizarBotoesAcaoPedidoLista()
            if (!ehRascunho) {
                abrirDrawerPedidoPdv(order)
            } else {
                fecharDrawerPedidoPdv()
            }
        })
        tr.addEventListener('dblclick', () => {
            pedidoSelecionadoListaId = ehRascunho ? oid : orderIdNum
            atualizarBotoesAcaoPedidoLista()
            abrirEditarPedidoSelecionado()
        })
        PDV_PEDIDOS_TABELA_BODY.appendChild(tr)
    }
    atualizarBotoesAcaoPedidoLista()
}

async function despacharPedidoSelecionadoLista() {
    if (!pedidoSelecionadoListaId || acaoListaEmAndamento) return
    acaoListaEmAndamento = true
    atualizarBotoesAcaoPedidoLista()
    mostrarMensagemElemento(MENSAGEM_PDV_PEDIDOS, '', null)

    const res = await requisicaoApi(`/pedidos/${Number(pedidoSelecionadoListaId)}/despachar`, {
        method: 'PATCH',
        comAuth: true,
        body: {},
    })
    acaoListaEmAndamento = false
    if (!res.ok) {
        atualizarBotoesAcaoPedidoLista()
        mostrarMensagemElemento(MENSAGEM_PDV_PEDIDOS, res.erro || 'Não foi possível despachar o pedido.', 'erro')
        return
    }
    await carregarPedidosDoDia()
    mostrarMensagemElemento(MENSAGEM_PDV_PEDIDOS, `Pedido #${pedidoSelecionadoListaId} despachado com sucesso.`, 'sucesso')
}

async function imprimirPedidoSelecionadoLista() {
    if (!pedidoSelecionadoListaId || acaoListaEmAndamento) return
    acaoListaEmAndamento = true
    atualizarBotoesAcaoPedidoLista()
    mostrarMensagemElemento(MENSAGEM_PDV_PEDIDOS, '', null)

    const pedidoSelecionado = pedidosListaCache.find(
        (p) => Number(p.id) === Number(pedidoSelecionadoListaId)
    )
    let tipoTicketLista = 'both'
    if (pedidoSelecionado && pedidoSelecionado.order_type === 'dine_in') {
        tipoTicketLista = 'kitchen'
    }

    const res = await requisicaoApi(`/pedidos/${Number(pedidoSelecionadoListaId)}/imprimir`, {
        method: 'POST',
        comAuth: true,
        body: { ticketType: tipoTicketLista, reprint: true },
    })
    acaoListaEmAndamento = false
    atualizarBotoesAcaoPedidoLista()
    if (!res.ok) {
        mostrarMensagemElemento(MENSAGEM_PDV_PEDIDOS, res.erro || 'Não foi possível enviar para impressão.', 'erro')
        return
    }
    mostrarMensagemElemento(MENSAGEM_PDV_PEDIDOS, `Impressão solicitada para o pedido #${pedidoSelecionadoListaId}.`, 'sucesso')
}

async function imprimirPreContaMesaPdv(tableNumber) {
    const numMesa = Number(tableNumber)
    if (!Number.isInteger(numMesa) || numMesa < 1 || imprimindoPreContaMesasPdv.has(numMesa)) return
    imprimindoPreContaMesasPdv.add(numMesa)
    mostrarMensagemElemento(MENSAGEM_PDV_MESAS, '', null)
    try {
        const res = await requisicaoApi(`/pedidos/mesa/${numMesa}/imprimir-pre-conta`, {
            method: 'POST',
            comAuth: true,
        })
        if (!res.ok) {
            mostrarMensagemElemento(
                MENSAGEM_PDV_MESAS,
                res.erro || `Não foi possível imprimir a pré-conta da Mesa ${String(numMesa).padStart(2, '0')}.`,
                'erro'
            )
            return
        }
        mostrarMensagemElemento(
            MENSAGEM_PDV_MESAS,
            `Pré-conta consolidada da Mesa ${String(numMesa).padStart(2, '0')} (Não pago) enviada para impressão.`,
            'sucesso'
        )
    } finally {
        imprimindoPreContaMesasPdv.delete(numMesa)
    }
}

async function imprimirComandaMesaPdv(orderId, tableNumber) {
    const oid = Number(orderId)
    if (!Number.isInteger(oid) || oid < 1 || imprimindoMesaIdsPdv.has(oid)) return
    imprimindoMesaIdsPdv.add(oid)
    mostrarMensagemElemento(MENSAGEM_PDV_MESAS, '', null)
    try {
        const res = await requisicaoApi(`/pedidos/${oid}/imprimir`, {
            method: 'POST',
            comAuth: true,
            body: { ticketType: 'kitchen', reprint: true },
        })
        if (!res.ok) {
            mostrarMensagemElemento(
                MENSAGEM_PDV_MESAS,
                res.erro || `Não foi possível reimprimir a comanda da Mesa ${String(tableNumber).padStart(2, '0')}.`,
                'erro'
            )
            return
        }
        mostrarMensagemElemento(
            MENSAGEM_PDV_MESAS,
            `Comanda completa #${oid} da Mesa ${String(tableNumber).padStart(2, '0')} enviada para impressão.`,
            'sucesso'
        )
    } finally {
        imprimindoMesaIdsPdv.delete(oid)
    }
}

async function finalizarPedidosEmLoteLista() {
    let ids = Array.from(pedidosSelecionadosLote)
    if (ids.length === 0 && pedidoSelecionadoListaId && !ehRascunhoIdPdv(pedidoSelecionadoListaId)) {
        ids = [Number(pedidoSelecionadoListaId)]
    }
    if (ids.length === 0 || acaoListaEmAndamento) return
    acaoListaEmAndamento = true
    atualizarBotoesAcaoPedidoLista()
    mostrarMensagemElemento(MENSAGEM_PDV_PEDIDOS, '', null)

    let concluidos = 0
    const concluidosIds = []
    for (const id of ids) {
        const res = await requisicaoApi(`/pedidos/${Number(id)}`, {
            method: 'PUT',
            comAuth: true,
            body: { status: 'Entregue', skip_auto_print: true },
        })
        if (res.ok) {
            concluidos += 1
            concluidosIds.push(Number(id))
            pedidosSelecionadosLote.delete(id)
        }
    }

    acaoListaEmAndamento = false
    await carregarPedidosDoDia()
    if (drawerPedidoAtualId && concluidosIds.includes(Number(drawerPedidoAtualId))) {
        const atualizado = pedidosListaCache.find((o) => Number(o.id) === Number(drawerPedidoAtualId))
        if (atualizado) abrirDrawerPedidoPdv(atualizado)
    }
    if (concluidos === 0) {
        mostrarMensagemElemento(MENSAGEM_PDV_PEDIDOS, 'Não foi possível concluir os pedidos selecionados.', 'erro')
        return
    }
    if (concluidos === 1) {
        mostrarMensagemElemento(
            MENSAGEM_PDV_PEDIDOS,
            `Pedido #${concluidosIds[0]} concluído e marcado como Entregue.`,
            'sucesso'
        )
        return
    }
    mostrarMensagemElemento(
        MENSAGEM_PDV_PEDIDOS,
        `${concluidos} pedidos concluídos e marcados como Entregue.`,
        'sucesso'
    )
}

async function carregarPedidosDoDia() {
    mostrarMensagemElemento(MENSAGEM_PDV_PEDIDOS, '', null)
    const params = new URLSearchParams()
    const busca = lerTexto(PDV_PEDIDOS_BUSCA)
    if (busca) params.set('search', busca)

    if (filtroModoEncomendasPdv) {
        params.set('is_preorder', 'true')
        params.set('preorder_scope', filtroSubEscopoEncomendaPdv || 'today')
        const rotulosEscopo = {
            today: 'Encomendas · De Hoje',
            upcoming: 'Encomendas · Próximas',
            active: 'Encomendas · Todas Ativas',
        }
        if (PDV_PEDIDOS_PERIODO_BADGE) {
            PDV_PEDIDOS_PERIODO_BADGE.textContent = rotulosEscopo[filtroSubEscopoEncomendaPdv] || 'Encomendas'
        }
    } else {
        const periodo = PDV_PERIODO_SELECT ? PDV_PERIODO_SELECT.value : 'today'
        if (periodo === 'hours') {
            const hrs = Math.min(Math.max(Number(PDV_HORAS_INPUT ? PDV_HORAS_INPUT.value : 6) || 6, 1), 72)
            params.set('hours', String(hrs))
            if (PDV_PEDIDOS_PERIODO_BADGE) PDV_PEDIDOS_PERIODO_BADGE.textContent = `Últimas ${hrs}h`
        } else if (periodo === 'date') {
            const dt = lerTexto(PDV_DATA_INPUT)
            if (dt) {
                params.set('date', dt)
                if (PDV_PEDIDOS_PERIODO_BADGE) PDV_PEDIDOS_PERIODO_BADGE.textContent = dt
            }
        } else {
            params.set('scope', 'today')
            if (PDV_PEDIDOS_PERIODO_BADGE) PDV_PEDIDOS_PERIODO_BADGE.textContent = 'Hoje'
        }
    }
    atualizarControlesFiltroEncomendasPdv()

    const jaCarregandoTodasEncomendas = filtroModoEncomendasPdv && filtroSubEscopoEncomendaPdv === 'active' && !busca
    const promLista = requisicaoApi(`/pedidos?${params.toString()}`, { method: 'GET', comAuth: true })
    const promKpiEnc = jaCarregandoTodasEncomendas
        ? Promise.resolve(null)
        : requisicaoApi('/pedidos?is_preorder=true&preorder_scope=active', { method: 'GET', comAuth: true })
    const [res, resKpiEnc] = await Promise.all([promLista, promKpiEnc])
    if (!res.ok) {
        mostrarMensagemElemento(MENSAGEM_PDV_PEDIDOS, res.erro || 'Não foi possível carregar os pedidos.', 'erro')
        return
    }
    pedidosListaCache = extrairLista(res.dados)
    if (jaCarregandoTodasEncomendas) {
        totalEncomendasAtivasKpiPdv = pedidosListaCache.length
    } else if (resKpiEnc && resKpiEnc.ok) {
        totalEncomendasAtivasKpiPdv = extrairLista(resKpiEnc.dados).length
    }
    renderizarTabelaPedidosDoDia()
    if (vistaAtualPdv === 'kds') {
        renderizarKdsPdv()
    }
}

function abrirNovaComandaPdv({ orderType = 'delivery', tableNumber = '', origem = 'pedidos' } = {}) {
    pedidoEmEdicaoId = null
    vistaRetornoComandaPdv = origem === 'mesas' ? 'mesas' : 'pedidos'
    resetarComandaPdv()
    if (PDV_NUMERO_PEDIDO_HEADER) {
        PDV_NUMERO_PEDIDO_HEADER.textContent = '#Novo'
    }
    if (PDV_COMANDA_TITULO_TOPO) {
        PDV_COMANDA_TITULO_TOPO.textContent = 'Novo Pedido · PDV Shima Sushi'
    }
    if (PDV_MODALIDADE) {
        PDV_MODALIDADE.value = orderType
    }
    if (orderType === 'dine_in' && tableNumber && PDV_MESA) {
        const mesaFmt = /^\d+$/.test(String(tableNumber)) ? String(tableNumber).padStart(2, '0') : String(tableNumber)
        PDV_MESA.value = String(tableNumber)
        if (PDV_NUMERO_MESA_HEADER) PDV_NUMERO_MESA_HEADER.textContent = mesaFmt
    }
    atualizarBadgePagoComandaPdv(false)
    atualizarVisibilidadeModalidadePdv()
    atualizarPreviewTotalPdv()
    alternarVistaPdv('comanda')
}

async function abrirEditarPedidoPorId(orderId, origem = 'pedidos', opcoes = {}) {
    if (!orderId) return
    const alvoMensagem = origem === 'mesas' ? MENSAGEM_PDV_MESAS : MENSAGEM_PDV_PEDIDOS
    const res = await requisicaoApi(`/pedidos/${Number(orderId)}`, {
        method: 'GET',
        comAuth: true,
    })
    if (!res.ok || !res.dados) {
        mostrarMensagemElemento(alvoMensagem, res.erro || 'Não foi possível carregar o pedido.', 'erro')
        return
    }
    const order = res.dados
    vistaRetornoComandaPdv = origem === 'mesas' ? 'mesas' : 'pedidos'
    restaurandoComandaPdv = true
    try {
        resetarComandaPdv()
        pedidoEmEdicaoId = Number(order.id)
        pedidoEmEdicaoPagoOriginalPdv = order.paid === true
        pedidoEmEdicaoTotalOriginalPdv = Number(order.total_amount || 0)
        pedidoEmEdicaoMetodoOriginalPdv = String(order.payment_method || 'Pix')
        pedidoEmEdicaoPagamentosPreCarregadosPdv = false
        atualizarBadgeStatusComandaPdv(String(order.status || 'Em preparo'))
        atualizarBadgePagoComandaPdv(order.paid === true)
        if (BTN_PDV_CANCELAR_RASCUNHO_COMANDA) {
            BTN_PDV_CANCELAR_RASCUNHO_COMANDA.hidden = true
        }
        if (PDV_NUMERO_PEDIDO_HEADER) {
            PDV_NUMERO_PEDIDO_HEADER.textContent = `#${order.id}`
        }
        if (PDV_COMANDA_TITULO_TOPO) {
            PDV_COMANDA_TITULO_TOPO.textContent = `Editando Pedido #${order.id} · PDV Shima Sushi`
        }
        if (order.Customer) {
            selecionarClientePdv(order.Customer, {
                preservarEntrega: true,
                addressIdSelecionar: order.address_id,
            })
        } else if (order.customer_id) {
            selecionarClientePdv(
                { id: order.customer_id, name: `Cliente #${order.customer_id}`, phone: null },
                { preservarEntrega: true, addressIdSelecionar: order.address_id }
            )
        }
        if (PDV_MODALIDADE && order.order_type) {
            PDV_MODALIDADE.value = order.order_type
        }
        if (order.order_type === 'delivery') {
            taxaEntregaPdvCalculada = Number(order.delivery_fee || 0)
            taxaEntregaACombinarPdv = Boolean(order.delivery_fee_to_be_arranged)
            if (order.deliveryAddressRecord) {
                enderecoAtualPdv = order.deliveryAddressRecord
            }
            if (PDV_SELECT_ENDERECO && order.address_id) {
                const alvoAddrStr = String(order.address_id)
                const opcoesAtual = Array.from(PDV_SELECT_ENDERECO.querySelectorAll('option'))
                const jaTemOpcao = opcoesAtual.some((opt) => opt.value === alvoAddrStr)
                if (!jaTemOpcao) {
                    const optSalvo = document.createElement('option')
                    optSalvo.value = alvoAddrStr
                    optSalvo.textContent = order.delivery_address || `Endereço #${alvoAddrStr}`
                    PDV_SELECT_ENDERECO.appendChild(optSalvo)
                }
                PDV_SELECT_ENDERECO.value = alvoAddrStr
                ultimoEnderecoSelecionadoIdPdv = alvoAddrStr
            }
            if (PDV_TAXA_INFO) {
                if (taxaEntregaACombinarPdv) {
                    PDV_TAXA_INFO.textContent = 'Taxa de entrega: A combinar para este endereço.'
                } else if (taxaEntregaPdvCalculada > 0) {
                    PDV_TAXA_INFO.textContent = `Taxa de entrega do pedido: ${formatarMoeda(taxaEntregaPdvCalculada)}`
                }
            }
            renderizarSelectMotoboyPdv(order.courier_id ? Number(order.courier_id) : null)
        }
        if (PDV_MESA && order.table_number) {
            PDV_MESA.value = String(order.table_number)
        }
        if (PDV_NUMERO_MESA_HEADER) {
            PDV_NUMERO_MESA_HEADER.textContent =
                order.order_type === 'dine_in' && order.table_number
                    ? String(order.table_number).padStart(2, '0')
                    : '01'
        }
        if (PDV_OBSERVACOES) {
            PDV_OBSERVACOES.value = order.notes || ''
        }
        pedidoEmEdicaoEraEncomendaPdv = Boolean(order.is_preorder)
        if (order.is_preorder && order.order_type !== 'dine_in') {
            const { data: dataEnc, hora: horaEnc } = extrairDataHoraBrtDeIsoPdv(order.scheduled_for)
            if (PDV_ENCOMENDA_DATA) PDV_ENCOMENDA_DATA.value = dataEnc
            if (PDV_ENCOMENDA_HORA) PDV_ENCOMENDA_HORA.value = horaEnc
            if (PDV_ENCOMENDA_NOTA) PDV_ENCOMENDA_NOTA.value = String(order.preorder_note || '')
            definirModoEncomendaComandaPdv(true, { silencioso: true, preservarCampos: true })
        } else {
            definirModoEncomendaComandaPdv(false, { silencioso: true })
        }
        const descontoSalvo = Number(order.discount_amount || 0)
        descontoEditadoOriginalPdv = descontoSalvo > 0 ? descontoSalvo : 0
        descontoPagamentoPdv = { tipo: 'amount', valor: descontoEditadoOriginalPdv }
        sincronizarCamposDescontoPdv()

        const jaImpresso = Boolean(order.printed_at)
        const itens = Array.isArray(order.order_items) ? order.order_items : []
        for (const row of itens) {
            const menu = row.menuItem || menuItemsEmCache.find((m) => Number(m.id) === Number(row.menu_item_id))
            const custInfo = extrairCustomizacoesEResumoDeOrderItemPdv(row, menu)
            comandaPdvItens.push({
                tipo: 'menu',
                id: Number(row.menu_item_id),
                name: (menu && menu.name) || `Item #${row.menu_item_id}`,
                price: custInfo.baseMenuPrice,
                unitExtraPrice: custInfo.unitExtraPrice,
                step: 1,
                stock: menu && menu.stock !== undefined ? menu.stock : null,
                quantity: Number(row.quantity || 1),
                notes: row.notes || '',
                addons: [],
                customizations: custInfo.customizations,
                customizationsResumo: custInfo.customizationsResumo,
                impressoNoServidor: jaImpresso,
            })
        }

        const unidadesPedido = Array.isArray(order.unit_items) ? order.unit_items : []
        for (const u of unidadesPedido) {
            const unitRef = unidadesEmCache.find((item) => Number(item.id) === Number(u.unit_id))
            comandaPdvItens.push({
                tipo: 'unit',
                id: Number(u.unit_id),
                name: u.name || (unitRef && unitRef.name) || `Peça #${u.unit_id}`,
                price: Number(u.unit_price || (unitRef && unitRef.price) || 0),
                unitExtraPrice: 0,
                step: unitRef ? obterPassoUnit(unitRef) : 1,
                stock: null,
                quantity: Number(u.quantity || 1),
                notes: '',
                addons: [],
                customizations: [],
                customizationsResumo: [],
                impressoNoServidor: jaImpresso,
            })
        }

        const addonsPedido =
            Array.isArray(order.order_addons) && order.order_addons.length > 0
                ? order.order_addons
                : Array.isArray(order.addons)
                  ? order.addons
                  : []
        for (const a of addonsPedido) {
            comandaPdvItens.push({
                tipo: 'addon',
                id: Number(a.catalog_option_id || 0),
                catalog_option_id: a.catalog_option_id ? Number(a.catalog_option_id) : null,
                name: a.name || 'Adicional',
                price: Number(a.unit_price || a.price || 0),
                unitExtraPrice: 0,
                step: 1,
                stock: null,
                quantity: Number(a.quantity || 1),
                notes: '',
                addons: [],
                customizations: [],
                customizationsResumo: [],
                impressoNoServidor: jaImpresso,
            })
        }

        atualizarVisibilidadeModalidadePdv()
        renderizarComandaPdv()
        atualizarPreviewTotalPdv()
    } finally {
        restaurandoComandaPdv = false
    }
    alternarVistaPdv('comanda')
    if (opcoes && opcoes.abrirPagamento) {
        abrirModalPagamentoPdv()
        return
    }
    if (opcoes && opcoes.focarBuscaItem && PDV_BUSCA_ITEM && typeof PDV_BUSCA_ITEM.focus === 'function') {
        PDV_BUSCA_ITEM.focus()
    }
}

function abrirRascunhoPorId(draftId) {
    const rasc = lerRascunhosPdv().find((r) => r.draft_id === draftId)
    if (!rasc) {
        mostrarMensagemElemento(MENSAGEM_PDV_PEDIDOS, 'Rascunho não encontrado.', 'erro')
        renderizarTabelaPedidosDoDia()
        return
    }
    vistaRetornoComandaPdv = 'pedidos'
    let rascunhoAutocurado = false
    restaurandoComandaPdv = true
    try {
        resetarComandaPdv()
        pedidoEmEdicaoId = null
        rascunhoAtivoIdPdv = rasc.draft_id
        rascunhoAtivoSeqPdv = Number(rasc.draft_seq || 1)
        if (PDV_NUMERO_PEDIDO_HEADER) {
            PDV_NUMERO_PEDIDO_HEADER.textContent = `Rascunho #${rascunhoAtivoSeqPdv}`
        }
        if (PDV_COMANDA_TITULO_TOPO) {
            PDV_COMANDA_TITULO_TOPO.textContent = `Rascunho #${rascunhoAtivoSeqPdv} (Não Confirmado) — PDV Shima Sushi`
        }
        if (BTN_PDV_CANCELAR_RASCUNHO_COMANDA) {
            BTN_PDV_CANCELAR_RASCUNHO_COMANDA.hidden = false
        }
        if (rasc.customer && rasc.customer.id !== undefined && rasc.customer.id !== null) {
            selecionarClientePdv(
                { id: Number(rasc.customer.id), name: String(rasc.customer.name || 'Cliente'), phone: null },
                { preservarEntrega: true, addressIdSelecionar: rasc.address_id }
            )
        }
        atualizarBadgeStatusComandaPdv('Não Confirmado')
        atualizarBadgePagoComandaPdv(false)
        const mod = rasc.order_type || 'delivery'
        if (PDV_MODALIDADE) PDV_MODALIDADE.value = mod
        if (mod === 'delivery') {
            taxaEntregaPdvCalculada = Number(rasc.delivery_fee || 0)
            taxaEntregaACombinarPdv = Boolean(rasc.delivery_fee_to_be_arranged)
            if (PDV_SELECT_ENDERECO && rasc.address_id) {
                const alvoStr = String(rasc.address_id)
                const opt = document.createElement('option')
                opt.value = alvoStr
                opt.textContent = `Endereço #${alvoStr}`
                PDV_SELECT_ENDERECO.appendChild(opt)
                PDV_SELECT_ENDERECO.value = alvoStr
                ultimoEnderecoSelecionadoIdPdv = alvoStr
            }
        }
        if (PDV_MESA && rasc.table_number) {
            PDV_MESA.value = String(rasc.table_number)
        }
        if (PDV_NUMERO_MESA_HEADER) {
            PDV_NUMERO_MESA_HEADER.textContent =
                mod === 'dine_in' && rasc.table_number
                    ? String(rasc.table_number).padStart(2, '0')
                    : '01'
        }
        if (PDV_OBSERVACOES) PDV_OBSERVACOES.value = String(rasc.notes || '')
        if (rasc.is_preorder && mod !== 'dine_in') {
            if (PDV_ENCOMENDA_DATA) PDV_ENCOMENDA_DATA.value = String(rasc.scheduled_date || '')
            if (PDV_ENCOMENDA_HORA) PDV_ENCOMENDA_HORA.value = String(rasc.scheduled_time || '')
            if (PDV_ENCOMENDA_NOTA) PDV_ENCOMENDA_NOTA.value = String(rasc.preorder_note || '')
            definirModoEncomendaComandaPdv(true, { silencioso: true, preservarCampos: true })
        } else {
            definirModoEncomendaComandaPdv(false, { silencioso: true })
        }
        descontoPagamentoPdv = {
            tipo: rasc.discount_type === 'percent' ? 'percent' : 'amount',
            valor: Number(rasc.discount_value || 0),
        }
        sincronizarCamposDescontoPdv()

        const itensRasc = Array.isArray(rasc.items) ? rasc.items : []
        for (const it of itensRasc) {
            const infoTipo = resolverTipoEIdItemComandaPdv(it)
            if (infoTipo.healed) {
                rascunhoAutocurado = true
            }
            const tipoItem = infoTipo.tipo
            const idItem = infoTipo.id
            const menuRef = tipoItem === 'menu' ? menuItemsEmCache.find((m) => Number(m.id) === idItem) : null
            let extraRestaurado = Number(it.unitExtraPrice || 0)
            const custsRasc = Array.isArray(it.customizations) ? it.customizations : []
            if (!extraRestaurado && custsRasc.length > 0) {
                const infoCust = extrairCustomizacoesEResumoDeOrderItemPdv(
                    { unit_price: it.price, customizations: custsRasc },
                    menuRef || { name: it.name || it.nome || '', category: String(it.name || it.nome || '').toLowerCase().includes('yakisoba') ? 'Yakisoba' : '' }
                )
                extraRestaurado = infoCust.unitExtraPrice
            }
            comandaPdvItens.push({
                tipo: tipoItem,
                id: idItem,
                ...(infoTipo.catalog_option_id ? { catalog_option_id: infoTipo.catalog_option_id } : {}),
                name: String(it.name !== undefined ? it.name : (it.nome || 'Item')),
                price: Number(it.price !== undefined ? it.price : (it.precoUnitario || 0)),
                unitExtraPrice: Number(extraRestaurado.toFixed(2)),
                step: Number(it.step || 1),
                stock: it.stock !== undefined ? it.stock : null,
                quantity: Number(it.quantity !== undefined ? it.quantity : (it.quantidade || 1)),
                notes: String(it.notes !== undefined ? it.notes : (it.obs || '')),
                customizations: custsRasc.map((c) => ({ ...c })),
                customizationsResumo: Array.isArray(it.customizationsResumo) ? it.customizationsResumo.slice() : [],
                addons: Array.isArray(it.addons)
                    ? it.addons
                    : (Array.isArray(it.adicionais) ? it.adicionais : []),
            })
        }
        atualizarVisibilidadeModalidadePdv()
        renderizarComandaPdv()
        atualizarPreviewTotalPdv()
    } finally {
        restaurandoComandaPdv = false
    }
    if (rascunhoAutocurado) {
        sincronizarRascunhoComandaAtualPdv()
    }
    alternarVistaPdv('comanda')
}

async function abrirEditarPedidoSelecionado() {
    if (!pedidoSelecionadoListaId) return
    if (ehRascunhoIdPdv(pedidoSelecionadoListaId)) {
        abrirRascunhoPorId(pedidoSelecionadoListaId)
        return
    }
    await abrirEditarPedidoPorId(pedidoSelecionadoListaId, 'pedidos')
}

function cancelarRascunhoSelecionadoLista() {
    if (!ehRascunhoIdPdv(pedidoSelecionadoListaId)) return
    removerRascunhoPdvPorId(pedidoSelecionadoListaId)
    pedidoSelecionadoListaId = null
    renderizarTabelaPedidosDoDia()
    mostrarMensagemElemento(MENSAGEM_PDV_PEDIDOS, 'Rascunho cancelado e removido.', 'sucesso')
}

function cancelarRascunhoNaComanda() {
    if (!rascunhoAtivoIdPdv) return
    removerRascunhoPdvPorId(rascunhoAtivoIdPdv)
    resetarComandaPdv()
    alternarVistaPdv('pedidos')
    carregarPedidosDoDia()
    mostrarMensagemElemento(MENSAGEM_PDV_PEDIDOS, 'Rascunho cancelado e removido.', 'sucesso')
}

function alternarSubAbaCaixaPdv(aba) {
    subAbaCaixaAtual = aba
    if (PDV_CAIXA_SUB_ATUAL) PDV_CAIXA_SUB_ATUAL.hidden = aba !== 'atual'
    if (PDV_CAIXA_BALCAO_PANEL) PDV_CAIXA_BALCAO_PANEL.hidden = aba !== 'balcao'
    if (PDV_CAIXA_HISTORICO_PANEL) PDV_CAIXA_HISTORICO_PANEL.hidden = aba !== 'historico'

    const mapa = {
        atual: BTN_PDV_CAIXA_TAB_ATUAL,
        balcao: BTN_PDV_CAIXA_TAB_BALCAO,
        historico: BTN_PDV_CAIXA_TAB_HISTORICO,
    }
    for (const [k, btn] of Object.entries(mapa)) {
        if (!btn) continue
        const ativa = k === aba
        btn.classList.toggle('is-active', ativa)
        btn.setAttribute('aria-selected', ativa ? 'true' : 'false')
    }

    if (aba === 'historico') {
        carregarHistoricoCaixaPdv()
    }
}

function renderizarResumoMetodosCaixa(summary, movimentos) {
    if (!PDV_CAIXA_RESUMO_METODOS) return
    PDV_CAIXA_RESUMO_METODOS.replaceChildren()

    let porMetodo = summary && summary.entries_by_method && typeof summary.entries_by_method === 'object'
        ? { ...summary.entries_by_method }
        : {}

    if (Object.keys(porMetodo).length === 0 && Array.isArray(movimentos)) {
        porMetodo = {}
        for (const mov of movimentos) {
            if (mov.is_reversed || mov.type === 'initial' || mov.direction !== 'in') continue
            const mtd = String(mov.payment_method || 'Dinheiro').trim() || 'Dinheiro'
            porMetodo[mtd] = Number((Number(porMetodo[mtd] || 0) + Number(mov.amount || 0)).toFixed(2))
        }
    }

    const entradas = Object.entries(porMetodo).filter(([, valor]) => Number(valor) > 0)
    if (entradas.length === 0) {
        const vazio = criarTexto('div', 'Sem entradas registradas por forma', 'caixa-sum-method-row')
        PDV_CAIXA_RESUMO_METODOS.appendChild(vazio)
        return
    }

    for (const [metodo, valor] of entradas) {
        const row = document.createElement('div')
        row.className = 'caixa-sum-method-row'
        row.append(
            criarTexto('span', metodo),
            criarTexto('span', formatarMoeda(valor), 'order-money')
        )
        PDV_CAIXA_RESUMO_METODOS.appendChild(row)
    }
}

function atualizarPainelCaixaPdv() {
    const aberto = Boolean(caixaAtualEstado && (caixaAtualEstado.is_open || caixaAtualEstado.isOpen))
    const reg = (caixaAtualEstado && caixaAtualEstado.cashRegister) || null
    const summary = (caixaAtualEstado && caixaAtualEstado.summary) || {}
    const movimentos = (caixaAtualEstado && Array.isArray(caixaAtualEstado.movements) && caixaAtualEstado.movements) || []

    if (BTN_PDV_CAIXA_STATUS_PILL) {
        BTN_PDV_CAIXA_STATUS_PILL.classList.toggle('is-open', aberto)
        BTN_PDV_CAIXA_STATUS_PILL.classList.toggle('is-closed', !aberto)
        BTN_PDV_CAIXA_STATUS_PILL.textContent = aberto
            ? `Caixa Aberto · Din: ${formatarMoeda(summary.cash_balance || 0)} · Tudo: ${formatarMoeda(summary.total_balance || 0)}`
            : 'Caixa Fechado'
    }

    if (PDV_CAIXA_BALCAO_STATUS) {
        PDV_CAIXA_BALCAO_STATUS.textContent = aberto ? 'CAIXA LIVRE' : 'CAIXA FECHADO'
        PDV_CAIXA_BALCAO_STATUS.classList.toggle('is-closed', !aberto)
    }
    if (PDV_CAIXA_BALCAO_SUB) {
        PDV_CAIXA_BALCAO_SUB.textContent = aberto
            ? 'Aguardando início de venda no balcão'
            : 'Abra o caixa na aba "Caixa Atual" antes de cobrar vendas no balcão'
    }

    const statusCaixaModalEl = MODAL_PDV_PAGAMENTO ? MODAL_PDV_PAGAMENTO.querySelector('.payment-cash-status') : null
    if (statusCaixaModalEl) {
        statusCaixaModalEl.textContent = aberto ? 'Caixa aberto' : 'Caixa fechado (abra o caixa para cobrar)'
        statusCaixaModalEl.classList.toggle('is-closed', !aberto)
    }

    if (PDV_CAIXA_HEADER_BAR) {
        PDV_CAIXA_HEADER_BAR.classList.toggle('is-open', aberto)
        PDV_CAIXA_HEADER_BAR.classList.toggle('is-closed', !aberto)
    }
    if (PDV_CAIXA_HEADER_TITULO) {
        PDV_CAIXA_HEADER_TITULO.textContent = aberto ? `Caixa Aberto — #${reg ? reg.id : ''}` : 'Caixa Fechado'
    }
    if (PDV_CAIXA_HEADER_SUB) {
        PDV_CAIXA_HEADER_SUB.textContent = aberto && reg ? `Operador: ${reg.opened_by_name || 'Admin'}` : 'Nenhum turno aberto'
    }
    if (PDV_CAIXA_FECHADO_PANEL) PDV_CAIXA_FECHADO_PANEL.hidden = aberto
    if (PDV_CAIXA_ABERTO_PANEL) PDV_CAIXA_ABERTO_PANEL.hidden = !aberto
    if (BTN_PDV_FECHAR_CAIXA_F3) BTN_PDV_FECHAR_CAIXA_F3.hidden = !aberto

    if (!aberto) return

    if (PDV_CAIXA_INFO_OPERADOR) PDV_CAIXA_INFO_OPERADOR.textContent = (reg && reg.opened_by_name) || nomeAdminLogado || 'Admin'
    if (PDV_CAIXA_INFO_INICIAL) PDV_CAIXA_INFO_INICIAL.textContent = formatarMoeda(summary.initial_balance || 0)
    if (PDV_CAIXA_INFO_OBS) PDV_CAIXA_INFO_OBS.textContent = (reg && reg.notes) || '—'
    if (PDV_CAIXA_INFO_ABERTURA) PDV_CAIXA_INFO_ABERTURA.textContent = formatarDataHoraBrtPedido(reg && reg.opened_at) || 'Agora'
    if (PDV_CAIXA_RESUMO_INICIAL) PDV_CAIXA_RESUMO_INICIAL.textContent = formatarMoeda(summary.initial_balance || 0)
    if (PDV_CAIXA_RESUMO_ENTRADAS) PDV_CAIXA_RESUMO_ENTRADAS.textContent = formatarMoeda(summary.total_all_in || 0)
    if (PDV_CAIXA_RESUMO_SAIDAS) PDV_CAIXA_RESUMO_SAIDAS.textContent = formatarMoeda(summary.total_all_out || 0)
    if (PDV_CAIXA_RESUMO_DINHEIRO) PDV_CAIXA_RESUMO_DINHEIRO.textContent = formatarMoeda(summary.cash_balance || 0)
    if (PDV_CAIXA_RESUMO_TUDO) PDV_CAIXA_RESUMO_TUDO.textContent = formatarMoeda(summary.total_balance || 0)

    renderizarResumoMetodosCaixa(summary, movimentos)

    const buscaMov = lerTexto(PDV_CAIXA_BUSCA_MOV).toLowerCase()
    const filtroMetodo = PDV_CAIXA_FILTRO_METODO ? String(PDV_CAIXA_FILTRO_METODO.value || '').trim().toLowerCase() : ''

    const movimentosFiltrados = movimentos.filter((mov) => {
        if (buscaMov) {
            const desc = String(mov.description || '').toLowerCase()
            if (!desc.includes(buscaMov)) return false
        }
        if (filtroMetodo) {
            const mtd = String(mov.payment_method || 'Dinheiro').trim().toLowerCase()
            if (mtd !== filtroMetodo) return false
        }
        return true
    })

    if (PDV_CAIXA_MOVIMENTOS_BODY) {
        PDV_CAIXA_MOVIMENTOS_BODY.replaceChildren()
        if (movimentosFiltrados.length === 0) {
            const trVazio = document.createElement('tr')
            const tdVazio = document.createElement('td')
            tdVazio.setAttribute('colspan', '6')
            tdVazio.textContent = 'Nenhuma movimentação encontrada para o filtro.'
            trVazio.appendChild(tdVazio)
            PDV_CAIXA_MOVIMENTOS_BODY.appendChild(trVazio)
            return
        }

        for (const mov of movimentosFiltrados) {
            const tr = document.createElement('tr')
            const tdDt = criarTexto('td', formatarDataHoraBrtPedido(mov.createdAt) || '—')
            const descLabel = mov.is_reversed ? `${mov.description} (ESTORNADO)` : String(mov.description || '')
            const tdDesc = criarTexto('td', descLabel)
            const tdMtd = document.createElement('td')
            const metodoMovTexto = String(mov.payment_method || 'Dinheiro')
            const ehIfoodMov = metodoMovTexto.trim().toLowerCase() === 'ifood'
            tdMtd.appendChild(
                criarTexto('span', metodoMovTexto, ehIfoodMov ? 'origin-badge origin-badge--ifood' : 'origin-badge')
            )

            const tdEnt = criarTexto(
                'td',
                mov.direction === 'in' ? formatarMoeda(mov.amount) : '',
                'col-right order-money text-success'
            )
            const tdSai = criarTexto(
                'td',
                mov.direction === 'out' ? formatarMoeda(mov.amount) : '',
                'col-right order-money text-danger'
            )
            const tdAc = document.createElement('td')
            if (mov.type !== 'initial') {
                const btnDel = criarTexto('button', 'Excluir', 'btn-secondary-solid btn-excluir-mov')
                btnDel.type = 'button'
                btnDel.addEventListener('click', async () => {
                    const resDel = await requisicaoApi(`/cash-register/movements/${Number(mov.id)}`, {
                        method: 'DELETE',
                        comAuth: true,
                    })
                    if (!resDel.ok) {
                        mostrarMensagemElemento(MENSAGEM_PDV_CAIXA, resDel.erro || 'Não foi possível excluir.', 'erro')
                        return
                    }
                    await carregarEstadoCaixaPdv()
                })
                tdAc.appendChild(btnDel)
            }
            tr.append(tdDt, tdDesc, tdMtd, tdEnt, tdSai, tdAc)
            PDV_CAIXA_MOVIMENTOS_BODY.appendChild(tr)
        }
    }
}

function sincronizarOpcaoIfoodMovimento() {
    if (!PDV_MOV_METODO) return
    const ehSaida = Boolean(PDV_MOV_TIPO && PDV_MOV_TIPO.value === 'out')
    const optIfood = PDV_MOV_METODO.querySelector('option[value="iFood"]')
    if (optIfood) {
        optIfood.disabled = ehSaida
    }
    if (ehSaida && PDV_MOV_METODO.value === 'iFood') {
        PDV_MOV_METODO.value = 'Dinheiro'
    }
}

function abrirLancamentoRapidoCaixa(direcao, metodoPreferido = null) {
    if (FORM_PDV_MOVIMENTO) FORM_PDV_MOVIMENTO.hidden = false
    const dirFinal = direcao === 'out' ? 'out' : 'in'
    if (PDV_MOV_TIPO) PDV_MOV_TIPO.value = dirFinal
    sincronizarOpcaoIfoodMovimento()
    if (PDV_MOV_METODO) {
        if (metodoPreferido === 'iFood' && dirFinal === 'in') {
            PDV_MOV_METODO.value = 'iFood'
        } else if (metodoPreferido) {
            PDV_MOV_METODO.value = metodoPreferido
        }
    }
    if (PDV_MOV_DESC) {
        if (metodoPreferido === 'iFood' && dirFinal === 'in') {
            PDV_MOV_DESC.setAttribute('placeholder', 'Ex: Fechamento iFood turno noite')
            if (!lerTexto(PDV_MOV_DESC)) {
                PDV_MOV_DESC.value = 'Fechamento iFood'
            }
        } else {
            PDV_MOV_DESC.setAttribute('placeholder', 'Descrição (ex: Troco extra)')
            if (lerTexto(PDV_MOV_DESC) === 'Fechamento iFood') {
                PDV_MOV_DESC.value = ''
            }
        }
    }
    if (PDV_MOV_VALOR && typeof PDV_MOV_VALOR.focus === 'function') PDV_MOV_VALOR.focus()
}

function imprimirCaixaPdv(classeModo) {
    if (!document.body || typeof window.print !== 'function') return
    document.body.classList.remove('print-caixa-resumo', 'print-caixa-mov')
    if (classeModo) document.body.classList.add(classeModo)
    window.print()
    if (classeModo) document.body.classList.remove(classeModo)
}

async function carregarHistoricoCaixaPdv() {
    if (!PDV_CAIXA_HISTORICO_BODY) return
    const res = await requisicaoApi('/cash-register/history?page=1&limit=20', {
        method: 'GET',
        comAuth: true,
    })
    if (!res.ok || !res.dados) {
        mostrarMensagemElemento(MENSAGEM_PDV_CAIXA, res.erro || 'Não foi possível carregar o histórico de caixas.', 'erro')
        return
    }
    const lista = Array.isArray(res.dados.data) ? res.dados.data : extrairLista(res.dados)
    PDV_CAIXA_HISTORICO_BODY.replaceChildren()
    if (lista.length === 0) {
        const tr = document.createElement('tr')
        const td = document.createElement('td')
        td.setAttribute('colspan', '8')
        td.textContent = 'Nenhum turno de caixa registrado.'
        tr.appendChild(td)
        PDV_CAIXA_HISTORICO_BODY.appendChild(tr)
        return
    }
    for (const reg of lista) {
        const tr = document.createElement('tr')
        const aberto = reg.status === 'open'
        const tdId = criarTexto('td', `#${reg.id}`, 'order-money')
        const tdOp = criarTexto('td', String(reg.opened_by_name || 'Admin'))
        const tdAb = criarTexto('td', formatarDataHoraBrtPedido(reg.opened_at) || '—')
        const tdFc = criarTexto('td', reg.closed_at ? formatarDataHoraBrtPedido(reg.closed_at) : '—')
        const tdIni = criarTexto('td', formatarMoeda(reg.initial_balance || 0), 'col-right order-money')
        const tdDin = criarTexto(
            'td',
            reg.closing_cash_balance !== null && reg.closing_cash_balance !== undefined
                ? formatarMoeda(reg.closing_cash_balance)
                : '—',
            'col-right order-money'
        )
        const tdTot = criarTexto(
            'td',
            reg.closing_total_balance !== null && reg.closing_total_balance !== undefined
                ? formatarMoeda(reg.closing_total_balance)
                : '—',
            'col-right order-money'
        )
        const tdSt = document.createElement('td')
        tdSt.appendChild(
            criarTexto('span', aberto ? 'Aberto' : 'Fechado', `badge-pago ${aberto ? 'is-sim' : 'is-nao'}`)
        )
        tr.append(tdId, tdOp, tdAb, tdFc, tdIni, tdDin, tdTot, tdSt)
        PDV_CAIXA_HISTORICO_BODY.appendChild(tr)
    }
}

async function carregarEstadoCaixaPdv() {
    const incRev = Boolean(PDV_CAIXA_MOSTRAR_ESTORNADOS && PDV_CAIXA_MOSTRAR_ESTORNADOS.checked)
    const res = await requisicaoApi(`/cash-register/current${incRev ? '?include_reversed=true' : ''}`, {
        method: 'GET',
        comAuth: true,
    })
    if (res.ok && res.dados) {
        caixaAtualEstado = res.dados
        atualizarPainelCaixaPdv()
    }
}

async function abrirCaixaPdv() {
    mostrarMensagemElemento(MENSAGEM_PDV_CAIXA, '', null)
    const val = parseValorMonetarioPdv(PDV_CAIXA_SALDO_INICIAL ? PDV_CAIXA_SALDO_INICIAL.value : '0')
    if (Number.isNaN(val) || val < 0) {
        mostrarMensagemElemento(MENSAGEM_PDV_CAIXA, 'Informe um saldo inicial válido (R$ 0,00 ou maior).', 'erro')
        return
    }
    const res = await requisicaoApi('/cash-register/open', {
        method: 'POST',
        comAuth: true,
        body: {
            initial_balance: val,
            notes: lerTexto(PDV_CAIXA_OBS_ABERTURA) || null,
        },
    })
    if (!res.ok) {
        mostrarMensagemElemento(MENSAGEM_PDV_CAIXA, res.erro || 'Não foi possível abrir o caixa.', 'erro')
        return
    }
    caixaAtualEstado = res.dados
    atualizarPainelCaixaPdv()
    mostrarMensagemElemento(MENSAGEM_PDV_CAIXA, 'Caixa aberto com sucesso!', 'sucesso')
}

async function salvarMovimentoCaixaPdv() {
    mostrarMensagemElemento(MENSAGEM_PDV_CAIXA, '', null)
    const dir = PDV_MOV_TIPO ? PDV_MOV_TIPO.value : 'in'
    const val = parseValorMonetarioPdv(PDV_MOV_VALOR ? PDV_MOV_VALOR.value : '')
    const desc = lerTexto(PDV_MOV_DESC)
    const mtd = PDV_MOV_METODO ? PDV_MOV_METODO.value : 'Dinheiro'
    if (Number.isNaN(val) || val <= 0 || !desc) {
        mostrarMensagemElemento(MENSAGEM_PDV_CAIXA, 'Informe valor maior que zero e descrição do lançamento.', 'erro')
        return
    }
    if (dir === 'out' && mtd === 'iFood') {
        mostrarMensagemElemento(MENSAGEM_PDV_CAIXA, 'Valores do iFood só podem ser lançados como entrada no caixa.', 'erro')
        return
    }
    const res = await requisicaoApi('/cash-register/movements', {
        method: 'POST',
        comAuth: true,
        body: { direction: dir, amount: val, description: desc, payment_method: mtd },
    })
    if (!res.ok) {
        mostrarMensagemElemento(MENSAGEM_PDV_CAIXA, res.erro || 'Erro ao lançar movimentação.', 'erro')
        return
    }
    if (PDV_MOV_VALOR) PDV_MOV_VALOR.value = ''
    if (PDV_MOV_DESC) PDV_MOV_DESC.value = ''
    if (FORM_PDV_MOVIMENTO) FORM_PDV_MOVIMENTO.hidden = true
    await carregarEstadoCaixaPdv()
    mostrarMensagemElemento(
        MENSAGEM_PDV_CAIXA,
        mtd === 'iFood'
            ? 'Entrada iFood registrada! O valor será consolidado no Dashboard do Admin ao fechar o caixa.'
            : 'Movimentação registrada com sucesso.',
        'sucesso'
    )
}

async function fecharCaixaPdv() {
    mostrarMensagemElemento(MENSAGEM_PDV_CAIXA, '', null)
    const res = await requisicaoApi('/cash-register/close', {
        method: 'POST',
        comAuth: true,
        body: {},
    })
    if (!res.ok) {
        mostrarMensagemElemento(MENSAGEM_PDV_CAIXA, res.erro || 'Não foi possível fechar o caixa.', 'erro')
        return
    }
    await carregarEstadoCaixaPdv()
    mostrarMensagemElemento(MENSAGEM_PDV_CAIXA, 'Caixa fechado com sucesso.', 'sucesso')
}

function atualizarContadoresMesasPdv(qtdOcupadas, qtdLivres) {
    if (PDV_NAV_BADGE_MESAS) {
        PDV_NAV_BADGE_MESAS.textContent = String(qtdOcupadas)
        PDV_NAV_BADGE_MESAS.hidden = qtdOcupadas <= 0
    }
    if (!PDV_MESAS_FILTROS) return
    const botoes = PDV_MESAS_FILTROS.querySelectorAll('.filter-pill')
    const total = qtdOcupadas + qtdLivres
    for (const btn of botoes) {
        const tipo = btn.getAttribute('data-filtro-mesa')
        if (tipo === 'occupied') {
            btn.textContent = `Em andamento (${qtdOcupadas})`
        } else if (tipo === 'free') {
            btn.textContent = `Livres (${qtdLivres})`
        } else {
            btn.textContent = `Todas (${total})`
        }
        btn.classList.toggle('is-active', tipo === filtroMesaPdv)
    }
}

function renderizarMapaMesasPdv() {
    if (!PDV_MESAS_GRID) return

    const mapaPorMesa = new Map()
    for (const o of pedidosMesasCachePdv) {
        if (o.status === 'Cancelado' || o.paid !== false) continue
        const key = String(Number(o.table_number || 0))
        const list = mapaPorMesa.get(key) || []
        list.push(o)
        mapaPorMesa.set(key, list)
    }

    const ocupadas = []
    const livres = []
    const termo = String(buscaMesaPdv || '').trim().toLowerCase()

    for (const tbl of mesasCachePdv) {
        const num = Number(tbl.table_number)
        const key = String(num)
        const pedidosMesa = mapaPorMesa.get(key) || []
        const ehOcupada = pedidosMesa.length > 0
        const totalMesa = pedidosMesa.reduce((acc, o) => acc + Number(o.total_amount || 0), 0)
        const nomesClientes = []
        let maisAntigoMs = null
        let todosProntos = ehOcupada

        for (const p of pedidosMesa) {
            const nome = (p.Customer && p.Customer.name) || ''
            if (nome && !nomesClientes.includes(nome)) {
                nomesClientes.push(nome)
            }
            if (String(p.status || '') !== 'Entregue') {
                todosProntos = false
            }
            const dt = new Date(p.order_date || p.createdAt)
            if (!Number.isNaN(dt.getTime())) {
                if (maisAntigoMs === null || dt.getTime() < maisAntigoMs) {
                    maisAntigoMs = dt.getTime()
                }
            }
        }

        const minutosAbertos = maisAntigoMs !== null ? Math.max(0, Math.floor((Date.now() - maisAntigoMs) / 60000)) : 0
        const item = {
            num,
            key,
            pedidosMesa,
            ehOcupada,
            totalMesa,
            nomesTexto: nomesClientes.join(', '),
            minutosAbertos,
            todosProntos,
        }

        if (ehOcupada) {
            ocupadas.push(item)
        } else {
            livres.push(item)
        }
    }

    atualizarContadoresMesasPdv(ocupadas.length, livres.length)

    const correspondeBusca = (item) => {
        if (!termo) return true
        const numeroPad = String(item.num).padStart(2, '0')
        if (`mesa ${numeroPad}`.includes(termo) || String(item.num).includes(termo)) return true
        if (item.nomesTexto.toLowerCase().includes(termo)) return true
        return false
    }

    const ocupadasVisiveis = filtroMesaPdv === 'free' ? [] : ocupadas.filter(correspondeBusca)
    const livresVisiveis = filtroMesaPdv === 'occupied' ? [] : livres.filter(correspondeBusca)

    PDV_MESAS_GRID.replaceChildren()

    if (ocupadasVisiveis.length === 0 && livresVisiveis.length === 0) {
        const vazio = criarTexto('p', 'Nenhuma mesa encontrada para o filtro selecionado.', 'pdv-empty-text')
        PDV_MESAS_GRID.appendChild(vazio)
        return
    }

    if (ocupadasVisiveis.length > 0) {
        const secOcupadas = document.createElement('section')
        secOcupadas.className = 'mesas-section'
        secOcupadas.appendChild(criarTexto('h3', `Pedidos em Andamento (${ocupadasVisiveis.length})`, 'mesas-section__title'))

        const gridAtivas = document.createElement('div')
        gridAtivas.className = 'mesas-grid-active'

        for (const item of ocupadasVisiveis) {
            let statusClasse = 'is-status-consumo'
            let badgeTexto = 'Em Consumo'
            let badgeClasse = 'mesa-legend mesa-legend--consumo'
            if (item.todosProntos) {
                statusClasse = 'is-status-pronto'
                badgeTexto = 'Pronto'
                badgeClasse = 'mesa-legend mesa-legend--ready'
            } else if (item.minutosAbertos >= 60) {
                statusClasse = 'is-status-atencao'
                badgeTexto = 'Atenção'
                badgeClasse = 'mesa-legend mesa-legend--occupied'
            }

            const card = document.createElement('div')
            card.className = `mesa-card is-occupied ${statusClasse}`
            card.dataset.mesa = item.key
            card.setAttribute('data-mesa', item.key)
            card.setAttribute('draggable', 'true')
            card.addEventListener('dragstart', (evento) => {
                dragMesaOrigemPdv = item.num
                card.classList.add('is-dragging')
                if (evento && evento.dataTransfer && typeof evento.dataTransfer.setData === 'function') {
                    evento.dataTransfer.setData('text/plain', String(item.num))
                }
            })
            card.addEventListener('dragend', () => {
                dragMesaOrigemPdv = null
                card.classList.remove('is-dragging')
            })
            card.addEventListener('dragover', (evento) => {
                if (evento && typeof evento.preventDefault === 'function') evento.preventDefault()
                card.classList.add('is-drop-target')
            })
            card.addEventListener('dragleave', () => {
                card.classList.remove('is-drop-target')
            })
            card.addEventListener('drop', (evento) => {
                if (evento && typeof evento.preventDefault === 'function') evento.preventDefault()
                card.classList.remove('is-drop-target')
                const dtVal =
                    evento && evento.dataTransfer && typeof evento.dataTransfer.getData === 'function'
                        ? Number(evento.dataTransfer.getData('text/plain') || 0)
                        : 0
                const origemNum = dragMesaOrigemPdv || dtVal
                dragMesaOrigemPdv = null
                if (!origemNum || origemNum === item.num) return
                const itemOrigem = ocupadasVisiveis.find((m) => m.num === origemNum)
                if (itemOrigem) {
                    abrirModalTransferirMesaPdv(itemOrigem)
                    if (PDV_TRANSFERIR_MESA_DESTINO) {
                        PDV_TRANSFERIR_MESA_DESTINO.value = String(item.num)
                        atualizarEstadoTransferirMesaPdv()
                    }
                }
            })

            const top = document.createElement('div')
            top.className = 'mesa-card__top'
            top.append(
                criarTexto('strong', `Mesa ${String(item.num).padStart(2, '0')}`),
                criarTexto('span', badgeTexto, badgeClasse)
            )

            const clienteLinha = criarTexto(
                'p',
                item.nomesTexto || `${item.pedidosMesa.length} pedido(s) em aberto`,
                'mesa-card__meta'
            )
            const tempoLinha = criarTexto(
                'p',
                `${item.pedidosMesa.length} pedido(s) · ${formatarDuracaoCurta(item.minutosAbertos)}`,
                'mesa-card__meta'
            )
            const val = criarTexto('strong', formatarMoeda(item.totalMesa), 'order-money')

            const listaPedidosEl = document.createElement('div')
            listaPedidosEl.className = 'mesa-orders-list'
            for (const ped of item.pedidosMesa) {
                const btnPed = document.createElement('button')
                btnPed.type = 'button'
                btnPed.className = 'mesa-order-item'
                btnPed.dataset.orderId = String(ped.id)
                btnPed.setAttribute('data-order-id', String(ped.id))
                const nomePed = (ped.Customer && ped.Customer.name) || `Cliente #${ped.customer_id || '-'}`
                btnPed.append(
                    criarTexto('span', `#${ped.id} · ${nomePed}`, 'mesa-order-item__label'),
                    criarTexto('strong', formatarMoeda(ped.total_amount), 'order-money')
                )
                btnPed.addEventListener('click', () => abrirEditarPedidoPorId(ped.id, 'mesas'))
                listaPedidosEl.appendChild(btnPed)
            }

            const actions = document.createElement('div')
            actions.className = 'mesa-card__actions'
            const btnAdd = criarTexto('button', '+ Novo Pedido', 'btn-secondary-solid btn-novo-pedido-mesa')
            btnAdd.type = 'button'
            btnAdd.addEventListener('click', () => {
                const pedidoPrincipal = item.pedidosMesa.reduce(
                    (maisRecente, atual) => (Number(atual.id || 0) > Number(maisRecente.id || 0) ? atual : maisRecente),
                    item.pedidosMesa[0]
                )
                if (pedidoPrincipal) {
                    return abrirEditarPedidoPorId(pedidoPrincipal.id, 'mesas', { focarBuscaItem: true })
                }
                return null
            })

            const btnPrint = criarTexto('button', 'Imprimir Comanda', 'btn-secondary-solid btn-imprimir-mesa')
            btnPrint.type = 'button'
            btnPrint.addEventListener('click', () => {
                const pedidoPrincipal = item.pedidosMesa.reduce(
                    (maisRecente, atual) => (Number(atual.id || 0) > Number(maisRecente.id || 0) ? atual : maisRecente),
                    item.pedidosMesa[0]
                )
                if (pedidoPrincipal) {
                    return imprimirComandaMesaPdv(pedidoPrincipal.id, item.num)
                }
                return null
            })

            const btnPreConta = criarTexto('button', 'Pré-conta (c/ valores)', 'btn-secondary-solid btn-pre-conta-mesa')
            btnPreConta.type = 'button'
            btnPreConta.addEventListener('click', () => {
                return imprimirPreContaMesaPdv(item.num)
            })

            const btnClose = criarTexto('button', 'Fechar Conta', 'btn-primary-solid btn-fechar-mesa')
            btnClose.type = 'button'
            btnClose.addEventListener('click', () => {
                abrirModalPagamentoMesaAgrupada(item.num, item.pedidosMesa)
            })

            const btnTransfer = criarTexto('button', 'Transferir / Juntar', 'btn-secondary-solid btn-transferir-mesa')
            btnTransfer.type = 'button'
            btnTransfer.addEventListener('click', () => {
                abrirModalTransferirMesaPdv(item)
            })

            actions.append(btnAdd, btnPrint, btnPreConta, btnTransfer, btnClose)
            card.append(top, clienteLinha, tempoLinha, listaPedidosEl, val, actions)
            gridAtivas.appendChild(card)
        }

        secOcupadas.appendChild(gridAtivas)
        PDV_MESAS_GRID.appendChild(secOcupadas)
    }

    if (livresVisiveis.length > 0) {
        const secLivres = document.createElement('section')
        secLivres.className = ocupadasVisiveis.length > 0 ? 'mesas-section mesas-section--divider' : 'mesas-section'
        secLivres.appendChild(criarTexto('h3', `Mesas / Comandas Livres (${livresVisiveis.length})`, 'mesas-section__title'))

        const gridLivres = document.createElement('div')
        gridLivres.className = 'mesas-grid-free'

        for (const item of livresVisiveis) {
            const card = document.createElement('div')
            card.className = 'mesa-card is-free'
            card.dataset.mesa = item.key
            card.setAttribute('data-mesa', item.key)
            card.addEventListener('click', (evento) => {
                if (evento && evento.target && evento.target.tagName === 'BUTTON') return
                abrirNovaComandaPdv({ orderType: 'dine_in', tableNumber: item.key, origem: 'mesas' })
            })
            card.addEventListener('dragover', (evento) => {
                if (evento && typeof evento.preventDefault === 'function') evento.preventDefault()
                card.classList.add('is-drop-target')
            })
            card.addEventListener('dragleave', () => {
                card.classList.remove('is-drop-target')
            })
            card.addEventListener('drop', (evento) => {
                if (evento && typeof evento.preventDefault === 'function') evento.preventDefault()
                card.classList.remove('is-drop-target')
                const dtVal =
                    evento && evento.dataTransfer && typeof evento.dataTransfer.getData === 'function'
                        ? Number(evento.dataTransfer.getData('text/plain') || 0)
                        : 0
                const origemNum = dragMesaOrigemPdv || dtVal
                dragMesaOrigemPdv = null
                if (!origemNum || origemNum === item.num) return
                transferirMesaDiretoPdv(origemNum, item.num, false)
            })

            const numBig = criarTexto('strong', String(item.num).padStart(2, '0'), 'mesa-card__number-big order-money')
            const tagLivre = criarTexto('span', 'Livre', 'mesa-card__meta')
            const btnAdd = criarTexto('button', '+ Abrir', 'btn-secondary-solid')
            btnAdd.type = 'button'
            btnAdd.addEventListener('click', () => {
                abrirNovaComandaPdv({ orderType: 'dine_in', tableNumber: item.key, origem: 'mesas' })
            })

            card.append(numBig, tagLivre, btnAdd)
            gridLivres.appendChild(card)
        }

        secLivres.appendChild(gridLivres)
        PDV_MESAS_GRID.appendChild(secLivres)
    }
}

async function carregarMapaMesasPdv() {
    mostrarMensagemElemento(MENSAGEM_PDV_MESAS, '', null)
    if (!PDV_MESAS_GRID) return
    const [resTables, resOpenOrders] = await Promise.all([
        requisicaoApi('/store/tables', { method: 'GET', comAuth: true }),
        requisicaoApi('/pedidos?order_type=dine_in&paid=false', { method: 'GET', comAuth: true }),
    ])
    if (!resTables.ok || !resTables.dados) {
        mostrarMensagemElemento(MENSAGEM_PDV_MESAS, resTables.erro || 'Não foi possível carregar as mesas.', 'erro')
        return
    }
    mesasCachePdv = Array.isArray(resTables.dados.tables) ? resTables.dados.tables : []
    pedidosMesasCachePdv = resOpenOrders.ok ? extrairLista(resOpenOrders.dados) : []
    renderizarMapaMesasPdv()
}

async function buscarQrSvgDataUrlMesa(tableNumber, token) {
    const cacheKey = `${tableNumber}:${token}`
    if (qrSvgDataUrlCache.has(cacheKey)) {
        return qrSvgDataUrlCache.get(cacheKey)
    }
    const headers = montarHeaders({ comAuth: true })
    delete headers['Content-Type']
    const res = await fetch(`${API_URL}/store/tables/${Number(tableNumber)}/qr`, {
        method: 'GET',
        credentials: 'include',
        headers,
    })
    if (!res.ok) return ''
    const svgText = await res.text()
    const dataUrl = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgText)}`
    qrSvgDataUrlCache.set(cacheKey, dataUrl)
    return dataUrl
}

async function carregarConfigMesasQrPdv() {
    mostrarMensagemElemento(MENSAGEM_PDV_QR, '', null)
    if (!PDV_QR_GRID) return
    const res = await requisicaoApi('/store/tables', { method: 'GET', comAuth: true })
    if (!res.ok || !res.dados) {
        mostrarMensagemElemento(MENSAGEM_PDV_QR, res.erro || 'Erro ao carregar mesas QR.', 'erro')
        return
    }
    const tables = Array.isArray(res.dados.tables) ? res.dados.tables : []
    if (PDV_CONFIG_QTD_MESAS && res.dados.table_count) {
        PDV_CONFIG_QTD_MESAS.value = String(res.dados.table_count)
    }

    const svgUrls = await Promise.all(
        tables.map((t) => buscarQrSvgDataUrlMesa(t.table_number, t.token).catch(() => ''))
    )

    PDV_QR_GRID.replaceChildren()
    tables.forEach((tbl, index) => {
        const card = document.createElement('div')
        card.className = 'qr-card'
        card.appendChild(criarTexto('strong', `Mesa ${String(tbl.table_number).padStart(2, '0')}`))

        const img = document.createElement('img')
        img.className = 'qr-card__img'
        img.setAttribute('alt', `QR Code Mesa ${tbl.table_number}`)
        const src = svgUrls[index] || ''
        if (src) img.setAttribute('src', src)
        card.appendChild(img)

        card.appendChild(criarTexto('p', tbl.url || '', 'qr-card__url'))

        const actions = document.createElement('div')
        actions.className = 'qr-card__actions'

        const btnCopy = criarTexto('button', 'Copiar Link', 'btn-secondary-solid')
        btnCopy.type = 'button'
        btnCopy.addEventListener('click', async () => {
            if (navigator && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
                await navigator.clipboard.writeText(tbl.url || '').catch(() => {})
            }
            mostrarMensagemElemento(MENSAGEM_PDV_QR, `Link da Mesa ${tbl.table_number} copiado.`, 'sucesso')
        })

        const btnRegen = criarTexto('button', 'Regenerar', 'btn-secondary-solid')
        btnRegen.type = 'button'
        btnRegen.addEventListener('click', async () => {
            const resRegen = await requisicaoApi(`/store/tables/${Number(tbl.table_number)}/regenerate-token`, {
                method: 'POST',
                comAuth: true,
                body: {},
            })
            if (resRegen.ok) {
                await carregarConfigMesasQrPdv()
                mostrarMensagemElemento(MENSAGEM_PDV_QR, `QR Code da Mesa ${tbl.table_number} regenerado.`, 'sucesso')
            }
        })

        actions.append(btnCopy, btnRegen)
        card.appendChild(actions)
        PDV_QR_GRID.appendChild(card)
    })
}

if (BTN_PDV_ALTERNAR_TEMA) {
    BTN_PDV_ALTERNAR_TEMA.addEventListener('click', alternarTemaPdv)
}
if (BTN_PDV_MENU_DROPDOWN && PDV_MENU_DROPDOWN) {
    BTN_PDV_MENU_DROPDOWN.addEventListener('click', () => {
        PDV_MENU_DROPDOWN.hidden = !PDV_MENU_DROPDOWN.hidden
    })
}
if (BTN_DROP_PDV_BALCAO) {
    BTN_DROP_PDV_BALCAO.addEventListener('click', () => {
        alternarVistaPdv('caixa')
        alternarSubAbaCaixaPdv('balcao')
        carregarEstadoCaixaPdv()
    })
}
if (BTN_DROP_PDV_HISTORICO_CAIXA) {
    BTN_DROP_PDV_HISTORICO_CAIXA.addEventListener('click', () => {
        alternarVistaPdv('caixa')
        alternarSubAbaCaixaPdv('historico')
        carregarEstadoCaixaPdv()
    })
}
if (BTN_DROP_PDV_TEMA) {
    BTN_DROP_PDV_TEMA.addEventListener('click', () => {
        alternarTemaPdv()
        if (PDV_MENU_DROPDOWN) PDV_MENU_DROPDOWN.hidden = true
    })
}
if (BTN_DROP_PDV_ADMIN) {
    BTN_DROP_PDV_ADMIN.addEventListener('click', irParaAdmin)
}
if (BTN_NAV_PDV_PEDIDOS) {
    BTN_NAV_PDV_PEDIDOS.addEventListener('click', () => {
        alternarVistaPdv('pedidos')
        carregarPedidosDoDia()
    })
}
if (BTN_NAV_PDV_CAIXA) {
    BTN_NAV_PDV_CAIXA.addEventListener('click', () => {
        alternarVistaPdv('caixa')
        carregarEstadoCaixaPdv()
    })
}
if (BTN_NAV_PDV_MESAS) {
    BTN_NAV_PDV_MESAS.addEventListener('click', () => {
        alternarVistaPdv('mesas')
        carregarMapaMesasPdv()
    })
}
if (BTN_NAV_PDV_KDS) {
    BTN_NAV_PDV_KDS.addEventListener('click', async () => {
        alternarVistaPdv('kds')
        renderizarKdsPdv()
        await carregarPedidosDoDia()
    })
}
if (BTN_PDV_ABRIR_COMANDOS) {
    BTN_PDV_ABRIR_COMANDOS.addEventListener('click', abrirPaletaComandosPdv)
}
if (BTN_NAV_PDV_QR) {
    BTN_NAV_PDV_QR.addEventListener('click', () => {
        alternarVistaPdv('qr')
        carregarConfigMesasQrPdv()
    })
}
if (BTN_NAV_PDV_ADMIN) {
    BTN_NAV_PDV_ADMIN.addEventListener('click', irParaAdmin)
}
if (BTN_PDV_CAIXA_STATUS_PILL) {
    BTN_PDV_CAIXA_STATUS_PILL.addEventListener('click', () => {
        alternarVistaPdv('caixa')
        alternarSubAbaCaixaPdv('atual')
        carregarEstadoCaixaPdv()
    })
}
if (BTN_PDV_NOVO_PEDIDO_F2) {
    BTN_PDV_NOVO_PEDIDO_F2.addEventListener('click', () => abrirNovaComandaPdv())
}
if (BTN_PDV_EDITAR_PEDIDO_F6) {
    BTN_PDV_EDITAR_PEDIDO_F6.addEventListener('click', abrirEditarPedidoSelecionado)
}
if (PDV_PEDIDOS_BUSCA) {
    PDV_PEDIDOS_BUSCA.addEventListener('input', () => {
        if (BTN_LIMPAR_BUSCA_PDV) {
            BTN_LIMPAR_BUSCA_PDV.hidden = !lerTexto(PDV_PEDIDOS_BUSCA)
        }
        paginaPedidosAtual = 1
        renderizarTabelaPedidosDoDia()
        if (timerBuscaPedidosLista) clearTimeout(timerBuscaPedidosLista)
        timerBuscaPedidosLista = setTimeout(() => {
            paginaPedidosAtual = 1
            carregarPedidosDoDia()
        }, 180)
    })
}
if (BTN_LIMPAR_BUSCA_PDV) {
    BTN_LIMPAR_BUSCA_PDV.addEventListener('click', () => {
        if (timerBuscaPedidosLista) {
            clearTimeout(timerBuscaPedidosLista)
            timerBuscaPedidosLista = null
        }
        if (PDV_PEDIDOS_BUSCA) {
            PDV_PEDIDOS_BUSCA.value = ''
            if (typeof PDV_PEDIDOS_BUSCA.focus === 'function') {
                PDV_PEDIDOS_BUSCA.focus()
            }
        }
        BTN_LIMPAR_BUSCA_PDV.hidden = true
        paginaPedidosAtual = 1
        carregarPedidosDoDia()
    })
}
if (PDV_PERIODO_SELECT) {
    PDV_PERIODO_SELECT.addEventListener('change', () => {
        const val = PDV_PERIODO_SELECT.value
        if (PDV_HORAS_INPUT) PDV_HORAS_INPUT.hidden = val !== 'hours'
        if (PDV_DATA_INPUT) PDV_DATA_INPUT.hidden = val !== 'date'
        paginaPedidosAtual = 1
        carregarPedidosDoDia()
    })
}
if (BTN_PDV_ATUALIZAR_PEDIDOS) {
    BTN_PDV_ATUALIZAR_PEDIDOS.addEventListener('click', carregarPedidosDoDia)
}
if (BTN_PDV_FILTRO_NAO_PAGOS) {
    BTN_PDV_FILTRO_NAO_PAGOS.addEventListener('click', () => {
        filtroApenasNaoPagosPdv = !filtroApenasNaoPagosPdv
        atualizarEstadoBotaoFiltroNaoPagosPdv()
        paginaPedidosAtual = 1
        renderizarTabelaPedidosDoDia()
    })
}
if (PDV_FILTROS_TIPO) {
    const botoesTipo = PDV_FILTROS_TIPO.querySelectorAll('.filter-pill')
    for (const btn of botoesTipo) {
        btn.addEventListener('click', () => {
            filtroTipoPedidoPdv = btn.getAttribute('data-tipo') || ''
            for (const item of botoesTipo) {
                item.classList.toggle('is-active', item === btn)
            }
            paginaPedidosAtual = 1
            renderizarTabelaPedidosDoDia()
        })
    }
}
if (PDV_FILTROS_STATUS) {
    const botoesStatus = PDV_FILTROS_STATUS.querySelectorAll('.filter-pill')
    for (const btn of botoesStatus) {
        btn.addEventListener('click', () => {
            filtroStatusPedidoPdv = btn.getAttribute('data-status') || ''
            for (const item of botoesStatus) {
                item.classList.toggle('is-active', item === btn)
            }
            paginaPedidosAtual = 1
            renderizarTabelaPedidosDoDia()
        })
    }
}
if (PDV_PEDIDOS_SELECIONAR_TODOS) {
    PDV_PEDIDOS_SELECIONAR_TODOS.addEventListener('change', () => {
        const listaFiltrada = obterPedidosFiltradosPdv()
        const inicio = (paginaPedidosAtual - 1) * LIMITE_PEDIDOS_POR_PAGINA
        const fatia = listaFiltrada.slice(inicio, inicio + LIMITE_PEDIDOS_POR_PAGINA)
        for (const order of fatia) {
            if (order.is_draft) continue
            if (PDV_PEDIDOS_SELECIONAR_TODOS.checked) {
                pedidosSelecionadosLote.add(Number(order.id))
            } else {
                pedidosSelecionadosLote.delete(Number(order.id))
            }
        }
        renderizarTabelaPedidosDoDia()
    })
}
if (BTN_PDV_ACAO_EDITAR) {
    BTN_PDV_ACAO_EDITAR.addEventListener('click', abrirEditarPedidoSelecionado)
}
if (BTN_PDV_ACAO_DESPACHAR) {
    BTN_PDV_ACAO_DESPACHAR.addEventListener('click', despacharPedidoSelecionadoLista)
}
if (BTN_PDV_ACAO_IMPRIMIR) {
    BTN_PDV_ACAO_IMPRIMIR.addEventListener('click', imprimirPedidoSelecionadoLista)
}
if (BTN_PDV_ACAO_FINALIZAR_LOTE) {
    BTN_PDV_ACAO_FINALIZAR_LOTE.addEventListener('click', finalizarPedidosEmLoteLista)
}
if (BTN_PDV_ACAO_CANCELAR_RASCUNHO) {
    BTN_PDV_ACAO_CANCELAR_RASCUNHO.addEventListener('click', cancelarRascunhoSelecionadoLista)
}
if (BTN_PDV_CANCELAR_RASCUNHO_COMANDA) {
    BTN_PDV_CANCELAR_RASCUNHO_COMANDA.addEventListener('click', cancelarRascunhoNaComanda)
}
if (BTN_PDV_PAG_ANTERIOR) {
    BTN_PDV_PAG_ANTERIOR.addEventListener('click', () => {
        if (paginaPedidosAtual > 1) {
            paginaPedidosAtual -= 1
            renderizarTabelaPedidosDoDia()
        }
    })
}
if (BTN_PDV_PAG_PROXIMA) {
    BTN_PDV_PAG_PROXIMA.addEventListener('click', () => {
        const totalFiltrados = obterPedidosFiltradosPdv().length
        const totalPaginas = Math.max(1, Math.ceil(totalFiltrados / LIMITE_PEDIDOS_POR_PAGINA))
        if (paginaPedidosAtual < totalPaginas) {
            paginaPedidosAtual += 1
            renderizarTabelaPedidosDoDia()
        }
    })
}

if (BTN_PDV_CAIXA_TAB_ATUAL) {
    BTN_PDV_CAIXA_TAB_ATUAL.addEventListener('click', () => alternarSubAbaCaixaPdv('atual'))
}
if (BTN_PDV_CAIXA_TAB_BALCAO) {
    BTN_PDV_CAIXA_TAB_BALCAO.addEventListener('click', () => alternarSubAbaCaixaPdv('balcao'))
}
if (BTN_PDV_CAIXA_TAB_HISTORICO) {
    BTN_PDV_CAIXA_TAB_HISTORICO.addEventListener('click', () => alternarSubAbaCaixaPdv('historico'))
}
if (BTN_PDV_ABRIR_CAIXA_F2) BTN_PDV_ABRIR_CAIXA_F2.addEventListener('click', abrirCaixaPdv)
if (BTN_PDV_FECHAR_CAIXA_F3) BTN_PDV_FECHAR_CAIXA_F3.addEventListener('click', abrirModalFecharCaixaPdv)
if (PDV_CAIXA_MOSTRAR_ESTORNADOS) {
    PDV_CAIXA_MOSTRAR_ESTORNADOS.addEventListener('change', carregarEstadoCaixaPdv)
}
if (PDV_CAIXA_BUSCA_MOV) {
    PDV_CAIXA_BUSCA_MOV.addEventListener('input', atualizarPainelCaixaPdv)
}
if (PDV_CAIXA_FILTRO_METODO) {
    PDV_CAIXA_FILTRO_METODO.addEventListener('change', atualizarPainelCaixaPdv)
}
if (BTN_PDV_SUPRIMENTO_RAPIDO) {
    BTN_PDV_SUPRIMENTO_RAPIDO.addEventListener('click', () => abrirLancamentoRapidoCaixa('in', 'Dinheiro'))
}
if (BTN_PDV_IFOOD_RAPIDO) {
    BTN_PDV_IFOOD_RAPIDO.addEventListener('click', () => abrirLancamentoRapidoCaixa('in', 'iFood'))
}
if (BTN_PDV_SANGRIA_RAPIDA) {
    BTN_PDV_SANGRIA_RAPIDA.addEventListener('click', () => abrirLancamentoRapidoCaixa('out', 'Dinheiro'))
}
if (PDV_MOV_TIPO) {
    PDV_MOV_TIPO.addEventListener('change', sincronizarOpcaoIfoodMovimento)
}
if (BTN_PDV_NOVO_LANCAMENTO && FORM_PDV_MOVIMENTO) {
    BTN_PDV_NOVO_LANCAMENTO.addEventListener('click', () => {
        FORM_PDV_MOVIMENTO.hidden = !FORM_PDV_MOVIMENTO.hidden
        sincronizarOpcaoIfoodMovimento()
    })
}
if (BTN_PDV_SALVAR_MOVIMENTO) BTN_PDV_SALVAR_MOVIMENTO.addEventListener('click', salvarMovimentoCaixaPdv)
if (BTN_PDV_CAIXA_IMPRIMIR_RESUMO) {
    BTN_PDV_CAIXA_IMPRIMIR_RESUMO.addEventListener('click', () => imprimirCaixaPdv('print-caixa-resumo'))
}
if (BTN_PDV_CAIXA_IMPRIMIR_MOV) {
    BTN_PDV_CAIXA_IMPRIMIR_MOV.addEventListener('click', () => imprimirCaixaPdv('print-caixa-mov'))
}
if (BTN_PDV_BALCAO_CANCELAR) {
    BTN_PDV_BALCAO_CANCELAR.addEventListener('click', () => alternarSubAbaCaixaPdv('atual'))
}
if (BTN_PDV_BALCAO_NOVO_PEDIDO) {
    BTN_PDV_BALCAO_NOVO_PEDIDO.addEventListener('click', () => abrirNovaComandaPdv({ orderType: 'pickup' }))
}
if (BTN_PDV_ATUALIZAR_HISTORICO_CAIXA) {
    BTN_PDV_ATUALIZAR_HISTORICO_CAIXA.addEventListener('click', carregarHistoricoCaixaPdv)
}
if (BTN_PDV_CAIXA_VOLTAR) BTN_PDV_CAIXA_VOLTAR.addEventListener('click', () => alternarVistaPdv('pedidos'))

if (PDV_MESAS_BUSCA) {
    PDV_MESAS_BUSCA.addEventListener('input', () => {
        buscaMesaPdv = lerTexto(PDV_MESAS_BUSCA)
        renderizarMapaMesasPdv()
    })
}
if (PDV_MESAS_FILTROS) {
    const botoesMesas = PDV_MESAS_FILTROS.querySelectorAll('.filter-pill')
    for (const btn of botoesMesas) {
        btn.addEventListener('click', () => {
            filtroMesaPdv = btn.getAttribute('data-filtro-mesa') || 'all'
            renderizarMapaMesasPdv()
        })
    }
}
if (BTN_PDV_MESAS_NOVO_BALCAO) {
    BTN_PDV_MESAS_NOVO_BALCAO.addEventListener('click', () => abrirNovaComandaPdv({ orderType: 'pickup' }))
}
if (BTN_PDV_MESAS_ATUALIZAR) BTN_PDV_MESAS_ATUALIZAR.addEventListener('click', carregarMapaMesasPdv)
if (BTN_PDV_MESAS_VOLTAR) BTN_PDV_MESAS_VOLTAR.addEventListener('click', () => alternarVistaPdv('pedidos'))
if (BTN_PDV_QR_VOLTAR) BTN_PDV_QR_VOLTAR.addEventListener('click', () => alternarVistaPdv('pedidos'))
if (FORM_PDV_CONFIG_MESAS) {
    FORM_PDV_CONFIG_MESAS.addEventListener('submit', async (evento) => {
        evento.preventDefault()
        const count = Number(PDV_CONFIG_QTD_MESAS ? PDV_CONFIG_QTD_MESAS.value : 10)
        const res = await requisicaoApi('/store/tables', {
            method: 'PUT',
            comAuth: true,
            body: { table_count: count },
        })
        if (!res.ok) {
            mostrarMensagemElemento(MENSAGEM_PDV_QR, res.erro || 'Quantidade inválida (1 a 50).', 'erro')
            return
        }
        await carregarConfigMesasQrPdv()
        mostrarMensagemElemento(MENSAGEM_PDV_QR, `Mesas atualizadas para ${count}.`, 'sucesso')
    })
}
if (BTN_PDV_IMPRIMIR_PLACAS) {
    BTN_PDV_IMPRIMIR_PLACAS.addEventListener('click', () => {
        if (typeof window.print === 'function') window.print()
    })
}

document.addEventListener('keydown', (evento) => {
    if (!evento || !PDV_APP || PDV_APP.hidden) return
    const key = String(evento.key || '')
    const tag = evento.target && evento.target.tagName ? String(evento.target.tagName).toUpperCase() : ''
    const emCampoTexto = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT'
    const submodalAberto = Boolean(PDV_SUBMODAL_PAGAMENTO && PDV_SUBMODAL_PAGAMENTO.classList.contains('is-open'))

    if ((evento.ctrlKey || evento.metaKey) && key.toLowerCase() === 'k') {
        if (typeof evento.preventDefault === 'function') evento.preventDefault()
        abrirPaletaComandosPdv()
        return
    }

    if (key === 'Escape') {
        if (estaMenuImpressaoAbertoPdv()) {
            if (typeof evento.preventDefault === 'function') evento.preventDefault()
            fecharMenuImpressaoPdv()
            return
        }
        if (MODAL_PDV_COMANDOS && MODAL_PDV_COMANDOS.open) {
            if (typeof evento.preventDefault === 'function') evento.preventDefault()
            fecharModalPdv(MODAL_PDV_COMANDOS)
            return
        }
        if (MODAL_PDV_FECHAR_CAIXA && MODAL_PDV_FECHAR_CAIXA.open) {
            if (typeof evento.preventDefault === 'function') evento.preventDefault()
            fecharModalPdv(MODAL_PDV_FECHAR_CAIXA)
            return
        }
        if (MODAL_PDV_TRANSFERIR_MESA && MODAL_PDV_TRANSFERIR_MESA.open) {
            if (typeof evento.preventDefault === 'function') evento.preventDefault()
            fecharModalPdv(MODAL_PDV_TRANSFERIR_MESA)
            return
        }
        if (MODAL_PDV_ATALHOS && MODAL_PDV_ATALHOS.open) {
            if (typeof evento.preventDefault === 'function') evento.preventDefault()
            fecharModalPdv(MODAL_PDV_ATALHOS)
            return
        }
        if (MODAL_PDV_NOVO_CLIENTE && MODAL_PDV_NOVO_CLIENTE.open) {
            if (typeof evento.preventDefault === 'function') evento.preventDefault()
            fecharModalPdv(MODAL_PDV_NOVO_CLIENTE)
            return
        }
        if (MODAL_PDV_NOVO_ENDERECO && MODAL_PDV_NOVO_ENDERECO.open) {
            if (typeof evento.preventDefault === 'function') evento.preventDefault()
            fecharModalNovoEnderecoComRestauracaoPdv()
            return
        }
        if (MODAL_PDV_ITEM && MODAL_PDV_ITEM.open) {
            if (typeof evento.preventDefault === 'function') evento.preventDefault()
            fecharModalPdv(MODAL_PDV_ITEM)
            itemPdvEmEdicao = null
            return
        }
        if (MODAL_PDV_OPCOES && MODAL_PDV_OPCOES.open) {
            if (typeof evento.preventDefault === 'function') evento.preventDefault()
            fecharModalOpcoesComLimpezaPdv()
            return
        }
        if (submodalAberto) {
            if (typeof evento.preventDefault === 'function') evento.preventDefault()
            fecharSubmodalPagamentoPdv()
            return
        }
        if (MODAL_PDV_PAGAMENTO && MODAL_PDV_PAGAMENTO.open) {
            if (typeof evento.preventDefault === 'function') evento.preventDefault()
            fecharModalPagamentoComLimpezaPdv()
            return
        }
        if (PDV_POPOVER_PRODUTOS && !PDV_POPOVER_PRODUTOS.hidden) {
            if (typeof evento.preventDefault === 'function') evento.preventDefault()
            fecharPopoverProdutosPdv()
            return
        }
        if (PDV_PEDIDO_DRAWER && !PDV_PEDIDO_DRAWER.hidden) {
            if (typeof evento.preventDefault === 'function') evento.preventDefault()
            fecharDrawerPedidoPdv()
            return
        }
        if (PDV_MENU_DROPDOWN && !PDV_MENU_DROPDOWN.hidden) {
            if (typeof evento.preventDefault === 'function') evento.preventDefault()
            PDV_MENU_DROPDOWN.hidden = true
            return
        }
        if (typeof evento.preventDefault === 'function') evento.preventDefault()
        if (vistaAtualPdv === 'kds' && kdsTelaCheiaAtiva) {
            alternarTelaCheiaKdsPdv(false)
            return
        }
        if (vistaAtualPdv === 'comanda') {
            voltarDaComandaPdv()
            return
        }
        if (vistaAtualPdv !== 'pedidos') {
            alternarVistaPdv('pedidos')
            carregarPedidosDoDia()
            return
        }
        irParaAdmin()
        return
    }

    if (key === '?' && !emCampoTexto && MODAL_PDV_ATALHOS && !MODAL_PDV_ATALHOS.open) {
        if (typeof evento.preventDefault === 'function') evento.preventDefault()
        abrirModalPdv(MODAL_PDV_ATALHOS)
        return
    }

    if (MODAL_PDV_PAGAMENTO && MODAL_PDV_PAGAMENTO.open) {
        if (key === 'Enter' && submodalAberto) {
            if (tag === 'TEXTAREA' || tag === 'BUTTON') return
            if (typeof evento.preventDefault === 'function') evento.preventDefault()
            salvarLancamentoPagamentoPdv()
            return
        }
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

        if (key === 'F6') {
            if (typeof evento.preventDefault === 'function') evento.preventDefault()
            imprimirPreContaModalPagamentoPdv()
            return
        }
        if (key === 'F7') {
            if (typeof evento.preventDefault === 'function') evento.preventDefault()
            finalizarPedidoPdv({ viaModalPagamento: true, imprimir: false })
            return
        }
        if (key === 'F9') {
            if (typeof evento.preventDefault === 'function') evento.preventDefault()
            finalizarPedidoPdv({ viaModalPagamento: true, imprimir: true, ticketType: 'both', permitirSemCliente: true })
            return
        }
        if (key === 'F10' && BTN_PDV_PAGAMENTO_TAXAS_F10 && !BTN_PDV_PAGAMENTO_TAXAS_F10.hidden) {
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

    if (vistaAtualPdv === 'pedidos') {
        if (key === 'F2') {
            if (typeof evento.preventDefault === 'function') evento.preventDefault()
            abrirNovaComandaPdv()
        } else if (key === 'F6' && pedidoSelecionadoListaId) {
            if (typeof evento.preventDefault === 'function') evento.preventDefault()
            abrirEditarPedidoSelecionado()
        }
        return
    }

    if (vistaAtualPdv === 'caixa') {
        const aberto = Boolean(caixaAtualEstado && (caixaAtualEstado.is_open || caixaAtualEstado.isOpen))
        if (key === 'F2' && !aberto) {
            if (typeof evento.preventDefault === 'function') evento.preventDefault()
            abrirCaixaPdv()
        } else if (key === 'F3' && aberto) {
            if (typeof evento.preventDefault === 'function') evento.preventDefault()
            abrirModalFecharCaixaPdv()
        } else if (key === 'Enter' && subAbaCaixaAtual === 'balcao' && !emCampoTexto && tag !== 'BUTTON') {
            if (typeof evento.preventDefault === 'function') evento.preventDefault()
            abrirNovaComandaPdv({ orderType: 'pickup' })
        }
        return
    }

    if (vistaAtualPdv !== 'comanda') {
        return
    }

    if (key === 'Enter') {
        if (
            MODAL_PDV_ITEM &&
            MODAL_PDV_ITEM.open &&
            !(MODAL_PDV_NOVO_CLIENTE && MODAL_PDV_NOVO_CLIENTE.open)
        ) {
            if (tag === 'TEXTAREA' || tag === 'BUTTON' || tag === 'SELECT') return
            if (typeof evento.preventDefault === 'function') evento.preventDefault()
            confirmarItemPdv()
        }
        return
    }

    if (
        (MODAL_PDV_ITEM && MODAL_PDV_ITEM.open) ||
        (MODAL_PDV_NOVO_CLIENTE && MODAL_PDV_NOVO_CLIENTE.open) ||
        (MODAL_PDV_NOVO_ENDERECO && MODAL_PDV_NOVO_ENDERECO.open) ||
        (MODAL_PDV_OPCOES && MODAL_PDV_OPCOES.open)
    ) {
        return
    }

    if (key === 'F3') {
        if (typeof evento.preventDefault === 'function') evento.preventDefault()
        abrirPopoverProdutosPdv({ modo: 'modal' })
        if (PDV_CATALOGO_MODAL_BUSCA && typeof PDV_CATALOGO_MODAL_BUSCA.focus === 'function') {
            PDV_CATALOGO_MODAL_BUSCA.focus()
        }
    } else if (key === 'F5') {
        if (typeof evento.preventDefault === 'function') evento.preventDefault()
        abrirModalPagamentoPdv()
    } else if (key === 'F8') {
        if (typeof evento.preventDefault === 'function') evento.preventDefault()
        alternarBloqueioComandaPdv()
    } else if (key === 'F9') {
        if (typeof evento.preventDefault === 'function') evento.preventDefault()
        alternarMenuImpressaoPdv()
    } else if (key === 'F11' && PDV_BUSCA_CLIENTE) {
        if (typeof evento.preventDefault === 'function') evento.preventDefault()
        if (PDV_BUSCA_CLIENTE_BOX) PDV_BUSCA_CLIENTE_BOX.hidden = false
        if (typeof PDV_BUSCA_CLIENTE.focus === 'function') {
            PDV_BUSCA_CLIENTE.focus()
        }
    } else if (key === 'F12' && BTN_PDV_MAIS_OPCOES_F12) {
        if (typeof evento.preventDefault === 'function') evento.preventDefault()
        BTN_PDV_MAIS_OPCOES_F12.click()
    }
})

// TEMPO REAL NO PDV VIA SSE (Server-Sent Events) + FALLBACK LEVE DE 30s
const CHAVE_SOM_PDV = 'shima_pdv_som'
const SSE_FALLBACK_INTERVALO_MS = 30000
const SSE_DEBOUNCE_MS = 180
const SSE_BACKOFF_INICIAL_MS = 600
const SSE_BACKOFF_MAX_MS = 15000

let ssePdvFonte = null
let ssePdvAtivo = false
let sseRenovacaoEmAndamento = false
let sseTentativasReconexao = 0
let sseTimerReconexao = null
let sseTimerFallback = null
let sseTimerToast = null
let sseTimerDebouncePedidos = null
let sseTimerDebounceMesas = null
let sseTimerDebounceCaixa = null
let sseTimerDebounceLoja = null
let impressoraOnlinePdv = false
let ultimoPedidoSseToastId = null
let pedidoDestaqueSseId = null
let timerDestaqueSse = null

function atualizarBadgeImpressoraPdv(online) {
    impressoraOnlinePdv = Boolean(online)
    if (!PDV_IMPRESSORA_STATUS_PILL) return
    PDV_IMPRESSORA_STATUS_PILL.classList.toggle('is-online', impressoraOnlinePdv)
    PDV_IMPRESSORA_STATUS_PILL.classList.toggle('is-offline', !impressoraOnlinePdv)
    PDV_IMPRESSORA_STATUS_PILL.textContent = impressoraOnlinePdv
        ? 'Impressora: Online'
        : 'Impressora: Offline'
}

function somPdvHabilitado() {
    try {
        return localStorage.getItem(CHAVE_SOM_PDV) !== 'off'
    } catch (_erro) {
        return true
    }
}

function atualizarBotaoSomPdv() {
    if (!BTN_PDV_ALTERNAR_SOM) return
    const ligado = somPdvHabilitado()
    BTN_PDV_ALTERNAR_SOM.textContent = ligado ? 'Som: Ligado' : 'Som: Mudo'
    BTN_PDV_ALTERNAR_SOM.setAttribute('aria-pressed', ligado ? 'true' : 'false')
    BTN_PDV_ALTERNAR_SOM.classList.toggle('is-muted', !ligado)
}

function alternarSomPdv() {
    const proximo = somPdvHabilitado() ? 'off' : 'on'
    try {
        localStorage.setItem(CHAVE_SOM_PDV, proximo)
    } catch (_erro) {
        // noop
    }
    atualizarBotaoSomPdv()
}

function tocarAlertaNovoPedidoPdv() {
    if (!somPdvHabilitado()) return
    try {
        const AudioCtx = window.AudioContext || window.webkitAudioContext
        if (typeof AudioCtx !== 'function') return
        const ctx = new AudioCtx()
        const osc = ctx.createOscillator()
        const gain = ctx.createGain()
        osc.type = 'sine'
        osc.frequency.setValueAtTime(880, ctx.currentTime)
        gain.gain.setValueAtTime(0.08, ctx.currentTime)
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.22)
        osc.connect(gain)
        gain.connect(ctx.destination)
        osc.start()
        osc.stop(ctx.currentTime + 0.24)
        setTimeout(() => {
            if (typeof ctx.close === 'function') {
                ctx.close().catch(() => {})
            }
        }, 300)
    } catch (_erro) {
        // Navegador sem Web Audio ou autoplay bloqueado: ignora silenciosamente
    }
}

function mostrarToastSsePdv(texto, orderId = null) {
    if (!PDV_SSE_TOAST || !PDV_SSE_TOAST_TEXTO) return
    PDV_SSE_TOAST_TEXTO.textContent = String(texto || '')
    ultimoPedidoSseToastId = Number.isInteger(Number(orderId)) && Number(orderId) > 0 ? Number(orderId) : null
    if (BTN_VER_PEDIDO_SSE_TOAST) {
        BTN_VER_PEDIDO_SSE_TOAST.hidden = ultimoPedidoSseToastId === null
    }
    PDV_SSE_TOAST.hidden = false
    if (sseTimerToast !== null) {
        clearTimeout(sseTimerToast)
    }
    sseTimerToast = setTimeout(() => {
        sseTimerToast = null
        if (PDV_SSE_TOAST) PDV_SSE_TOAST.hidden = true
    }, 8000)
}

function ocultarToastSsePdv() {
    if (sseTimerToast !== null) {
        clearTimeout(sseTimerToast)
        sseTimerToast = null
    }
    if (PDV_SSE_TOAST) PDV_SSE_TOAST.hidden = true
}

function ocultarBannerComandaAtualizadaPdv() {
    if (PDV_BANNER_COMANDA_ATUALIZADA) {
        PDV_BANNER_COMANDA_ATUALIZADA.hidden = true
    }
}

function mostrarBannerComandaAtualizadaPdv(texto) {
    if (!PDV_BANNER_COMANDA_ATUALIZADA || !PDV_BANNER_COMANDA_TEXTO) return
    PDV_BANNER_COMANDA_TEXTO.textContent =
        String(texto || 'Este pedido foi atualizado no servidor. Clique para recarregar.')
    PDV_BANNER_COMANDA_ATUALIZADA.hidden = false
}

function formatarHoraTransicaoPdv(iso) {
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

function agendarProximaTransicaoLojaPdv(nextIso) {
    if (timerTransicaoLojaPdv !== null) {
        clearTimeout(timerTransicaoLojaPdv)
        timerTransicaoLojaPdv = null
    }
    if (!nextIso) return
    const alvoMs = new Date(nextIso).getTime()
    if (!Number.isFinite(alvoMs)) return
    const delayMs = alvoMs - Date.now() + 1500
    if (delayMs > 0 && delayMs <= 6 * 60 * 60 * 1000) {
        timerTransicaoLojaPdv = setTimeout(() => {
            timerTransicaoLojaPdv = null
            sincronizarStatusLojaSsePdv()
        }, delayMs)
    }
}

function atualizarBadgeStatusLojaPdv(aberta, detalhes) {
    lojaAbertaAtualPdv = Boolean(aberta)
    if (PDV_STATUS_LOJA_BADGE) {
        const baseTexto = lojaAbertaAtualPdv ? 'Restaurante Aberto' : 'Restaurante Fechado'
        let textoFinal = baseTexto
        if (detalhes && detalhes.manual_override_active && detalhes.next_transition_at) {
            const horaFmt = formatarHoraTransicaoPdv(detalhes.next_transition_at)
            if (horaFmt) {
                textoFinal = `${baseTexto} (Manual até ${horaFmt})`
            }
        }
        PDV_STATUS_LOJA_BADGE.textContent = textoFinal
        PDV_STATUS_LOJA_BADGE.classList.toggle('status-store-pill--closed', !lojaAbertaAtualPdv)
    }
    if (detalhes && detalhes.next_transition_at) {
        agendarProximaTransicaoLojaPdv(detalhes.next_transition_at)
    }
    if (MODAL_PDV_COMANDOS && MODAL_PDV_COMANDOS.open) {
        renderizarPaletaComandosPdv()
    }
}

function atualizarStatusConexaoSsePdv(estado) {
    if (!PDV_CONEXAO_STATUS_PILL) return
    PDV_CONEXAO_STATUS_PILL.classList.remove('is-live', 'is-connecting', 'is-reconnecting', 'is-offline')
    if (estado === 'live') {
        PDV_CONEXAO_STATUS_PILL.classList.add('is-live')
        PDV_CONEXAO_STATUS_PILL.textContent = 'Ao vivo'
    } else if (estado === 'reconnecting') {
        PDV_CONEXAO_STATUS_PILL.classList.add('is-reconnecting')
        PDV_CONEXAO_STATUS_PILL.textContent = 'Reconectando...'
    } else if (estado === 'offline') {
        PDV_CONEXAO_STATUS_PILL.classList.add('is-offline')
        PDV_CONEXAO_STATUS_PILL.textContent = 'Offline'
    } else {
        PDV_CONEXAO_STATUS_PILL.classList.add('is-connecting')
        PDV_CONEXAO_STATUS_PILL.textContent = 'Conectando...'
    }
}

async function sincronizarStatusLojaSsePdv() {
    try {
        const res = await requisicaoApi('/store/status', { method: 'GET' })
        if (res && res.ok && res.dados) {
            atualizarBadgeStatusLojaPdv(res.dados.is_open !== false, res.dados)
        }
    } catch (_erro) {
        // noop
    }
}

function agendarSincronizacaoSsePdv({ pedidos = false, mesas = false, caixa = false, loja = false, menu = false } = {}) {
    if (pedidos && (vistaAtualPdv === 'pedidos' || vistaAtualPdv === 'kds')) {
        if (sseTimerDebouncePedidos !== null) clearTimeout(sseTimerDebouncePedidos)
        sseTimerDebouncePedidos = setTimeout(() => {
            sseTimerDebouncePedidos = null
            if (vistaAtualPdv === 'pedidos' || vistaAtualPdv === 'kds') {
                carregarPedidosDoDia()
            }
        }, SSE_DEBOUNCE_MS)
    }

    if (menu) {
        if (sseTimerDebounceMenu !== null) clearTimeout(sseTimerDebounceMenu)
        sseTimerDebounceMenu = setTimeout(async () => {
            sseTimerDebounceMenu = null
            await carregarCatalogoInicialPdv()
            if (MODAL_PDV_COMANDOS && MODAL_PDV_COMANDOS.open) {
                renderizarPaletaComandosPdv()
            }
        }, SSE_DEBOUNCE_MS)
    }

    if (mesas && vistaAtualPdv === 'mesas') {
        if (sseTimerDebounceMesas !== null) clearTimeout(sseTimerDebounceMesas)
        sseTimerDebounceMesas = setTimeout(() => {
            sseTimerDebounceMesas = null
            if (vistaAtualPdv === 'mesas') {
                carregarMapaMesasPdv()
            }
        }, SSE_DEBOUNCE_MS)
    }

    if (caixa) {
        if (sseTimerDebounceCaixa !== null) clearTimeout(sseTimerDebounceCaixa)
        sseTimerDebounceCaixa = setTimeout(() => {
            sseTimerDebounceCaixa = null
            carregarEstadoCaixaPdv()
        }, SSE_DEBOUNCE_MS)
    }

    if (loja) {
        if (sseTimerDebounceLoja !== null) clearTimeout(sseTimerDebounceLoja)
        sseTimerDebounceLoja = setTimeout(() => {
            sseTimerDebounceLoja = null
            sincronizarStatusLojaSsePdv()
        }, SSE_DEBOUNCE_MS)
    }
}

function pararFallbackPollingPdv() {
    if (sseTimerFallback !== null) {
        clearInterval(sseTimerFallback)
        sseTimerFallback = null
    }
}

function iniciarFallbackPollingPdv() {
    if (sseTimerFallback !== null) return
    sseTimerFallback = setInterval(() => {
        if (document.visibilityState === 'hidden') return
        if (vistaAtualPdv === 'pedidos' || vistaAtualPdv === 'kds') {
            carregarPedidosDoDia()
        } else if (vistaAtualPdv === 'mesas') {
            carregarMapaMesasPdv()
        } else if (vistaAtualPdv === 'caixa') {
            carregarEstadoCaixaPdv()
        }
        sincronizarStatusLojaSsePdv()
    }, SSE_FALLBACK_INTERVALO_MS)
}

function eventoAfetaComandaEmEdicao(payload) {
    if (vistaAtualPdv !== 'comanda' || !pedidoEmEdicaoId || !payload) return false
    const alvo = Number(pedidoEmEdicaoId)
    if (Number(payload.orderId) === alvo) return true
    if (Array.isArray(payload.order_ids) && payload.order_ids.some((id) => Number(id) === alvo)) {
        return true
    }
    return false
}

function tratarEventoSsePdv(tipo, eventoBruto) {
    let payload = {}
    if (eventoBruto && typeof eventoBruto.data === 'string' && eventoBruto.data.trim()) {
        try {
            payload = JSON.parse(eventoBruto.data)
        } catch (_erro) {
            payload = {}
        }
    }

    if (tipo === 'connected') {
        sseTentativasReconexao = 0
        pararFallbackPollingPdv()
        atualizarStatusConexaoSsePdv('live')
        if (typeof payload.printerOnline === 'boolean') {
            atualizarBadgeImpressoraPdv(payload.printerOnline)
        }
        return
    }

    if (tipo === 'printer.status') {
        atualizarBadgeImpressoraPdv(Boolean(payload.printerOnline))
        return
    }

    if (tipo === 'store.status') {
        if (typeof payload.is_open === 'boolean') {
            atualizarBadgeStatusLojaPdv(payload.is_open)
        }
        agendarSincronizacaoSsePdv({ loja: true })
        return
    }

    if (tipo === 'cash_register.updated') {
        agendarSincronizacaoSsePdv({ caixa: true })
        return
    }

    if (tipo === 'menu.updated') {
        if (payload && payload.menuItemId !== undefined && payload.stock !== undefined) {
            const alvo = menuItemsEmCache.find((m) => Number(m.id) === Number(payload.menuItemId))
            if (alvo) {
                alvo.stock = Number(payload.stock)
                renderizarCatalogoPdv()
                if (MODAL_PDV_COMANDOS && MODAL_PDV_COMANDOS.open) {
                    renderizarPaletaComandosPdv()
                }
            }
        }
        agendarSincronizacaoSsePdv({ menu: true })
        return
    }

    if (tipo === 'order.created') {
        const veioExterno =
            payload.origin === 'site' ||
            payload.origin === 'table_qr' ||
            payload.order_type === 'dine_in'
        if (veioExterno) {
            const idTxt = payload.orderId ? `#${payload.orderId}` : 'novo'
            const nomeTxt =
                typeof payload.customer_name === 'string' && payload.customer_name.trim()
                    ? ` — ${payload.customer_name.trim()}`
                    : ''
            const origemTxt =
                payload.order_type === 'dine_in' && payload.table_number
                    ? `Mesa ${payload.table_number}`
                    : 'Site'
            mostrarToastSsePdv(`Novo pedido ${idTxt} (${origemTxt})${nomeTxt}`, payload.orderId)
            tocarAlertaNovoPedidoPdv()
        }
        agendarSincronizacaoSsePdv({
            pedidos: true,
            mesas: payload.order_type === 'dine_in' || Boolean(payload.table_number),
            caixa: Boolean(payload.paid),
        })
        return
    }

    if (tipo === 'order.updated' || tipo === 'order.deleted' || tipo === 'table.updated') {
        if (eventoAfetaComandaEmEdicao(payload)) {
            const msgBanner =
                tipo === 'order.deleted'
                    ? 'Este pedido foi removido no servidor.'
                    : 'Este pedido foi atualizado no servidor. Clique para recarregar.'
            mostrarBannerComandaAtualizadaPdv(msgBanner)
        }
        agendarSincronizacaoSsePdv({
            pedidos: tipo !== 'table.updated' || vistaAtualPdv === 'pedidos',
            mesas:
                tipo === 'table.updated' ||
                payload.order_type === 'dine_in' ||
                Boolean(payload.table_number),
        })
    }
}

function fecharFonteSseAtual() {
    if (ssePdvFonte) {
        try {
            ssePdvFonte.close()
        } catch (_erro) {
            // noop
        }
        ssePdvFonte = null
    }
}

function agendarReconexaoSsePdv() {
    if (!ssePdvAtivo) return
    if (sseTimerReconexao !== null) return
    const tentativaAtual = sseTentativasReconexao
    const atraso = Math.min(
        SSE_BACKOFF_MAX_MS,
        SSE_BACKOFF_INICIAL_MS * Math.pow(2, Math.min(tentativaAtual, 5))
    )
    sseTentativasReconexao += 1
    sseTimerReconexao = setTimeout(async () => {
        sseTimerReconexao = null
        if (!ssePdvAtivo) return
        // Em falhas consecutivas (ex.: cookie HttpOnly de 15 min expirado gerando 401 no stream), renova a sessão antes de reconectar
        const deveTentarRefresh = tentativaAtual === 1 || (tentativaAtual > 1 && tentativaAtual % 4 === 0)
        if (deveTentarRefresh && !sseRenovacaoEmAndamento && typeof renovarToken === 'function') {
            sseRenovacaoEmAndamento = true
            try {
                const renovado = await renovarToken()
                if (renovado && renovado.ok) {
                    // aoRenovarSessao já aciona iniciarSsePdv() com o cookie renovado
                    return
                }
            } catch (_erro) {
                // noop
            } finally {
                sseRenovacaoEmAndamento = false
            }
        }
        if (!ssePdvAtivo) return
        conectarFonteSsePdv()
    }, atraso)
}

function conectarFonteSsePdv() {
    fecharFonteSseAtual()
    if (typeof EventSource !== 'function') {
        atualizarStatusConexaoSsePdv('offline')
        iniciarFallbackPollingPdv()
        return
    }

    const fonte = new EventSource(`${API_URL}/pedidos/stream`, { withCredentials: true })
    ssePdvFonte = fonte

    fonte.onopen = () => {
        if (ssePdvFonte !== fonte) return
        sseTentativasReconexao = 0
        pararFallbackPollingPdv()
        atualizarStatusConexaoSsePdv('live')
    }

    const tiposEvento = [
        'connected',
        'order.created',
        'order.updated',
        'order.deleted',
        'table.updated',
        'cash_register.updated',
        'store.status',
        'printer.status',
        'menu.updated',
    ]
    for (const tipo of tiposEvento) {
        fonte.addEventListener(tipo, (ev) => {
            if (ssePdvFonte !== fonte) return
            tratarEventoSsePdv(tipo, ev)
        })
    }

    fonte.onerror = () => {
        if (ssePdvFonte !== fonte) return
        fecharFonteSseAtual()
        atualizarStatusConexaoSsePdv('reconnecting')
        iniciarFallbackPollingPdv()
        agendarReconexaoSsePdv()
    }
}

function iniciarSsePdv() {
    ssePdvAtivo = true
    if (sseTimerReconexao !== null) {
        clearTimeout(sseTimerReconexao)
        sseTimerReconexao = null
    }
    sseTentativasReconexao = 0
    atualizarStatusConexaoSsePdv('connecting')
    conectarFonteSsePdv()
}

function encerrarSsePdv() {
    ssePdvAtivo = false
    if (sseTimerReconexao !== null) {
        clearTimeout(sseTimerReconexao)
        sseTimerReconexao = null
    }
    if (sseTimerDebouncePedidos !== null) {
        clearTimeout(sseTimerDebouncePedidos)
        sseTimerDebouncePedidos = null
    }
    if (sseTimerDebounceMesas !== null) {
        clearTimeout(sseTimerDebounceMesas)
        sseTimerDebounceMesas = null
    }
    if (sseTimerDebounceCaixa !== null) {
        clearTimeout(sseTimerDebounceCaixa)
        sseTimerDebounceCaixa = null
    }
    if (sseTimerDebounceLoja !== null) {
        clearTimeout(sseTimerDebounceLoja)
        sseTimerDebounceLoja = null
    }
    if (sseTimerDebounceMenu !== null) {
        clearTimeout(sseTimerDebounceMenu)
        sseTimerDebounceMenu = null
    }
    pararFallbackPollingPdv()
    fecharFonteSseAtual()
}

if (BTN_PDV_ALTERNAR_SOM) {
    BTN_PDV_ALTERNAR_SOM.addEventListener('click', alternarSomPdv)
}
if (BTN_FECHAR_PDV_SSE_TOAST) {
    BTN_FECHAR_PDV_SSE_TOAST.addEventListener('click', ocultarToastSsePdv)
}
if (BTN_VER_PEDIDO_SSE_TOAST) {
    BTN_VER_PEDIDO_SSE_TOAST.addEventListener('click', async () => {
        const alvoId = ultimoPedidoSseToastId
        ocultarToastSsePdv()
        if (PDV_PEDIDOS_BUSCA && PDV_PEDIDOS_BUSCA.value) {
            PDV_PEDIDOS_BUSCA.value = ''
            if (BTN_LIMPAR_BUSCA_PDV) BTN_LIMPAR_BUSCA_PDV.hidden = true
        }
        if (alvoId) {
            pedidoDestaqueSseId = alvoId
            if (timerDestaqueSse !== null) clearTimeout(timerDestaqueSse)
            timerDestaqueSse = setTimeout(() => {
                timerDestaqueSse = null
                pedidoDestaqueSseId = null
                if (vistaAtualPdv === 'pedidos') {
                    renderizarTabelaPedidosDoDia()
                }
            }, 4500)
        }
        alternarVistaPdv('pedidos')
        paginaPedidosAtual = 1
        await carregarPedidosDoDia()
    })
}
if (BTN_DROP_PDV_ATALHOS && MODAL_PDV_ATALHOS) {
    BTN_DROP_PDV_ATALHOS.addEventListener('click', () => {
        if (PDV_MENU_DROPDOWN) PDV_MENU_DROPDOWN.hidden = true
        abrirModalPdv(MODAL_PDV_ATALHOS)
    })
}
if (BTN_FECHAR_MODAL_PDV_ATALHOS && MODAL_PDV_ATALHOS) {
    BTN_FECHAR_MODAL_PDV_ATALHOS.addEventListener('click', () => {
        fecharModalPdv(MODAL_PDV_ATALHOS)
    })
}
if (BTN_PDV_RECARREGAR_COMANDA) {
    BTN_PDV_RECARREGAR_COMANDA.addEventListener('click', () => {
        ocultarBannerComandaAtualizadaPdv()
        if (pedidoEmEdicaoId) {
            abrirEditarPedidoPorId(pedidoEmEdicaoId, vistaRetornoComandaPdv)
        }
    })
}
if (typeof aoRenovarSessao === 'function') {
    aoRenovarSessao(() => {
        if (ssePdvAtivo) {
            iniciarSsePdv()
        }
    })
}
if (typeof window.addEventListener === 'function') {
    window.addEventListener('beforeunload', encerrarSsePdv)
}

// =========================================================================
// PDV PRO: KDS + BANCADA, MEMÓRIA DO CLIENTE, CONFERÊNCIA DE CAIXA,
// TRANSFERIR / JUNTAR MESAS E PALETA CTRL+K (MODO 86 + LOJA)
// =========================================================================

function alternarTelaCheiaKdsPdv(forcarEstado) {
    const proximo = typeof forcarEstado === 'boolean' ? forcarEstado : !kdsTelaCheiaAtiva
    kdsTelaCheiaAtiva = proximo
    if (PDV_APP) {
        PDV_APP.classList.toggle('is-kds-fullscreen', proximo)
    }
    if (PDV_TOPBAR) {
        PDV_TOPBAR.hidden = vistaAtualPdv === 'comanda' || (vistaAtualPdv === 'kds' && proximo)
    }
    if (BTN_PDV_KDS_TELA_CHEIA) {
        BTN_PDV_KDS_TELA_CHEIA.setAttribute('aria-pressed', proximo ? 'true' : 'false')
        BTN_PDV_KDS_TELA_CHEIA.textContent = proximo ? 'Sair da Tela Cheia (ESC)' : 'Tela Cheia Cozinha'
    }
}

function extrairItensProducaoPedidoKds(order) {
    const linhas = []
    let seq = 0
    const oItems = Array.isArray(order && order.order_items) ? order.order_items : []
    for (const oi of oItems) {
        const nome = (oi.menuItem && oi.menuItem.name) || oi.name || `Item #${oi.menu_item_id || '?'}`
        const qtd = Math.max(1, Number(oi.quantity || 1))
        const detalhesPartes = []
        if (oi.notes && String(oi.notes).trim()) {
            detalhesPartes.push(String(oi.notes).trim())
        }
        if (oi.customizations && typeof oi.customizations === 'object') {
            if (Array.isArray(oi.customizations)) {
                for (const c of oi.customizations) {
                    const txt = typeof c === 'string' ? c : (c && (c.label || c.summary || c.name))
                    if (txt && String(txt).trim()) detalhesPartes.push(String(txt).trim())
                }
            } else if (oi.customizations.summary && String(oi.customizations.summary).trim()) {
                detalhesPartes.push(String(oi.customizations.summary).trim())
            }
        }
        const chave = normalizarTextoPdv(nome)
        linhas.push({
            itemKey: `menu:${seq++}:${chave}`,
            nome: String(nome),
            chave,
            quantidade: qtd,
            notes: detalhesPartes.join(' · '),
        })
    }
    const uItems = Array.isArray(order && order.unit_items) ? order.unit_items : []
    for (const ui of uItems) {
        const nome = ui.name || (ui.unit && ui.unit.name) || 'Peça unitária'
        const qtd = Math.max(1, Number(ui.quantity || 1))
        const chave = normalizarTextoPdv(nome)
        linhas.push({
            itemKey: `unit:${seq++}:${chave}`,
            nome: String(nome),
            chave,
            quantidade: qtd,
            notes: '',
        })
    }
    const addons = Array.isArray(order && order.addons) ? order.addons : []
    for (const ad of addons) {
        const nome = (ad && ad.name) || 'Adicional'
        const qtd = Math.max(1, Number((ad && ad.quantity) || 1))
        const chave = normalizarTextoPdv(nome)
        linhas.push({
            itemKey: `addon:${seq++}:${chave}`,
            nome: String(nome),
            chave,
            quantidade: qtd,
            notes: '',
        })
    }
    return linhas
}

function alternarItemChecklistKds(orderId, itemKey) {
    const idChave = String(orderId)
    let marcados = kdsChecklistPorPedidoPdv.get(idChave)
    if (!marcados) {
        marcados = new Set()
        kdsChecklistPorPedidoPdv.set(idChave, marcados)
    }
    if (marcados.has(itemKey)) {
        marcados.delete(itemKey)
    } else {
        marcados.add(itemKey)
    }
    renderizarKdsPdv()
}

async function voltarStatusPedidoKds(order) {
    if (!order || !order.id || kdsAcaoEmAndamento) return
    const st = String(order.status || '')
    let destino = null
    if (st === 'Em preparo') {
        destino = 'Pendente'
    } else if (st === 'Saiu para entrega') {
        destino = 'Em preparo'
    }
    if (!destino) return
    kdsAcaoEmAndamento = true
    mostrarMensagemElemento(MENSAGEM_PDV_KDS, '', null)
    try {
        const res = await requisicaoApi(`/pedidos/${order.id}`, {
            method: 'PUT',
            comAuth: true,
            body: { status: destino, skip_auto_print: true },
        })
        if (!res || !res.ok) {
            mostrarMensagemElemento(
                MENSAGEM_PDV_KDS,
                (res && res.erro) || `Não foi possível retornar o pedido #${order.id}.`,
                'erro'
            )
            return
        }
        await carregarPedidosDoDia()
        mostrarMensagemElemento(MENSAGEM_PDV_KDS, `Pedido #${order.id} retornou para ${destino}.`, 'sucesso')
    } finally {
        kdsAcaoEmAndamento = false
    }
}

async function avancarStatusPedidoKds(order) {
    if (!order || !order.id || kdsAcaoEmAndamento) return
    kdsAcaoEmAndamento = true
    mostrarMensagemElemento(MENSAGEM_PDV_KDS, '', null)
    try {
        const st = String(order.status || '')
        const tipo = String(order.order_type || 'delivery')
        let res = null

        if (st === 'Pendente' || st === 'Confirmado') {
            res = await requisicaoApi(`/pedidos/${order.id}`, {
                method: 'PUT',
                comAuth: true,
                body: { status: 'Em preparo', skip_auto_print: true },
            })
        } else if (st === 'Em preparo') {
            if (tipo === 'delivery') {
                res = await requisicaoApi(`/pedidos/${order.id}/despachar`, {
                    method: 'PATCH',
                    comAuth: true,
                    body: {},
                })
            } else {
                // Para Mesa / Balcão marca como Entregue preservando paid sem fechar a conta automaticamente
                res = await requisicaoApi(`/pedidos/${order.id}`, {
                    method: 'PUT',
                    comAuth: true,
                    body: { status: 'Entregue', skip_auto_print: true },
                })
            }
        } else if (st === 'Saiu para entrega') {
            res = await requisicaoApi(`/pedidos/${order.id}`, {
                method: 'PUT',
                comAuth: true,
                body: { status: 'Entregue', skip_auto_print: true },
            })
        }

        if (!res || !res.ok) {
            mostrarMensagemElemento(
                MENSAGEM_PDV_KDS,
                (res && res.erro) || `Não foi possível atualizar o pedido #${order.id}.`,
                'erro'
            )
            return
        }
        await carregarPedidosDoDia()
        mostrarMensagemElemento(MENSAGEM_PDV_KDS, `Pedido #${order.id} atualizado no KDS.`, 'sucesso')
    } finally {
        kdsAcaoEmAndamento = false
    }
}

async function reimprimirPedidoKds(orderId) {
    if (!orderId || kdsAcaoEmAndamento) return
    kdsAcaoEmAndamento = true
    mostrarMensagemElemento(MENSAGEM_PDV_KDS, '', null)
    try {
        const res = await requisicaoApi(`/pedidos/${orderId}/imprimir`, {
            method: 'POST',
            comAuth: true,
            body: { reprint: true },
        })
        if (!res.ok) {
            mostrarMensagemElemento(MENSAGEM_PDV_KDS, res.erro || 'Não foi possível reimprimir a comanda.', 'erro')
            return
        }
        mostrarMensagemElemento(MENSAGEM_PDV_KDS, `Pedido #${orderId} reenviado para impressão.`, 'sucesso')
    } finally {
        kdsAcaoEmAndamento = false
    }
}

function renderizarKdsPdv() {
    if (!PDV_VIEW_KDS || !PDV_KDS_COL_NOVOS || !PDV_KDS_COL_PREPARO || !PDV_KDS_COL_ROTA) return

    const termoBusca = normalizarTextoPdv(kdsBuscaTermoPdv)

    // Somente pedidos reais (exclui rascunhos locais, Entregue, Cancelado e encomendas fora da janela de 60 min)
    const ativos = (Array.isArray(pedidosListaCache) ? pedidosListaCache : []).filter((o) => {
        if (!o || o.is_draft) return false
        const st = String(o.status || '')
        if (st === 'Entregue' || st === 'Cancelado') return false
        if (!encomendaDeveEntrarNoKdsPdv(o)) return false
        if (kdsFiltroTipoPdv) {
            const tipo = String(o.order_type || 'delivery')
            if (tipo !== kdsFiltroTipoPdv) return false
        }
        if (kdsApenasAtrasadosPdv) {
            const mins = calcularMinutosDesde(o.order_date || o.createdAt)
            if (mins === null || mins < 20) return false
        }
        if (termoBusca) {
            const nomeCli = (o.Customer && o.Customer.name) || ''
            const itensNomes = extrairItensProducaoPedidoKds(o)
                .map((it) => it.nome)
                .join(' ')
            const mesaTxt = o.table_number ? `mesa ${o.table_number} ${String(o.table_number).padStart(2, '0')}` : ''
            const textoCard = normalizarTextoPdv(`#${o.id} ${o.id} ${nomeCli} ${mesaTxt} ${itensNomes} ${o.notes || ''}`)
            if (!textoCard.includes(termoBusca)) return false
        }
        return true
    })

    // Ordem FIFO real: pedido mais antigo/urgente sempre no topo da coluna
    const ordenarFifo = (a, b) => {
        const ta = new Date(a.order_date || a.createdAt || 0).getTime() || 0
        const tb = new Date(b.order_date || b.createdAt || 0).getTime() || 0
        if (ta !== tb) return ta - tb
        return Number(a.id || 0) - Number(b.id || 0)
    }

    const colNovos = []
    const colPreparo = []
    const colRota = []
    for (const ped of ativos) {
        const st = String(ped.status || '')
        if (st === 'Pendente' || st === 'Confirmado') {
            colNovos.push(ped)
        } else if (st === 'Saiu para entrega') {
            colRota.push(ped)
        } else {
            colPreparo.push(ped)
        }
    }
    colNovos.sort(ordenarFifo)
    colPreparo.sort(ordenarFifo)
    colRota.sort(ordenarFifo)

    if (PDV_KDS_RESUMO_ATIVOS) {
        const totalProd = colNovos.length + colPreparo.length
        PDV_KDS_RESUMO_ATIVOS.textContent = `${totalProd} em produção · ${colRota.length} em rota`
    }
    if (PDV_KDS_COUNT_NOVOS) PDV_KDS_COUNT_NOVOS.textContent = String(colNovos.length)
    if (PDV_KDS_COUNT_PREPARO) PDV_KDS_COUNT_PREPARO.textContent = String(colPreparo.length)
    if (PDV_KDS_COUNT_ROTA) PDV_KDS_COUNT_ROTA.textContent = String(colRota.length)

    // Resumo Inteligente da Bancada (agrega colunas Novos + Em Preparo)
    const mapaBancada = new Map()
    for (const ped of [...colNovos, ...colPreparo]) {
        for (const it of extrairItensProducaoPedidoKds(ped)) {
            const atual = mapaBancada.get(it.chave)
            if (atual) {
                atual.quantidade += it.quantidade
            } else {
                mapaBancada.set(it.chave, { chave: it.chave, nome: it.nome, quantidade: it.quantidade })
            }
        }
    }

    if (kdsItemDestaquePdv && !mapaBancada.has(kdsItemDestaquePdv)) {
        kdsItemDestaquePdv = ''
    }
    if (BTN_PDV_KDS_LIMPAR_FILTRO_BANCADA) {
        BTN_PDV_KDS_LIMPAR_FILTRO_BANCADA.hidden = !kdsItemDestaquePdv
    }
    if (BTN_PDV_KDS_TOGGLE_BANCADA) {
        BTN_PDV_KDS_TOGGLE_BANCADA.setAttribute('aria-expanded', kdsBancadaRecolhidaPdv ? 'false' : 'true')
        BTN_PDV_KDS_TOGGLE_BANCADA.textContent = kdsBancadaRecolhidaPdv ? 'Expandir Bancada' : 'Recolher Bancada'
    }

    if (PDV_KDS_BANCADA_LISTA) {
        PDV_KDS_BANCADA_LISTA.hidden = kdsBancadaRecolhidaPdv
        PDV_KDS_BANCADA_LISTA.replaceChildren()
        const listaBancada = Array.from(mapaBancada.values()).sort(
            (a, b) => b.quantidade - a.quantidade || a.nome.localeCompare(b.nome)
        )
        if (listaBancada.length === 0) {
            PDV_KDS_BANCADA_LISTA.appendChild(
                criarTexto('span', 'Nenhum item aguardando preparo na bancada.', 'pdv-empty-state__text')
            )
        } else {
            for (const entry of listaBancada) {
                const chip = document.createElement('button')
                chip.type = 'button'
                chip.className = 'kds-bancada-chip order-money'
                if (kdsItemDestaquePdv === entry.chave) {
                    chip.classList.add('is-active')
                }
                chip.textContent = `${entry.quantidade}× ${entry.nome}`
                chip.addEventListener('click', () => {
                    kdsItemDestaquePdv = kdsItemDestaquePdv === entry.chave ? '' : entry.chave
                    renderizarKdsPdv()
                })
                PDV_KDS_BANCADA_LISTA.appendChild(chip)
            }
        }
    }

    const montarColuna = (container, lista, tipoColuna) => {
        container.replaceChildren()
        if (lista.length === 0) {
            const vazio = criarTexto('p', 'Nenhum pedido nesta etapa.', 'pdv-empty-state__text')
            container.appendChild(vazio)
            return
        }
        for (const order of lista) {
            const itens = extrairItensProducaoPedidoKds(order)
            const marcadosSet = kdsChecklistPorPedidoPdv.get(String(order.id))
            const totalItens = itens.length
            let qtdMarcados = 0
            if (marcadosSet) {
                for (const it of itens) {
                    if (marcadosSet.has(it.itemKey)) qtdMarcados += 1
                }
            }
            const todosProntos = totalItens > 0 && qtdMarcados === totalItens

            const minutos = calcularMinutosDesde(order.order_date || order.createdAt)
            const classeUrgencia =
                minutos !== null && minutos >= 30
                    ? 'is-sla-late'
                    : minutos !== null && minutos >= 15
                      ? 'is-sla-warn'
                      : 'is-sla-ok'

            const card = document.createElement('article')
            card.className = `kds-card ${classeUrgencia}`
            if (todosProntos) card.classList.add('is-all-ready')
            card.setAttribute('data-order-id', String(order.id))
            card.setAttribute('draggable', 'true')
            card.addEventListener('dragstart', (evento) => {
                dragKdsPedidoIdPdv = Number(order.id)
                card.classList.add('is-dragging')
                if (evento && evento.dataTransfer && typeof evento.dataTransfer.setData === 'function') {
                    evento.dataTransfer.setData('text/plain', String(order.id))
                }
            })
            card.addEventListener('dragend', () => {
                dragKdsPedidoIdPdv = null
                card.classList.remove('is-dragging')
            })
            if (kdsItemDestaquePdv) {
                const contem = itens.some((i) => i.chave === kdsItemDestaquePdv)
                card.classList.add(contem ? 'is-highlighted' : 'is-dimmed')
            }

            const top = document.createElement('div')
            top.className = 'kds-card__top'
            const idGroup = document.createElement('div')
            idGroup.className = 'kds-card__id-group'
            idGroup.appendChild(criarTexto('strong', `#${order.id}`, 'order-money'))

            const tipoPillClasse =
                order.order_type === 'dine_in'
                    ? 'kds-type-pill is-mesa'
                    : order.order_type === 'pickup'
                      ? 'kds-type-pill is-pickup'
                      : 'kds-type-pill is-delivery'
            const tipoTxt =
                order.order_type === 'dine_in' && order.table_number
                    ? `Mesa ${String(order.table_number).padStart(2, '0')}`
                    : traduzirTipoPedidoPdv(order.order_type)
            idGroup.appendChild(criarTexto('span', tipoTxt, tipoPillClasse))

            if (minutos !== null && minutos >= 30) {
                idGroup.appendChild(criarTexto('span', 'ATRASADO', 'kds-badge-late'))
            }
            if (order.is_preorder) {
                idGroup.appendChild(criarTexto('span', 'ENCOMENDA', 'kds-badge-preorder'))
            }

            const sla = calcularSlaPedido(order)
            top.append(idGroup, criarTexto('span', sla.texto, sla.classe))

            const meta = document.createElement('div')
            meta.className = 'kds-card__meta'
            const nomeCli = (order.Customer && order.Customer.name) || 'Cliente'
            const origemInfo = traduzirOrigemPedido(order.origin)
            meta.appendChild(criarTexto('span', `${nomeCli} · ${origemInfo.texto}`))
            if (totalItens > 0) {
                const progTexto = `${qtdMarcados}/${totalItens} prontos`
                meta.appendChild(
                    criarTexto(
                        'span',
                        progTexto,
                        todosProntos ? 'kds-card__progress is-done order-money' : 'kds-card__progress order-money'
                    )
                )
            }

            const itensBox = document.createElement('div')
            itensBox.className = 'kds-card__items'
            for (const it of itens) {
                const estaMarcado = Boolean(marcadosSet && marcadosSet.has(it.itemKey))
                const itemBtn = document.createElement('button')
                itemBtn.type = 'button'
                itemBtn.className = estaMarcado ? 'kds-item-check is-checked' : 'kds-item-check'
                itemBtn.setAttribute('aria-pressed', estaMarcado ? 'true' : 'false')
                itemBtn.appendChild(criarTexto('span', estaMarcado ? '✓' : '', 'kds-item-check__box'))
                itemBtn.appendChild(criarTexto('span', `${it.quantidade}x ${it.nome}`, 'kds-item-check__label'))
                itemBtn.addEventListener('click', () => alternarItemChecklistKds(order.id, it.itemKey))
                itensBox.appendChild(itemBtn)
                if (it.notes) {
                    itensBox.appendChild(criarTexto('span', it.notes, 'kds-card__item-obs'))
                }
            }
            if (order.preorder_note && String(order.preorder_note).trim()) {
                itensBox.appendChild(criarTexto('span', `Encomenda: ${String(order.preorder_note).trim()}`, 'kds-card__obs'))
            }
            if (order.notes && String(order.notes).trim()) {
                itensBox.appendChild(criarTexto('span', `Obs: ${String(order.notes).trim()}`, 'kds-card__obs'))
            }

            const acoes = document.createElement('div')
            acoes.className = 'kds-card__actions'
            let labelAvancar = 'Iniciar Preparo'
            if (tipoColuna === 'preparo') {
                labelAvancar = order.order_type === 'delivery' ? 'Despachar' : 'Pronto / Entregar'
            } else if (tipoColuna === 'rota') {
                labelAvancar = 'Confirmar Entrega'
            }

            if (tipoColuna === 'preparo' || tipoColuna === 'rota') {
                const btnVoltar = criarTexto('button', '← Voltar', 'btn-secondary-solid btn-mini btn-kds-voltar')
                btnVoltar.type = 'button'
                btnVoltar.addEventListener('click', () => voltarStatusPedidoKds(order))
                acoes.appendChild(btnVoltar)
            }

            const btnAvancar = criarTexto(
                'button',
                labelAvancar,
                todosProntos
                    ? 'btn-primary-solid btn-mini btn-kds-avancar is-ready'
                    : 'btn-primary-solid btn-mini btn-kds-avancar'
            )
            btnAvancar.type = 'button'
            btnAvancar.addEventListener('click', () => avancarStatusPedidoKds(order))

            const btnAbrir = criarTexto('button', 'Abrir', 'btn-secondary-solid btn-mini')
            btnAbrir.type = 'button'
            btnAbrir.addEventListener('click', () => abrirEditarPedidoPorId(order.id, 'kds'))

            const btnReimp = criarTexto('button', 'Reimprimir', 'btn-secondary-solid btn-mini')
            btnReimp.type = 'button'
            btnReimp.addEventListener('click', () => reimprimirPedidoKds(order.id))

            acoes.append(btnAvancar, btnAbrir, btnReimp)
            card.append(top, meta, itensBox, acoes)
            container.appendChild(card)
        }
    }

    montarColuna(PDV_KDS_COL_NOVOS, colNovos, 'novos')
    montarColuna(PDV_KDS_COL_PREPARO, colPreparo, 'preparo')
    montarColuna(PDV_KDS_COL_ROTA, colRota, 'rota')
}

if (PDV_KDS_BUSCA) {
    PDV_KDS_BUSCA.addEventListener('input', () => {
        kdsBuscaTermoPdv = lerTexto(PDV_KDS_BUSCA)
        renderizarKdsPdv()
    })
}
if (BTN_PDV_KDS_FILTRO_ATRASADOS) {
    BTN_PDV_KDS_FILTRO_ATRASADOS.addEventListener('click', () => {
        kdsApenasAtrasadosPdv = !kdsApenasAtrasadosPdv
        BTN_PDV_KDS_FILTRO_ATRASADOS.classList.toggle('is-active', kdsApenasAtrasadosPdv)
        BTN_PDV_KDS_FILTRO_ATRASADOS.setAttribute('aria-pressed', kdsApenasAtrasadosPdv ? 'true' : 'false')
        renderizarKdsPdv()
    })
}
if (BTN_PDV_KDS_TOGGLE_BANCADA) {
    BTN_PDV_KDS_TOGGLE_BANCADA.addEventListener('click', () => {
        kdsBancadaRecolhidaPdv = !kdsBancadaRecolhidaPdv
        renderizarKdsPdv()
    })
}

if (PDV_KDS_FILTROS_TIPO) {
    for (const btn of PDV_KDS_FILTROS_TIPO.querySelectorAll('.filter-pill')) {
        btn.addEventListener('click', () => {
            kdsFiltroTipoPdv = btn.getAttribute('data-kds-tipo') || ''
            for (const outro of PDV_KDS_FILTROS_TIPO.querySelectorAll('.filter-pill')) {
                outro.classList.toggle('is-active', outro === btn)
            }
            renderizarKdsPdv()
        })
    }
}
if (BTN_PDV_KDS_ATUALIZAR) {
    BTN_PDV_KDS_ATUALIZAR.addEventListener('click', carregarPedidosDoDia)
}
if (BTN_PDV_KDS_TELA_CHEIA) {
    BTN_PDV_KDS_TELA_CHEIA.addEventListener('click', () => alternarTelaCheiaKdsPdv())
}
if (BTN_PDV_KDS_LIMPAR_FILTRO_BANCADA) {
    BTN_PDV_KDS_LIMPAR_FILTRO_BANCADA.addEventListener('click', () => {
        kdsItemDestaquePdv = ''
        renderizarKdsPdv()
    })
}
if (BTN_PDV_KDS_VOLTAR) {
    BTN_PDV_KDS_VOLTAR.addEventListener('click', () => {
        alternarVistaPdv('pedidos')
        carregarPedidosDoDia()
    })
}

// MEMÓRIA DO CLIENTE ("Repetir último pedido")
function limparMemoriaClientePdv() {
    sequenciaMemoriaClientePdv += 1
    ultimoPedidoClienteMemoriaPdv = null
    if (PDV_CLIENTE_MEMORIA_BOX) PDV_CLIENTE_MEMORIA_BOX.hidden = true
    if (PDV_CLIENTE_MEMORIA_RESUMO) PDV_CLIENTE_MEMORIA_RESUMO.textContent = ''
    if (PDV_CLIENTE_MEMORIA_ITENS) PDV_CLIENTE_MEMORIA_ITENS.textContent = ''
    if (PDV_REPETIR_CONFIRMACAO) PDV_REPETIR_CONFIRMACAO.hidden = true
}

async function carregarMemoriaClientePdv(customerId) {
    if (!ehIdPositivo(customerId) || !PDV_CLIENTE_MEMORIA_BOX) return
    const seq = ++sequenciaMemoriaClientePdv
    if (PDV_REPETIR_CONFIRMACAO) PDV_REPETIR_CONFIRMACAO.hidden = true

    const res = await requisicaoApi(`/users/${customerId}/profile-summary`, { method: 'GET', comAuth: true })
    if (seq !== sequenciaMemoriaClientePdv) return
    if (!clientePdvSelecionado || Number(clientePdvSelecionado.id) !== Number(customerId)) return
    if (!res.ok || !res.dados) {
        PDV_CLIENTE_MEMORIA_BOX.hidden = true
        return
    }

    const pedidos = (Array.isArray(res.dados.orders) ? res.dados.orders : []).filter(
        (o) => o && String(o.status || '') !== 'Cancelado'
    )
    if (pedidos.length === 0) {
        ultimoPedidoClienteMemoriaPdv = null
        PDV_CLIENTE_MEMORIA_BOX.hidden = true
        return
    }

    const ultimo = pedidos[0]
    ultimoPedidoClienteMemoriaPdv = ultimo
    const dataTxt = formatarDataHoraBrtPedido(ultimo.order_date || ultimo.createdAt).split(' ')[0] || 'recente'
    if (PDV_CLIENTE_MEMORIA_RESUMO) {
        PDV_CLIENTE_MEMORIA_RESUMO.textContent = `${pedidos.length} ${pedidos.length === 1 ? 'pedido' : 'pedidos'} · último em ${dataTxt} (${formatarMoeda(ultimo.total_amount)})`
    }
    if (PDV_CLIENTE_MEMORIA_ITENS) {
        const nomes = []
        for (const oi of Array.isArray(ultimo.order_items) ? ultimo.order_items : []) {
            const nm = (oi.menuItem && oi.menuItem.name) || `Item #${oi.menu_item_id}`
            nomes.push(`${oi.quantity || 1}x ${nm}`)
        }
        for (const ui of Array.isArray(ultimo.unit_items) ? ultimo.unit_items : []) {
            nomes.push(`${ui.quantity || 1}x ${ui.name || 'Peça'}`)
        }
        PDV_CLIENTE_MEMORIA_ITENS.textContent = nomes.slice(0, 4).join(', ')
    }
    PDV_CLIENTE_MEMORIA_BOX.hidden = false
}

function aplicarUltimoPedidoNaComandaPdv(modo) {
    if (!ultimoPedidoClienteMemoriaPdv) return
    if (PDV_REPETIR_CONFIRMACAO) PDV_REPETIR_CONFIRMACAO.hidden = true

    const novosItens = []
    const esgotados = []

    const oItems = Array.isArray(ultimoPedidoClienteMemoriaPdv.order_items)
        ? ultimoPedidoClienteMemoriaPdv.order_items
        : []
    for (const oi of oItems) {
        const menuId = Number(oi.menu_item_id || (oi.menuItem && oi.menuItem.id))
        const menuAtual = menuItemsEmCache.find((m) => Number(m.id) === menuId)
        const nomeItem = (menuAtual && menuAtual.name) || (oi.menuItem && oi.menuItem.name) || `Item #${menuId}`
        if (!menuAtual || Number(menuAtual.stock || 0) <= 0 || Boolean(menuAtual.is_paused_by_unit)) {
            esgotados.push(nomeItem)
            continue
        }
        const qtdDesejada = Math.max(1, Number(oi.quantity || 1))
        const qtdAjustada = Math.min(qtdDesejada, Number(menuAtual.stock || qtdDesejada))
        const custInfo = extrairCustomizacoesEResumoDeOrderItemPdv(oi, menuAtual)
        novosItens.push({
            tipo: 'menu',
            id: menuAtual.id,
            name: menuAtual.name,
            price: Number(menuAtual.price || 0),
            unitExtraPrice: custInfo.unitExtraPrice,
            step: 1,
            stock: Number(menuAtual.stock),
            quantity: qtdAjustada,
            notes: oi.notes ? String(oi.notes).trim() : '',
            addons: [],
            customizations: custInfo.customizations,
            customizationsResumo: custInfo.customizationsResumo,
        })
    }

    const uItems = Array.isArray(ultimoPedidoClienteMemoriaPdv.unit_items)
        ? ultimoPedidoClienteMemoriaPdv.unit_items
        : []
    for (const ui of uItems) {
        const unitId = Number(ui.unit_id || ui.id)
        const unitAtual = unidadesEmCache.find((u) => Number(u.id) === unitId)
        if (!unitAtual) continue
        novosItens.push({
            tipo: 'unit',
            id: unitAtual.id,
            name: unitAtual.name,
            price: Number(unitAtual.price || 0),
            step: obterPassoUnit(unitAtual),
            stock: null,
            quantity: Math.max(obterPassoUnit(unitAtual), Number(ui.quantity || 1)),
            notes: '',
            addons: [],
        })
    }

    const aItems =
        Array.isArray(ultimoPedidoClienteMemoriaPdv.order_addons) && ultimoPedidoClienteMemoriaPdv.order_addons.length > 0
            ? ultimoPedidoClienteMemoriaPdv.order_addons
            : Array.isArray(ultimoPedidoClienteMemoriaPdv.addons)
              ? ultimoPedidoClienteMemoriaPdv.addons
              : []
    const opcoesAddons = obterOpcoesPdvPorTipo('standalone_addon', false)
    for (const a of aItems) {
        if (!a) continue
        const aId = Number(a.catalog_option_id || a.id || 0)
        const aNomeNorm = normalizarTextoPdv(a.name || '')
        const optRef =
            (aId > 0 ? opcoesAddons.find((o) => Number(o.id) === aId) : null) ||
            (aNomeNorm ? opcoesAddons.find((o) => normalizarTextoPdv(o.name) === aNomeNorm) : null) ||
            (aId > 0 ? catalogOptionsPdv.find((o) => Number(o.id) === aId) : null) ||
            (aNomeNorm ? catalogOptionsPdv.find((o) => normalizarTextoPdv(o.name) === aNomeNorm) : null) ||
            null
        if (optRef && optRef.is_active === false) {
            esgotados.push(String(a.name || optRef.name || 'Adicional'))
            continue
        }
        const resolvedId = Number((optRef && optRef.id) || aId || 0)
        novosItens.push({
            tipo: 'addon',
            id: resolvedId,
            catalog_option_id: resolvedId > 0 ? resolvedId : null,
            name: String(a.name || (optRef && optRef.name) || 'Adicional'),
            price: Number(a.unit_price || a.price || (optRef && optRef.price) || 0),
            unitExtraPrice: 0,
            step: 1,
            stock: null,
            quantity: Math.max(1, Number(a.quantity || 1)),
            notes: '',
            addons: [],
            customizations: [],
            customizationsResumo: [],
        })
    }

    if (novosItens.length === 0) {
        mostrarMensagemElemento(
            MENSAGEM_PDV,
            esgotados.length > 0
                ? `Itens do último pedido indisponíveis no estoque: ${esgotados.join(', ')}.`
                : 'Nenhum item disponível para repetir neste pedido.',
            'erro'
        )
        return
    }

    if (modo === 'substituir') {
        comandaPdvItens = novosItens
    } else {
        comandaPdvItens = [...comandaPdvItens, ...novosItens]
    }
    renderizarComandaPdv()
    sincronizarRascunhoComandaAtualPdv()

    if (esgotados.length > 0) {
        mostrarMensagemElemento(
            MENSAGEM_PDV,
            `Último pedido carregado. Itens esgotados ignorados: ${esgotados.join(', ')}.`,
            'sucesso'
        )
    } else {
        mostrarMensagemElemento(MENSAGEM_PDV, 'Itens do último pedido carregados na comanda.', 'sucesso')
    }
}

if (BTN_PDV_REPETIR_ULTIMO_PEDIDO) {
    BTN_PDV_REPETIR_ULTIMO_PEDIDO.addEventListener('click', () => {
        if (!ultimoPedidoClienteMemoriaPdv) return
        if (comandaPdvItens.length > 0 && PDV_REPETIR_CONFIRMACAO) {
            PDV_REPETIR_CONFIRMACAO.hidden = false
            return
        }
        aplicarUltimoPedidoNaComandaPdv('somar')
    })
}
if (BTN_PDV_REPETIR_SUBSTITUIR) {
    BTN_PDV_REPETIR_SUBSTITUIR.addEventListener('click', () => aplicarUltimoPedidoNaComandaPdv('substituir'))
}
if (BTN_PDV_REPETIR_SOMAR) {
    BTN_PDV_REPETIR_SOMAR.addEventListener('click', () => aplicarUltimoPedidoNaComandaPdv('somar'))
}
if (BTN_PDV_REPETIR_CANCELAR) {
    BTN_PDV_REPETIR_CANCELAR.addEventListener('click', () => {
        if (PDV_REPETIR_CONFIRMACAO) PDV_REPETIR_CONFIRMACAO.hidden = true
    })
}

// FECHAMENTO DE CAIXA COM CONFERÊNCIA DE GAVETA (CÉDULAS & SOBRA/FALTA)
function atualizarResumoConferenciaCaixaPdv() {
    if (!PDV_FECHAR_CAIXA_DIFERENCA) return
    const sum = (caixaAtualEstado && caixaAtualEstado.summary) || {}
    const esperado = Number(sum.cash_balance || 0)
    const bruto = PDV_FECHAR_CAIXA_CONTADO ? lerTexto(PDV_FECHAR_CAIXA_CONTADO) : ''

    PDV_FECHAR_CAIXA_DIFERENCA.classList.remove('is-exact', 'is-surplus', 'is-shortage')
    if (!bruto) {
        PDV_FECHAR_CAIXA_DIFERENCA.textContent = 'Sem conferência informada'
        return
    }
    const contado = parseValorMonetarioPdv(bruto)
    if (!Number.isFinite(contado) || contado < 0) {
        PDV_FECHAR_CAIXA_DIFERENCA.textContent = 'Valor inválido'
        return
    }
    const diff = Math.round((contado - esperado) * 100) / 100
    if (Math.abs(diff) < 0.005) {
        PDV_FECHAR_CAIXA_DIFERENCA.classList.add('is-exact')
        PDV_FECHAR_CAIXA_DIFERENCA.textContent = 'Bateu (R$ 0,00)'
    } else if (diff > 0) {
        PDV_FECHAR_CAIXA_DIFERENCA.classList.add('is-surplus')
        PDV_FECHAR_CAIXA_DIFERENCA.textContent = `Sobra +${formatarMoeda(diff)}`
    } else {
        PDV_FECHAR_CAIXA_DIFERENCA.classList.add('is-shortage')
        PDV_FECHAR_CAIXA_DIFERENCA.textContent = `Falta -${formatarMoeda(Math.abs(diff))}`
    }
}

function somarCedulasConferenciaCaixaPdv() {
    if (!MODAL_PDV_FECHAR_CAIXA || !PDV_FECHAR_CAIXA_CONTADO) return
    let soma = 0
    let algumPreenchido = false
    for (const inp of MODAL_PDV_FECHAR_CAIXA.querySelectorAll('input[data-cedula]')) {
        const denom = Number(inp.getAttribute('data-cedula') || 0)
        const qtd = Number.parseInt(limparDigitos(inp.value), 10)
        if (Number.isInteger(qtd) && qtd > 0) {
            soma += denom * qtd
            algumPreenchido = true
        }
    }
    if (PDV_FECHAR_CAIXA_MOEDAS && lerTexto(PDV_FECHAR_CAIXA_MOEDAS)) {
        const moedas = parseValorMonetarioPdv(PDV_FECHAR_CAIXA_MOEDAS.value)
        if (Number.isFinite(moedas) && moedas > 0) {
            soma += moedas
            algumPreenchido = true
        }
    }
    PDV_FECHAR_CAIXA_CONTADO.value = algumPreenchido ? formatarNumeroBr(soma) : ''
    atualizarResumoConferenciaCaixaPdv()
}

function abrirModalFecharCaixaPdv() {
    if (!MODAL_PDV_FECHAR_CAIXA) {
        fecharCaixaPdv()
        return
    }
    const sum = (caixaAtualEstado && caixaAtualEstado.summary) || {}
    if (PDV_FECHAR_CAIXA_ESPERADO) PDV_FECHAR_CAIXA_ESPERADO.textContent = formatarMoeda(sum.cash_balance || 0)
    if (PDV_FECHAR_CAIXA_TOTAL) PDV_FECHAR_CAIXA_TOTAL.textContent = formatarMoeda(sum.total_balance || 0)
    const ifoodTotalTurno = Number(
        sum.ifood_total !== undefined
            ? sum.ifood_total
            : (sum.entries_by_method && sum.entries_by_method.iFood) || 0
    )
    if (PDV_FECHAR_CAIXA_IFOOD_BOX) {
        PDV_FECHAR_CAIXA_IFOOD_BOX.hidden = !(ifoodTotalTurno > 0)
    }
    if (PDV_FECHAR_CAIXA_IFOOD) {
        PDV_FECHAR_CAIXA_IFOOD.textContent = formatarMoeda(ifoodTotalTurno)
    }
    for (const inp of MODAL_PDV_FECHAR_CAIXA.querySelectorAll('input[data-cedula]')) {
        inp.value = ''
    }
    if (PDV_FECHAR_CAIXA_MOEDAS) PDV_FECHAR_CAIXA_MOEDAS.value = ''
    if (PDV_FECHAR_CAIXA_CONTADO) PDV_FECHAR_CAIXA_CONTADO.value = ''
    if (PDV_FECHAR_CAIXA_OBS) PDV_FECHAR_CAIXA_OBS.value = ''
    atualizarResumoConferenciaCaixaPdv()
    abrirModalPdv(MODAL_PDV_FECHAR_CAIXA, MENSAGEM_MODAL_PDV_FECHAR_CAIXA)
}

async function confirmarFecharCaixaPdv() {
    if (fechandoCaixaPdv) return
    fechandoCaixaPdv = true
    mostrarMensagemElemento(MENSAGEM_MODAL_PDV_FECHAR_CAIXA, '', null)
    try {
        const payload = {}
        const contadoTexto = PDV_FECHAR_CAIXA_CONTADO ? lerTexto(PDV_FECHAR_CAIXA_CONTADO) : ''
        if (contadoTexto) {
            const contadoVal = parseValorMonetarioPdv(contadoTexto)
            if (!Number.isFinite(contadoVal) || contadoVal < 0) {
                mostrarMensagemElemento(MENSAGEM_MODAL_PDV_FECHAR_CAIXA, 'Informe um valor contado válido.', 'erro')
                return
            }
            payload.counted_cash = Number(contadoVal.toFixed(2))
        }
        const obs = PDV_FECHAR_CAIXA_OBS ? lerTexto(PDV_FECHAR_CAIXA_OBS) : ''
        if (obs) {
            payload.notes = obs
        }

        const res = await requisicaoApi('/cash-register/close', {
            method: 'POST',
            comAuth: true,
            body: payload,
        })
        if (!res.ok) {
            mostrarMensagemElemento(
                MENSAGEM_MODAL_PDV_FECHAR_CAIXA,
                res.erro || 'Não foi possível fechar o caixa.',
                'erro'
            )
            return
        }
        fecharModalPdv(MODAL_PDV_FECHAR_CAIXA)
        await carregarEstadoCaixaPdv()
        const conf = res.dados && res.dados.conference
        let msgFinal = 'Caixa fechado com sucesso.'
        if (conf) {
            const diff = Number(conf.cash_difference || 0)
            if (conf.status === 'exact') {
                msgFinal = `Caixa fechado com conferência exata (${formatarMoeda(conf.counted_cash)}).`
            } else if (conf.status === 'surplus') {
                msgFinal = `Caixa fechado com sobra de +${formatarMoeda(diff)}.`
            } else {
                msgFinal = `Caixa fechado com falta de -${formatarMoeda(Math.abs(diff))}.`
            }
        }
        mostrarMensagemElemento(MENSAGEM_PDV_CAIXA, msgFinal, 'sucesso')
    } finally {
        fechandoCaixaPdv = false
    }
}

if (MODAL_PDV_FECHAR_CAIXA) {
    for (const inp of MODAL_PDV_FECHAR_CAIXA.querySelectorAll('input[data-cedula]')) {
        inp.addEventListener('input', somarCedulasConferenciaCaixaPdv)
    }
}
if (PDV_FECHAR_CAIXA_MOEDAS) {
    PDV_FECHAR_CAIXA_MOEDAS.addEventListener('input', somarCedulasConferenciaCaixaPdv)
}
if (PDV_FECHAR_CAIXA_CONTADO) {
    PDV_FECHAR_CAIXA_CONTADO.addEventListener('input', atualizarResumoConferenciaCaixaPdv)
}
if (BTN_FECHAR_MODAL_PDV_FECHAR_CAIXA) {
    BTN_FECHAR_MODAL_PDV_FECHAR_CAIXA.addEventListener('click', () => fecharModalPdv(MODAL_PDV_FECHAR_CAIXA))
}
if (BTN_PDV_FECHAR_CAIXA_CANCELAR) {
    BTN_PDV_FECHAR_CAIXA_CANCELAR.addEventListener('click', () => fecharModalPdv(MODAL_PDV_FECHAR_CAIXA))
}
if (BTN_PDV_FECHAR_CAIXA_CONFIRMAR) {
    BTN_PDV_FECHAR_CAIXA_CONFIRMAR.addEventListener('click', confirmarFecharCaixaPdv)
}

// TRANSFERIR / JUNTAR MESAS
function atualizarEstadoTransferirMesaPdv() {
    if (!PDV_TRANSFERIR_MESA_DESTINO) return
    const destNum = Number(PDV_TRANSFERIR_MESA_DESTINO.value || 0)
    const ocupadaInfo = mesasOcupadasMapaTransferenciaPdv.get(String(destNum))
    const ehJuncao = Boolean(ocupadaInfo)
    if (PDV_TRANSFERIR_MESA_ALERTA_JUNCAO) {
        PDV_TRANSFERIR_MESA_ALERTA_JUNCAO.hidden = !ehJuncao
    }
    if (BTN_PDV_TRANSFERIR_MESA_CONFIRMAR) {
        BTN_PDV_TRANSFERIR_MESA_CONFIRMAR.textContent = ehJuncao ? 'Confirmar Junção' : 'Transferir Mesa'
    }
}

function abrirModalTransferirMesaPdv(item) {
    if (!MODAL_PDV_TRANSFERIR_MESA || !PDV_TRANSFERIR_MESA_DESTINO || !item) return
    mesaOrigemTransferenciaPdv = Number(item.num)
    mesasOcupadasMapaTransferenciaPdv = new Map()

    for (const o of pedidosMesasCachePdv) {
        if (o.status === 'Cancelado' || o.paid !== false) continue
        const key = String(Number(o.table_number || 0))
        const atual = mesasOcupadasMapaTransferenciaPdv.get(key) || { qtd: 0, total: 0 }
        atual.qtd += 1
        atual.total = Number((atual.total + Number(o.total_amount || 0)).toFixed(2))
        mesasOcupadasMapaTransferenciaPdv.set(key, atual)
    }

    if (TITULO_MODAL_PDV_TRANSFERIR_MESA) {
        TITULO_MODAL_PDV_TRANSFERIR_MESA.textContent = `Transferir / Juntar — Mesa ${String(item.num).padStart(2, '0')}`
    }
    if (PDV_TRANSFERIR_MESA_RESUMO) {
        PDV_TRANSFERIR_MESA_RESUMO.textContent = `Origem: Mesa ${String(item.num).padStart(2, '0')} · ${item.pedidosMesa.length} pedido(s) (${formatarMoeda(item.totalMesa)})`
    }

    PDV_TRANSFERIR_MESA_DESTINO.replaceChildren()
    for (const tbl of mesasCachePdv) {
        const num = Number(tbl.table_number)
        if (num === mesaOrigemTransferenciaPdv) continue
        const opt = document.createElement('option')
        opt.value = String(num)
        const ocup = mesasOcupadasMapaTransferenciaPdv.get(String(num))
        const labelPad = `Mesa ${String(num).padStart(2, '0')}`
        opt.textContent = ocup
            ? `${labelPad} — Ocupada (${formatarMoeda(ocup.total)} · Juntar)`
            : `${labelPad} — Livre`
        PDV_TRANSFERIR_MESA_DESTINO.appendChild(opt)
    }

    atualizarEstadoTransferirMesaPdv()
    abrirModalPdv(MODAL_PDV_TRANSFERIR_MESA, MENSAGEM_MODAL_PDV_TRANSFERIR_MESA)
}

async function confirmarTransferirMesaPdv() {
    if (transferindoMesaPdv || !mesaOrigemTransferenciaPdv || !PDV_TRANSFERIR_MESA_DESTINO) return
    const destinoNum = Number(PDV_TRANSFERIR_MESA_DESTINO.value || 0)
    if (!Number.isInteger(destinoNum) || destinoNum < 1) {
        mostrarMensagemElemento(MENSAGEM_MODAL_PDV_TRANSFERIR_MESA, 'Selecione uma mesa de destino válida.', 'erro')
        return
    }
    const ehJuncao = mesasOcupadasMapaTransferenciaPdv.has(String(destinoNum))
    transferindoMesaPdv = true
    mostrarMensagemElemento(MENSAGEM_MODAL_PDV_TRANSFERIR_MESA, '', null)
    try {
        const res = await requisicaoApi(`/pedidos/mesa/${mesaOrigemTransferenciaPdv}/transferir`, {
            method: 'POST',
            comAuth: true,
            body: { target_table_number: destinoNum, merge: ehJuncao },
        })
        if (!res.ok) {
            mostrarMensagemElemento(
                MENSAGEM_MODAL_PDV_TRANSFERIR_MESA,
                res.erro || 'Não foi possível transferir a mesa.',
                'erro'
            )
            return
        }
        fecharModalPdv(MODAL_PDV_TRANSFERIR_MESA)
        await carregarMapaMesasPdv()
        await carregarPedidosDoDia()
        mostrarMensagemElemento(
            MENSAGEM_PDV_MESAS,
            (res.dados && res.dados.msg) || 'Mesa atualizada com sucesso.',
            'sucesso'
        )
    } finally {
        transferindoMesaPdv = false
    }
}

if (PDV_TRANSFERIR_MESA_DESTINO) {
    PDV_TRANSFERIR_MESA_DESTINO.addEventListener('change', atualizarEstadoTransferirMesaPdv)
}
if (BTN_FECHAR_MODAL_PDV_TRANSFERIR_MESA) {
    BTN_FECHAR_MODAL_PDV_TRANSFERIR_MESA.addEventListener('click', () => fecharModalPdv(MODAL_PDV_TRANSFERIR_MESA))
}
if (BTN_PDV_TRANSFERIR_MESA_CANCELAR) {
    BTN_PDV_TRANSFERIR_MESA_CANCELAR.addEventListener('click', () => fecharModalPdv(MODAL_PDV_TRANSFERIR_MESA))
}
if (BTN_PDV_TRANSFERIR_MESA_CONFIRMAR) {
    BTN_PDV_TRANSFERIR_MESA_CONFIRMAR.addEventListener('click', confirmarTransferirMesaPdv)
}

// PALETA DE COMANDOS RÁPIDOS (CTRL+K) + MODO "86" + STATUS DA LOJA
async function alternarEstoqueRapido86Pdv(item) {
    if (!item || !item.id) return
    const novoStock = Number(item.stock || 0) > 0 ? 0 : 10
    mostrarMensagemElemento(MENSAGEM_MODAL_PDV_COMANDOS, '', null)
    const res = await requisicaoApi(`/menu/${item.id}`, {
        method: 'PUT',
        comAuth: true,
        body: { stock: novoStock },
    })
    if (!res.ok) {
        mostrarMensagemElemento(
            MENSAGEM_MODAL_PDV_COMANDOS,
            res.erro || 'Não foi possível atualizar o estoque do item.',
            'erro'
        )
        return
    }
    item.stock = novoStock
    renderizarCatalogoPdv()
    renderizarPaletaComandosPdv()
    mostrarMensagemElemento(
        MENSAGEM_MODAL_PDV_COMANDOS,
        novoStock === 0 ? `"${item.name}" marcado como esgotado (86).` : `"${item.name}" reposto com estoque ${novoStock}.`,
        'sucesso'
    )
}

async function confirmarAlteracaoLojaPdv() {
    if (alterandoLojaPdv || acaoLojaPendentePdv === null) return
    alterandoLojaPdv = true
    mostrarMensagemElemento(MENSAGEM_MODAL_PDV_COMANDOS, '', null)
    try {
        const novoAberta = Boolean(acaoLojaPendentePdv)
        const res = await requisicaoApi('/store/status', {
            method: 'PUT',
            comAuth: true,
            body: { is_open: novoAberta },
        })
        if (!res.ok) {
            mostrarMensagemElemento(
                MENSAGEM_MODAL_PDV_COMANDOS,
                res.erro || 'Não foi possível atualizar o status da loja.',
                'erro'
            )
            return
        }
        acaoLojaPendentePdv = null
        if (PDV_COMANDOS_LOJA_CONFIRM) PDV_COMANDOS_LOJA_CONFIRM.hidden = true
        atualizarBadgeStatusLojaPdv(novoAberta)
        renderizarPaletaComandosPdv()
        mostrarMensagemElemento(
            MENSAGEM_MODAL_PDV_COMANDOS,
            novoAberta ? 'Restaurante aberto para pedidos.' : 'Restaurante fechado para pedidos.',
            'sucesso'
        )
    } finally {
        alterandoLojaPdv = false
    }
}

function renderizarPaletaComandosPdv() {
    if (!PDV_COMANDOS_LISTA) return
    PDV_COMANDOS_LISTA.replaceChildren()
    const termo = normalizarTextoPdv(PDV_COMANDOS_BUSCA ? PDV_COMANDOS_BUSCA.value : '')

    const adicionarGrupo = (titulo, rows) => {
        if (!rows || rows.length === 0) return
        const grp = document.createElement('div')
        grp.appendChild(criarTexto('p', titulo, 'cmd-palette-group__title'))
        for (const row of rows) {
            grp.appendChild(row)
        }
        PDV_COMANDOS_LISTA.appendChild(grp)
    }

    // 1) Ações Rápidas (incluindo Abrir / Fechar Loja com confirmação em 2 passos)
    const acoes = [
        {
            label: 'Novo Pedido (Balcão / Delivery)',
            meta: 'Atalho F2',
            textoBusca: 'novo pedido comanda f2',
            classeBtn: 'btn-secondary-solid btn-mini',
            rotuloBtn: 'Abrir',
            acao: () => {
                fecharModalPdv(MODAL_PDV_COMANDOS)
                abrirNovaComandaPdv()
            },
        },
        {
            label: 'Abrir Monitor da Cozinha (KDS)',
            meta: 'Produção e Bancada',
            textoBusca: 'cozinha kds bancada producao',
            classeBtn: 'btn-secondary-solid btn-mini',
            rotuloBtn: 'Ir ao KDS',
            acao: async () => {
                fecharModalPdv(MODAL_PDV_COMANDOS)
                alternarVistaPdv('kds')
                renderizarKdsPdv()
                await carregarPedidosDoDia()
            },
        },
        {
            label: lojaAbertaAtualPdv ? 'Fechar Loja (pausar pedidos online)' : 'Abrir Loja (aceitar pedidos online)',
            meta: lojaAbertaAtualPdv ? 'Status atual: Aberto' : 'Status atual: Fechado',
            textoBusca: 'loja abrir fechar restaurante status pausar',
            classeBtn: 'btn-danger-solid btn-mini btn-cmd-loja',
            rotuloBtn: lojaAbertaAtualPdv ? 'Fechar Loja' : 'Abrir Loja',
            acao: () => {
                acaoLojaPendentePdv = !lojaAbertaAtualPdv
                if (PDV_COMANDOS_LOJA_CONFIRM_TEXTO) {
                    PDV_COMANDOS_LOJA_CONFIRM_TEXTO.textContent = lojaAbertaAtualPdv
                        ? 'Confirmar fechamento da loja para novos pedidos?'
                        : 'Confirmar abertura da loja para novos pedidos?'
                }
                if (PDV_COMANDOS_LOJA_CONFIRM) PDV_COMANDOS_LOJA_CONFIRM.hidden = false
            },
        },
    ]

    const acoesRows = []
    for (const ac of acoes) {
        if (termo && !normalizarTextoPdv(`${ac.label} ${ac.textoBusca}`).includes(termo)) continue
        const row = document.createElement('div')
        row.className = 'cmd-palette-item'
        const info = document.createElement('div')
        info.appendChild(criarTexto('div', ac.label, 'cmd-palette-item__label'))
        info.appendChild(criarTexto('div', ac.meta, 'cmd-palette-item__meta'))
        const btn = criarTexto('button', ac.rotuloBtn, ac.classeBtn)
        btn.type = 'button'
        btn.addEventListener('click', ac.acao)
        row.append(info, btn)
        acoesRows.push(row)
    }
    adicionarGrupo('Ações Rápidas', acoesRows)

    // 2) Estoque Rápido (Modo 86)
    const pratosFiltrados = menuItemsEmCache
        .filter((m) => !termo || normalizarTextoPdv(`${m.name} ${m.category || ''} 86 estoque esgotar repor`).includes(termo))
        .slice(0, 8)
    const pratosRows = pratosFiltrados.map((item) => {
        const esgotado = Number(item.stock || 0) <= 0
        const pausadoPeca = Boolean(item.is_paused_by_unit)
        const row = document.createElement('div')
        row.className = 'cmd-palette-item'
        const info = document.createElement('div')
        info.appendChild(criarTexto('div', String(item.name || 'Item'), 'cmd-palette-item__label'))
        let metaEstoqueTxt = esgotado ? 'Esgotado (0 un.)' : `Disponível (${Number(item.stock)} un.)`
        if (pausadoPeca) {
            const pecasTxt = Array.isArray(item.paused_unit_names) && item.paused_unit_names.length > 0
                ? item.paused_unit_names.join(', ')
                : 'peça pausada'
            metaEstoqueTxt = `Pausado por peça: ${pecasTxt}`
        }
        info.appendChild(
            criarTexto(
                'div',
                metaEstoqueTxt,
                'cmd-palette-item__meta order-money'
            )
        )
        const btn86 = criarTexto(
            'button',
            esgotado ? 'Repor (10)' : 'Esgotar (86)',
            esgotado ? 'btn-primary-solid btn-mini btn-cmd-86' : 'btn-danger-solid btn-mini btn-cmd-86'
        )
        btn86.type = 'button'
        btn86.setAttribute('data-menu-id', String(item.id))
        btn86.addEventListener('click', () => alternarEstoqueRapido86Pdv(item))
        row.append(info, btn86)
        return row
    })
    adicionarGrupo('Estoque Rápido (Modo 86)', pratosRows)

    // 3) Mesas
    const mesasDisponiveis = mesasCachePdv.length > 0 ? mesasCachePdv : Array.from({ length: 10 }, (_, i) => ({ table_number: i + 1 }))
    const mesasRows = mesasDisponiveis
        .filter((t) => !termo || normalizarTextoPdv(`mesa ${String(t.table_number).padStart(2, '0')} ${t.table_number}`).includes(termo))
        .slice(0, 6)
        .map((t) => {
            const num = Number(t.table_number)
            const row = document.createElement('div')
            row.className = 'cmd-palette-item'
            row.appendChild(criarTexto('div', `Mesa ${String(num).padStart(2, '0')}`, 'cmd-palette-item__label order-money'))
            const btnMesa = criarTexto('button', 'Abrir Mesa', 'btn-secondary-solid btn-mini')
            btnMesa.type = 'button'
            btnMesa.addEventListener('click', () => {
                fecharModalPdv(MODAL_PDV_COMANDOS)
                abrirNovaComandaPdv({ orderType: 'dine_in', tableNumber: String(num), origem: 'mesas' })
            })
            row.appendChild(btnMesa)
            return row
        })
    adicionarGrupo('Mesas', mesasRows)

    // 4) Pedidos de Hoje
    const pedidosRows = (Array.isArray(pedidosListaCache) ? pedidosListaCache : [])
        .filter((o) => {
            if (!termo) return true
            const nome = (o.Customer && o.Customer.name) || ''
            return normalizarTextoPdv(`#${o.id} ${o.id} ${nome} ${o.status || ''}`).includes(termo)
        })
        .slice(0, 5)
        .map((o) => {
            const nome = (o.Customer && o.Customer.name) || 'Cliente'
            const row = document.createElement('div')
            row.className = 'cmd-palette-item'
            const info = document.createElement('div')
            info.appendChild(criarTexto('div', `#${o.id} · ${nome}`, 'cmd-palette-item__label'))
            info.appendChild(criarTexto('div', `${o.status || 'Em preparo'} · ${formatarMoeda(o.total_amount)}`, 'cmd-palette-item__meta order-money'))
            const btnAbrir = criarTexto('button', 'Abrir', 'btn-secondary-solid btn-mini')
            btnAbrir.type = 'button'
            btnAbrir.addEventListener('click', () => {
                fecharModalPdv(MODAL_PDV_COMANDOS)
                abrirEditarPedidoPorId(o.id, 'pedidos')
            })
            row.append(info, btnAbrir)
            return row
        })
    adicionarGrupo('Pedidos de Hoje', pedidosRows)

    if (PDV_COMANDOS_LISTA.children.length === 0) {
        PDV_COMANDOS_LISTA.appendChild(criarTexto('p', 'Nenhum comando ou item encontrado.', 'pdv-empty-state__text'))
    }
}

function abrirPaletaComandosPdv() {
    if (!MODAL_PDV_COMANDOS) return
    acaoLojaPendentePdv = null
    if (PDV_COMANDOS_LOJA_CONFIRM) PDV_COMANDOS_LOJA_CONFIRM.hidden = true
    if (PDV_COMANDOS_BUSCA) PDV_COMANDOS_BUSCA.value = ''
    renderizarPaletaComandosPdv()
    abrirModalPdv(MODAL_PDV_COMANDOS, MENSAGEM_MODAL_PDV_COMANDOS)
    if (PDV_COMANDOS_BUSCA && typeof PDV_COMANDOS_BUSCA.focus === 'function') {
        PDV_COMANDOS_BUSCA.focus()
    }
}

if (PDV_COMANDOS_BUSCA) {
    PDV_COMANDOS_BUSCA.addEventListener('input', renderizarPaletaComandosPdv)
}
if (BTN_FECHAR_MODAL_PDV_COMANDOS) {
    BTN_FECHAR_MODAL_PDV_COMANDOS.addEventListener('click', () => fecharModalPdv(MODAL_PDV_COMANDOS))
}
if (BTN_PDV_COMANDOS_LOJA_CANCELAR) {
    BTN_PDV_COMANDOS_LOJA_CANCELAR.addEventListener('click', () => {
        acaoLojaPendentePdv = null
        if (PDV_COMANDOS_LOJA_CONFIRM) PDV_COMANDOS_LOJA_CONFIRM.hidden = true
    })
}
if (BTN_PDV_COMANDOS_LOJA_CONFIRMAR) {
    BTN_PDV_COMANDOS_LOJA_CONFIRMAR.addEventListener('click', confirmarAlteracaoLojaPdv)
}

/* === UPGRADE PDV INTERATIVO (CATALOGO VIVO, DRAWER, QUITACAO 1-CLIQUE, DRAG&DROP) === */
function atualizarBotaoKpiStatusPdv() {
    if (BTN_PDV_KPI_EM_ANDAMENTO) {
        const ativoAnd = filtroStatusPedidoPdv === 'Em preparo'
        BTN_PDV_KPI_EM_ANDAMENTO.classList.toggle('is-active', ativoAnd)
        BTN_PDV_KPI_EM_ANDAMENTO.setAttribute('aria-pressed', ativoAnd ? 'true' : 'false')
    }
    if (BTN_PDV_KPI_EM_ROTA) {
        const ativoRota = filtroStatusPedidoPdv === 'Saiu para entrega'
        BTN_PDV_KPI_EM_ROTA.classList.toggle('is-active', ativoRota)
        BTN_PDV_KPI_EM_ROTA.setAttribute('aria-pressed', ativoRota ? 'true' : 'false')
    }
}

function alternarFiltroStatusPorKpiPdv(statusAlvo) {
    filtroStatusPedidoPdv = filtroStatusPedidoPdv === statusAlvo ? '' : statusAlvo
    if (PDV_FILTROS_STATUS) {
        for (const item of PDV_FILTROS_STATUS.querySelectorAll('.filter-pill')) {
            const st = item.getAttribute('data-status') || ''
            item.classList.toggle('is-active', st === filtroStatusPedidoPdv)
        }
    }
    atualizarBotaoKpiStatusPdv()
    paginaPedidosAtual = 1
    renderizarTabelaPedidosDoDia()
}

if (BTN_PDV_KPI_EM_ANDAMENTO) {
    BTN_PDV_KPI_EM_ANDAMENTO.addEventListener('click', () => alternarFiltroStatusPorKpiPdv('Em preparo'))
}
if (BTN_PDV_KPI_EM_ROTA) {
    BTN_PDV_KPI_EM_ROTA.addEventListener('click', () => alternarFiltroStatusPorKpiPdv('Saiu para entrega'))
}
if (BTN_PDV_KPI_ENCOMENDAS) {
    BTN_PDV_KPI_ENCOMENDAS.addEventListener('click', () => {
        filtroModoEncomendasPdv = !filtroModoEncomendasPdv
        if (filtroModoEncomendasPdv && !filtroSubEscopoEncomendaPdv) {
            filtroSubEscopoEncomendaPdv = 'today'
        }
        paginaPedidosAtual = 1
        atualizarControlesFiltroEncomendasPdv()
        carregarPedidosDoDia()
    })
}
if (PDV_SUBFILTRO_ENCOMENDAS) {
    for (const btn of PDV_SUBFILTRO_ENCOMENDAS.querySelectorAll('[data-preorder-scope]')) {
        btn.addEventListener('click', () => {
            const escopo = btn.getAttribute('data-preorder-scope') || 'today'
            filtroModoEncomendasPdv = true
            filtroSubEscopoEncomendaPdv = escopo
            paginaPedidosAtual = 1
            atualizarControlesFiltroEncomendasPdv()
            carregarPedidosDoDia()
        })
    }
}
if (PDV_PERIODO_SELECT) {
    PDV_PERIODO_SELECT.addEventListener('change', () => {
        if (filtroModoEncomendasPdv) {
            filtroModoEncomendasPdv = false
            atualizarControlesFiltroEncomendasPdv()
        }
    })
}
if (BTN_PDV_MODO_AGORA) {
    BTN_PDV_MODO_AGORA.addEventListener('click', () => definirModoEncomendaComandaPdv(false))
}
if (BTN_PDV_MODO_ENCOMENDA) {
    BTN_PDV_MODO_ENCOMENDA.addEventListener('click', () => definirModoEncomendaComandaPdv(true))
}
if (BTN_PDV_ENCOMENDA_HOJE) {
    BTN_PDV_ENCOMENDA_HOJE.addEventListener('click', () => {
        if (PDV_ENCOMENDA_DATA) PDV_ENCOMENDA_DATA.value = obterDataBrtIsoPdv(0)
        atualizarAtalhosDiaEncomendaPdv()
        atualizarResumoEntregaSidebarPdv()
        sincronizarRascunhoComandaAtualPdv()
    })
}
if (BTN_PDV_ENCOMENDA_AMANHA) {
    BTN_PDV_ENCOMENDA_AMANHA.addEventListener('click', () => {
        if (PDV_ENCOMENDA_DATA) PDV_ENCOMENDA_DATA.value = obterDataBrtIsoPdv(1)
        atualizarAtalhosDiaEncomendaPdv()
        atualizarResumoEntregaSidebarPdv()
        sincronizarRascunhoComandaAtualPdv()
    })
}
if (PDV_ENCOMENDA_DATA) {
    PDV_ENCOMENDA_DATA.addEventListener('input', () => {
        atualizarAtalhosDiaEncomendaPdv()
        atualizarResumoEntregaSidebarPdv()
        sincronizarRascunhoComandaAtualPdv()
    })
    PDV_ENCOMENDA_DATA.addEventListener('change', () => {
        atualizarAtalhosDiaEncomendaPdv()
        atualizarResumoEntregaSidebarPdv()
        sincronizarRascunhoComandaAtualPdv()
    })
}
if (PDV_ENCOMENDA_HORA) {
    PDV_ENCOMENDA_HORA.addEventListener('input', () => {
        atualizarResumoEntregaSidebarPdv()
        sincronizarRascunhoComandaAtualPdv()
    })
    PDV_ENCOMENDA_HORA.addEventListener('change', () => {
        atualizarResumoEntregaSidebarPdv()
        sincronizarRascunhoComandaAtualPdv()
    })
}
if (PDV_ENCOMENDA_NOTA) {
    PDV_ENCOMENDA_NOTA.addEventListener('input', () => {
        sincronizarRascunhoComandaAtualPdv()
    })
}
if (BTN_PDV_SALVAR_ENCOMENDA) {
    BTN_PDV_SALVAR_ENCOMENDA.addEventListener('click', () => {
        finalizarPedidoPdv({ viaModalPagamento: false, salvarEncomenda: true, imprimir: false })
    })
}

function adicionarItemRapidoComandaPdv(origemTipo, item) {
    if (!item || pedidoPdvBloqueado) return
    if (origemTipo === 'menu') {
        const protPausada = obterProteinaPausadaYakisobaPdv(item)
        const pecaPausada = Boolean(item.is_paused_by_unit)
        const semEstoque = item.stock !== null && item.stock !== undefined && Number(item.stock) <= 0
        if (semEstoque || pecaPausada || protPausada) {
            mostrarMensagemElemento(MENSAGEM_PDV, `${item.name || 'Item'} indisponível no momento.`, 'erro')
            return
        }
        if (ehYakisobaComSaborNoModalPdv(item)) {
            abrirModalItemPdv(origemTipo, item)
            return
        }
    }

    const step = origemTipo === 'unit' ? obterPassoUnit(item) : 1
    const maxStock = origemTipo === 'menu' && item.stock !== null && item.stock !== undefined ? Number(item.stock) : null
    if (maxStock !== null) {
        const totalAtual = somarQuantidadeMenuNaComandaPdv(item.id)
        if (totalAtual + step > maxStock) {
            mostrarMensagemElemento(MENSAGEM_PDV, `Estoque máximo disponível para ${item.name}: ${maxStock}.`, 'erro')
            return
        }
    }

    const linhaExistente = comandaPdvItens.find(
        (linha) =>
            linha.tipo === origemTipo &&
            Number(linha.id) === Number(item.id) &&
            !linha.notes &&
            (!Array.isArray(linha.addons) || linha.addons.length === 0) &&
            (!Array.isArray(linha.customizations) || linha.customizations.length === 0)
    )
    if (linhaExistente) {
        linhaExistente.quantity = Number(linhaExistente.quantity || 0) + step
    } else {
        comandaPdvItens.push({
            tipo: origemTipo,
            id: Number(item.id),
            ...(origemTipo === 'addon' ? { catalog_option_id: Number(item.id) } : {}),
            name: String(item.name || 'Item'),
            price: Number(item.price || 0),
            unitExtraPrice: 0,
            step,
            stock: maxStock,
            quantity: step,
            notes: '',
            addons: [],
            customizations: [],
            customizationsResumo: [],
            impressoNoServidor: false,
        })
    }
    mostrarMensagemElemento(MENSAGEM_PDV, '', null)
    renderizarComandaPdv()
}

function somarQuantidadeCatalogoComandaPdv(origemTipo, itemId) {
    return comandaPdvItens
        .filter((l) => l.tipo === origemTipo && Number(l.id) === Number(itemId))
        .reduce((acc, l) => acc + Number(l.quantity || 0), 0)
}

if (PDV_MODALIDADE_SEGMENTED) {
    for (const btn of PDV_MODALIDADE_SEGMENTED.querySelectorAll('[data-modalidade]')) {
        btn.addEventListener('click', () => {
            const modo = btn.getAttribute('data-modalidade') || 'delivery'
            if (PDV_MODALIDADE) {
                PDV_MODALIDADE.value = modo
            }
            atualizarVisibilidadeModalidadePdv()
        })
    }
}

function fecharDrawerPedidoPdv() {
    drawerPedidoAtualId = null
    if (PDV_PEDIDO_DRAWER) {
        PDV_PEDIDO_DRAWER.hidden = true
    }
}

function abrirDrawerPedidoPdv(order) {
    if (!PDV_PEDIDO_DRAWER || !order || order.is_draft) return
    drawerPedidoAtualId = Number(order.id)
    if (PDV_DRAWER_TITULO) PDV_DRAWER_TITULO.textContent = `Pedido #${order.id}`
    if (PDV_DRAWER_STATUS_BADGE) {
        const st = String(order.status || 'Em preparo')
        PDV_DRAWER_STATUS_BADGE.textContent = st
        PDV_DRAWER_STATUS_BADGE.className = obterClasseStatusPedido(st)
    }
    if (PDV_DRAWER_ENCOMENDA) {
        if (order.is_preorder) {
            PDV_DRAWER_ENCOMENDA.replaceChildren()
            const horarioEnc = formatarAgendamentoCurtoBrtPdv(order.scheduled_for)
            const tituloEnc = horarioEnc
                ? `Encomenda agendada · ${horarioEnc}`
                : 'Encomenda · Horário não definido'
            PDV_DRAWER_ENCOMENDA.appendChild(criarTexto('strong', tituloEnc, 'order-money'))
            if (order.preorder_note && String(order.preorder_note).trim()) {
                PDV_DRAWER_ENCOMENDA.appendChild(criarTexto('span', String(order.preorder_note).trim()))
            }
            PDV_DRAWER_ENCOMENDA.hidden = false
        } else {
            PDV_DRAWER_ENCOMENDA.replaceChildren()
            PDV_DRAWER_ENCOMENDA.hidden = true
        }
    }
    if (PDV_DRAWER_CLIENTE) {
        const nome = (order.Customer && order.Customer.name) || `Cliente #${order.customer_id || '-'}`
        const fone = (order.Customer && order.Customer.phone) || 'Sem telefone'
        PDV_DRAWER_CLIENTE.textContent = `${nome} · ${fone}`
    }
    if (PDV_DRAWER_ENDERECO) {
        PDV_DRAWER_ENDERECO.textContent =
            order.order_type === 'dine_in'
                ? `Mesa ${String(order.table_number || '01').padStart(2, '0')}`
                : order.order_type === 'pickup'
                  ? 'Retirada no balcão'
                  : String(order.delivery_address || 'Endereço não informado')
    }

    if (PDV_DRAWER_MOTOBOY_BOX && PDV_DRAWER_SELECT_MOTOBOY) {
        if (order.order_type === 'delivery') {
            PDV_DRAWER_MOTOBOY_BOX.hidden = false
            PDV_DRAWER_SELECT_MOTOBOY.replaceChildren()
            const optSem = document.createElement('option')
            optSem.value = ''
            optSem.textContent = 'Sem motoboy atribuído'
            PDV_DRAWER_SELECT_MOTOBOY.appendChild(optSem)
            for (const c of motoboysAtivosPdv) {
                const opt = document.createElement('option')
                opt.value = String(c.id)
                opt.textContent = c.is_default ? `${c.name} (Padrão)` : String(c.name || `Motoboy #${c.id}`)
                PDV_DRAWER_SELECT_MOTOBOY.appendChild(opt)
            }
            PDV_DRAWER_SELECT_MOTOBOY.value = order.courier_id ? String(order.courier_id) : ''
        } else {
            PDV_DRAWER_MOTOBOY_BOX.hidden = true
        }
    }

    if (PDV_DRAWER_ITENS) {
        PDV_DRAWER_ITENS.replaceChildren()
        const itens = Array.isArray(order.order_items) ? order.order_items : []
        if (itens.length === 0) {
            PDV_DRAWER_ITENS.appendChild(criarTexto('p', 'Sem itens detalhados.', 'pdv-drawer__meta'))
        } else {
            for (const it of itens) {
                const menuRef = it.menuItem || menuItemsEmCache.find((m) => Number(m.id) === Number(it.menu_item_id))
                const nomeItem = it.name || (menuRef && menuRef.name) || `Item #${it.menu_item_id || ''}`
                const custInfo = extrairCustomizacoesEResumoDeOrderItemPdv(it, menuRef)
                const descItem = custInfo.customizationsResumo.length > 0
                    ? `${Number(it.quantity || 1)}x ${nomeItem} (${custInfo.customizationsResumo.join(' · ')})`
                    : `${Number(it.quantity || 1)}x ${nomeItem}`
                const row = document.createElement('div')
                row.className = 'pdv-drawer__item-row'
                row.append(
                    criarTexto('span', descItem),
                    criarTexto('strong', formatarMoeda(it.subtotal || 0), 'order-money')
                )
                PDV_DRAWER_ITENS.appendChild(row)
            }
        }
    }

    if (BTN_PDV_DRAWER_AVANCAR) {
        if (order.status === 'Cancelado' || order.status === 'Entregue') {
            BTN_PDV_DRAWER_AVANCAR.hidden = true
        } else {
            BTN_PDV_DRAWER_AVANCAR.hidden = false
            if (order.is_preorder && order.status === 'Pendente') {
                BTN_PDV_DRAWER_AVANCAR.textContent = 'Confirmar'
            } else if (order.is_preorder && order.status === 'Confirmado') {
                BTN_PDV_DRAWER_AVANCAR.textContent = 'Enviar p/ Preparo'
            } else {
                BTN_PDV_DRAWER_AVANCAR.textContent =
                    order.status === 'Pendente' || order.status === 'Confirmado'
                        ? 'Iniciar preparo'
                        : order.status === 'Em preparo'
                          ? (order.order_type === 'delivery' ? 'Despachar' : 'Pronto / Entregar')
                          : 'Confirmar entrega'
            }
        }
    }
    if (BTN_PDV_DRAWER_COBRAR) {
        BTN_PDV_DRAWER_COBRAR.hidden = order.paid === true || order.status === 'Cancelado'
    }

    PDV_PEDIDO_DRAWER.hidden = false
}

async function avancarStatusPedidoListaRapidoPdv(order) {
    if (!order || !order.id) return
    const st = String(order.status || '')
    let res = null
    if (order.is_preorder && st === 'Pendente') {
        if (!order.scheduled_for) {
            await abrirEditarPedidoPorId(order.id, 'pedidos')
            mostrarMensagemElemento(
                MENSAGEM_PDV,
                'Defina a data e o horário da encomenda e clique em Salvar Encomenda para confirmar.',
                null
            )
            return
        }
        res = await requisicaoApi(`/pedidos/${order.id}`, {
            method: 'PUT',
            comAuth: true,
            body: { status: 'Confirmado' },
        })
    } else if (order.is_preorder && st === 'Confirmado') {
        res = await requisicaoApi(`/pedidos/${order.id}`, {
            method: 'PUT',
            comAuth: true,
            body: { status: 'Em preparo', skip_auto_print: Boolean(order.kitchen_printed_at) },
        })
    } else if (st === 'Pendente' || st === 'Confirmado') {
        res = await requisicaoApi(`/pedidos/${order.id}`, {
            method: 'PUT',
            comAuth: true,
            body: { status: 'Em preparo', skip_auto_print: true },
        })
    } else if (st === 'Em preparo') {
        if (order.order_type === 'delivery') {
            res = await requisicaoApi(`/pedidos/${order.id}/despachar`, {
                method: 'PATCH',
                comAuth: true,
                body: {},
            })
        } else {
            res = await requisicaoApi(`/pedidos/${order.id}`, {
                method: 'PUT',
                comAuth: true,
                body: { status: 'Entregue', skip_auto_print: true },
            })
        }
    } else if (st === 'Saiu para entrega') {
        res = await requisicaoApi(`/pedidos/${order.id}`, {
            method: 'PUT',
            comAuth: true,
            body: { status: 'Entregue', skip_auto_print: true },
        })
    }
    if (!res || !res.ok) {
        mostrarMensagemElemento(MENSAGEM_PDV_PEDIDOS, (res && res.erro) || 'Não foi possível atualizar o pedido.', 'erro')
        return
    }
    await carregarPedidosDoDia()
    if (drawerPedidoAtualId === Number(order.id)) {
        const atualizado = pedidosListaCache.find((o) => Number(o.id) === Number(order.id))
        if (atualizado) abrirDrawerPedidoPdv(atualizado)
    }
}

async function imprimirPedidoIdDiretoPdv(orderId) {
    if (!orderId) return
    const res = await requisicaoApi(`/pedidos/${Number(orderId)}/imprimir`, {
        method: 'POST',
        comAuth: true,
        body: { reprint: true },
    })
    if (!res.ok) {
        mostrarMensagemElemento(MENSAGEM_PDV_PEDIDOS, res.erro || 'Não foi possível imprimir a comanda.', 'erro')
        return
    }
    mostrarMensagemElemento(MENSAGEM_PDV_PEDIDOS, `Pedido #${orderId} enviado para impressão.`, 'sucesso')
}

async function cobrarPedidoDiretoPdv(order) {
    if (!order || !order.id) return
    if (order.order_type === 'dine_in' && order.table_number) {
        const mesaNum = Number(order.table_number)
        const daMesa = pedidosListaCache.filter(
            (o) => !o.is_draft && o.order_type === 'dine_in' && Number(o.table_number) === mesaNum && o.paid !== true && o.status !== 'Cancelado'
        )
        if (daMesa.length > 1) {
            abrirModalPagamentoMesaAgrupada(mesaNum, daMesa)
            return
        }
    }
    await abrirEditarPedidoPorId(order.id, 'pedidos', { abrirPagamento: true })
}

if (BTN_FECHAR_PDV_DRAWER) {
    BTN_FECHAR_PDV_DRAWER.addEventListener('click', fecharDrawerPedidoPdv)
}
if (PDV_DRAWER_SELECT_MOTOBOY) {
    PDV_DRAWER_SELECT_MOTOBOY.addEventListener('change', async () => {
        if (!drawerPedidoAtualId) return
        const val = PDV_DRAWER_SELECT_MOTOBOY.value
        const res = await requisicaoApi(`/pedidos/${drawerPedidoAtualId}`, {
            method: 'PUT',
            comAuth: true,
            body: { courier_id: val ? Number(val) : null, skip_auto_print: true },
        })
        if (!res.ok) {
            mostrarMensagemElemento(MENSAGEM_PDV_PEDIDOS, res.erro || 'Não foi possível alterar o motoboy.', 'erro')
            return
        }
        await carregarPedidosDoDia()
        mostrarMensagemElemento(MENSAGEM_PDV_PEDIDOS, `Motoboy atualizado no pedido #${drawerPedidoAtualId}.`, 'sucesso')
    })
}
if (BTN_PDV_DRAWER_AVANCAR) {
    BTN_PDV_DRAWER_AVANCAR.addEventListener('click', () => {
        const ord = pedidosListaCache.find((o) => Number(o.id) === Number(drawerPedidoAtualId))
        if (ord) avancarStatusPedidoListaRapidoPdv(ord)
    })
}
if (BTN_PDV_DRAWER_COBRAR) {
    BTN_PDV_DRAWER_COBRAR.addEventListener('click', () => {
        const ord = pedidosListaCache.find((o) => Number(o.id) === Number(drawerPedidoAtualId))
        if (ord) cobrarPedidoDiretoPdv(ord)
    })
}
if (BTN_PDV_DRAWER_IMPRIMIR) {
    BTN_PDV_DRAWER_IMPRIMIR.addEventListener('click', () => {
        if (drawerPedidoAtualId) imprimirPedidoIdDiretoPdv(drawerPedidoAtualId)
    })
}
if (BTN_PDV_DRAWER_EDITAR) {
    BTN_PDV_DRAWER_EDITAR.addEventListener('click', () => {
        if (drawerPedidoAtualId) {
            const idAlvo = drawerPedidoAtualId
            fecharDrawerPedidoPdv()
            abrirEditarPedidoPorId(idAlvo, 'pedidos')
        }
    })
}

async function transferirMesaDiretoPdv(origemNum, destinoNum, merge = false) {
    if (!origemNum || !destinoNum || origemNum === destinoNum || transferindoMesaPdv) return
    transferindoMesaPdv = true
    try {
        const res = await requisicaoApi(`/pedidos/mesa/${origemNum}/transferir`, {
            method: 'POST',
            comAuth: true,
            body: { target_table_number: destinoNum, merge },
        })
        if (!res.ok) {
            mostrarMensagemElemento(MENSAGEM_PDV_MESAS, res.erro || 'Não foi possível transferir a mesa.', 'erro')
            return
        }
        await carregarMapaMesasPdv()
        await carregarPedidosDoDia()
        mostrarMensagemElemento(
            MENSAGEM_PDV_MESAS,
            (res.dados && res.dados.msg) || `Mesa ${origemNum} transferida para Mesa ${destinoNum}.`,
            'sucesso'
        )
    } finally {
        transferindoMesaPdv = false
    }
}

async function moverPedidoColunaKdsPdv(orderId, destinoCol) {
    const order = pedidosListaCache.find((o) => Number(o.id) === Number(orderId))
    if (!order || !destinoCol) return
    let res = null
    if (destinoCol === 'novos') {
        res = await requisicaoApi(`/pedidos/${order.id}`, {
            method: 'PUT',
            comAuth: true,
            body: { status: 'Pendente', skip_auto_print: true },
        })
    } else if (destinoCol === 'preparo') {
        res = await requisicaoApi(`/pedidos/${order.id}`, {
            method: 'PUT',
            comAuth: true,
            body: { status: 'Em preparo', skip_auto_print: true },
        })
    } else if (destinoCol === 'rota') {
        if (order.order_type === 'delivery') {
            res = await requisicaoApi(`/pedidos/${order.id}/despachar`, {
                method: 'PATCH',
                comAuth: true,
                body: {},
            })
        } else {
            res = await requisicaoApi(`/pedidos/${order.id}`, {
                method: 'PUT',
                comAuth: true,
                body: { status: 'Entregue', skip_auto_print: true },
            })
        }
    }
    if (!res || !res.ok) {
        mostrarMensagemElemento(MENSAGEM_PDV_KDS, (res && res.erro) || 'Não foi possível mover o pedido.', 'erro')
        return
    }
    await carregarPedidosDoDia()
    mostrarMensagemElemento(MENSAGEM_PDV_KDS, `Pedido #${order.id} atualizado no KDS.`, 'sucesso')
}

if (!kdsDropListenersBoundPdv) {
    kdsDropListenersBoundPdv = true
    for (const colEl of document.querySelectorAll('.kds-column[data-kds-col]')) {
        colEl.addEventListener('dragover', (evento) => {
            if (evento && typeof evento.preventDefault === 'function') evento.preventDefault()
            colEl.classList.add('is-drop-target')
        })
        colEl.addEventListener('dragleave', () => {
            colEl.classList.remove('is-drop-target')
        })
        colEl.addEventListener('drop', (evento) => {
            if (evento && typeof evento.preventDefault === 'function') evento.preventDefault()
            colEl.classList.remove('is-drop-target')
            const dtVal =
                evento && evento.dataTransfer && typeof evento.dataTransfer.getData === 'function'
                    ? Number(evento.dataTransfer.getData('text/plain') || 0)
                    : 0
            const idAlvo = dragKdsPedidoIdPdv || dtVal
            dragKdsPedidoIdPdv = null
            if (!idAlvo) return
            const destinoCol = colEl.getAttribute('data-kds-col')
            moverPedidoColunaKdsPdv(idAlvo, destinoCol)
        })
    }
}

verificarAcessoAdmin()
})();
