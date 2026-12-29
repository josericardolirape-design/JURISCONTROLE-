import type { CauseType, ClientDocChecklistItem } from '../types/legal';

export type WordTemplateId =
  | 'procuracao'
  | 'contrato'
  | 'hipossuficiencia'
  | 'declaracao_residencia'
  | 'notificacao'
  | 'substabelecimento';

export interface WordTemplateMeta {
  id: WordTemplateId;
  label: string;
  shortLabel: string;
  description: string;
}

export const WORD_TEMPLATES: ReadonlyArray<WordTemplateMeta> = [
  {
    id: 'procuracao',
    label: 'Procuração Ad Judicia et Extra',
    shortLabel: 'Procuração',
    description: 'Outorga de poderes judiciais e extrajudiciais preenchida com dados do cliente.',
  },
  {
    id: 'contrato',
    label: 'Contrato de Honorários Advocatícios',
    shortLabel: 'Contrato',
    description: 'Instrumento de honorários preenchido com valor total, sinal, parcelas e ação.',
  },
  {
    id: 'hipossuficiencia',
    label: 'Declaração de Hipossuficiência',
    shortLabel: 'Hipossuficiência',
    description: 'Declaração para pedido de Justiça Gratuita (Art. 98 CPC / Lei 1.060/50).',
  },
  {
    id: 'declaracao_residencia',
    label: 'Declaração de Residência',
    shortLabel: 'Decl. Residência',
    description: 'Declaração de endereço quando o comprovante não estiver em nome do cliente.',
  },
  {
    id: 'notificacao',
    label: 'Notificação Extrajudicial',
    shortLabel: 'Notificação',
    description: 'Minuta formal de cobrança ou regularização extrajudicial antes da inicial.',
  },
  {
    id: 'substabelecimento',
    label: 'Substabelecimento de Poderes',
    shortLabel: 'Substabelecimento',
    description: 'Substabelecimento com reserva de poderes para colega advogado/correspondente.',
  },
];

export interface ActionChecklistDoc {
  id: string;
  label: string;
  required: boolean;
  wordTemplateId?: WordTemplateId;
}

export interface TjpeActionDefinition {
  id: string;
  label: string;
  courtHint: string;
  checklist: ReadonlyArray<ActionChecklistDoc>;
}

const DOC_PROCURACAO: ActionChecklistDoc = {
  id: 'chk_procuracao',
  label: 'Procuração ad judicia assinada',
  required: true,
  wordTemplateId: 'procuracao',
};

const DOC_PROCURACAO_ESPECIAL: ActionChecklistDoc = {
  id: 'chk_procuracao_especial',
  label: 'Procuração com poderes especiais (Art. 44 CPP)',
  required: true,
  wordTemplateId: 'procuracao',
};

const DOC_CONTRATO: ActionChecklistDoc = {
  id: 'chk_contrato',
  label: 'Contrato de honorários assinado',
  required: true,
  wordTemplateId: 'contrato',
};

const DOC_ID_CPF: ActionChecklistDoc = {
  id: 'chk_rg_cpf',
  label: 'RG e CPF (ou CNH) do cliente',
  required: true,
};

const DOC_RESIDENCIA: ActionChecklistDoc = {
  id: 'chk_residencia',
  label: 'Comprovante de residência (últimos 90 dias)',
  required: true,
  wordTemplateId: 'declaracao_residencia',
};

const DOC_HIPOSSUFICIENCIA: ActionChecklistDoc = {
  id: 'chk_hipossuf',
  label: 'Declaração de hipossuficiência (Justiça Gratuita)',
  required: false,
  wordTemplateId: 'hipossuficiencia',
};

const DOC_RENDA: ActionChecklistDoc = {
  id: 'chk_renda',
  label: 'Comprovante de renda / extratos / IR (se Justiça Gratuita)',
  required: false,
};

const DOC_NOTIFICACAO: ActionChecklistDoc = {
  id: 'chk_notif',
  label: 'Notificação extrajudicial enviada (AR / e-mail / protocolo)',
  required: false,
  wordTemplateId: 'notificacao',
};

const DOC_CNPJ_SOC: ActionChecklistDoc = {
  id: 'chk_cnpj_soc',
  label: 'Contrato social / estatuto, última alteração e cartão CNPJ',
  required: true,
};

const DOC_ID_SOCIO: ActionChecklistDoc = {
  id: 'chk_id_socio',
  label: 'RG e CPF (ou CNH) do sócio / representante legal',
  required: true,
};

const COMMON_INITIAL: ReadonlyArray<ActionChecklistDoc> = [
  DOC_PROCURACAO,
  DOC_CONTRATO,
  DOC_ID_CPF,
  DOC_RESIDENCIA,
  DOC_HIPOSSUFICIENCIA,
  DOC_RENDA,
];

export const TJPE_ACTIONS_BY_CAUSE: Record<CauseType, ReadonlyArray<TjpeActionDefinition>> = {
  Cível: [
    {
      id: 'civ_procedimento_comum',
      label: 'Procedimento Comum Cível',
      courtHint: 'TJPE · PJe 1º Grau · Arts. 319 e 320 CPC',
      checklist: [
        ...COMMON_INITIAL,
        { id: 'civ_pc_rel', label: 'Contrato, recibos ou documentos que provam a relação jurídica', required: true },
        { id: 'civ_pc_provas', label: 'Provas do fato e do dano (orçamentos, laudos, fotos, prints)', required: true },
        DOC_NOTIFICACAO,
      ],
    },
    {
      id: 'civ_indenizacao',
      label: 'Indenização por Dano Moral / Material',
      courtHint: 'TJPE · PJe 1º Grau / JEC',
      checklist: [
        ...COMMON_INITIAL,
        { id: 'civ_ind_provas', label: 'Provas do ato ilícito (prints, áudios, B.O., e-mails)', required: true },
        { id: 'civ_ind_prejuizo', label: 'Orçamentos, notas fiscais ou comprovantes do prejuízo', required: true },
        { id: 'civ_ind_spc', label: 'Extrato SPC/Serasa (em caso de negativação indevida)', required: false },
        DOC_NOTIFICACAO,
      ],
    },
    {
      id: 'civ_exec_extr',
      label: 'Execução de Título Extrajudicial',
      courtHint: 'TJPE · PJe 1º Grau · Art. 784 CPC',
      checklist: [
        ...COMMON_INITIAL,
        { id: 'civ_ex_titulo', label: 'Título executivo original digitalizado (contrato, cheque, NP)', required: true },
        { id: 'civ_ex_calc', label: 'Planilha / demonstrativo atualizado do débito', required: true },
        { id: 'civ_ex_reus', label: 'CPF/CNPJ e endereço atualizado do(s) executado(s)', required: true },
      ],
    },
    {
      id: 'civ_cumprimento_sentenca',
      label: 'Cumprimento de Sentença',
      courtHint: 'TJPE · PJe 1º Grau · Art. 523 CPC',
      checklist: [
        DOC_PROCURACAO,
        DOC_CONTRATO,
        { id: 'civ_cs_sentenca', label: 'Sentença / acórdão e certidão de trânsito em julgado', required: true },
        { id: 'civ_cs_calc', label: 'Memória de cálculo atualizada (juros e correção)', required: true },
        { id: 'civ_cs_bens', label: 'Dados para penhora (contas, veículos, imóveis do devedor)', required: false },
      ],
    },
    {
      id: 'civ_monitoria',
      label: 'Ação Monitória',
      courtHint: 'TJPE · PJe 1º Grau · Art. 700 CPC',
      checklist: [
        ...COMMON_INITIAL,
        { id: 'civ_mon_prova', label: 'Prova escrita sem eficácia executiva (e-mail, nota, cheque prescrito)', required: true },
        { id: 'civ_mon_calc', label: 'Planilha atualizada do valor devido', required: true },
        DOC_NOTIFICACAO,
      ],
    },
    {
      id: 'civ_embargos_exec',
      label: 'Embargos à Execução',
      courtHint: 'TJPE · PJe 1º Grau · Art. 914 CPC',
      checklist: [
        ...COMMON_INITIAL,
        { id: 'civ_emb_copia', label: 'Cópia da inicial da execução e mandado de citação/penhora', required: true },
        { id: 'civ_emb_pag', label: 'Comprovantes de pagamento, quitação ou excesso de execução', required: true },
        { id: 'civ_emb_calc', label: 'Demonstrativo do valor correto devido (se alegar excesso)', required: false },
      ],
    },
    {
      id: 'civ_alvara_judicial',
      label: 'Alvará Judicial (Lei 6.858/80)',
      courtHint: 'TJPE · PJe 1º Grau',
      checklist: [
        ...COMMON_INITIAL,
        { id: 'civ_alv_obito', label: 'Certidão de óbito do titular dos valores', required: true },
        { id: 'civ_alv_dep', label: 'Certidão de dependentes habilitados no INSS', required: true },
        { id: 'civ_alv_saldo', label: 'Extrato bancário, FGTS, PIS/PASEP ou resíduo a levantar', required: true },
        { id: 'civ_alv_herdeiros', label: 'RG/CPF e concordância dos demais herdeiros (se houver)', required: false },
      ],
    },
    {
      id: 'civ_mandado_seguranca',
      label: 'Mandado de Segurança',
      courtHint: 'TJPE · PJe 1º ou 2º Grau · Lei 12.016/09',
      checklist: [
        ...COMMON_INITIAL,
        { id: 'civ_ms_ato', label: 'Prova pré-constituída do ato coator e data de ciência (120 dias)', required: true },
        { id: 'civ_ms_aut', label: 'Identificação completa da autoridade coatora e órgão', required: true },
        { id: 'civ_ms_req', label: 'Cópia de requerimento ou processo administrativo anterior', required: false },
      ],
    },
  ],

  Família: [
    {
      id: 'fam_divorcio_consensual',
      label: 'Divórcio Consensual',
      courtHint: 'TJPE · Vara de Família · PJe 1º Grau',
      checklist: [
        DOC_PROCURACAO,
        DOC_CONTRATO,
        { id: 'fam_dc_ids', label: 'RG e CPF de ambos os cônjuges', required: true },
        { id: 'fam_dc_cas', label: 'Certidão de casamento atualizada (90 dias)', required: true },
        { id: 'fam_dc_res', label: 'Comprovante de residência das partes', required: true, wordTemplateId: 'declaracao_residencia' },
        { id: 'fam_dc_filhos', label: 'Certidão de nascimento dos filhos (se houver)', required: false },
        { id: 'fam_dc_bens', label: 'Documentos dos bens a partilhar (imóveis, veículos, contas)', required: false },
        DOC_HIPOSSUFICIENCIA,
      ],
    },
    {
      id: 'fam_divorcio_litigioso',
      label: 'Divórcio Litigioso',
      courtHint: 'TJPE · Vara de Família · PJe 1º Grau',
      checklist: [
        ...COMMON_INITIAL,
        { id: 'fam_dl_cas', label: 'Certidão de casamento atualizada (90 dias)', required: true },
        { id: 'fam_dl_filhos', label: 'Certidão de nascimento dos filhos (se houver)', required: false },
        { id: 'fam_dl_bens', label: 'Relação e matrículas/CRLV dos bens comuns', required: false },
        { id: 'fam_dl_conj', label: 'Endereço e CPF do cônjuge réu (ou último conhecido)', required: true },
      ],
    },
    {
      id: 'fam_uniao_estavel',
      label: 'Reconhecimento e Dissolução de União Estável',
      courtHint: 'TJPE · Vara de Família · PJe 1º Grau',
      checklist: [
        ...COMMON_INITIAL,
        { id: 'fam_ue_provas', label: 'Provas da união (fotos, contas conjuntas, escritura, declarações)', required: true },
        { id: 'fam_ue_filhos', label: 'Certidão de nascimento dos filhos (se houver)', required: false },
        { id: 'fam_ue_bens', label: 'Documentos dos bens adquiridos durante a união', required: false },
        { id: 'fam_ue_conj', label: 'Dados/endereço do companheiro(a)', required: true },
      ],
    },
    {
      id: 'fam_alimentos',
      label: 'Ação de Alimentos (Fixação / Revisional)',
      courtHint: 'TJPE · Vara de Família · Lei 5.478/68',
      checklist: [
        ...COMMON_INITIAL,
        { id: 'fam_al_filhos', label: 'Certidão de nascimento dos filhos (ou prova do parentesco)', required: true },
        { id: 'fam_al_desp', label: 'Comprovantes de despesas (escola, saúde, farmácia, moradia)', required: true },
        { id: 'fam_al_renda', label: 'Dados de renda/trabalho do alimentante (se conhecidos)', required: false },
        { id: 'fam_al_banco', label: 'Dados bancários para depósito da pensão', required: true },
      ],
    },
    {
      id: 'fam_exec_alimentos',
      label: 'Execução / Cumprimento de Alimentos',
      courtHint: 'TJPE · Vara de Família · Art. 528 CPC',
      checklist: [
        DOC_PROCURACAO,
        DOC_CONTRATO,
        DOC_ID_CPF,
        { id: 'fam_ea_sent', label: 'Sentença/acordo que fixou os alimentos e certidão de trânsito', required: true },
        { id: 'fam_ea_plan', label: 'Planilha detalhada das parcelas em atraso (3 últimos meses p/ prisão)', required: true },
        { id: 'fam_ea_end', label: 'Endereço e CPF do executado', required: true },
      ],
    },
    {
      id: 'fam_guarda_visitas',
      label: 'Guarda e Regulamentação de Visitas',
      courtHint: 'TJPE · Vara de Família · PJe 1º Grau',
      checklist: [
        ...COMMON_INITIAL,
        { id: 'fam_gv_filhos', label: 'Certidão de nascimento dos filhos', required: true },
        { id: 'fam_gv_rotina', label: 'Provas da rotina e cuidados (escola, médico, convivência)', required: true },
        { id: 'fam_gv_end', label: 'Endereço completo do outro genitor', required: true },
      ],
    },
    {
      id: 'fam_inventario',
      label: 'Inventário e Partilha / Arrolamento',
      courtHint: 'TJPE · Vara de Sucessões · PJe 1º Grau',
      checklist: [
        DOC_PROCURACAO,
        DOC_CONTRATO,
        { id: 'fam_inv_obito', label: 'Certidão de óbito do autor da herança', required: true },
        { id: 'fam_inv_herdeiros', label: 'RG, CPF, certidão nascimento/casamento de todos os herdeiros', required: true },
        { id: 'fam_inv_bens', label: 'Matrículas de imóveis, CRLV, extratos e dívidas do espólio', required: true },
        { id: 'fam_inv_cnd', label: 'Certidões negativas fiscais (União, SEFAZ-PE e Município)', required: false },
        { id: 'fam_inv_test', label: 'Certidão de inexistência ou cópia de testamento', required: false },
      ],
    },
    {
      id: 'fam_investigacao_paternidade',
      label: 'Investigação de Paternidade',
      courtHint: 'TJPE · Vara de Família · PJe 1º Grau',
      checklist: [
        ...COMMON_INITIAL,
        { id: 'fam_ip_nasc', label: 'Certidão de nascimento do menor/autor', required: true },
        { id: 'fam_ip_provas', label: 'Provas de relacionamento (fotos, mensagens, testemunhas)', required: false },
        { id: 'fam_ip_end', label: 'Nome completo e endereço do suposto pai', required: true },
      ],
    },
    {
      id: 'fam_curatela',
      label: 'Curatela / Tutela / Interdição',
      courtHint: 'TJPE · Vara de Família · PJe 1º Grau',
      checklist: [
        ...COMMON_INITIAL,
        { id: 'fam_cur_id', label: 'RG, CPF e certidão do interditando/tutelado', required: true },
        { id: 'fam_cur_laudo', label: 'Laudo médico circunstanciado recente com CID', required: true },
        { id: 'fam_cur_parent', label: 'Certidão que comprove parentesco com o requerente', required: true },
        { id: 'fam_cur_bens', label: 'Comprovante de benefício/renda/bens do curatelado', required: false },
      ],
    },
  ],

  Consumidor: [
    {
      id: 'cons_jec_indenizacao',
      label: 'Procedimento do Juizado Especial Cível (JEC)',
      courtHint: 'TJPE · JEC / PJe · Até 40 salários mínimos',
      checklist: [
        ...COMMON_INITIAL,
        { id: 'cons_jec_nf', label: 'Nota fiscal, contrato, fatura ou comprovante de pagamento', required: true },
        { id: 'cons_jec_proto', label: 'Protocolos de atendimento (SAC, Procon, Consumidor.gov)', required: true },
        { id: 'cons_jec_provas', label: 'Prints, fotos do produto/serviço e provas do dano', required: true },
      ],
    },
    {
      id: 'cons_negativacao',
      label: 'Negativação Indevida (SPC/Serasa)',
      courtHint: 'TJPE · PJe 1º Grau / JEC',
      checklist: [
        ...COMMON_INITIAL,
        { id: 'cons_neg_ext', label: 'Extrato SPC/Serasa/Boa Vista mostrando a inscrição', required: true },
        { id: 'cons_neg_pag', label: 'Comprovante de pagamento / quitação / distrato (se aplicável)', required: false },
        { id: 'cons_neg_proto', label: 'Protocolo de reclamação na empresa ou Procon', required: false },
      ],
    },
    {
      id: 'cons_revisional_bancaria',
      label: 'Revisional de Contrato / Repetição de Indébito',
      courtHint: 'TJPE · PJe 1º Grau',
      checklist: [
        ...COMMON_INITIAL,
        { id: 'cons_rev_contr', label: 'Cópia integral do contrato bancário/empréstimo/cartão', required: true },
        { id: 'cons_rev_extr', label: 'Extratos bancários, faturas ou parcelas pagas', required: true },
        { id: 'cons_rev_calc', label: 'Planilha / parecer apontando cobranças abusivas ou indevidas', required: false },
      ],
    },
    {
      id: 'cons_aereo',
      label: 'Transporte Aéreo (Atraso / Cancelamento / Bagagem)',
      courtHint: 'TJPE · JEC / PJe 1º Grau',
      checklist: [
        ...COMMON_INITIAL,
        { id: 'cons_aer_bill', label: 'Bilhete aéreo, cartão de embarque e comprovante de compra', required: true },
        { id: 'cons_aer_rib', label: 'RIB (extravio de bagagem) ou declaração de atraso/cancelamento', required: true },
        { id: 'cons_aer_gastos', label: 'Recibos de gastos extras (hotel, alimentação, transporte)', required: false },
        { id: 'cons_aer_proto', label: 'Protocolos de reclamação / ANAC / Consumidor.gov', required: false },
      ],
    },
    {
      id: 'cons_saude',
      label: 'Plano de Saúde (Negativa / Reajuste)',
      courtHint: 'TJPE · PJe 1º Grau (tutela de urgência)',
      checklist: [
        ...COMMON_INITIAL,
        { id: 'cons_sau_cart', label: 'Carteirinha e contrato do plano + último boleto pago', required: true },
        { id: 'cons_sau_laudo', label: 'Laudo/prescrição médica detalhada com urgência e CID', required: true },
        { id: 'cons_sau_neg', label: 'Negativa por escrito ou protocolo de atendimento do plano', required: true },
      ],
    },
  ],

  Imobiliário: [
    {
      id: 'imob_despejo',
      label: 'Despejo (Falta de Pagamento / Cobrança)',
      courtHint: 'TJPE · PJe 1º Grau · Lei 8.245/91',
      checklist: [
        ...COMMON_INITIAL,
        { id: 'imob_desp_contr', label: 'Contrato de locação assinado', required: true },
        { id: 'imob_desp_mat', label: 'Matrícula do imóvel ou prova de propriedade/posse', required: true },
        { id: 'imob_desp_calc', label: 'Planilha de aluguéis e encargos em atraso (IPTU, condomínio)', required: true },
        DOC_NOTIFICACAO,
      ],
    },
    {
      id: 'imob_usucapiao',
      label: 'Usucapião (Extraordinária / Ordinária / Especial)',
      courtHint: 'TJPE · PJe 1º Grau',
      checklist: [
        ...COMMON_INITIAL,
        { id: 'imob_usu_mat', label: 'Certidão de matrícula / inexistência de registro no Cartório', required: true },
        { id: 'imob_usu_planta', label: 'Planta e memorial descritivo assinados por técnico (ART/RRT)', required: true },
        { id: 'imob_usu_posse', label: 'Provas da posse contínua (IPTU, contas luz/água, fotos, recibos)', required: true },
        { id: 'imob_usu_confr', label: 'Nome e endereço dos confrontantes/vizinhos', required: true },
        { id: 'imob_usu_cert', label: 'Certidões distribuidor cível (comprovar posse mansa/pacífica)', required: true },
      ],
    },
    {
      id: 'imob_possessoria',
      label: 'Ação Possessória (Reintegração / Manutenção / Interdito)',
      courtHint: 'TJPE · PJe 1º Grau · Art. 560 CPC',
      checklist: [
        ...COMMON_INITIAL,
        { id: 'imob_pos_prova', label: 'Prova da posse anterior (escritura, contrato, contas, fotos)', required: true },
        { id: 'imob_pos_esbulho', label: 'Prova e data exata do esbulho/turbação (B.O., fotos, vídeos)', required: true },
        { id: 'imob_pos_mat', label: 'Matrícula ou certidão do imóvel', required: false },
      ],
    },
    {
      id: 'imob_adjudicacao',
      label: 'Adjudicação Compulsória / Imissão na Posse',
      courtHint: 'TJPE · PJe 1º Grau',
      checklist: [
        ...COMMON_INITIAL,
        { id: 'imob_adj_contr', label: 'Compromisso de compra e venda e cessões anteriores', required: true },
        { id: 'imob_adj_quit', label: 'Comprovantes de quitação integral do preço', required: true },
        { id: 'imob_adj_mat', label: 'Matrícula atualizada do imóvel (30 dias)', required: true },
        DOC_NOTIFICACAO,
      ],
    },
    {
      id: 'imob_distrato',
      label: 'Distrato / Atraso de Obra / Extinção de Condomínio',
      courtHint: 'TJPE · PJe 1º Grau',
      checklist: [
        ...COMMON_INITIAL,
        { id: 'imob_dis_contr', label: 'Contrato com construtora / matrícula do condomínio', required: true },
        { id: 'imob_dis_pag', label: 'Boletos pagos e extrato financeiro atualizado', required: true },
        { id: 'imob_dis_notif', label: 'Comprovante de pedido de distrato / notificação extrajudicial', required: false, wordTemplateId: 'notificacao' },
      ],
    },
  ],

  Trabalhista: [
    {
      id: 'trab_sumarissimo',
      label: 'Reclamação Trabalhista — Rito Sumaríssimo',
      courtHint: 'TRT6-PE · PJe-JT · 2 a 40 salários mínimos',
      checklist: [
        ...COMMON_INITIAL,
        { id: 'trab_sum_ctps', label: 'CTPS (digital ou física) com anotações do contrato', required: true },
        { id: 'trab_sum_trct', label: 'TRCT, aviso prévio e guias de seguro-desemprego', required: false },
        { id: 'trab_sum_hol', label: 'Holerites / contracheques e extrato analítico do FGTS', required: true },
        { id: 'trab_sum_prov', label: 'Provas do pedido (ponto, prints, atestados, PPP/CAT)', required: false },
        { id: 'trab_sum_emp', label: 'CNPJ e endereço completo da reclamada', required: true },
      ],
    },
    {
      id: 'trab_ordinario',
      label: 'Reclamação Trabalhista — Rito Ordinário',
      courtHint: 'TRT6-PE · PJe-JT · Acima de 40 salários mínimos',
      checklist: [
        ...COMMON_INITIAL,
        { id: 'trab_ord_ctps', label: 'CTPS (digital ou física)', required: true },
        { id: 'trab_ord_hol', label: 'Holerites, extratos bancários e extrato do FGTS', required: true },
        { id: 'trab_ord_trct', label: 'TRCT, carta de demissão / justa causa e aviso prévio', required: false },
        { id: 'trab_ord_prov', label: 'Documentos/provas (ponto, laudos, e-mails, testemunhas)', required: true },
        { id: 'trab_ord_emp', label: 'CNPJ e endereço da(s) empresa(s) reclamada(s)', required: true },
      ],
    },
    {
      id: 'trab_rescisao_indireta',
      label: 'Rescisão Indireta / Reconhecimento de Vínculo',
      courtHint: 'TRT6-PE · PJe-JT',
      checklist: [
        ...COMMON_INITIAL,
        { id: 'trab_ri_provas', label: 'Provas do vínculo ou falta grave (PIX, prints, escalas, áudios)', required: true },
        { id: 'trab_ri_fgts', label: 'Extrato do FGTS e comprovantes de depósitos/salários', required: true },
        { id: 'trab_ri_ctps', label: 'CTPS (mesmo sem assinatura)', required: true },
      ],
    },
    {
      id: 'trab_acidente',
      label: 'Acidente de Trabalho / Doença Ocupacional',
      courtHint: 'TRT6-PE · PJe-JT',
      checklist: [
        ...COMMON_INITIAL,
        { id: 'trab_ac_cat', label: 'CAT (Comunicação de Acidente de Trabalho), se emitida', required: false },
        { id: 'trab_ac_laudos', label: 'Laudos médicos, exames, receitas e atestados com CID', required: true },
        { id: 'trab_ac_inss', label: 'Histórico de benefícios INSS (B91/B31) e CNIS', required: false },
        { id: 'trab_ac_ctps', label: 'CTPS, holerites e PPP/PCMSO/PGR (se houver)', required: true },
      ],
    },
  ],

  Previdenciário: [
    {
      id: 'prev_aposentadoria',
      label: 'Concessão / Revisão de Aposentadoria',
      courtHint: 'JEF / TRF5 · Justiça Estadual (delegada)',
      checklist: [
        ...COMMON_INITIAL,
        { id: 'prev_ap_cnis', label: 'Extrato CNIS atualizado (Meu INSS)', required: true },
        { id: 'prev_ap_ind', label: 'Protocolo administrativo e carta de indeferimento/concessão do INSS', required: true },
        { id: 'prev_ap_ctps', label: 'Todas as CTPS e carnês de contribuição (GPS)', required: true },
        { id: 'prev_ap_ppp', label: 'PPP / LTCAT (se pedir tempo especial / insalubridade)', required: false },
      ],
    },
    {
      id: 'prev_incapacidade',
      label: 'Benefício por Incapacidade (Auxílio / Invalidez)',
      courtHint: 'JEF / TRF5 · Justiça Estadual (delegada)',
      checklist: [
        ...COMMON_INITIAL,
        { id: 'prev_inc_cnis', label: 'Extrato CNIS atualizado (Meu INSS)', required: true },
        { id: 'prev_inc_ind', label: 'Carta de indeferimento/cessação e laudo da perícia do INSS', required: true },
        { id: 'prev_inc_laudos', label: 'Laudos, exames, receituários e atestados recentes com CID', required: true },
        { id: 'prev_inc_ctps', label: 'CTPS / comprovante de contribuição', required: false },
      ],
    },
    {
      id: 'prev_bpc_loas',
      label: 'BPC / LOAS (Idoso ou Pessoa com Deficiência)',
      courtHint: 'JEF / TRF5',
      checklist: [
        ...COMMON_INITIAL,
        { id: 'prev_bpc_cad', label: 'Folha resumo atualizada do CadÚnico', required: true },
        { id: 'prev_bpc_ind', label: 'Protocolo e carta de indeferimento do INSS', required: true },
        { id: 'prev_bpc_fam', label: 'RG/CPF e comprovante de renda de todos da casa', required: true },
        { id: 'prev_bpc_laudos', label: 'Laudos e exames médicos (se PCD) e gastos com saúde', required: false },
      ],
    },
    {
      id: 'prev_pensao_morte',
      label: 'Pensão por Morte / Salário-Maternidade',
      courtHint: 'JEF / TRF5',
      checklist: [
        ...COMMON_INITIAL,
        { id: 'prev_pm_cert', label: 'Certidão de óbito (ou nascimento/adoção p/ maternidade)', required: true },
        { id: 'prev_pm_dep', label: 'Provas de dependência / união estável ou atividade rural', required: true },
        { id: 'prev_pm_ind', label: 'Requerimento e decisão administrativa do INSS', required: true },
        { id: 'prev_pm_cnis', label: 'CNIS do segurado falecido / requerente', required: true },
      ],
    },
  ],

  Tributário: [
    {
      id: 'trib_exec_fiscal',
      label: 'Defesa em Execução Fiscal / Embargos',
      courtHint: 'TJPE · Vara da Fazenda Pública · Lei 6.830/80',
      checklist: [
        DOC_PROCURACAO,
        DOC_CONTRATO,
        DOC_ID_CPF,
        { id: 'trib_ef_cda', label: 'Certidão de Dívida Ativa (CDA) e mandado de citação', required: true },
        { id: 'trib_ef_guias', label: 'Guias pagas, parcelamentos ou prescrição/decadência', required: false },
        { id: 'trib_ef_soc', label: 'Contrato social e CNPJ (se pessoa jurídica)', required: false },
      ],
    },
    {
      id: 'trib_anulatoria',
      label: 'Ação Anulatória / Declaratória Fiscal',
      courtHint: 'TJPE · Vara da Fazenda Pública · PJe 1º Grau',
      checklist: [
        ...COMMON_INITIAL,
        { id: 'trib_an_auto', label: 'Auto de infração, notificação de lançamento ou processo adm.', required: true },
        { id: 'trib_an_guias', label: 'Guias (IPTU, ITBI, ISS, ICMS, IPVA) e comprovantes de pagamento', required: true },
        { id: 'trib_an_soc', label: 'Contrato social / matrícula (conforme o tributo)', required: false },
      ],
    },
    {
      id: 'trib_repeticao',
      label: 'Repetição de Indébito Tributário',
      courtHint: 'TJPE · Fazenda Pública / JEFAZ',
      checklist: [
        ...COMMON_INITIAL,
        { id: 'trib_rep_comp', label: 'Comprovantes de pagamento indevido ou a maior (últimos 5 anos)', required: true },
        { id: 'trib_rep_calc', label: 'Planilha de atualização dos valores pagos', required: true },
        { id: 'trib_rep_adm', label: 'Cópia de requerimento administrativo (se houver)', required: false },
      ],
    },
    {
      id: 'trib_ms_tributario',
      label: 'Mandado de Segurança Tributário',
      courtHint: 'TJPE · Vara da Fazenda Pública',
      checklist: [
        DOC_PROCURACAO,
        DOC_CONTRATO,
        DOC_ID_CPF,
        { id: 'trib_ms_ato', label: 'Prova pré-constituída da exigência fiscal indevida', required: true },
        { id: 'trib_ms_soc', label: 'Contrato social / CNPJ (se pessoa jurídica)', required: false },
      ],
    },
  ],

  Criminal: [
    {
      id: 'crim_defesa_ap',
      label: 'Defesa em Ação Penal (Ordinário / Sumário / Júri)',
      courtHint: 'TJPE · Vara Criminal · PJe 1º Grau',
      checklist: [
        DOC_PROCURACAO_ESPECIAL,
        DOC_CONTRATO,
        DOC_ID_CPF,
        DOC_RESIDENCIA,
        { id: 'crim_def_den', label: 'Denúncia, mandado de citação e cópia integral do inquérito', required: true },
        { id: 'crim_def_test', label: 'Rol de testemunhas (nome, telefone e endereço)', required: false },
        { id: 'crim_def_provas', label: 'Provas favoráveis (prints, vídeos, álibis, certidões)', required: false },
      ],
    },
    {
      id: 'crim_hc',
      label: 'Habeas Corpus Criminal',
      courtHint: 'TJPE · 1º ou 2º Grau · Tramitação urgente',
      checklist: [
        DOC_CONTRATO,
        { id: 'crim_hc_pac', label: 'Dados/documento do paciente e indicação da unidade prisional', required: true },
        { id: 'crim_hc_dec', label: 'Decisão impugnada (flagrante, preventiva ou acórdão)', required: true },
        { id: 'crim_hc_cond', label: 'Comprovantes de bons antecedentes, residência fixa e trabalho lícito', required: false },
      ],
    },
    {
      id: 'crim_queixa_crime',
      label: 'Ação Penal Privada (Queixa-Crime)',
      courtHint: 'TJPE · Vara Criminal / JECRIM · Prazo 6 meses',
      checklist: [
        DOC_PROCURACAO_ESPECIAL,
        DOC_CONTRATO,
        DOC_ID_CPF,
        DOC_RESIDENCIA,
        { id: 'crim_qc_bo', label: 'Boletim de Ocorrência (B.O.) ou TCO', required: true },
        { id: 'crim_qc_provas', label: 'Provas da ofensa/crime (prints, ata notarial, áudios, laudo IML)', required: true },
        { id: 'crim_qc_quer', label: 'Qualificação/endereço do querelado e testemunhas', required: true },
      ],
    },
    {
      id: 'crim_liberdade',
      label: 'Relaxamento / Revogação de Prisão / Fiança',
      courtHint: 'TJPE · Vara Criminal · Plantão / PJe',
      checklist: [
        DOC_PROCURACAO,
        DOC_CONTRATO,
        { id: 'crim_lib_apf', label: 'Auto de Prisão em Flagrante (APF) e decisão da custódia', required: true },
        { id: 'crim_lib_res', label: 'Comprovante de residência fixa e vínculo lícito de trabalho', required: true },
        { id: 'crim_lib_prim', label: 'Certidões de antecedentes criminais / documentos pessoais', required: false },
      ],
    },
    {
      id: 'crim_maria_penha',
      label: 'Medida Protetiva / Violência Doméstica',
      courtHint: 'TJPE · Vara de Violência Doméstica',
      checklist: [
        DOC_PROCURACAO,
        DOC_CONTRATO,
        DOC_ID_CPF,
        { id: 'crim_mp_bo', label: 'Boletim de Ocorrência e requerimento de medidas protetivas', required: true },
        { id: 'crim_mp_laudo', label: 'Laudo do IML / fotos / prints de ameaças', required: false },
      ],
    },
  ],

  Empresarial: [
    {
      id: 'emp_dissolucao',
      label: 'Dissolução Parcial de Sociedade / Apuração de Haveres',
      courtHint: 'TJPE · Vara Cível / Empresarial · Art. 599 CPC',
      checklist: [
        DOC_PROCURACAO,
        DOC_CONTRATO,
        DOC_ID_SOCIO,
        DOC_CNPJ_SOC,
        { id: 'emp_dis_bal', label: 'Balanços patrimoniais, DRE e extratos bancários da empresa', required: true },
        DOC_NOTIFICACAO,
      ],
    },
    {
      id: 'emp_cobranca',
      label: 'Execução / Cobrança Empresarial',
      courtHint: 'TJPE · PJe 1º Grau',
      checklist: [
        DOC_PROCURACAO,
        DOC_CONTRATO,
        DOC_ID_SOCIO,
        DOC_CNPJ_SOC,
        { id: 'emp_cob_tit', label: 'Contratos, duplicatas, notas fiscais com canhoto ou protestos', required: true },
        { id: 'emp_cob_calc', label: 'Demonstrativo atualizado do crédito', required: true },
      ],
    },
    {
      id: 'emp_recuperacao',
      label: 'Recuperação Judicial / Falência',
      courtHint: 'TJPE · Vara Empresarial · Lei 11.101/05',
      checklist: [
        DOC_PROCURACAO,
        DOC_CONTRATO,
        DOC_CNPJ_SOC,
        { id: 'emp_rj_cont', label: 'Demonstrações contábeis dos últimos 3 exercícios (Art. 51)', required: true },
        { id: 'emp_rj_cred', label: 'Relação completa de credores, empregados e bens', required: true },
        { id: 'emp_rj_cert', label: 'Certidão simplificada da JUCEPE e certidões negativas', required: true },
      ],
    },
    {
      id: 'emp_marca',
      label: 'Obrigação de Fazer / Concorrência Desleal / Contrato',
      courtHint: 'TJPE · PJe 1º Grau',
      checklist: [
        DOC_PROCURACAO,
        DOC_CONTRATO,
        DOC_ID_SOCIO,
        DOC_CNPJ_SOC,
        { id: 'emp_mar_prov', label: 'Provas da infração / registro INPI / contratos violados', required: true },
        DOC_NOTIFICACAO,
      ],
    },
  ],

  Outro: [
    {
      id: 'out_procedimento_geral',
      label: 'Procedimento Geral / Ação Atípica',
      courtHint: 'TJPE · PJe 1º Grau',
      checklist: [
        ...COMMON_INITIAL,
        { id: 'out_provas', label: 'Documentos e provas fundamentais do pedido', required: true },
        DOC_NOTIFICACAO,
      ],
    },
    {
      id: 'out_consultivo',
      label: 'Atuação Extrajudicial / Parecer / Notificação',
      courtHint: 'Extrajudicial',
      checklist: [
        DOC_PROCURACAO,
        DOC_CONTRATO,
        DOC_ID_CPF,
        { id: 'out_cons_docs', label: 'Documentos base para análise ou elaboração da minuta', required: true },
        DOC_NOTIFICACAO,
      ],
    },
  ],
};

export function getActionsForCause(causeType: CauseType): ReadonlyArray<TjpeActionDefinition> {
  return TJPE_ACTIONS_BY_CAUSE[causeType] ?? TJPE_ACTIONS_BY_CAUSE.Outro;
}

export function getDefaultActionForCause(causeType: CauseType): string {
  const list = getActionsForCause(causeType);
  return list[0]?.label ?? '';
}

export function findActionDef(
  causeType: CauseType,
  actionType?: string,
): TjpeActionDefinition | null {
  const list = getActionsForCause(causeType);
  const clean = (actionType || '').trim().toLowerCase();
  if (!clean) return list[0] ?? null;
  const exact = list.find(
    (a) => a.label.toLowerCase() === clean || a.id.toLowerCase() === clean,
  );
  if (exact) return exact;
  return list.find((a) => a.label.toLowerCase().includes(clean) || clean.includes(a.label.toLowerCase())) ?? null;
}

export function buildChecklistForAction(
  causeType: CauseType,
  actionType?: string,
): ClientDocChecklistItem[] {
  const def = findActionDef(causeType, actionType);
  const source = def?.checklist ?? getActionsForCause('Outro')[0].checklist;
  return source.map((item) => ({
    id: item.id,
    label: item.label,
    required: item.required,
    received: false,
  }));
}

export function findWordTemplateForChecklistItem(label: string): WordTemplateId | null {
  const norm = (label || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
  if (norm.includes('procuracao')) return 'procuracao';
  if (norm.includes('contrato de honorarios') || norm.includes('honorario')) return 'contrato';
  if (norm.includes('hipossuficiencia') || norm.includes('justica gratuita')) return 'hipossuficiencia';
  if (norm.includes('residencia')) return 'declaracao_residencia';
  if (norm.includes('notificacao extrajudicial')) return 'notificacao';
  if (norm.includes('substabelecimento')) return 'substabelecimento';
  return null;
}
