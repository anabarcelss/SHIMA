"use strict";

// IIFE para isolar as variáveis locais e evitar conflito entre scripts das páginas
(function () {
    const TEMPO_SESSAO_TOKEN_MS = 15 * 60 * 1000
    const MARGEM_RENOVACAO_MS = 60 * 1000
    const CHAVE_TOKEN = 'shima_token'
    const CHAVE_TOKEN_EXP = 'shima_token_exp'
    const CHAVE_USUARIO = 'shima_usuario'
    const CHAVE_MANTER = 'shima_manter_conectado'
    const LIMITE_PAYLOAD_BYTES = 16 * 1024
    const PAGINAS_INTERNAS_PERMITIDAS = [
        'index.html',
        'cardapio.html',
        'carrinho.html',
        'pagamento.html',
        'admin.html',
        'pdv.html',
        'relatar-erro.html',
        'perfil.html',
    ]

    // Lista explícita de mensagens de validação que podem aparecer para o cliente
    const MENSAGENS_VALIDACAO_SEGURAS = {
        'CPF já cadastrado': 'CPF já cadastrado.',
        'Telefone já cadastrado': 'Telefone já cadastrado.',
        'As senhas não coincidem': 'As senhas não coincidem.',
        'CPF inválido': 'CPF inválido. Confira os números digitados.',
        'Número de telefone inválido': 'WhatsApp ou telefone inválido. Informe DDD e número válidos.',
        'CEP inválido: informe 8 dígitos válidos': 'CEP inválido. Informe os 8 dígitos do CEP.',
        'Nome inválido: informe entre 2 e 120 caracteres com letras': 'Informe um nome válido.',
        'A senha deve ter entre 8 e 72 bytes/caracteres': 'A senha deve ter entre 8 e 72 caracteres.',
        'Todos os campos obrigatórios (name, password, repeatPassword, cpf, address, phone) devem ser informados':
            'Preencha todos os campos obrigatórios para continuar.',
        'Todos os campos obrigatórios do endereço (CEP, estado, rua, numero_casa, bairro, cidade) devem ser informados':
            'Preencha todos os campos obrigatórios do endereço.',
        'Todos os campos obrigatórios (category, name, price) devem ser informados':
            'Preencha categoria, nome e preço.',
        'CPF ou telefone e senha são obrigatórios': 'Informe seu acesso e senha para entrar.',
        'Formato de credenciais inválido': 'Dados de acesso inválidos. Confira suas informações e tente novamente.',
        'Estado inválido: informe uma sigla UF válida (ex: ES, SP)': 'Informe uma sigla de estado (UF) válida.',
        'Estado inválido: informe entre 2 e 60 caracteres com letras': 'Informe um estado (UF) válido (ex: ES).',
        'Rua inválida: informe entre 2 e 150 caracteres com letras': 'Informe uma rua ou logradouro válido.',
        'Bairro inválido: informe entre 2 e 120 caracteres com letras': 'Informe um bairro válido.',
        'Cidade inválida: informe entre 2 e 120 caracteres com letras': 'Informe uma cidade válida.',
        'Nome do endereço inválido: informe entre 2 e 80 caracteres válidos':
            'Informe um apelido válido para o endereço (entre 2 e 80 caracteres).',
        'Número da casa inválido': 'Informe um número de endereço válido ou "S/N".',
        'Número da casa inválido: informe entre 1 e 20 caracteres válidos':
            'Informe um número de endereço válido ou "S/N".',
        'Referência inválida: máximo de 255 caracteres': 'A referência deve ter no máximo 255 caracteres.',
        'Selecione um endereço de entrega para pedidos de Delivery':
            'Selecione ou cadastre um endereço de entrega para continuar.',
        'Endereço não encontrado': 'Endereço não encontrado. Selecione ou cadastre outro endereço.',
        'Acesso negado: endereço não pertence ao cliente.':
            'O endereço selecionado não pertence à sua conta. Selecione ou cadastre um endereço válido.',
        'Serviço ViaCEP temporariamente indisponível':
            'Consulta automática de CEP indisponível no momento. Preencha rua, bairro, cidade e estado manualmente.',
        'A senha atual (currentPassword) é obrigatória para alterar CPF ou senha':
            'Informe a senha atual para alterar CPF ou senha.',
        'A senha atual (currentPassword) é obrigatória para alterar CPF, telefone ou senha':
            'Informe a senha atual para alterar CPF, telefone ou senha.',
        'A senha atual (currentPassword) é obrigatória para excluir a conta':
            'Informe sua senha atual para excluir a conta.',
        'A senha atual informada é inválida': 'Informe sua senha atual corretamente.',
        'Senha atual inválida': 'Senha atual inválida.',
        'Nenhum dado válido informado para atualização': 'Informe ao menos um campo para atualizar.',
        'Nenhum dado válido informado para atualização do pedido': 'Informe ao menos um campo para atualizar.',
        'Nenhum dado válido informado para atualização do item': 'Informe ao menos um campo para atualizar.',
        'Nome do motoboy é obrigatório': 'Informe o nome do motoboy.',
        'Motoboy não encontrado': 'Motoboy não encontrado. Atualize a lista e tente novamente.',
        'O motoboy selecionado está inativo': 'O motoboy selecionado está inativo. Selecione um motoboy ativo.',
        'Não é possível definir um motoboy inativo como padrão': 'Ative o motoboy antes de defini-lo como padrão.',
        'ID do motoboy inválido': 'Motoboy inválido. Selecione um motoboy da lista.',
        'Nome do motoboy inválido: informe entre 2 e 100 caracteres': 'Informe um nome de motoboy entre 2 e 100 caracteres.',
        'Telefone do motoboy inválido': 'Informe um telefone de motoboy válido.',
        'Observações do motoboy inválidas: máximo de 255 caracteres': 'Observações do motoboy devem ter no máximo 255 caracteres.',
        'Nenhum dado válido informado para atualização da imagem': 'Informe ao menos um campo para atualizar.',
        'Nenhum dado válido informado para atualização do endereço': 'Informe ao menos um campo para atualizar.',
        'Nenhum dado válido informado para atualização da unidade': 'Informe ao menos um campo para atualizar.',
        'Dados para criação não fornecidos': 'Preencha os dados obrigatórios para cadastrar.',
        'Dados para cadastro inválidos': 'Revise os dados informados e tente novamente.',
        'Preço do item do cardápio inválido': 'Informe um preço válido maior que zero.',
        'Preço da unidade inválido': 'Informe um preço válido maior que zero.',
        'Categoria inválida: informe entre 1 e 80 caracteres': 'Informe uma categoria válida.',
        'Categoria inválida: informe entre 1 e 80 caracteres com letras': 'Informe uma categoria válida.',
        'URL da imagem é obrigatória': 'Informe a URL ou caminho da imagem.',
        'URL da imagem inválida: informe uma URL http(s) ou caminho relativo iniciado por /':
            'Informe uma URL de imagem válida (http/https ou caminho iniciado por /).',
        'Cliente ou item do cardápio não encontrado': 'Cliente ou item do cardápio não encontrado.',
        'Peça unitária do combo não encontrada': 'Uma ou mais peças do combo não estão mais disponíveis.',
        'Adicional inválido ou não disponível no cardápio': 'Um ou mais adicionais selecionados não estão disponíveis.',
        'O item "Big Hot" aceita apenas opções de geleia.': 'Para o Big Hot, apenas opções de geleia podem ser selecionadas.',
        'Opção de geleia inválida para o Big Hot': 'Selecione uma opção de geleia válida para o Big Hot.',
        'Selecione apenas uma opção de geleia para o Big Hot': 'Selecione apenas uma opção de geleia para o Big Hot.',
        'Selecione uma opção de geleia ou "Sem geleia" para o Big Hot': 'Selecione uma opção de geleia ou "Sem geleia" para o Big Hot.',
        'unit_items deve ser uma lista com 1 a 50 itens': 'Revise as peças selecionadas do combo e tente novamente.',
        'addons deve ser uma lista com 1 a 50 itens': 'Revise os adicionais selecionados e tente novamente.',
        'Pedidos cancelados não podem ser reabertos': 'Pedidos cancelados não podem ser reabertos.',
        'Observações inválidas: máximo de 1000 caracteres': 'As observações devem ter no máximo 1000 caracteres.',
        'Valor total do pedido inválido': 'Informe um valor total válido.',
        'Taxa de entrega inválida: informe um valor entre 0 e 10000': 'Informe uma taxa de entrega válida (R$ 0,00 ou maior).',
        'Campo delivery_fee_to_be_arranged deve ser booleano (true ou false)':
            'Não foi possível atualizar a configuração da taxa de entrega.',
        'Forma de pagamento inválida. Opções permitidas: Cartão Crédito, Cartão Débito, Cartão Crédito e Débito, Pix, Voucher, Dinheiro':
            'Selecione uma forma de pagamento válida.',
        'Forma de pagamento inválida. Opções permitidas: Cartão Crédito, Cartão Débito, Cartão Crédito e Débito, Pix, Voucher, Dinheiro, Não confirmada, iFood':
            'Selecione uma forma de pagamento válida.',
        'Valores do iFood só podem ser lançados como entrada no caixa.':
            'Valores do iFood só podem ser lançados como entrada no caixa.',
        'A soma dos pagamentos informados é inferior ao valor total do pedido.':
            'A soma dos pagamentos informados é inferior ao valor total do pedido.',
        'A soma dos pagamentos eletrônicos excede o valor total do pedido.':
            'A soma dos pagamentos eletrônicos excede o valor total do pedido.',
        'Lista de pagamentos dividida inválida': 'Informe ao menos uma forma de pagamento válida.',
        'Valor do pagamento inválido': 'Informe um valor de pagamento válido maior que zero.',
        'Telefone do cliente não informado.': 'Telefone do cliente não encontrado para envio no WhatsApp.',
        'Telefone do cliente não encontrado para envio no WhatsApp.':
            'Telefone do cliente não encontrado para envio no WhatsApp.',
        'Informe o tipo do dispositivo, o tipo de conexão e a operadora ou provedor de internet':
            'Informe o tipo do dispositivo, o tipo de conexão e a operadora ou provedor de internet.',
        'Tipo de dispositivo inválido: informe entre 2 e 100 caracteres':
            'Informe o tipo ou modelo do seu telefone/dispositivo (entre 2 e 100 caracteres).',
        'Tipo de conexão inválido. Opções permitidas: Wi-Fi, Dados móveis, Outro':
            'Selecione se você estava usando Wi-Fi, Dados móveis ou Outro.',
        'Operadora ou provedor inválido: informe entre 2 e 100 caracteres':
            'Informe sua operadora de internet ou provedor Wi-Fi (entre 2 e 100 caracteres).',
        'Tipo de erro inválido. Opções permitidas: WhatsApp, Pedido, Cadastro, Login':
            'Selecione um tipo de erro válido (WhatsApp, Pedido, Cadastro ou Login).',
        'Descreva o erro ocorrido (entre 5 e 2000 caracteres)':
            'Descreva o erro ocorrido com pelo menos 5 caracteres.',
        'Contato inválido: máximo de 120 caracteres':
            'O campo de contato deve ter no máximo 120 caracteres.',
        'Status inválido. Opções permitidas: Aberto, Em análise, Resolvido':
            'Selecione um status válido para o relato.',
        'Campo is_featured deve ser booleano (true ou false)':
            'Informe se o item está em destaque corretamente.',
        'Ordem de destaque inválida: informe um número inteiro entre 1 e 999':
            'Informe uma ordem de destaque válida (número inteiro entre 1 e 999).',
        'Arquivo de imagem vazio ou não enviado':
            'Selecione uma imagem válida antes de enviar.',
        'A imagem deve ter no máximo 5MB':
            'A imagem selecionada excede o limite de 5MB.',
        'Arquivo de imagem inválido: envie JPG, PNG, WEBP ou AVIF de até 5MB':
            'Envie uma imagem válida no formato JPG, PNG, WEBP ou AVIF (até 5MB).',
        'Parâmetro featured inválido: informe true ou false':
            'Filtro de destaques inválido.',
        'Campo is_preorder deve ser booleano (true ou false)':
            'Não foi possível identificar a modalidade do pedido.',
        'Observação da encomenda inválida: máximo de 255 caracteres':
            'O horário/observação da encomenda deve ter no máximo 255 caracteres.',
        'Informe a data e o horário da encomenda.':
            'Informe a data e o horário da encomenda.',
        'Data e horário da encomenda inválidos':
            'Data e horário da encomenda inválidos. Confira os campos informados.',
        'A data e o horário da encomenda devem estar no futuro.':
            'A data e o horário da encomenda devem estar no futuro.',
        'Data da encomenda muito distante: máximo de 365 dias à frente':
            'A data da encomenda deve estar dentro dos próximos 365 dias.',
        'Encomendas estão disponíveis apenas para Delivery ou Retirada.':
            'Encomendas estão disponíveis apenas para Delivery ou Retirada.',
        'Data e horário agendados só podem ser informados em pedidos de encomenda.':
            'Data e horário agendados só podem ser informados em pedidos de encomenda.',
        'Parâmetro preorder_scope inválido. Opções permitidas: today, upcoming, active, all':
            'Filtro de período de encomendas inválido.',
        'Campo is_open deve ser booleano (true ou false)':
            'Informe se o restaurante está aberto ou fechado.',
        'Mensagem de fechamento inválida: máximo de 255 caracteres':
            'A mensagem de fechamento deve ter no máximo 255 caracteres.',
        'Parâmetro date inválido: use o formato YYYY-MM-DD':
            'Informe uma data válida para o filtro do painel.',
        'Parâmetro start_date inválido: use o formato YYYY-MM-DD':
            'Informe uma data inicial válida para o filtro.',
        'Parâmetro end_date inválido: use o formato YYYY-MM-DD':
            'Informe uma data final válida para o filtro.',
        'Data inicial não pode ser maior que a data final':
            'A data inicial (De) não pode ser maior que a data final (Até).',
        'Informe start_date e/ou end_date para o período personalizado':
            'Informe ao menos uma data (De ou Até) para filtrar o período personalizado.',
        'Modo de base dos destaques inválido. Opções permitidas: 7d, 14d, 30d, 60d, 90d, all, custom':
            'Selecione uma base temporal válida para a aba Destaques.',
        'Limite de destaques inválido: informe um inteiro entre 4 e 12':
            'Selecione uma quantidade entre 4 e 12 combos para a aba Destaques.',
        'Informe uma data inicial válida (YYYY-MM-DD) para o período personalizado dos destaques':
            'Informe uma data inicial válida para o período personalizado dos Destaques.',
        'Parâmetro hours inválido: informe um número positivo até 8760':
            'Informe uma quantidade de horas válida (entre 1 e 8760).',
        'Parâmetro order_id inválido: informe um número inteiro positivo':
            'Informe um número de comanda/pedido válido (inteiro positivo).',
        'Filtro search inválido: informe entre 1 e 120 caracteres válidos':
            'Digite entre 1 e 120 caracteres válidos para pesquisar.',
        'Filtro customer_name inválido: informe entre 1 e 120 caracteres válidos':
            'Digite um nome de cliente válido (entre 1 e 120 caracteres).',
        'Filtro name inválido: informe entre 1 e 120 caracteres válidos':
            'Digite um nome válido (entre 1 e 120 caracteres).',
        'Parâmetro scope inválido. Opções permitidas: today, all':
            'Selecione um recorte de pedidos válido.',
        'Parâmetro include_history inválido: informe true ou false':
            'Não foi possível aplicar a opção de histórico.',
        'Informe apenas date ou hours, não ambos':
            'Escolha apenas uma data específica ou o filtro por horas.',
        'Conflito entre os parâmetros include_history e scope':
            'Conflito nos filtros de histórico selecionados.',
        'Valor para troco inválido':
            'Informe um valor válido para o troco.',
        'Troco só pode ser informado para pagamento em Dinheiro':
            'O troco só pode ser informado quando o pagamento for em Dinheiro.',
        'Valor para troco deve ser maior ou igual ao total do pedido':
            'O valor para troco deve ser igual ou maior que o total do pedido.',
        'Formato inválido para o nome do motoboy':
            'Informe um nome válido para o motoboy.',
        'Nome do motoboy inválido: máximo de 100 caracteres':
            'O nome do motoboy deve ter no máximo 100 caracteres.',
        'Horário estimado de entrega inválido':
            'Informe um horário estimado de entrega válido.',
        'Tipo de comanda inválido':
            'Selecione um tipo de comanda válido.',
        'Dados de configuração da impressora não fornecidos':
            'Informe os dados de configuração da impressora.',
        'Tempo estimado padrão inválido: informe entre 5 e 300 minutos':
            'Informe um tempo estimado padrão entre 5 e 300 minutos.',
        'Tamanho de papel inválido':
            'Selecione um tamanho de papel válido para a impressora.',
        'Largura de colunas inválida: informe um inteiro entre 24 e 64':
            'Informe uma largura de colunas entre 24 e 64.',
        'Informe a largura em colunas (24 a 64) para o papel personalizado':
            'Informe a largura em colunas (entre 24 e 64) para o papel personalizado.',
        'Agente de impressão está offline no momento.':
            'A impressora da loja está offline no momento. Verifique se o programa de impressão está aberto.',
        'Tempo limite aguardando confirmação da impressora.':
            'A impressora demorou para responder. Verifique o cabo ou a rede da impressora.',
        'Falha ao imprimir comanda na impressora térmica.':
            'Não foi possível concluir a impressão da comanda.',
        'Valor de desconto inválido.':
            'Informe um valor de desconto válido.',
        'Tipo de desconto inválido. Use valor (amount) ou porcentagem (percent).':
            'Selecione um tipo de desconto válido (R$ ou %).',
        'Porcentagem de desconto inválida: informe entre 0% e 100%.':
            'Informe uma porcentagem de desconto entre 0% e 100%.',
        'O desconto não pode zerar ou superar o valor do pedido (mínimo R$ 0,01).':
            'O desconto não pode zerar ou superar o valor do pedido (mínimo R$ 0,01).',
        'Acesso negado: apenas administradores podem aplicar descontos.':
            'Apenas administradores podem aplicar descontos.',
        'Dados inválidos para cadastro rápido de cliente no PDV':
            'Informe nome e telefone válidos para cadastrar o cliente no PDV.',
        'Nome e telefone válidos são obrigatórios para cadastrar cliente pelo PDV':
            'Informe nome e telefone válidos para cadastrar o cliente no PDV.',
        'Origem do pedido inválida. Opções permitidas: site, pdv, whatsapp':
            'Origem do pedido inválida.',
        'Tipo de reenvio WhatsApp inválido. Opções permitidas: confirmation, dispatch':
            'Tipo de notificação WhatsApp inválido.',
        'Apenas administradores podem usar opções de PDV':
            'Apenas administradores podem registrar pedidos pelo PDV.',
        'Não foi possível localizar ou cadastrar o cliente para este pedido':
            'Não foi possível identificar ou cadastrar o cliente do pedido.',
        'Bot desconectado. Verifique a leitura do QR Code no container bot.':
            'Bot desconectado. Verifique a leitura do QR Code no container bot.',
        'Serviço de envio de código via WhatsApp indisponível no momento. Tente novamente em instantes.':
            'Serviço de envio de código via WhatsApp indisponível no momento. Tente novamente em instantes.',
        'Falha ao enviar mensagem pelo WhatsApp.':
            'Não foi possível enviar a mensagem pelo WhatsApp no momento.',
        'Informe um telefone válido com DDD para recuperar ou ativar sua conta.':
            'Informe um telefone válido com DDD para recuperar ou ativar sua conta.',
        'Aguarde 60 segundos antes de solicitar um novo código.':
            'Aguarde 60 segundos antes de solicitar um novo código.',
        'Telefone inválido para redefinição de senha.':
            'Informe um telefone válido com DDD.',
        'Informe o código de 6 dígitos enviado no WhatsApp.':
            'Informe o código de 6 dígitos enviado no WhatsApp.',
        'A nova senha deve ter no mínimo 8 caracteres.':
            'A nova senha deve ter no mínimo 8 caracteres.',
        'Confirmação de senha não confere.':
            'A confirmação de senha não confere.',
        'Código expirado ou inválido. Solicite um novo código pelo WhatsApp.':
            'Código expirado ou inválido. Solicite um novo código pelo WhatsApp.',
        'Limite de tentativas excedido. Solicite um novo código pelo WhatsApp.':
            'Limite de tentativas excedido. Solicite um novo código pelo WhatsApp.',
        'Telefone já cadastrado com senha ativa. Use o login ou recupere sua senha.':
            'Este telefone já possui uma conta ativa. Faça login ou recupere sua senha.',
        'CPF já cadastrado para outro cliente.':
            'Este CPF já está cadastrado em outra conta.',
        'Campo auto_schedule_enabled deve ser booleano (true ou false)':
            'Informe corretamente se o horário automático está ativo.',
        'Configuração de horários semanal inválida':
            'Revise os dias e horários informados antes de salvar.',
        'Turnos de funcionamento não podem se sobrepor no mesmo dia':
            'Os turnos do mesmo dia não podem se sobrepor.',
        'Acesso negado: recurso exclusivo para administradores.':
            'Acesso negado: recurso exclusivo para administradores.',
        'Código inválido ou expirado. Solicite um novo código.':
            'Código inválido ou expirado. Solicite um novo código.',
        'Informe o código de 6 dígitos enviado no WhatsApp':
            'Informe o código de 6 dígitos enviado no WhatsApp.',
        'Não é possível reenviar WhatsApp para um pedido cancelado.':
            'Não é possível reenviar WhatsApp para um pedido cancelado.',
        'Adicione ao menos um turno para cada dia marcado como aberto':
            'Adicione ao menos um turno para cada dia marcado como aberto.',
        'Existem turnos com horários sobrepostos no mesmo dia':
            'Existem turnos com horários sobrepostos no mesmo dia.',
        'Horário de fechamento não pode ser igual ao de abertura':
            'Horário de fechamento não pode ser igual ao de abertura.',
        'Máximo de 5 turnos por dia':
            'Informe no máximo 5 turnos por dia.',
        'Dados para cadastro de cliente no PDV inválidos':
            'Revise os dados informados para cadastrar o cliente.',
        'Caixa fechado. Abra o caixa antes de registrar recebimentos ou movimentações no PDV.':
            'Caixa fechado. Abra o caixa antes de registrar recebimentos ou movimentações no PDV.',
        'Já existe um caixa aberto no momento.':
            'Já existe um caixa aberto no momento.',
        'Não há nenhum caixa aberto para fechar.':
            'Não há nenhum caixa aberto para fechar.',
        'Não é possível excluir o saldo inicial de abertura do caixa.':
            'Não é possível excluir o saldo inicial de abertura do caixa.',
        'Envio de WhatsApp já está em andamento para este pedido.':
            'Envio de WhatsApp já está em andamento para este pedido.',
        'QR Code ou token da mesa inválido ou expirado.':
            'QR Code da mesa inválido ou expirado. Escaneie o código da sua mesa novamente.',
        'Informe seu nome para o pedido na mesa':
            'Informe seu nome para enviar o pedido na mesa.',
        'Informe ao menos um item para o pedido na mesa':
            'Adicione ao menos um item antes de enviar o pedido.',
        'table_count deve estar entre 1 e 50':
            'Informe uma quantidade de mesas entre 1 e 50.',
        'Token da mesa obrigatório':
            'QR Code da mesa inválido. Escaneie novamente na mesa.',
        'Token da mesa inválido':
            'QR Code da mesa inválido. Escaneie novamente na mesa.',
        'Formato inválido para o endereço do cliente':
            'Revise os campos do endereço do cliente.',
        'Observação do item inválida':
            'Revise a observação informada no item.',
        'Observação do item inválida: máximo de 255 caracteres':
            'A observação do item deve ter no máximo 255 caracteres.',
        'Item do cardápio não encontrado':
            'Um ou mais itens selecionados não foram encontrados no cardápio.',
        'Não é possível alterar os itens de um pedido cancelado':
            'Não é possível alterar os itens de um pedido cancelado.',
        'CEP sem logradouro ou bairro completo; preencha rua, bairro, cidade e estado':
            'Informe rua, bairro, cidade e estado completos.',
        'Informe um número de telefone válido com DDD':
            'Informe um número de telefone válido com DDD.',
        'Valor contado em dinheiro inválido':
            'Informe um valor contado em dinheiro válido (zero ou maior).',
        'Mesa de destino inválida':
            'Selecione uma mesa de destino válida.',
        'A mesa de destino deve ser diferente da mesa de origem':
            'Escolha uma mesa de destino diferente da mesa atual.',
        'Mesa de destino fora da quantidade configurada para o restaurante':
            'A mesa de destino está fora da quantidade de mesas configurada.',
        'Campo merge deve ser booleano (true ou false)':
            'Não foi possível confirmar a opção de junção de mesas.',
        'A mesa de destino já está ocupada. Confirme a junção das mesas para continuar.':
            'A mesa de destino já está ocupada. Confirme a junção das mesas para continuar.',
    }

    // Espelha localhost vs 127.0.0.1 em dev e força HTTPS em domínios externos de produção
    function resolverUrlApiPadrao() {
        let host = ''
        if (window.location && typeof window.location.hostname === 'string') {
            host = window.location.hostname.toLowerCase()
        }
        if (host === '127.0.0.1') {
            return 'http://127.0.0.1:3000'
        }
        if (host === 'localhost' || host === '') {
            return 'http://localhost:3000'
        }
        return 'https://api.shimaoriental.tech'
    }

    const API_URL_PADRAO = resolverUrlApiPadrao()

    function urlApiEstaNaWhitelist(url) {
        if (url.username || url.password || url.search || url.hash) {
            return false
        }
        if (url.pathname && url.pathname !== '/') {
            return false
        }
        const host = url.hostname.toLowerCase()
        if (url.protocol === 'https:' && host === 'api.shimaoriental.tech' && !url.port) {
            return true
        }
        if (url.protocol === 'http:' && (host === 'localhost' || host === '127.0.0.1')) {
            return true
        }
        return false
    }

    function resolverUrlApi(valorConfigurado) {
        if (typeof valorConfigurado !== 'string' || !valorConfigurado.trim()) {
            return API_URL_PADRAO
        }
        try {
            const url = new URL(valorConfigurado.trim())
            if (!urlApiEstaNaWhitelist(url)) {
                return API_URL_PADRAO
            }
            return url.origin
        } catch (_erro) {
            return API_URL_PADRAO
        }
    }

    const API_URL = resolverUrlApi(window.SHIMA_API_URL)

    // Access token mantido apenas em memória (nunca gravado no localStorage); sessão entre páginas usa cookie HttpOnly
    let tokenEmMemoria = null
    let expEmMemoria = null
    let timerRenovacao = null
    let promessaRenovacao = null
    const ouvintesRenovacaoSessao = new Set()

    function aoRenovarSessao(callback) {
        if (typeof callback !== 'function') {
            return () => {}
        }
        ouvintesRenovacaoSessao.add(callback)
        return () => {
            ouvintesRenovacaoSessao.delete(callback)
        }
    }

    function notificarRenovacaoSessao(detalhes) {
        for (const ouvinte of Array.from(ouvintesRenovacaoSessao)) {
            try {
                ouvinte(detalhes)
            } catch (_erro) {
                // Falha em ouvinte externo não deve afetar o fluxo de autenticação
            }
        }
    }

    function limparChavesLegadasToken() {
        localStorage.removeItem(CHAVE_TOKEN)
        localStorage.removeItem(CHAVE_TOKEN_EXP)
    }

    limparChavesLegadasToken()

    function ehIdPositivo(valor) {
        if (typeof valor === 'number') {
            return Number.isInteger(valor) && valor >= 1 && valor <= 2147483647
        }
        if (typeof valor === 'string') {
            const texto = valor.trim()
            if (!/^\d+$/.test(texto)) {
                return false
            }
            const numero = Number(texto)
            return Number.isSafeInteger(numero) && numero >= 1 && numero <= 2147483647
        }
        return false
    }

    function limparDigitos(valor) {
        return String(valor || '').replace(/\D/g, '')
    }

    // Normaliza prefixos internacionais (+55 / 0055 / 055) e zero à esquerda sem cortar o DDD 55 do RS
    function normalizarTelefone(valor) {
        let digitos = limparDigitos(valor)
        if (digitos.startsWith('0055') && digitos.length >= 14) {
            digitos = digitos.slice(4)
        } else if (digitos.startsWith('055') && digitos.length >= 13) {
            digitos = digitos.slice(3)
        } else if ((digitos.length === 13 || digitos.length === 14) && digitos.startsWith('550')) {
            digitos = digitos.slice(3)
        } else if ((digitos.length === 12 || digitos.length === 13) && digitos.startsWith('55')) {
            digitos = digitos.slice(2)
        }
        if (digitos.length > 10 && digitos.startsWith('0')) {
            digitos = digitos.replace(/^0+/, '')
        }
        return digitos
    }

    function mascaraTelefone(valor) {
        const digitos = normalizarTelefone(valor).slice(0, 11)
        if (!digitos) return ''
        if (digitos.length <= 2) return `(${digitos}`
        if (digitos.length <= 6) return `(${digitos.slice(0, 2)}) ${digitos.slice(2)}`
        if (digitos.length <= 10) return `(${digitos.slice(0, 2)}) ${digitos.slice(2, 6)}-${digitos.slice(6)}`
        return `(${digitos.slice(0, 2)}) ${digitos.slice(2, 7)}-${digitos.slice(7)}`
    }

    function mascaraCpf(valor) {
        const digitos = limparDigitos(valor).slice(0, 11)
        if (digitos.length <= 3) return digitos
        if (digitos.length <= 6) return `${digitos.slice(0, 3)}.${digitos.slice(3)}`
        if (digitos.length <= 9) return `${digitos.slice(0, 3)}.${digitos.slice(3, 6)}.${digitos.slice(6)}`
        return `${digitos.slice(0, 3)}.${digitos.slice(3, 6)}.${digitos.slice(6, 9)}-${digitos.slice(9)}`
    }

    function mascaraCep(valor) {
        const digitos = limparDigitos(valor).slice(0, 8)
        if (digitos.length <= 5) return digitos
        return `${digitos.slice(0, 5)}-${digitos.slice(5)}`
    }

    function lerPayloadToken(token) {
        if (!token || typeof token !== 'string') return null
        const partes = token.split('.')
        if (partes.length !== 3) return null
        try {
            const base64 = partes[1].replace(/-/g, '+').replace(/_/g, '/')
            const padding = '='.repeat((4 - (base64.length % 4)) % 4)
            const binario = atob(base64 + padding)
            const bytes = Uint8Array.from(binario, (caractere) => caractere.charCodeAt(0))
            const json = new TextDecoder().decode(bytes)
            return JSON.parse(json)
        } catch (_erro) {
            return null
        }
    }

    function obterExpiracaoToken(token) {
        const payload = lerPayloadToken(token)
        if (payload && typeof payload.exp === 'number' && Number.isFinite(payload.exp)) {
            return payload.exp * 1000
        }
        if (token && token === tokenEmMemoria && expEmMemoria !== null) {
            return expEmMemoria
        }
        return null
    }

    function tokenExpirado(token) {
        if (!token) return true
        const payload = lerPayloadToken(token)
        if (!payload) return true
        const expMs = obterExpiracaoToken(token)
        if (expMs === null) return false
        return Date.now() >= expMs
    }

    function tokenPertoDeExpirar(token) {
        if (!token) return true
        if (tokenExpirado(token)) return true
        const expMs = obterExpiracaoToken(token)
        if (expMs === null) return false
        return Date.now() >= expMs - MARGEM_RENOVACAO_MS
    }

    function buscarToken() {
        return tokenEmMemoria
    }

    function buscarUsuarioSalvo() {
        try {
            const bruto = localStorage.getItem(CHAVE_USUARIO)
            if (!bruto) return null
            const parsed = JSON.parse(bruto)
            if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
                return null
            }
            if (!ehIdPositivo(parsed.id) || typeof parsed.name !== 'string') {
                return null
            }
            return {
                id: Number(parsed.id),
                name: parsed.name.trim(),
            }
        } catch (_erro) {
            return null
        }
    }

    function cancelarRenovacaoAutomatica() {
        if (timerRenovacao !== null) {
            clearTimeout(timerRenovacao)
            timerRenovacao = null
        }
    }

    function agendarRenovacaoAutomatica() {
        cancelarRenovacaoAutomatica()
        const token = buscarToken()
        if (!token || tokenExpirado(token)) return

        const expMs = obterExpiracaoToken(token)
        if (expMs === null) return

        const esperaMs = Math.max(1000, expMs - Date.now() - MARGEM_RENOVACAO_MS)
        timerRenovacao = setTimeout(() => {
            timerRenovacao = null
            if (!buscarToken()) return
            renovarToken()
        }, esperaMs)
    }

    function salvarSessao(token, usuario, manterConectado) {
        limparChavesLegadasToken()
        let tokenAtualizado = false
        if (typeof token === 'string' && token.trim()) {
            tokenEmMemoria = token
            const payload = lerPayloadToken(token)
            let expMs = Date.now() + TEMPO_SESSAO_TOKEN_MS
            if (payload && typeof payload.exp === 'number' && Number.isFinite(payload.exp)) {
                expMs = payload.exp * 1000
            }
            expEmMemoria = expMs
            tokenAtualizado = true
        }
        if (usuario && typeof usuario === 'object' && ehIdPositivo(usuario.id) && typeof usuario.name === 'string') {
            // Guarda apenas id e nome para não expor CPF, telefone, papel ou endereço no navegador
            const resumo = {
                id: Number(usuario.id),
                name: usuario.name.trim(),
            }
            localStorage.setItem(CHAVE_USUARIO, JSON.stringify(resumo))
        }
        if (typeof manterConectado === 'boolean') {
            localStorage.setItem(CHAVE_MANTER, manterConectado ? 'true' : 'false')
        }
        if (tokenAtualizado) {
            agendarRenovacaoAutomatica()
        }
    }

    function limparSessao() {
        cancelarRenovacaoAutomatica()
        tokenEmMemoria = null
        expEmMemoria = null
        limparChavesLegadasToken()
        localStorage.removeItem(CHAVE_USUARIO)
        localStorage.removeItem(CHAVE_MANTER)
    }

    // Mantém apenas cabeçalhos permitidos pelo CORS do backend (Content-Type e Authorization)
    function montarHeaders(opcoes = {}) {
        const headers = {}
        if (opcoes.comBody) {
            headers['Content-Type'] = 'application/json'
        }
        if (opcoes.comAuth) {
            const token = buscarToken()
            if (token) {
                headers['Authorization'] = `Bearer ${token}`
            }
        }
        return headers
    }

    function extrairTokenResposta(response, dados) {
        if (dados && typeof dados.token === 'string' && dados.token) {
            return dados.token
        }
        if (!response || !response.headers) return null
        const headerAuth = response.headers.get('authorization')
        if (!headerAuth) return null
        if (headerAuth.startsWith('Bearer ')) {
            return headerAuth.slice(7)
        }
        return headerAuth
    }

    function lerRateLimit(response) {
        if (!response || !response.headers) return null
        const limit = response.headers.get('RateLimit-Limit')
        const remaining = response.headers.get('RateLimit-Remaining')
        const reset = response.headers.get('RateLimit-Reset')
        if (!limit && !remaining && !reset) return null
        return { limit, remaining, reset }
    }

    function calcularSegundosReset(resetHeader) {
        const resetNumero = Number(resetHeader)
        if (!Number.isFinite(resetNumero) || resetNumero <= 0) return null
        if (resetNumero > 1e9) {
            return Math.max(1, Math.ceil(resetNumero - Date.now() / 1000))
        }
        return Math.max(1, Math.ceil(resetNumero))
    }

    // Converte falhas técnicas em mensagens simples e seguras para o cliente
    function obterMensagemErroSegura(status, dados, headers) {
        if (status === 0) {
            return 'Não foi possível conectar no momento. Verifique sua internet e tente novamente.'
        }
        if (status === 400) {
            if (dados && typeof dados.msg === 'string') {
                const msgLimpa = dados.msg.trim()
                if (Object.prototype.hasOwnProperty.call(MENSAGENS_VALIDACAO_SEGURAS, msgLimpa)) {
                    return MENSAGENS_VALIDACAO_SEGURAS[msgLimpa]
                }
                if (/^Estoque insuficiente para "[^<>"]{1,120}"\. Disponível: \d+, solicitado: \d+\.$/.test(msgLimpa)) {
                    return msgLimpa
                }
                if (/^A peça "[^<>"]{1,120}" está temporariamente pausada e indisponível para pedidos\.$/.test(msgLimpa)) {
                    return msgLimpa
                }
                if (/^O item "[^<>"]{1,160}" está temporariamente indisponível porque a\(s\) peça\(s\) [^<>"]{1,240} está\(ão\) pausada\(s\)\.$/.test(msgLimpa)) {
                    return msgLimpa
                }
                if (/^Peças Hot devem ser pedidas de 5 em 5 unidades\. "[^<>"]{1,120}" recebeu \d+ unidade\(s\)\.$/.test(msgLimpa)) {
                    return msgLimpa
                }
                if (/^Status inválido\./.test(msgLimpa)) {
                    return 'Selecione um status de pedido válido.'
                }
                if (/^Campo (rua|bairro|cidade|ingredients|description) inválido/.test(msgLimpa)) {
                    return 'Preencha corretamente os campos de texto obrigatórios.'
                }
                if (/^CEP encontrado no ViaCEP sem os seguintes campos obrigatórios completos: [a-zA-ZÀ-ÿ, ]+\. Informe-os manualmente\.$/.test(msgLimpa)) {
                    return msgLimpa
                }
                if (/^O pedido #\d+ já foi liberado para entrega/.test(msgLimpa)) {
                    return 'Este pedido já foi liberado para entrega.'
                }
                if (/^O pedido #\d+ está cancelado/.test(msgLimpa)) {
                    return 'Este pedido está cancelado e não pode ser alterado ou enviado.'
                }
            }
            return 'Alguns dados informados não são válidos. Revise os campos e tente novamente.'
        }
        if (status === 401) {
            return 'Dados de acesso inválidos. Confira suas informações e tente novamente.'
        }
        if (status === 403) {
            if (dados && dados.code === 'RESTAURANT_CLOSED') {
                if (typeof dados.msg === 'string' && dados.msg.trim() && !/(sql|jwt|cors|stack|localhost|api|servidor)/i.test(dados.msg)) {
                    return dados.msg.trim()
                }
                return 'O restaurante está fechado no momento. Você pode fazer uma encomenda, sujeita à confirmação do restaurante.'
            }
            if (dados && typeof dados.msg === 'string') {
                const msgLimpa = dados.msg.trim()
                if (Object.prototype.hasOwnProperty.call(MENSAGENS_VALIDACAO_SEGURAS, msgLimpa)) {
                    return MENSAGENS_VALIDACAO_SEGURAS[msgLimpa]
                }
            }
            return 'Não foi possível concluir esta ação. Faça login novamente.'
        }
        if (status === 404) {
            if (dados && typeof dados.msg === 'string' && dados.msg.includes('CEP não encontrado')) {
                return 'CEP não encontrado. Preencha o endereço manualmente.'
            }
            return 'Registro não encontrado.'
        }
        if (status === 409) {
            if (dados && typeof dados.msg === 'string') {
                const msgLimpa = dados.msg.trim()
                if (Object.prototype.hasOwnProperty.call(MENSAGENS_VALIDACAO_SEGURAS, msgLimpa)) {
                    return MENSAGENS_VALIDACAO_SEGURAS[msgLimpa]
                }
            }
            return 'Este registro está vinculado a outros dados e não pode ser removido.'
        }
        if (status === 413) {
            return 'Os dados informados são muito longos. Revise os campos e tente novamente.'
        }
        if (status === 429) {
            if (dados && typeof dados.msg === 'string') {
                const msgLimpa = dados.msg.trim()
                if (Object.prototype.hasOwnProperty.call(MENSAGENS_VALIDACAO_SEGURAS, msgLimpa)) {
                    return MENSAGENS_VALIDACAO_SEGURAS[msgLimpa]
                }
            }
            const resetHeader = headers ? headers.get('RateLimit-Reset') : null
            const segundos = calcularSegundosReset(resetHeader)
            if (!segundos) {
                return 'Muitas tentativas seguidas. Aguarde alguns instantes e tente novamente.'
            }
            if (segundos >= 60) {
                const minutos = Math.ceil(segundos / 60)
                return `Muitas tentativas seguidas. Aguarde cerca de ${minutos} min e tente novamente.`
            }
            return `Muitas tentativas seguidas. Aguarde ${segundos}s e tente novamente.`
        }
        if ((status === 502 || status === 503) && dados && typeof dados.msg === 'string') {
            const msgLimpa = dados.msg.trim()
            if (Object.prototype.hasOwnProperty.call(MENSAGENS_VALIDACAO_SEGURAS, msgLimpa)) {
                return MENSAGENS_VALIDACAO_SEGURAS[msgLimpa]
            }
        }
        return 'Serviço temporariamente indisponível. Tente novamente em instantes.'
    }

    async function lerJsonSeguro(response) {
        const texto = await response.text()
        if (!texto) return null
        try {
            return JSON.parse(texto)
        } catch (_erro) {
            return null
        }
    }

    // Garante apenas uma requisição POST /refresh simultânea para não disparar detecção de reuso
    function renovarToken() {
        if (promessaRenovacao) {
            return promessaRenovacao
        }

        promessaRenovacao = (async () => {
            try {
                const response = await fetch(`${API_URL}/refresh`, {
                    method: 'POST',
                    mode: 'cors',
                    credentials: 'include',
                    referrerPolicy: 'no-referrer',
                })

                const dados = await lerJsonSeguro(response)
                const novoToken = extrairTokenResposta(response, dados)

                if (response.ok && novoToken) {
                    let usuario = null
                    if (dados && dados.user) {
                        usuario = dados.user
                    }
                    salvarSessao(novoToken, usuario)
                    notificarRenovacaoSessao({ token: novoToken, usuario })
                    return {
                        ok: true,
                        status: response.status,
                        token: novoToken,
                        usuario,
                    }
                }

                if (response.status === 401 || response.status === 403) {
                    limparSessao()
                }

                return {
                    ok: false,
                    status: response.status,
                    token: null,
                    usuario: null,
                }
            } catch (_erro) {
                return {
                    ok: false,
                    status: 0,
                    token: null,
                    usuario: null,
                }
            } finally {
                promessaRenovacao = null
            }
        })()

        return promessaRenovacao
    }

    async function fazerLogout() {
        cancelarRenovacaoAutomatica()
        try {
            await fetch(`${API_URL}/logout`, {
                method: 'POST',
                mode: 'cors',
                credentials: 'include',
                referrerPolicy: 'no-referrer',
            })
        } catch (_erro) {
            // Mesmo com falha de rede, limpa o estado salvo localmente
        } finally {
            limparSessao()
        }
    }

    async function executarFetchApi(caminho, metodo, corpo, temBody, comAuth) {
        const headers = montarHeaders({
            comBody: temBody,
            comAuth,
        })

        const response = await fetch(`${API_URL}${caminho}`, {
            method: metodo,
            headers,
            body: corpo,
            mode: 'cors',
            credentials: 'include',
            referrerPolicy: 'no-referrer',
        })

        const dados = await lerJsonSeguro(response)
        let erro = null
        if (!response.ok) {
            erro = obterMensagemErroSegura(response.status, dados, response.headers)
        }

        return {
            ok: response.ok,
            status: response.status,
            dados,
            token: extrairTokenResposta(response, dados),
            headers: response.headers,
            rateLimit: lerRateLimit(response),
            erro,
        }
    }

    async function requisicaoApi(caminho, opcoes = {}) {
        const metodo = opcoes.method || 'GET'
        const temBody = opcoes.body !== undefined
        const comAuth = Boolean(opcoes.comAuth)
        const tentarRefresh = opcoes.tentarRefresh !== false
        let corpo = undefined

        if (temBody) {
            if (typeof opcoes.body === 'string') {
                corpo = opcoes.body
            } else {
                corpo = JSON.stringify(opcoes.body)
            }

            const tamanhoBytes = new TextEncoder().encode(corpo).length
            if (tamanhoBytes > LIMITE_PAYLOAD_BYTES) {
                return {
                    ok: false,
                    status: 413,
                    dados: null,
                    token: null,
                    headers: null,
                    rateLimit: null,
                    erro: obterMensagemErroSegura(413, null, null),
                }
            }
        }

        try {
            if (comAuth && tentarRefresh && caminho !== '/refresh' && caminho !== '/login') {
                const tokenAtual = buscarToken()
                if (tokenAtual && tokenPertoDeExpirar(tokenAtual)) {
                    await renovarToken()
                }
            }

            let resultado = await executarFetchApi(caminho, metodo, corpo, temBody, comAuth)

            if (
                !resultado.ok &&
                resultado.status === 401 &&
                comAuth &&
                tentarRefresh &&
                caminho !== '/refresh' &&
                caminho !== '/login'
            ) {
                const renovacao = await renovarToken()
                if (renovacao.ok && renovacao.token) {
                    resultado = await executarFetchApi(caminho, metodo, corpo, temBody, comAuth)
                }
            }

            return resultado
        } catch (_erro) {
            return {
                ok: false,
                status: 0,
                dados: null,
                token: null,
                headers: null,
                rateLimit: null,
                erro: obterMensagemErroSegura(0, null, null),
            }
        }
    }

    const LIMITE_UPLOAD_IMAGEM_BYTES = 5 * 1024 * 1024
    const EXTENSAO_IMAGEM_RASTER = /\.(jpe?g|png|webp|avif)$/i

    function ehHostPrivado(hostname) {
        const host = String(hostname || '').toLowerCase()
        if (!host) return true
        if (host === 'localhost' || host === '::1' || host === '[::1]' || host.endsWith('.local')) {
            return true
        }
        const partes = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/)
        if (!partes) return false
        const [a, b] = [Number(partes[1]), Number(partes[2])]
        return (
            a === 127 ||
            a === 10 ||
            a === 0 ||
            (a === 169 && b === 254) ||
            (a === 192 && b === 168) ||
            (a === 172 && b >= 16 && b <= 31)
        )
    }

    // Valida URL raster (.jpg/.jpeg/.png/.webp/.avif) e resolve /uploads/... contra API_URL
    function resolverUrlImagemSegura(urlBruta, imagemPadrao) {
        const fallback = imagemPadrao || '../img/image_combinado_tela_inicial.png'
        if (typeof urlBruta !== 'string') return fallback
        const limpa = urlBruta.trim()
        if (!limpa || /[\s<>"'`\\]/.test(limpa)) return fallback
        if (limpa.includes('..') || /%2e%2e|%5c/i.test(limpa)) return fallback

        if (limpa.startsWith('/') && !limpa.startsWith('//')) {
            const semQuery = limpa.split(/[?#]/)[0]
            if (!EXTENSAO_IMAGEM_RASTER.test(semQuery)) return fallback
            if (limpa.startsWith('/uploads/')) {
                return `${API_URL}${limpa}`
            }
            return limpa
        }

        try {
            const parsed = new URL(limpa)
            if (parsed.username || parsed.password) return fallback
            if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return fallback
            if (!EXTENSAO_IMAGEM_RASTER.test(parsed.pathname)) return fallback

            const paginaLocal =
                window.location &&
                (window.location.hostname === 'localhost' ||
                    window.location.hostname === '127.0.0.1' ||
                    window.location.hostname === '')
            if (!paginaLocal) {
                if (parsed.protocol !== 'https:' || ehHostPrivado(parsed.hostname)) {
                    return fallback
                }
            }
            return parsed.href
        } catch (_erro) {
            return fallback
        }
    }

    // Envia arquivo binário de imagem (mobile/desktop) com auth + retry automático em 401
    async function enviarArquivoImagemApi(caminho, arquivo) {
        if (!arquivo) {
            return {
                ok: false,
                status: 400,
                dados: null,
                erro: 'Selecione uma imagem válida antes de enviar.',
            }
        }

        const tamanho = typeof arquivo.size === 'number'
            ? arquivo.size
            : (typeof arquivo.byteLength === 'number' ? arquivo.byteLength : 0)
        if (tamanho > LIMITE_UPLOAD_IMAGEM_BYTES) {
            return {
                ok: false,
                status: 413,
                dados: null,
                erro: 'A imagem selecionada excede o limite de 5MB.',
            }
        }

        const tipoMime = typeof arquivo.type === 'string' && arquivo.type.trim()
            ? arquivo.type.trim()
            : 'application/octet-stream'

        async function executarUpload(tokenAtual) {
            const headers = { 'Content-Type': tipoMime }
            if (tokenAtual) {
                headers.Authorization = `Bearer ${tokenAtual}`
            }
            const response = await fetch(`${API_URL}${caminho}`, {
                method: 'POST',
                mode: 'cors',
                credentials: 'include',
                referrerPolicy: 'no-referrer',
                headers,
                body: arquivo,
            })
            let dados = null
            try {
                dados = await response.json()
            } catch (_e) {
                dados = null
            }
            return {
                ok: response.ok,
                status: response.status,
                dados,
                erro: response.ok ? null : obterMensagemErroSegura(response.status, dados, response),
            }
        }

        try {
            let tokenAtual = buscarToken()
            if (tokenAtual && tokenPertoDeExpirar(tokenAtual)) {
                const renovado = await renovarToken()
                if (renovado.ok && renovado.token) {
                    tokenAtual = renovado.token
                }
            }

            let resultado = await executarUpload(tokenAtual)
            if (resultado.status === 401) {
                const renovado = await renovarToken()
                if (renovado.ok && renovado.token) {
                    resultado = await executarUpload(renovado.token)
                }
            }
            return resultado
        } catch (_erro) {
            return {
                ok: false,
                status: 0,
                dados: null,
                erro: obterMensagemErroSegura(0, null, null),
            }
        }
    }

    // Bloqueia redirecionamentos externos (Open Redirect) permitindo apenas páginas internas + âncora simples
    function validarDestinoRelativo(destino) {
        if (typeof destino !== 'string') return null
        const limpo = destino.trim()
        if (!limpo || limpo.includes('\\') || limpo.includes('?')) return null
        if (/^(https?:)?\/\//i.test(limpo) || /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(limpo)) {
            return null
        }

        const indiceHash = limpo.indexOf('#')
        let pagina = limpo
        let ancora = ''
        if (indiceHash !== -1) {
            pagina = limpo.slice(0, indiceHash)
            ancora = limpo.slice(indiceHash + 1)
            if (!/^[a-zA-Z0-9_-]+$/.test(ancora)) {
                return null
            }
        }

        if (!PAGINAS_INTERNAS_PERMITIDAS.includes(pagina)) {
            return null
        }

        if (ancora) {
            return `${pagina}#${ancora}`
        }
        return pagina
    }

    function resolverRedirecionamentoSeguro(destinoPadrao = 'cardapio.html') {
        const padraoSeguro = validarDestinoRelativo(destinoPadrao) || 'cardapio.html'
        const search = window.location && typeof window.location.search === 'string'
            ? window.location.search
            : ''
        if (!search) return padraoSeguro

        try {
            const params = new URLSearchParams(search)
            const bruto = params.get('redirect')
            const validado = validarDestinoRelativo(bruto)
            if (validado) {
                return validado
            }
        } catch (_erro) {
            return padraoSeguro
        }
        return padraoSeguro
    }

    function montarUrlLoginComRedirecionamento(destino) {
        const destinoSeguro = validarDestinoRelativo(destino)
        if (!destinoSeguro) {
            return 'login.html'
        }
        return `login.html?redirect=${encodeURIComponent(destinoSeguro)}`
    }

    let configAmbienteCache = null
    let promessaConfigAmbiente = null

    async function buscarConfigAmbiente(forcarAtualizacao = false) {
        if (!forcarAtualizacao && configAmbienteCache) {
            return configAmbienteCache
        }
        if (!forcarAtualizacao && promessaConfigAmbiente) {
            return promessaConfigAmbiente
        }

        const padraoSeguro = {
            environment: 'production',
            isDevelopment: false,
            errorReportsEnabled: false,
            swaggerEnabled: false,
            restaurantOpen: true,
        }

        promessaConfigAmbiente = (async () => {
            const res = await requisicaoApi('/app-config', { method: 'GET' })
            if (!res.ok || !res.dados || typeof res.dados !== 'object') {
                return padraoSeguro
            }
            const resultado = {
                environment: typeof res.dados.environment === 'string' ? res.dados.environment : 'production',
                isDevelopment: res.dados.isDevelopment === true,
                errorReportsEnabled: res.dados.errorReportsEnabled === true,
                swaggerEnabled: res.dados.swaggerEnabled === true,
                restaurantOpen: res.dados.restaurantOpen !== false,
            }
            configAmbienteCache = resultado
            return resultado
        })()

        try {
            return await promessaConfigAmbiente
        } finally {
            promessaConfigAmbiente = null
        }
    }

    const PAGINAS_BOTAO_RELATAR_ERRO = [
        'index.html',
        'login.html',
        'cadastro.html',
        'cardapio.html',
        'carrinho.html',
        'pagamento.html',
        'perfil.html',
    ]

    function obterPaginaAtualParaRelato() {
        let caminho = ''
        if (window.location && typeof window.location.pathname === 'string' && window.location.pathname) {
            caminho = window.location.pathname
        } else if (window.location && typeof window.location.href === 'string') {
            try {
                caminho = new URL(window.location.href).pathname
            } catch (_erro) {
                caminho = ''
            }
        }
        if (!caminho) return ''
        const partes = caminho.split('/')
        const arquivo = (partes[partes.length - 1] || '').trim()
        if (PAGINAS_BOTAO_RELATAR_ERRO.includes(arquivo)) {
            return arquivo
        }
        return ''
    }

    // Exibe o botão flutuante "Relatar erro" nas telas do cliente apenas quando o backend está em modo dev
    async function inicializarBotaoRelatarErro() {
        const paginaAtual = obterPaginaAtualParaRelato()
        if (!paginaAtual) return
        if (document.querySelector('#btnRelatarErroDev')) return

        const config = await buscarConfigAmbiente()
        if (!config || config.errorReportsEnabled !== true) {
            return
        }

        const corpo = document.body || document.querySelector('body')
        if (!corpo || document.querySelector('#btnRelatarErroDev')) return

        const destino = `relatar-erro.html?origem=${encodeURIComponent(paginaAtual)}`
        const link = document.createElement('a')
        link.setAttribute('id', 'btnRelatarErroDev')
        link.className = 'btn__relatar__erro'
        link.setAttribute('href', destino)
        link.href = destino
        link.setAttribute('aria-label', 'Relatar feedback de erro')
        link.textContent = 'Relatar erro'

        corpo.appendChild(link)
    }

    if (typeof window.addEventListener === 'function') {
        window.addEventListener('load', () => {
            inicializarBotaoRelatarErro()
        })
    }

    window.SHIMA_API = {
        API_URL,
        TEMPO_SESSAO_TOKEN_MS,
        CHAVE_TOKEN,
        CHAVE_TOKEN_EXP,
        CHAVE_USUARIO,
        CHAVE_MANTER,
        ehIdPositivo,
        limparDigitos,
        normalizarTelefone,
        mascaraTelefone,
        mascaraCpf,
        mascaraCep,
        salvarSessao,
        buscarToken,
        buscarUsuarioSalvo,
        limparSessao,
        lerPayloadToken,
        obterExpiracaoToken,
        tokenExpirado,
        tokenPertoDeExpirar,
        agendarRenovacaoAutomatica,
        cancelarRenovacaoAutomatica,
        aoRenovarSessao,
        renovarToken,
        fazerLogout,
        montarHeaders,
        extrairTokenResposta,
        obterMensagemErroSegura,
        requisicaoApi,
        enviarArquivoImagemApi,
        resolverUrlImagemSegura,
        buscarConfigAmbiente,
        inicializarBotaoRelatarErro,
        validarDestinoRelativo,
        resolverRedirecionamentoSeguro,
        montarUrlLoginComRedirecionamento,
    }
})();
