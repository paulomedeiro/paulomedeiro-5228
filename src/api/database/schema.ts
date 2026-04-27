import {
  sqliteTable,
  text,
  integer,
  real,
  index,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";
import { sql } from "drizzle-orm";

// =========================================================
// BETTER AUTH - Users, Sessions, Accounts
// =========================================================

export const user = sqliteTable("user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: integer("email_verified", { mode: "boolean" }).notNull().default(false),
  image: text("image"),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull().default(sql`(unixepoch())`),
  updatedAt: integer("updated_at", { mode: "timestamp" }).notNull().default(sql`(unixepoch())`),
  role: text("role", { enum: ["SUPERADMIN", "ADMIN", "ANALISTA", "OPERADOR", "VISUALIZADOR"] }).notNull().default("VISUALIZADOR"),
  active: integer("active", { mode: "boolean" }).notNull().default(true),
  lastLoginAt: integer("last_login_at", { mode: "timestamp" }),
});

export const session = sqliteTable("session", {
  id: text("id").primaryKey(),
  expiresAt: integer("expires_at", { mode: "timestamp" }).notNull(),
  token: text("token").notNull().unique(),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull().default(sql`(unixepoch())`),
  updatedAt: integer("updated_at", { mode: "timestamp" }).notNull().default(sql`(unixepoch())`),
  ipAddress: text("ip_address"),
  userAgent: text("user_agent"),
  userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
});

export const account = sqliteTable("account", {
  id: text("id").primaryKey(),
  accountId: text("account_id").notNull(),
  providerId: text("provider_id").notNull(),
  userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
  accessToken: text("access_token"),
  refreshToken: text("refresh_token"),
  idToken: text("id_token"),
  accessTokenExpiresAt: integer("access_token_expires_at", { mode: "timestamp" }),
  refreshTokenExpiresAt: integer("refresh_token_expires_at", { mode: "timestamp" }),
  scope: text("scope"),
  password: text("password"),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull().default(sql`(unixepoch())`),
  updatedAt: integer("updated_at", { mode: "timestamp" }).notNull().default(sql`(unixepoch())`),
});

export const verification = sqliteTable("verification", {
  id: text("id").primaryKey(),
  identifier: text("identifier").notNull(),
  value: text("value").notNull(),
  expiresAt: integer("expires_at", { mode: "timestamp" }).notNull(),
  createdAt: integer("created_at", { mode: "timestamp" }).default(sql`(unixepoch())`),
  updatedAt: integer("updated_at", { mode: "timestamp" }).default(sql`(unixepoch())`),
});

// =========================================================
// SISTEMA DE AUDITORIA / LOGS
// =========================================================

export const auditLog = sqliteTable("audit_log", {
  id: text("id").primaryKey(),
  userId: text("user_id").references(() => user.id),
  userEmail: text("user_email"),
  action: text("action").notNull(),
  entity: text("entity").notNull(),
  entityId: text("entity_id"),
  details: text("details"),
  ipAddress: text("ip_address"),
  userAgent: text("user_agent"),
  severity: text("severity", { enum: ["INFO", "WARNING", "CRITICAL", "ERROR"] }).notNull().default("INFO"),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull().default(sql`(unixepoch())`),
}, (t) => [
  index("idx_audit_user").on(t.userId),
  index("idx_audit_entity").on(t.entity, t.entityId),
  index("idx_audit_created").on(t.createdAt),
]);

// =========================================================
// CICLOS ELEITORAIS
// =========================================================

export const electionCycle = sqliteTable("election_cycle", {
  id: text("id").primaryKey(),
  electionYear: integer("election_year").notNull().unique(),
  electionKind: text("election_kind", { enum: ["GERAL", "MUNICIPAL", "SUPLEMENTAR"] }).notNull(),
  firstRoundDate: text("first_round_date").notNull(),
  secondRoundDate: text("second_round_date"),
  description: text("description"),
  officialNormRef: text("official_norm_ref"),
  status: text("status", { enum: ["PLANEJADO", "EM_ANDAMENTO", "ENCERRADO"] }).notNull().default("PLANEJADO"),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull().default(sql`(unixepoch())`),
});

// =========================================================
// JURISDIÇÕES
// =========================================================

export const jurisdictionType = sqliteTable("jurisdiction_type", {
  id: text("id").primaryKey(),
  code: text("code").notNull().unique(),
  name: text("name").notNull(),
});

export const jurisdiction = sqliteTable("jurisdiction", {
  id: text("id").primaryKey(),
  parentId: text("parent_id"),
  jurisdictionTypeId: text("jurisdiction_type_id").notNull().references(() => jurisdictionType.id),
  name: text("name").notNull(),
  shortName: text("short_name"),
  ufCode: text("uf_code"),
  ibgeCode: text("ibge_code"),
  tseCode: text("tse_code"),
  active: integer("active", { mode: "boolean" }).notNull().default(true),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull().default(sql`(unixepoch())`),
});

// =========================================================
// CARGOS / ELEIÇÕES
// =========================================================

export const office = sqliteTable("office", {
  id: text("id").primaryKey(),
  code: text("code").notNull().unique(),
  name: text("name").notNull().unique(),
  branch: text("branch", { enum: ["EXECUTIVO", "LEGISLATIVO"] }).notNull(),
  sphere: text("sphere", { enum: ["FEDERAL", "ESTADUAL", "DISTRITAL", "MUNICIPAL"] }).notNull(),
  electoralSystem: text("electoral_system", { enum: ["MAJORITARIO", "PROPORCIONAL"] }).notNull(),
  requiresTicket: integer("requires_ticket", { mode: "boolean" }).notNull().default(false),
  ticketModel: text("ticket_model", { enum: ["NONE", "EXECUTIVE_VICE", "SENATE_2_SUPLENTES"] }).notNull().default("NONE"),
  minAge: integer("min_age").notNull(),
  allowsSecondRound: integer("allows_second_round", { mode: "boolean" }).notNull().default(false),
  active: integer("active", { mode: "boolean" }).notNull().default(true),
});

export const election = sqliteTable("election", {
  id: text("id").primaryKey(),
  electionCycleId: text("election_cycle_id").notNull().references(() => electionCycle.id),
  jurisdictionId: text("jurisdiction_id").notNull().references(() => jurisdiction.id),
  officeId: text("office_id").notNull().references(() => office.id),
  roundNumber: integer("round_number").notNull().default(1),
  seatsTotal: integer("seats_total").notNull().default(1),
  electorateTotal: integer("electorate_total"),
  validVotesTotal: integer("valid_votes_total"),
  blankVotesTotal: integer("blank_votes_total"),
  nullVotesTotal: integer("null_votes_total"),
  abstentionsTotal: integer("abstentions_total"),
  status: text("status", { enum: ["PLANEJADA", "REGISTRO", "CAMPANHA", "VOTACAO", "APURACAO", "ENCERRADA"] }).notNull().default("PLANEJADA"),
}, (t) => [
  index("idx_election_cycle").on(t.electionCycleId),
  index("idx_election_office").on(t.officeId),
]);

// =========================================================
// PARTIDOS
// =========================================================

export const party = sqliteTable("party", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  acronym: text("acronym").notNull().unique(),
  electoralNumber: text("electoral_number").notNull().unique(),
  tseRegistrationDate: text("tse_registration_date"),
  status: text("status", { enum: ["ATIVO", "SUSPENSO", "CANCELADO"] }).notNull().default("ATIVO"),
  colorHex: text("color_hex").default("#4B5563"),
  logoUrl: text("logo_url"),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull().default(sql`(unixepoch())`),
});

// =========================================================
// PESSOAS / CANDIDATOS
// =========================================================

export const person = sqliteTable("person", {
  id: text("id").primaryKey(),
  fullName: text("full_name").notNull(),
  socialName: text("social_name"),
  cpf: text("cpf").unique(),
  birthDate: text("birth_date"),
  sex: text("sex", { enum: ["M", "F", "OUTRO", "NAO_INFORMADO"] }).notNull().default("NAO_INFORMADO"),
  email: text("email"),
  mobilePhone: text("mobile_phone"),
  photoUrl: text("photo_url"),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull().default(sql`(unixepoch())`),
  updatedAt: integer("updated_at", { mode: "timestamp" }).notNull().default(sql`(unixepoch())`),
}, (t) => [
  index("idx_person_name").on(t.fullName),
]);

// =========================================================
// CANDIDATURAS
// =========================================================

export const candidacy = sqliteTable("candidacy", {
  id: text("id").primaryKey(),
  personId: text("person_id").notNull().references(() => person.id),
  electionId: text("election_id").notNull().references(() => election.id),
  partyId: text("party_id").notNull().references(() => party.id),
  candidacyMode: text("candidacy_mode", { enum: ["MAJORITARIA", "PROPORCIONAL"] }).notNull(),
  candidacyRole: text("candidacy_role", { enum: ["TITULAR", "VICE", "SUPLENTE1", "SUPLENTE2", "CANDIDATO_PROPORCIONAL"] }).notNull(),
  ballotName: text("ballot_name").notNull(),
  ballotNumber: text("ballot_number"),
  status: text("status", { enum: ["RASCUNHO", "REQUERIDA", "DEFERIDA", "INDEFERIDA", "RENUNCIOU", "CASSADA"] }).notNull().default("RASCUNHO"),
  incumbent: integer("incumbent", { mode: "boolean" }).notNull().default(false),
  totalNominalVotes: integer("total_nominal_votes").default(0),
  resultStatus: text("result_status", { enum: ["ELEITO", "SUPLENTE", "NAO_ELEITO", "2_TURNO", "SUB_JUDICE"] }),
  notes: text("notes"),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull().default(sql`(unixepoch())`),
  updatedAt: integer("updated_at", { mode: "timestamp" }).notNull().default(sql`(unixepoch())`),
}, (t) => [
  index("idx_candidacy_election").on(t.electionId),
  index("idx_candidacy_party").on(t.partyId),
  index("idx_candidacy_person").on(t.personId),
]);

// =========================================================
// PESQUISAS ELEITORAIS
// =========================================================

export const pollResearch = sqliteTable("poll_research", {
  id: text("id").primaryKey(),
  electionCycleId: text("election_cycle_id").notNull().references(() => electionCycle.id),
  jurisdictionId: text("jurisdiction_id").notNull().references(() => jurisdiction.id),
  officeId: text("office_id").references(() => office.id),
  registrationCode: text("registration_code").notNull().unique(),
  instituteName: text("institute_name").notNull(),
  contractorName: text("contractor_name"),
  registeredAt: integer("registered_at", { mode: "timestamp" }).notNull().default(sql`(unixepoch())`),
  plannedReleaseAt: integer("planned_release_at", { mode: "timestamp" }),
  actualReleaseAt: integer("actual_release_at", { mode: "timestamp" }),
  sampleSize: integer("sample_size"),
  methodologySummary: text("methodology_summary"),
  marginOfError: real("margin_of_error"),
  confidenceLevel: real("confidence_level"),
  status: text("status", { enum: ["REGISTRADA", "DIVULGADA", "IMPUGNADA", "SUSPENSA", "CANCELADA"] }).notNull().default("REGISTRADA"),
  scenarioType: text("scenario_type", { enum: ["ESPONTANEA", "ESTIMULADA", "REJEICAO"] }).default("ESTIMULADA"),
  roundNumber: integer("round_number").default(1),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull().default(sql`(unixepoch())`),
  updatedAt: integer("updated_at", { mode: "timestamp" }).notNull().default(sql`(unixepoch())`),
}, (t) => [
  index("idx_poll_cycle").on(t.electionCycleId),
  index("idx_poll_office").on(t.officeId),
  index("idx_poll_date").on(t.actualReleaseAt),
]);

export const pollResult = sqliteTable("poll_result", {
  id: text("id").primaryKey(),
  pollResearchId: text("poll_research_id").notNull().references(() => pollResearch.id, { onDelete: "cascade" }),
  candidacyId: text("candidacy_id").references(() => candidacy.id),
  personId: text("person_id").references(() => person.id),
  partyId: text("party_id").references(() => party.id),
  candidateName: text("candidate_name").notNull(),
  percentage: real("percentage").notNull(),
  rawCount: integer("raw_count"),
  position: integer("position"),
  tendency: text("tendency", { enum: ["SUBINDO", "ESTAVEL", "CAINDO"] }).default("ESTAVEL"),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull().default(sql`(unixepoch())`),
}, (t) => [
  index("idx_poll_result_poll").on(t.pollResearchId),
]);

// =========================================================
// CENÁRIOS / INDICADORES DE PESQUISA (novo modelo)
// =========================================================

// Tipos de indicadores configuráveis (CRUD próprio)
export const pollIndicatorType = sqliteTable("poll_indicator_type", {
  id: text("id").primaryKey(),
  code: text("code").notNull().unique(),
  label: text("label").notNull(),
  description: text("description"),
  valueType: text("value_type", { enum: ["PERCENTAGE", "COUNT", "INDEX"] }).notNull().default("PERCENTAGE"),
  isPerCandidate: integer("is_per_candidate", { mode: "boolean" }).notNull().default(true),
  displayOrder: integer("display_order").notNull().default(0),
  active: integer("active", { mode: "boolean" }).notNull().default(true),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull().default(sql`(unixepoch())`),
});

// Cenários de uma pesquisa (cada pesquisa pode ter múltiplos cenários)
export const pollScenario = sqliteTable("poll_scenario", {
  id: text("id").primaryKey(),
  pollResearchId: text("poll_research_id").notNull().references(() => pollResearch.id, { onDelete: "cascade" }),
  name: text("name").notNull(),                     // ex: "Estimulado 1", "Espontâneo", "Rejeição"
  scenarioType: text("scenario_type", {
    enum: ["ESPONTANEO", "ESTIMULADO", "REJEICAO", "SEGUNDO_TURNO", "OUTRO"],
  }).notNull().default("ESTIMULADO"),
  description: text("description"),
  orderIndex: integer("order_index").notNull().default(0),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull().default(sql`(unixepoch())`),
}, (t) => [
  index("idx_scenario_poll").on(t.pollResearchId),
]);

// Candidatos dentro de um cenário específico
export const pollScenarioCandidate = sqliteTable("poll_scenario_candidate", {
  id: text("id").primaryKey(),
  pollScenarioId: text("poll_scenario_id").notNull().references(() => pollScenario.id, { onDelete: "cascade" }),
  candidacyId: text("candidacy_id").references(() => candidacy.id),
  personId: text("person_id").references(() => person.id),
  partyId: text("party_id").references(() => party.id),
  candidateName: text("candidate_name").notNull(),
  partyAcronym: text("party_acronym"),
  partyColorHex: text("party_color_hex"),
  orderIndex: integer("order_index").notNull().default(0),
  tendency: text("tendency", { enum: ["SUBINDO", "ESTAVEL", "CAINDO"] }).default("ESTAVEL"),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull().default(sql`(unixepoch())`),
}, (t) => [
  index("idx_scenario_candidate_scenario").on(t.pollScenarioId),
]);

// Valores dos indicadores por candidato por cenário
export const pollIndicatorValue = sqliteTable("poll_indicator_value", {
  id: text("id").primaryKey(),
  pollScenarioId: text("poll_scenario_id").notNull().references(() => pollScenario.id, { onDelete: "cascade" }),
  pollScenarioCandidateId: text("poll_scenario_candidate_id").references(() => pollScenarioCandidate.id, { onDelete: "cascade" }),
  indicatorTypeId: text("indicator_type_id").notNull().references(() => pollIndicatorType.id),
  value: real("value").notNull(),
  notes: text("notes"),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull().default(sql`(unixepoch())`),
}, (t) => [
  index("idx_indicator_value_scenario").on(t.pollScenarioId),
  index("idx_indicator_value_candidate").on(t.pollScenarioCandidateId),
]);

// =========================================================
// FEDERAÇÕES / COLIGAÇÕES
// =========================================================

export const federation = sqliteTable("federation", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  acronym: text("acronym").notNull().unique(),
  tseRegistrationDate: text("tse_registration_date").notNull(),
  startDate: text("start_date").notNull(),
  endDate: text("end_date"),
  status: text("status", { enum: ["ATIVA", "ENCERRADA", "CANCELADA"] }).notNull().default("ATIVA"),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull().default(sql`(unixepoch())`),
});

export const federationParty = sqliteTable("federation_party", {
  id: text("id").primaryKey(),
  federationId: text("federation_id").notNull().references(() => federation.id),
  partyId: text("party_id").notNull().references(() => party.id),
  startDate: text("start_date").notNull(),
  endDate: text("end_date"),
});

export const coalition = sqliteTable("coalition", {
  id: text("id").primaryKey(),
  electionCycleId: text("election_cycle_id").notNull().references(() => electionCycle.id),
  jurisdictionId: text("jurisdiction_id").notNull().references(() => jurisdiction.id),
  officeId: text("office_id").notNull().references(() => office.id),
  name: text("name").notNull(),
  acronym: text("acronym"),
  conventionDate: text("convention_date"),
  status: text("status", { enum: ["EM_FORMACAO", "ATIVA", "INDEFERIDA", "ENCERRADA"] }).notNull().default("EM_FORMACAO"),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull().default(sql`(unixepoch())`),
});

// =========================================================
// FINANCIAMENTO DE CAMPANHA
// =========================================================

export const campaignAccount = sqliteTable("campaign_account", {
  id: text("id").primaryKey(),
  electionId: text("election_id").notNull().references(() => election.id),
  candidacyId: text("candidacy_id").references(() => candidacy.id),
  partyId: text("party_id").references(() => party.id),
  bankName: text("bank_name"),
  agencyNumber: text("agency_number"),
  accountNumber: text("account_number"),
  openedAt: text("opened_at"),
  closedAt: text("closed_at"),
  status: text("status", { enum: ["ABERTA", "ENCERRADA", "BLOQUEADA"] }).notNull().default("ABERTA"),
});

export const campaignDonation = sqliteTable("campaign_donation", {
  id: text("id").primaryKey(),
  campaignAccountId: text("campaign_account_id").notNull().references(() => campaignAccount.id),
  donorType: text("donor_type", { enum: ["PESSOA_FISICA", "PARTIDO", "FEFC", "FUNDO_PARTIDARIO", "AUTOFINANCIAMENTO", "OUTRO"] }).notNull(),
  donorName: text("donor_name"),
  amount: real("amount").notNull(),
  donatedAt: integer("donated_at", { mode: "timestamp" }).notNull().default(sql`(unixepoch())`),
  inKind: integer("in_kind", { mode: "boolean" }).notNull().default(false),
  receiptNumber: text("receipt_number"),
  notes: text("notes"),
}, (t) => [
  index("idx_donation_account").on(t.campaignAccountId),
]);

export const campaignExpense = sqliteTable("campaign_expense", {
  id: text("id").primaryKey(),
  campaignAccountId: text("campaign_account_id").notNull().references(() => campaignAccount.id),
  expenseType: text("expense_type").notNull(),
  description: text("description").notNull(),
  paidAt: integer("paid_at", { mode: "timestamp" }),
  amount: real("amount").notNull(),
  documentNumber: text("document_number"),
  notes: text("notes"),
}, (t) => [
  index("idx_expense_account").on(t.campaignAccountId),
]);

// =========================================================
// ALERTAS / NOTIFICAÇÕES
// =========================================================

export const alert = sqliteTable("alert", {
  id: text("id").primaryKey(),
  title: text("title").notNull(),
  message: text("message").notNull(),
  severity: text("severity", { enum: ["INFO", "WARNING", "CRITICAL", "DANGER"] }).notNull().default("INFO"),
  category: text("category", { enum: ["PESQUISA", "CANDIDATURA", "FINANCIAMENTO", "JURIDICO", "SISTEMA", "ELEICAO"] }).notNull(),
  relatedEntityType: text("related_entity_type"),
  relatedEntityId: text("related_entity_id"),
  read: integer("read", { mode: "boolean" }).notNull().default(false),
  userId: text("user_id").references(() => user.id),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull().default(sql`(unixepoch())`),
  expiresAt: integer("expires_at", { mode: "timestamp" }),
}, (t) => [
  index("idx_alert_user").on(t.userId),
  index("idx_alert_severity").on(t.severity),
]);

// =========================================================
// MONITORAMENTO DE MÍDIAS / INTELIGÊNCIA
// =========================================================

export const mediaMonitor = sqliteTable("media_monitor", {
  id: text("id").primaryKey(),
  candidacyId: text("candidacy_id").references(() => candidacy.id),
  partyId: text("party_id").references(() => party.id),
  source: text("source").notNull(),
  platform: text("platform", { enum: ["TV", "RADIO", "JORNAL", "INTERNET", "REDES_SOCIAIS", "OUTRO"] }).notNull(),
  sentiment: text("sentiment", { enum: ["POSITIVO", "NEUTRO", "NEGATIVO"] }).default("NEUTRO"),
  mentionCount: integer("mention_count").default(0),
  engagementScore: real("engagement_score").default(0),
  monitoredAt: integer("monitored_at", { mode: "timestamp" }).notNull().default(sql`(unixepoch())`),
  notes: text("notes"),
}, (t) => [
  index("idx_media_candidacy").on(t.candidacyId),
  index("idx_media_date").on(t.monitoredAt),
]);

// =========================================================
// CASOS JURÍDICOS
// =========================================================

export const legalCase = sqliteTable("legal_case", {
  id: text("id").primaryKey(),
  electionId: text("election_id").notNull().references(() => election.id),
  candidacyId: text("candidacy_id").references(() => candidacy.id),
  partyId: text("party_id").references(() => party.id),
  caseType: text("case_type", { enum: ["RRC", "AIRC", "AIJE", "AIME", "REPRESENTACAO", "PRESTACAO_CONTAS", "OUTRO"] }).notNull(),
  caseNumber: text("case_number"),
  courtName: text("court_name"),
  filedAt: integer("filed_at", { mode: "timestamp" }),
  decidedAt: integer("decided_at", { mode: "timestamp" }),
  status: text("status", { enum: ["ATIVO", "JULGADO", "TRANSITADO", "ARQUIVADO"] }).notNull().default("ATIVO"),
  outcome: text("outcome"),
  notes: text("notes"),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull().default(sql`(unixepoch())`),
}, (t) => [
  index("idx_legal_election").on(t.electionId),
  index("idx_legal_candidacy").on(t.candidacyId),
]);

// =========================================================
// ANÁLISE DE CENÁRIOS ELEITORAIS
// =========================================================

export const scenarioAnalysis = sqliteTable("scenario_analysis", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  description: text("description"),
  jurisdictionId: text("jurisdiction_id").notNull().references(() => jurisdiction.id),
  officeId: text("office_id").notNull().references(() => office.id),
  electionCycleId: text("election_cycle_id").references(() => electionCycle.id),

  // Dados do eleitorado
  totalElectorate: integer("total_electorate"),           // Total de eleitores aptos
  estimatedTurnout: real("estimated_turnout"),            // % estimado de comparecimento
  estimatedAbstention: real("estimated_abstention"),      // % estimado de abstenção
  estimatedNullBlank: real("estimated_null_blank"),       // % estimado de votos nulos/brancos
  estimatedValidVotes: real("estimated_valid_votes"),     // % estimado de votos válidos sobre comparecentes

  // Perfil demográfico do eleitorado
  pctMale: real("pct_male"),                             // % votos masculinos
  pctFemale: real("pct_female"),                         // % votos femininos
  pctYouth: real("pct_youth"),                           // % jovens até 29 anos
  pctElderly: real("pct_elderly"),                       // % 60+

  // Espectro ideológico estimado do eleitorado
  pctFarLeft: real("pct_far_left"),                      // Extrema esquerda
  pctLeft: real("pct_left"),                             // Esquerda
  pctCenterLeft: real("pct_center_left"),                // Centro-esquerda
  pctCenter: real("pct_center"),                         // Centro
  pctCenterRight: real("pct_center_right"),              // Centro-direita
  pctRight: real("pct_right"),                           // Direita
  pctFarRight: real("pct_far_right"),                    // Extrema direita

  // Perfil de voto ideológico
  pctIdeologicalVote: real("pct_ideological_vote"),      // % voto puramente ideológico
  pctCandidateVote: real("pct_candidate_vote"),          // % voto no candidato (não no partido)
  pctPartyVote: real("pct_party_vote"),                  // % voto na legenda

  // Resultado da análise IA
  aiAnalysis: text("ai_analysis"),                       // Texto completo da análise IA (Markdown)
  aiGeneratedAt: integer("ai_generated_at", { mode: "timestamp" }),
  additionalContext: text("additional_context"),          // Contexto adicional do analista (pesquisas, alianças, etc.)
  seatsTotal: integer("seats_total").default(1),          // Vagas em disputa neste cenário

  status: text("status", { enum: ["RASCUNHO", "ATIVO", "ARQUIVADO"] }).notNull().default("RASCUNHO"),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull().default(sql`(unixepoch())`),
  updatedAt: integer("updated_at", { mode: "timestamp" }).notNull().default(sql`(unixepoch())`),
  createdByUserId: text("created_by_user_id").references(() => user.id),
}, (t) => [
  index("idx_scenario_analysis_jurisdiction").on(t.jurisdictionId),
  index("idx_scenario_analysis_office").on(t.officeId),
  index("idx_scenario_analysis_status").on(t.status),
]);

export const scenarioAnalysisCandidate = sqliteTable("scenario_analysis_candidate", {
  id: text("id").primaryKey(),
  scenarioAnalysisId: text("scenario_analysis_id").notNull().references(() => scenarioAnalysis.id, { onDelete: "cascade" }),
  personId: text("person_id").references(() => person.id),
  partyId: text("party_id").references(() => party.id),
  candidateName: text("candidate_name").notNull(),
  partyAcronym: text("party_acronym"),
  partyColorHex: text("party_color_hex").default("#4ade80"),

  // Votos base da pesquisa (intenção atual)
  baseVotingIntention: real("base_voting_intention"),     // % intenção de voto
  baseApproval: real("base_approval"),                    // % aprovação
  baseRejection: real("base_rejection"),                  // % rejeição

  // Perfil do eleitor (quem vota nesse candidato)
  voterPctMale: real("voter_pct_male"),
  voterPctFemale: real("voter_pct_female"),
  voterPctYouth: real("voter_pct_youth"),                 // até 29 anos
  voterPctElderly: real("voter_pct_elderly"),             // 60+

  // Espectro ideológico do eleitorado do candidato
  voterPctFarLeft: real("voter_pct_far_left"),
  voterPctLeft: real("voter_pct_left"),
  voterPctCenterLeft: real("voter_pct_center_left"),
  voterPctCenter: real("voter_pct_center"),
  voterPctCenterRight: real("voter_pct_center_right"),
  voterPctRight: real("voter_pct_right"),
  voterPctFarRight: real("voter_pct_far_right"),

  // Estimativas projetadas (calculadas pelo sistema)
  projectedVotes: integer("projected_votes"),             // Votos absolutos projetados
  projectedPct: real("projected_pct"),                   // % sobre votos válidos projetado
  viabilityScore: real("viability_score"),               // 0-100 score de viabilidade

  orderIndex: integer("order_index").notNull().default(0),
  notes: text("notes"),
}, (t) => [
  index("idx_sa_candidate_scenario").on(t.scenarioAnalysisId),
]);

// =========================================================
// CALENDÁRIO ELEITORAL
// =========================================================

export const electoralCalendar = sqliteTable("electoral_calendar", {
  id: text("id").primaryKey(),
  electionCycleId: text("election_cycle_id").notNull().references(() => electionCycle.id),
  eventDate: text("event_date").notNull(),
  title: text("title").notNull(),
  description: text("description"),
  category: text("category", { enum: ["CADASTRO", "FILIACAO", "CONVENCAO", "REGISTRO", "CAMPANHA", "VOTACAO", "APURACAO", "CONTAS", "DIPLOMACAO"] }).notNull(),
  isDeadline: integer("is_deadline", { mode: "boolean" }).default(false),
  legalBasis: text("legal_basis"),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull().default(sql`(unixepoch())`),
}, (t) => [
  index("idx_calendar_cycle").on(t.electionCycleId),
  index("idx_calendar_date").on(t.eventDate),
]);

// =========================================================
// FAKE NEWS — MONITORAMENTO E ALERTAS
// =========================================================

export const fakeNews = sqliteTable("fake_news", {
  id: text("id").primaryKey(),

  // Identificação
  title: text("title").notNull(),
  content: text("content").notNull(),
  summary: text("summary"),

  // Origem / Plataforma
  platform: text("platform", {
    enum: ["INSTAGRAM","FACEBOOK","TELEGRAM","WHATSAPP","X_TWITTER","KWAI","YOUTUBE",
           "LINKEDIN","BLUESKY","BLOG","RADIO","TV","JORNAL","OUTRO"]
  }).notNull(),
  sourceUrl: text("source_url"),
  sourceName: text("source_name"),
  sourceAuthor: text("source_author"),
  sourceProfileUrl: text("source_profile_url"),

  // Classificação
  category: text("category", {
    enum: ["DESINFORMACAO","MANIPULACAO","SATIRA_MAL_ROTULADA","CONTEUDO_FALSO",
           "CONTEUDO_ENGANOSO","CONTEXTO_ERRADO","IMPERSONACAO","PROPAGANDA","OUTRO"]
  }).notNull().default("DESINFORMACAO"),
  severity: text("severity", {
    enum: ["BAIXA","MEDIA","ALTA","CRITICA"]
  }).notNull().default("MEDIA"),
  status: text("status", {
    enum: ["MONITORANDO","VERIFICADO_FALSO","VERIFICADO_ENGANOSO","VERIFICADO_VERDADEIRO",
           "VERIFICADO_SATIRA","REMOVIDO","ESCALADO","ARQUIVADO"]
  }).notNull().default("MONITORANDO"),

  // Fact-checking
  factCheckUrl: text("fact_check_url"),
  factCheckOrg: text("fact_check_org"),
  factCheckSummary: text("fact_check_summary"),
  debunkText: text("debunk_text"),

  // Métricas de alcance
  reach: integer("reach").default(0),           // Alcance estimado (pessoas que viram)
  engagement: integer("engagement").default(0),  // Total de interações
  views: integer("views").default(0),            // Visualizações
  shares: integer("shares").default(0),          // Compartilhamentos
  likes: integer("likes").default(0),            // Curtidas / reações
  comments: integer("comments").default(0),      // Comentários
  viralityIndex: real("virality_index").default(0), // 0-100 calculado

  // Temporal
  detectedAt: integer("detected_at", { mode: "timestamp" }).notNull().default(sql`(unixepoch())`),
  publishedAt: integer("published_at", { mode: "timestamp" }),
  firstSeenAt: integer("first_seen_at", { mode: "timestamp" }),
  lastUpdatedMetricsAt: integer("last_updated_metrics_at", { mode: "timestamp" }),

  // Geolocalização
  jurisdictionId: text("jurisdiction_id").references(() => jurisdiction.id),

  // Análise IA
  aiAnalysis: text("ai_analysis"),
  aiGeneratedAt: integer("ai_generated_at", { mode: "timestamp" }),
  aiRiskScore: real("ai_risk_score"), // 0-100

  // Metadados
  tags: text("tags"),   // JSON array de tags
  notes: text("notes"),
  reportedByUserId: text("reported_by_user_id").references(() => user.id),
  assignedToUserId: text("assigned_to_user_id").references(() => user.id),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull().default(sql`(unixepoch())`),
  updatedAt: integer("updated_at", { mode: "timestamp" }).notNull().default(sql`(unixepoch())`),
}, (t) => [
  index("idx_fn_platform").on(t.platform),
  index("idx_fn_status").on(t.status),
  index("idx_fn_severity").on(t.severity),
  index("idx_fn_detected").on(t.detectedAt),
  index("idx_fn_virality").on(t.viralityIndex),
]);

// Mídia anexada à fake news
export const fakeNewsMedia = sqliteTable("fake_news_media", {
  id: text("id").primaryKey(),
  fakeNewsId: text("fake_news_id").notNull().references(() => fakeNews.id, { onDelete: "cascade" }),
  mediaType: text("media_type", { enum: ["IMAGE","VIDEO","AUDIO","DOCUMENT","SCREENSHOT","OTHER"] }).notNull(),
  url: text("url").notNull(),
  thumbnailUrl: text("thumbnail_url"),
  caption: text("caption"),
  duration: integer("duration"),        // em segundos (para audio/video)
  fileSizeKb: integer("file_size_kb"),
  mimeType: text("mime_type"),
  isOriginal: integer("is_original", { mode: "boolean" }).default(true), // original ou cópia
  orderIndex: integer("order_index").default(0),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull().default(sql`(unixepoch())`),
}, (t) => [
  index("idx_fn_media_fk").on(t.fakeNewsId),
]);

// Entidades citadas / mencionadas no conteúdo
export const fakeNewsEntity = sqliteTable("fake_news_entity", {
  id: text("id").primaryKey(),
  fakeNewsId: text("fake_news_id").notNull().references(() => fakeNews.id, { onDelete: "cascade" }),
  entityType: text("entity_type", {
    enum: ["PESSOA","EMPRESA","ORGANIZACAO","PARTIDO","CANDIDATO","LUGAR","MARCA",
           "INSTITUICAO","EVENTO","OUTRO"]
  }).notNull(),
  entityName: text("entity_name").notNull(),
  entityDescription: text("entity_description"),
  personId: text("person_id").references(() => person.id),   // vínculo com pessoa cadastrada
  partyId: text("party_id").references(() => party.id),      // vínculo com partido cadastrado
  role: text("role", {
    enum: ["ALVO","MENCIONADO","AUTOR_ATRIBUIDO","CITADO","IMPERSONADO","OUTRO"]
  }).notNull().default("MENCIONADO"),
  sentiment: text("sentiment", {
    enum: ["POSITIVO","NEUTRO","NEGATIVO","DIFAMATORIO"]
  }).default("NEUTRO"),
  excerptText: text("excerpt_text"),   // trecho do conteúdo que cita a entidade
  createdAt: integer("created_at", { mode: "timestamp" }).notNull().default(sql`(unixepoch())`),
}, (t) => [
  index("idx_fn_entity_fk").on(t.fakeNewsId),
  index("idx_fn_entity_type").on(t.entityType),
]);

// Candidatos vinculados à publicação
export const fakeNewsCandidate = sqliteTable("fake_news_candidate", {
  id: text("id").primaryKey(),
  fakeNewsId: text("fake_news_id").notNull().references(() => fakeNews.id, { onDelete: "cascade" }),
  candidacyId: text("candidacy_id").references(() => candidacy.id),
  personId: text("person_id").references(() => person.id),
  candidateName: text("candidate_name").notNull(),
  partyAcronym: text("party_acronym"),
  partyColorHex: text("party_color_hex"),
  role: text("role", {
    enum: ["PUBLICOU","COMPARTILHOU","PATROCINOU","FINANCIOU","FOI_ALVO","DESMENTIU","OUTRO"]
  }).notNull().default("PUBLICOU"),
  evidenceUrl: text("evidence_url"),
  notes: text("notes"),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull().default(sql`(unixepoch())`),
}, (t) => [
  index("idx_fn_candidate_fk").on(t.fakeNewsId),
]);

// Identificação e localização do produtor do conteúdo
export const fakeNewsProducer = sqliteTable("fake_news_producer", {
  id: text("id").primaryKey(),
  fakeNewsId: text("fake_news_id").notNull().references(() => fakeNews.id, { onDelete: "cascade" }),

  // ── Identificação pessoal ────────────────────────────────
  fullName: text("full_name"),
  socialName: text("social_name"),
  cpf: text("cpf"),                         // somente dígitos
  rg: text("rg"),
  birthDate: text("birth_date"),
  sex: text("sex", { enum: ["M","F","OUTRO","NAO_INFORMADO"] }),
  occupation: text("occupation"),

  // ── Documentação eleitoral ───────────────────────────────
  voterTitle: text("voter_title"),           // Número do título de eleitor
  voterSection: text("voter_section"),       // Seção
  voterZone: text("voter_zone"),             // Zona
  voterMunicipality: text("voter_municipality"),
  voterState: text("voter_state"),

  // ── Contato ──────────────────────────────────────────────
  email: text("email"),
  phone: text("phone"),
  alternatePhone: text("alternate_phone"),

  // ── Endereço ─────────────────────────────────────────────
  addressStreet: text("address_street"),
  addressNumber: text("address_number"),
  addressComplement: text("address_complement"),
  addressNeighborhood: text("address_neighborhood"),
  addressCity: text("address_city"),
  addressState: text("address_state"),       // UF
  addressZipCode: text("address_zip_code"),  // CEP
  addressCountry: text("address_country").default("Brasil"),

  // ── Geolocalização ───────────────────────────────────────
  geoLat: real("geo_lat"),
  geoLng: real("geo_lng"),
  geoAccuracyMeters: real("geo_accuracy_meters"),
  geoCity: text("geo_city"),
  geoState: text("geo_state"),
  geoCountry: text("geo_country"),
  geoSource: text("geo_source", {
    enum: ["IP","PERFIL","DECLARADO","INVESTIGACAO","OUTRO"],
  }).default("INVESTIGACAO"),

  // ── Rede / Digital ───────────────────────────────────────
  ipAddress: text("ip_address"),
  ipAddressAlt: text("ip_address_alt"),      // IPs alternativos detectados
  ipProvider: text("ip_provider"),           // ISP / operadora
  ipCity: text("ip_city"),
  ipState: text("ip_state"),
  ipCountry: text("ip_country"),
  ipIsVpn: integer("ip_is_vpn", { mode: "boolean" }).default(false),
  ipIsProxy: integer("ip_is_proxy", { mode: "boolean" }).default(false),
  ipIsTor: integer("ip_is_tor", { mode: "boolean" }).default(false),
  deviceFingerprint: text("device_fingerprint"),
  deviceType: text("device_type"),           // mobile, desktop, tablet
  userAgent: text("user_agent"),

  // ── Identidade digital ───────────────────────────────────
  platformUsername: text("platform_username"),
  platformUserId: text("platform_user_id"),
  platformProfileUrl: text("platform_profile_url"),
  platformAccountCreatedAt: text("platform_account_created_at"),
  platformFollowers: integer("platform_followers"),
  platformVerified: integer("platform_verified", { mode: "boolean" }).default(false),
  platformBio: text("platform_bio"),
  platformIsBot: integer("platform_is_bot", { mode: "boolean" }).default(false),
  platformIsSuspended: integer("platform_is_suspended", { mode: "boolean" }).default(false),
  platformSuspectedCoordination: integer("platform_suspected_coordination", { mode: "boolean" }).default(false),

  // ── Status da identificação ──────────────────────────────
  identificationStatus: text("identification_status", {
    enum: ["NAO_IDENTIFICADO","PARCIALMENTE_IDENTIFICADO","IDENTIFICADO","CONFIRMADO","INDICIADO"],
  }).notNull().default("NAO_IDENTIFICADO"),
  confidenceLevel: text("confidence_level", {
    enum: ["BAIXA","MEDIA","ALTA","CONFIRMADA"],
  }).default("BAIXA"),
  identificationSource: text("identification_source"), // como foi identificado
  legalStatus: text("legal_status", {
    enum: ["SEM_ACAO","NOTIFICADO","REPRESENTACAO_TSE","ACAO_JUDICIAL","INDICIADO","CONDENADO"],
  }).default("SEM_ACAO"),

  // ── Vínculos políticos ───────────────────────────────────
  politicalAffiliation: text("political_affiliation"),  // filiação/simpatia declarada
  linkedCandidateId: text("linked_candidate_id"),        // candidato que pode ter contratado
  linkedPartyId: text("linked_party_id"),

  notes: text("notes"),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull().default(sql`(unixepoch())`),
  updatedAt: integer("updated_at", { mode: "timestamp" }).notNull().default(sql`(unixepoch())`),
}, (t) => [
  index("idx_fn_producer_fk").on(t.fakeNewsId),
  index("idx_fn_producer_status").on(t.identificationStatus),
  index("idx_fn_producer_ip").on(t.ipAddress),
]);
export const fakeNewsStatusHistory = sqliteTable("fake_news_status_history", {
  id: text("id").primaryKey(),
  fakeNewsId: text("fake_news_id").notNull().references(() => fakeNews.id, { onDelete: "cascade" }),
  fromStatus: text("from_status"),
  toStatus: text("to_status").notNull(),
  changedByUserId: text("changed_by_user_id").references(() => user.id),
  notes: text("notes"),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull().default(sql`(unixepoch())`),
}, (t) => [
  index("idx_fn_history_fk").on(t.fakeNewsId),
]);

// =========================================================
// CONFIGURAÇÕES DE PROVEDORES DE IA POR USUÁRIO
// =========================================================

export const userAiProviderKey = sqliteTable("user_ai_provider_key", {
  id: text("id").primaryKey(),
  userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
  provider: text("provider", {
    enum: ["GEMINI", "CLAUDE", "OPENAI", "OPENROUTER", "MODELROUTER", "HIGGSFIELD"],
  }).notNull(),
  apiKey: text("api_key").notNull(),           // armazenada com ofuscação parcial para display
  apiKeyMasked: text("api_key_masked"),         // versão mascarada para exibição (sk-...xxxx)
  label: text("label"),                         // apelido opcional ex: "minha chave gpt"
  isActive: integer("is_active", { mode: "boolean" }).notNull().default(true),
  lastTestedAt: integer("last_tested_at", { mode: "timestamp" }),
  lastTestStatus: text("last_test_status", { enum: ["OK", "ERRO", "NAO_TESTADO"] }).default("NAO_TESTADO"),
  lastTestMessage: text("last_test_message"),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull().default(sql`(unixepoch())`),
  updatedAt: integer("updated_at", { mode: "timestamp" }).notNull().default(sql`(unixepoch())`),
}, (t) => [
  index("idx_ai_key_user").on(t.userId),
  index("idx_ai_key_provider").on(t.provider),
]);

// =========================================================
// INTEL BRASIL — MAPA POLÍTICO MUNICIPAL
// =========================================================

export const municipalityProfile = sqliteTable("municipality_profile", {
  id: text("id").primaryKey(),
  jurisdictionId: text("jurisdiction_id").references(() => jurisdiction.id),
  ibgeCode: text("ibge_code").unique(),          // código IBGE do município (7 dígitos)
  ufCode: text("uf_code"),
  populationEstimate: integer("population_estimate"),
  electorateSize: integer("electorate_size"),

  // Prefeito / Vice
  mayorPersonId: text("mayor_person_id").references(() => person.id),
  vicePersonId: text("vice_person_id").references(() => person.id),
  mayorPartyId: text("mayor_party_id").references(() => party.id),
  mayorPartyAcronym: text("mayor_party_acronym"),
  mayorPartyColorHex: text("mayor_party_color_hex"),
  mayorElectedYear: integer("mayor_elected_year"),
  mayorOfficeRunning2026: text("mayor_office_running_2026"),   // cargo que pleiteia em 2026

  // Espectro político (do prefeito)
  politicalSpectrum: text("political_spectrum", {
    enum: ["EXTREMA_ESQUERDA","ESQUERDA","CENTRO_ESQUERDA","CENTRO","CENTRO_DIREITA","DIREITA","EXTREMA_DIREITA"],
  }),

  // Vantagem eleitoral presidencial estimada (modo mapa candidatos)
  presidentialLeadCandidateName: text("presidential_lead_candidate_name"),
  presidentialLeadPartyColorHex: text("presidential_lead_party_color_hex"),
  presidentialLeadPct: real("presidential_lead_pct"),

  // Análise IA
  aiAnalysis: text("ai_analysis"),
  aiGeneratedAt: integer("ai_generated_at", { mode: "timestamp" }),

  notes: text("notes"),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull().default(sql`(unixepoch())`),
  updatedAt: integer("updated_at", { mode: "timestamp" }).notNull().default(sql`(unixepoch())`),
}, (t) => [
  index("idx_mun_profile_ibge").on(t.ibgeCode),
  index("idx_mun_profile_spectrum").on(t.politicalSpectrum),
  index("idx_mun_profile_uf").on(t.ufCode),
]);

// Políticos vinculados a municípios/estados
export const politician = sqliteTable("politician", {
  id: text("id").primaryKey(),
  personId: text("person_id").notNull().references(() => person.id),
  ibgeCode: text("ibge_code"),                  // município de referência
  ufCode: text("uf_code"),
  currentOffice: text("current_office"),         // Governador, Senador, Dep.Federal etc
  currentOfficeCode: text("current_office_code"),
  currentPartyId: text("current_party_id").references(() => party.id),
  currentPartyAcronym: text("current_party_acronym"),
  currentPartyColorHex: text("current_party_color_hex"),
  officeRunning2026: text("office_running_2026"),
  politicalSpectrum: text("political_spectrum", {
    enum: ["EXTREMA_ESQUERDA","ESQUERDA","CENTRO_ESQUERDA","CENTRO","CENTRO_DIREITA","DIREITA","EXTREMA_DIREITA"],
  }),
  bio: text("bio"),
  photoUrl: text("photo_url"),
  notes: text("notes"),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull().default(sql`(unixepoch())`),
  updatedAt: integer("updated_at", { mode: "timestamp" }).notNull().default(sql`(unixepoch())`),
}, (t) => [
  index("idx_politician_person").on(t.personId),
  index("idx_politician_ibge").on(t.ibgeCode),
  index("idx_politician_uf").on(t.ufCode),
]);

// Redes sociais dos políticos
export const politicianSocialMedia = sqliteTable("politician_social_media", {
  id: text("id").primaryKey(),
  politicianId: text("politician_id").notNull().references(() => politician.id, { onDelete: "cascade" }),
  platform: text("platform", {
    enum: ["INSTAGRAM","X_TWITTER","FACEBOOK","YOUTUBE","TIKTOK","LINKEDIN","THREADS","BLUESKY","OUTRO"],
  }).notNull(),
  username: text("username"),
  profileUrl: text("profile_url"),
  followers: integer("followers").default(0),
  followingCount: integer("following_count").default(0),
  followersGrowth30d: integer("followers_growth_30d").default(0),
  followersGrowthPct: real("followers_growth_pct").default(0),
  engagementRate: real("engagement_rate").default(0),
  avgLikes: integer("avg_likes").default(0),
  avgComments: integer("avg_comments").default(0),
  avgShares: integer("avg_shares").default(0),
  avgViews: integer("avg_views").default(0),
  postsCount: integer("posts_count").default(0),
  lastUpdatedAt: integer("last_updated_at", { mode: "timestamp" }).default(sql`(unixepoch())`),
  verified: integer("verified", { mode: "boolean" }).default(false),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull().default(sql`(unixepoch())`),
}, (t) => [
  index("idx_social_politician").on(t.politicianId),
]);

// Histórico eleitoral
export const politicianElectionHistory = sqliteTable("politician_election_history", {
  id: text("id").primaryKey(),
  politicianId: text("politician_id").notNull().references(() => politician.id, { onDelete: "cascade" }),
  electionYear: integer("election_year").notNull(),
  office: text("office").notNull(),
  jurisdictionName: text("jurisdiction_name"),
  partyAcronym: text("party_acronym"),
  partyColorHex: text("party_color_hex"),
  votes: integer("votes"),
  totalValidVotes: integer("total_valid_votes"),
  resultPct: real("result_pct"),
  round: integer("round").default(1),
  result: text("result", { enum: ["ELEITO","NAO_ELEITO","2_TURNO","RENUNCIOU"] }),
  notes: text("notes"),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull().default(sql`(unixepoch())`),
}, (t) => [
  index("idx_election_hist_politician").on(t.politicianId),
  index("idx_election_hist_year").on(t.electionYear),
]);

// =========================================================
// API KEYS — Autenticação para Integração Externa
// =========================================================

export const apiKey = sqliteTable("api_key", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  keyHash: text("key_hash").notNull().unique(),
  keyPrefix: text("key_prefix").notNull(),
  scopes: text("scopes").notNull().default("read"),
  userId: text("user_id").references(() => user.id, { onDelete: "cascade" }),
  isActive: integer("is_active", { mode: "boolean" }).notNull().default(true),
  expiresAt: integer("expires_at", { mode: "timestamp" }),
  lastUsedAt: integer("last_used_at", { mode: "timestamp" }),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull().default(sql`(unixepoch())`),
}, (t) => [
  index("idx_api_key_hash").on(t.keyHash),
  index("idx_api_key_user").on(t.userId),
]);

// =========================================================
// MODELOS DE DOCUMENTOS — Templates para geração automática
// =========================================================

export const documentTemplate = sqliteTable("document_template", {
  id: text("id").primaryKey(),
  title: text("title").notNull(),
  category: text("category", { enum: ["FAKE_NEWS", "MILITANCIA", "JURIDICO", "GERAL"] }).notNull().default("GERAL"),
  description: text("description"),
  content: text("content").notNull().default(""),
  tags: text("tags").default("[]"),          // JSON array of strings
  isDefault: integer("is_default", { mode: "boolean" }).notNull().default(false),
  createdBy: text("created_by").references(() => user.id, { onDelete: "set null" }),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull().default(sql`(unixepoch())`),
  updatedAt: integer("updated_at", { mode: "timestamp" }).notNull().default(sql`(unixepoch())`),
}, (t) => [
  index("idx_doc_template_category").on(t.category),
  index("idx_doc_template_default").on(t.isDefault),
]);

// =========================================================
// SIMULADOR ELEITORAL — Sessões, Contextos e Resultados
// =========================================================

export const simulatorSession = sqliteTable("simulator_session", {
  id: text("id").primaryKey(),
  title: text("title").notNull(),
  description: text("description"),
  type: text("type", {
    enum: ["CENARIO_ELEITORAL", "OPINIAO_PUBLICA", "COMUNICACAO", "GESTAO_CRISE", "DEBATE", "CUSTOM"],
  }).notNull().default("CENARIO_ELEITORAL"),
  status: text("status", {
    enum: ["DRAFT", "RUNNING", "DONE", "ERROR"],
  }).notNull().default("DRAFT"),
  customPrompt: text("custom_prompt"),
  createdByUserId: text("created_by_user_id").references(() => user.id, { onDelete: "set null" }),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull().default(sql`(unixepoch())`),
  updatedAt: integer("updated_at", { mode: "timestamp" }).notNull().default(sql`(unixepoch())`),
}, (t) => [
  index("idx_sim_session_type").on(t.type),
  index("idx_sim_session_status").on(t.status),
  index("idx_sim_session_user").on(t.createdByUserId),
]);

export const simulatorContext = sqliteTable("simulator_context", {
  id: text("id").primaryKey(),
  sessionId: text("session_id").notNull().references(() => simulatorSession.id, { onDelete: "cascade" }),
  contextType: text("context_type", {
    enum: ["TEXT", "URL", "DOCUMENT", "VIDEO", "CANDIDATE", "DATA"],
  }).notNull().default("TEXT"),
  label: text("label").notNull(),
  content: text("content").notNull().default(""),
  candidateId: text("candidate_id").references(() => candidacy.id, { onDelete: "set null" }),
  orderIndex: integer("order_index").notNull().default(0),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull().default(sql`(unixepoch())`),
}, (t) => [
  index("idx_sim_context_session").on(t.sessionId),
]);

export const simulatorResult = sqliteTable("simulator_result", {
  id: text("id").primaryKey(),
  sessionId: text("session_id").notNull().references(() => simulatorSession.id, { onDelete: "cascade" }),
  agentRole: text("agent_role").notNull(),
  agentPersona: text("agent_persona"),
  content: text("content").notNull().default(""),
  roundIndex: integer("round_index").notNull().default(0),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull().default(sql`(unixepoch())`),
}, (t) => [
  index("idx_sim_result_session").on(t.sessionId),
  index("idx_sim_result_round").on(t.roundIndex),
]);

// =========================================================
// MÓDULO INFLUENCIADORES — Monitoramento de infrações eleitorais
// =========================================================

export const influencer = sqliteTable("influencer", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  username: text("username"),
  platform: text("platform", {
    enum: ["INSTAGRAM", "TIKTOK", "YOUTUBE", "X", "FACEBOOK", "KWAI", "THREADS"],
  }).notNull().default("INSTAGRAM"),
  profileUrl: text("profile_url"),
  profileImageUrl: text("profile_image_url"),
  bio: text("bio"),
  followerCount: integer("follower_count"),
  followingCount: integer("following_count"),
  engagementRate: real("engagement_rate"),
  avgViews: real("avg_views"),
  avgLikes: real("avg_likes"),
  avgComments: real("avg_comments"),
  location: text("location"),
  verified: integer("verified", { mode: "boolean" }).notNull().default(false),
  riskScore: real("risk_score").notNull().default(0),
  riskLevel: text("risk_level", { enum: ["BAIXO", "MEDIO", "ALTO", "CRITICO"] }).notNull().default("BAIXO"),
  monitoringStatus: text("monitoring_status", { enum: ["ATIVO", "SUSPENSO", "ARQUIVADO"] }).notNull().default("ATIVO"),
  linkedCandidacyId: text("linked_candidacy_id").references(() => candidacy.id, { onDelete: "set null" }),
  linkedPartyId: text("linked_party_id").references(() => party.id, { onDelete: "set null" }),
  notes: text("notes"),
  lastScrapedAt: integer("last_scraped_at", { mode: "timestamp" }),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull().default(sql`(unixepoch())`),
  updatedAt: integer("updated_at", { mode: "timestamp" }).notNull().default(sql`(unixepoch())`),
}, (t) => [
  index("idx_influencer_platform").on(t.platform),
  index("idx_influencer_risk_level").on(t.riskLevel),
  index("idx_influencer_monitoring_status").on(t.monitoringStatus),
  index("idx_influencer_candidacy").on(t.linkedCandidacyId),
]);

export const influencerPost = sqliteTable("influencer_post", {
  id: text("id").primaryKey(),
  influencerId: text("influencer_id").notNull().references(() => influencer.id, { onDelete: "cascade" }),
  platform: text("platform", {
    enum: ["INSTAGRAM", "TIKTOK", "YOUTUBE", "X", "FACEBOOK", "KWAI", "THREADS"],
  }).notNull(),
  postUrl: text("post_url"),
  externalPostId: text("external_post_id"),
  caption: text("caption"),
  publishedAt: integer("published_at", { mode: "timestamp" }),
  mediaType: text("media_type", { enum: ["VIDEO", "IMAGE", "REEL", "STORY", "TWEET", "SHORT"] }).notNull().default("IMAGE"),
  views: integer("views"),
  likes: integer("likes"),
  comments: integer("comments"),
  shares: integer("shares"),
  reach: integer("reach"),
  engagementRate: real("engagement_rate"),
  // Análise de conteúdo
  hasPoliticalContent: integer("has_political_content", { mode: "boolean" }).notNull().default(false),
  politicalContentScore: real("political_content_score").default(0),
  isDisguisedAd: integer("is_disguised_ad", { mode: "boolean" }).notNull().default(false),
  disguisedAdScore: real("disguised_ad_score").default(0),
  semanticSimilarityScore: real("semantic_similarity_score").default(0),
  hasDisclosure: integer("has_disclosure", { mode: "boolean" }).notNull().default(false),
  disclosureText: text("disclosure_text"),
  isPreCampaign: integer("is_pre_campaign", { mode: "boolean" }).notNull().default(false),
  // Classificação jurídica
  legalClassification: text("legal_classification", {
    enum: ["IRREGULAR", "SUSPEITA", "REGULAR", "AGUARDANDO"],
  }).notNull().default("AGUARDANDO"),
  legalBasis: text("legal_basis"),
  legalNotes: text("legal_notes"),
  // Preservação
  preservedAt: integer("preserved_at", { mode: "timestamp" }),
  preservedHash: text("preserved_hash"),
  preservedSnapshotUrl: text("preserved_snapshot_url"),
  // Revisão
  reviewStatus: text("review_status", {
    enum: ["PENDENTE", "APROVADO", "REJEITADO", "ESCALADO"],
  }).notNull().default("PENDENTE"),
  reviewedBy: text("reviewed_by"),
  reviewedAt: integer("reviewed_at", { mode: "timestamp" }),
  reviewNotes: text("review_notes"),
  // IA
  aiAnalysis: text("ai_analysis"),
  aiAnalyzedAt: integer("ai_analyzed_at", { mode: "timestamp" }),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull().default(sql`(unixepoch())`),
  updatedAt: integer("updated_at", { mode: "timestamp" }).notNull().default(sql`(unixepoch())`),
}, (t) => [
  index("idx_inf_post_influencer").on(t.influencerId),
  index("idx_inf_post_platform").on(t.platform),
  index("idx_inf_post_legal").on(t.legalClassification),
  index("idx_inf_post_review").on(t.reviewStatus),
  index("idx_inf_post_published").on(t.publishedAt),
]);

export const influencerAdLibrary = sqliteTable("influencer_ad_library", {
  id: text("id").primaryKey(),
  influencerId: text("influencer_id").notNull().references(() => influencer.id, { onDelete: "cascade" }),
  platform: text("platform", {
    enum: ["INSTAGRAM", "TIKTOK", "YOUTUBE", "X", "FACEBOOK", "KWAI", "THREADS"],
  }).notNull(),
  externalAdId: text("external_ad_id"),
  adTitle: text("ad_title"),
  adBody: text("ad_body"),
  adImageUrl: text("ad_image_url"),
  advertiserName: text("advertiser_name"),
  sponsorName: text("sponsor_name"),
  startDate: integer("start_date", { mode: "timestamp" }),
  endDate: integer("end_date", { mode: "timestamp" }),
  impressionsLow: integer("impressions_low"),
  impressionsHigh: integer("impressions_high"),
  spendLow: real("spend_low"),
  spendHigh: real("spend_high"),
  currency: text("currency").default("BRL"),
  targetingAgeMin: integer("targeting_age_min"),
  targetingAgeMax: integer("targeting_age_max"),
  targetingGender: text("targeting_gender"),
  targetingLocations: text("targeting_locations"),
  topics: text("topics"),
  electionRelated: integer("election_related", { mode: "boolean" }).notNull().default(false),
  collectedAt: integer("collected_at", { mode: "timestamp" }).notNull().default(sql`(unixepoch())`),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull().default(sql`(unixepoch())`),
}, (t) => [
  index("idx_inf_ad_influencer").on(t.influencerId),
  index("idx_inf_ad_platform").on(t.platform),
  index("idx_inf_ad_election").on(t.electionRelated),
]);

export const influencerReport = sqliteTable("influencer_report", {
  id: text("id").primaryKey(),
  influencerId: text("influencer_id").notNull().references(() => influencer.id, { onDelete: "cascade" }),
  postId: text("post_id").references(() => influencerPost.id, { onDelete: "set null" }),
  reportType: text("report_type", {
    enum: ["REPRESENTACAO_TSE", "NOTICIA_CRIME", "RELATORIO_INTERNO"],
  }).notNull().default("REPRESENTACAO_TSE"),
  reportTitle: text("report_title").notNull(),
  reportBody: text("report_body").notNull().default(""),
  legalBasis: text("legal_basis"),
  evidenceHash: text("evidence_hash"),
  attachments: text("attachments").default("[]"),
  status: text("status", { enum: ["RASCUNHO", "FINALIZADO", "ENVIADO"] }).notNull().default("RASCUNHO"),
  generatedBy: text("generated_by"),
  generatedAt: integer("generated_at", { mode: "timestamp" }).notNull().default(sql`(unixepoch())`),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull().default(sql`(unixepoch())`),
  updatedAt: integer("updated_at", { mode: "timestamp" }).notNull().default(sql`(unixepoch())`),
}, (t) => [
  index("idx_inf_report_influencer").on(t.influencerId),
  index("idx_inf_report_type").on(t.reportType),
  index("idx_inf_report_status").on(t.status),
]);
