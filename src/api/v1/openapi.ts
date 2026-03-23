/**
 * POLITIKOS — OpenAPI 3.1 Specification
 * Gerado programaticamente — reflete todas as rotas /api/v1/
 */

export const openApiSpec = {
  openapi: "3.1.0",
  info: {
    title: "POLITIKOS — API de Integração Eleitoral",
    version: "1.0.0",
    description: `
## API REST para integração com o sistema POLITIKOS

Acesso completo ao banco de dados eleitoral via API REST versionada.

### Autenticação
Todas as rotas requerem uma **API Key** enviada via header:
\`\`\`
X-API-Key: pk_live_xxxxxxxxxxxxxxxxxxxxxxxx
\`\`\`

Ou via header Authorization:
\`\`\`
Authorization: Bearer pk_live_xxxxxxxxxxxxxxxxxxxxxxxx
\`\`\`

### Escopos
- **read** — leitura de todos os recursos
- **write** — criação e atualização de registros
- **admin** — exclusão e operações privilegiadas

### Paginação
Recursos de listagem aceitam \`?page=1&limit=50\` e retornam:
\`\`\`json
{
  "data": [...],
  "pagination": { "page": 1, "limit": 50, "total": 1234, "totalPages": 25 }
}
\`\`\`

### Base URL
\`\`\`
https://seu-dominio.com/api/v1
\`\`\`
    `,
    contact: { name: "POLITIKOS", email: "suporte@politikos.gov.br" },
    license: { name: "Proprietário" },
  },
  servers: [
    { url: "/api/v1", description: "Servidor atual" },
  ],
  security: [{ ApiKeyAuth: [] }],
  components: {
    securitySchemes: {
      ApiKeyAuth: {
        type: "apiKey",
        in: "header",
        name: "X-API-Key",
        description: "Chave de API gerada em Configurações → Chaves de API",
      },
    },
    schemas: {
      PaginatedResponse: {
        type: "object",
        properties: {
          data: { type: "array", items: {} },
          pagination: {
            type: "object",
            properties: {
              page: { type: "integer" },
              limit: { type: "integer" },
              total: { type: "integer" },
              totalPages: { type: "integer" },
            },
          },
        },
      },
      Error: {
        type: "object",
        properties: {
          error: { type: "string" },
        },
      },
      Success: {
        type: "object",
        properties: {
          success: { type: "boolean" },
        },
      },
      ElectionCycle: {
        type: "object",
        required: ["electionYear", "electionKind", "firstRoundDate"],
        properties: {
          id: { type: "string" },
          electionYear: { type: "integer", example: 2026 },
          electionKind: { type: "string", enum: ["GERAL","MUNICIPAL","SUPLEMENTAR"] },
          firstRoundDate: { type: "string", format: "date", example: "2026-10-04" },
          secondRoundDate: { type: "string", format: "date", nullable: true },
          description: { type: "string", nullable: true },
          status: { type: "string", enum: ["PLANEJADO","EM_ANDAMENTO","ENCERRADO"], default: "PLANEJADO" },
        },
      },
      Party: {
        type: "object",
        required: ["name","acronym","electoralNumber"],
        properties: {
          id: { type: "string" },
          name: { type: "string", example: "Partido dos Trabalhadores" },
          acronym: { type: "string", example: "PT" },
          electoralNumber: { type: "string", example: "13" },
          status: { type: "string", enum: ["ATIVO","SUSPENSO","CANCELADO"], default: "ATIVO" },
          colorHex: { type: "string", example: "#dc2626" },
        },
      },
      Person: {
        type: "object",
        required: ["fullName"],
        properties: {
          id: { type: "string" },
          fullName: { type: "string", example: "João da Silva" },
          socialName: { type: "string", nullable: true },
          cpf: { type: "string", nullable: true, example: "12345678901" },
          birthDate: { type: "string", nullable: true, example: "1975-03-15" },
          sex: { type: "string", enum: ["M","F","OUTRO","NAO_INFORMADO"] },
          email: { type: "string", nullable: true },
          mobilePhone: { type: "string", nullable: true },
        },
      },
      Election: {
        type: "object",
        required: ["electionCycleId","jurisdictionId","officeId"],
        properties: {
          id: { type: "string" },
          electionCycleId: { type: "string" },
          jurisdictionId: { type: "string" },
          officeId: { type: "string" },
          roundNumber: { type: "integer", default: 1 },
          seatsTotal: { type: "integer", default: 1 },
          status: { type: "string", enum: ["PLANEJADA","REGISTRO","CAMPANHA","VOTACAO","APURACAO","ENCERRADA"], default: "PLANEJADA" },
        },
      },
      Candidacy: {
        type: "object",
        required: ["personId","electionId","partyId","candidacyMode","candidacyRole","ballotName"],
        properties: {
          id: { type: "string" },
          personId: { type: "string" },
          electionId: { type: "string" },
          partyId: { type: "string" },
          candidacyMode: { type: "string", enum: ["MAJORITARIA","PROPORCIONAL"] },
          candidacyRole: { type: "string", enum: ["TITULAR","VICE","SUPLENTE1","SUPLENTE2","CANDIDATO_PROPORCIONAL"] },
          ballotName: { type: "string", example: "LULA" },
          ballotNumber: { type: "string", example: "13" },
          status: { type: "string", enum: ["RASCUNHO","REQUERIDA","DEFERIDA","INDEFERIDA","RENUNCIOU","CASSADA"] },
          totalNominalVotes: { type: "integer", default: 0 },
        },
      },
      PollResearch: {
        type: "object",
        required: ["electionCycleId","jurisdictionId","registrationCode","instituteName"],
        properties: {
          id: { type: "string" },
          registrationCode: { type: "string", example: "TSE-2026-001" },
          instituteName: { type: "string", example: "DataFolha" },
          contractorName: { type: "string", nullable: true },
          sampleSize: { type: "integer", nullable: true, example: 2073 },
          marginOfError: { type: "number", nullable: true, example: 2.0 },
          status: { type: "string", enum: ["REGISTRADA","DIVULGADA","IMPUGNADA","SUSPENSA","CANCELADA"] },
        },
      },
      FakeNews: {
        type: "object",
        required: ["title","content","platform"],
        properties: {
          id: { type: "string" },
          title: { type: "string" },
          content: { type: "string" },
          platform: { type: "string", enum: ["INSTAGRAM","FACEBOOK","TELEGRAM","WHATSAPP","X_TWITTER","KWAI","YOUTUBE","LINKEDIN","BLUESKY","BLOG","RADIO","TV","JORNAL","OUTRO"] },
          severity: { type: "string", enum: ["BAIXA","MEDIA","ALTA","CRITICA"], default: "MEDIA" },
          status: { type: "string", enum: ["MONITORANDO","VERIFICADO_FALSO","VERIFICADO_ENGANOSO","VERIFICADO_VERDADEIRO","VERIFICADO_SATIRA","REMOVIDO","ESCALADO","ARQUIVADO"] },
          reach: { type: "integer", default: 0 },
          viralityIndex: { type: "number", default: 0 },
        },
      },
      ApiKey: {
        type: "object",
        required: ["name"],
        properties: {
          name: { type: "string", example: "Integração Power BI" },
          scopes: { type: "array", items: { type: "string", enum: ["read","write","admin"] }, default: ["read"] },
          expiresAt: { type: "string", format: "date-time", nullable: true },
        },
      },
    },
  },
  paths: {
    // ── API Keys ──────────────────────────────────────────
    "/api-keys": {
      get: { tags: ["API Keys"], summary: "Listar chaves de API", description: "Lista todas as chaves da sua conta.", security: [{ ApiKeyAuth: [] }], parameters: [], responses: { "200": { description: "OK", content: { "application/json": { schema: { type: "object", properties: { data: { type: "array", items: { "$ref": "#/components/schemas/ApiKey" } } } } } } }, "401": { description: "Não autorizado" } } },
      post: { tags: ["API Keys"], summary: "Criar nova API Key", description: "Cria uma nova chave. A chave completa é retornada **apenas uma vez**.", security: [{ ApiKeyAuth: [] }], requestBody: { required: true, content: { "application/json": { schema: { "$ref": "#/components/schemas/ApiKey" } } } }, responses: { "201": { description: "Chave criada", content: { "application/json": { schema: { type: "object", properties: { id: { type: "string" }, key: { type: "string", example: "pk_live_xxxxx" }, message: { type: "string" } } } } } } } },
    },
    "/api-keys/{id}": {
      put: { tags: ["API Keys"], summary: "Atualizar API Key", parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }], requestBody: { required: true, content: { "application/json": { schema: { "$ref": "#/components/schemas/ApiKey" } } } }, responses: { "200": { description: "OK" } } },
      delete: { tags: ["API Keys"], summary: "Excluir API Key", description: "Requer escopo **admin**.", parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }], responses: { "200": { description: "OK" } } },
    },
    // ── Election Cycles ───────────────────────────────────
    "/election-cycles": {
      get: { tags: ["Ciclos Eleitorais"], summary: "Listar ciclos eleitorais", parameters: [{ name: "page", in: "query", schema: { type: "integer", default: 1 } }, { name: "limit", in: "query", schema: { type: "integer", default: 50 } }], responses: { "200": { description: "OK" } } },
      post: { tags: ["Ciclos Eleitorais"], summary: "Criar ciclo eleitoral", requestBody: { required: true, content: { "application/json": { schema: { "$ref": "#/components/schemas/ElectionCycle" } } } }, responses: { "201": { description: "Criado" } } },
    },
    "/election-cycles/{id}": {
      get: { tags: ["Ciclos Eleitorais"], summary: "Buscar ciclo eleitoral por ID", parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }], responses: { "200": { description: "OK" }, "404": { description: "Não encontrado" } } },
      put: { tags: ["Ciclos Eleitorais"], summary: "Atualizar ciclo eleitoral", parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }], requestBody: { required: true, content: { "application/json": { schema: { "$ref": "#/components/schemas/ElectionCycle" } } } }, responses: { "200": { description: "OK" } } },
      delete: { tags: ["Ciclos Eleitorais"], summary: "Excluir ciclo eleitoral (admin)", parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }], responses: { "200": { description: "OK" } } },
    },
    // ── Jurisdictions ─────────────────────────────────────
    "/jurisdictions": {
      get: { tags: ["Jurisdições"], summary: "Listar jurisdições", parameters: [{ name: "ufCode", in: "query", schema: { type: "string", example: "SP" } }, { name: "q", in: "query", schema: { type: "string" } }, { name: "page", in: "query", schema: { type: "integer", default: 1 } }, { name: "limit", in: "query", schema: { type: "integer", default: 100 } }], responses: { "200": { description: "OK" } } },
      post: { tags: ["Jurisdições"], summary: "Criar jurisdição", requestBody: { required: true, content: { "application/json": { schema: { type: "object", properties: { name: { type: "string" }, ufCode: { type: "string" }, ibgeCode: { type: "string" } } } } } }, responses: { "201": { description: "Criado" } } },
    },
    "/jurisdictions/{id}": {
      get: { tags: ["Jurisdições"], summary: "Buscar jurisdição", parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }], responses: { "200": { description: "OK" } } },
      put: { tags: ["Jurisdições"], summary: "Atualizar jurisdição", parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }], requestBody: { required: true, content: { "application/json": { schema: { type: "object" } } } }, responses: { "200": { description: "OK" } } },
      delete: { tags: ["Jurisdições"], summary: "Excluir jurisdição (admin)", parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }], responses: { "200": { description: "OK" } } },
    },
    // ── Parties ───────────────────────────────────────────
    "/parties": {
      get: { tags: ["Partidos"], summary: "Listar partidos", parameters: [{ name: "q", in: "query", schema: { type: "string" } }, { name: "status", in: "query", schema: { type: "string", enum: ["ATIVO","SUSPENSO","CANCELADO"] } }, { name: "page", in: "query", schema: { type: "integer" } }, { name: "limit", in: "query", schema: { type: "integer" } }], responses: { "200": { description: "OK" } } },
      post: { tags: ["Partidos"], summary: "Criar partido", requestBody: { required: true, content: { "application/json": { schema: { "$ref": "#/components/schemas/Party" } } } }, responses: { "201": { description: "Criado" } } },
    },
    "/parties/{id}": {
      get: { tags: ["Partidos"], summary: "Buscar partido", parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }], responses: { "200": { description: "OK" } } },
      put: { tags: ["Partidos"], summary: "Atualizar partido", parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }], requestBody: { required: true, content: { "application/json": { schema: { "$ref": "#/components/schemas/Party" } } } }, responses: { "200": { description: "OK" } } },
      delete: { tags: ["Partidos"], summary: "Excluir partido (admin)", parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }], responses: { "200": { description: "OK" } } },
    },
    // ── Persons ───────────────────────────────────────────
    "/persons": {
      get: { tags: ["Pessoas"], summary: "Listar pessoas", parameters: [{ name: "q", in: "query", schema: { type: "string" } }, { name: "page", in: "query", schema: { type: "integer" } }, { name: "limit", in: "query", schema: { type: "integer" } }], responses: { "200": { description: "OK" } } },
      post: { tags: ["Pessoas"], summary: "Criar pessoa", requestBody: { required: true, content: { "application/json": { schema: { "$ref": "#/components/schemas/Person" } } } }, responses: { "201": { description: "Criado" } } },
    },
    "/persons/{id}": {
      get: { tags: ["Pessoas"], summary: "Buscar pessoa", parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }], responses: { "200": { description: "OK" } } },
      put: { tags: ["Pessoas"], summary: "Atualizar pessoa", parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }], requestBody: { required: true, content: { "application/json": { schema: { "$ref": "#/components/schemas/Person" } } } }, responses: { "200": { description: "OK" } } },
      delete: { tags: ["Pessoas"], summary: "Excluir pessoa (admin)", parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }], responses: { "200": { description: "OK" } } },
    },
    // ── Elections ─────────────────────────────────────────
    "/elections": {
      get: { tags: ["Eleições"], summary: "Listar eleições", parameters: [{ name: "cycleId", in: "query", schema: { type: "string" } }, { name: "officeId", in: "query", schema: { type: "string" } }, { name: "status", in: "query", schema: { type: "string" } }, { name: "page", in: "query", schema: { type: "integer" } }], responses: { "200": { description: "OK" } } },
      post: { tags: ["Eleições"], summary: "Criar eleição", requestBody: { required: true, content: { "application/json": { schema: { "$ref": "#/components/schemas/Election" } } } }, responses: { "201": { description: "Criado" } } },
    },
    "/elections/{id}": {
      get: { tags: ["Eleições"], summary: "Buscar eleição", parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }], responses: { "200": { description: "OK" } } },
      put: { tags: ["Eleições"], summary: "Atualizar eleição", parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }], requestBody: { required: true, content: { "application/json": { schema: { "$ref": "#/components/schemas/Election" } } } }, responses: { "200": { description: "OK" } } },
      delete: { tags: ["Eleições"], summary: "Excluir eleição (admin)", parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }], responses: { "200": { description: "OK" } } },
    },
    // ── Candidacies ───────────────────────────────────────
    "/candidacies": {
      get: { tags: ["Candidaturas"], summary: "Listar candidaturas", parameters: [{ name: "electionId", in: "query", schema: { type: "string" } }, { name: "partyId", in: "query", schema: { type: "string" } }, { name: "status", in: "query", schema: { type: "string" } }], responses: { "200": { description: "OK" } } },
      post: { tags: ["Candidaturas"], summary: "Criar candidatura", requestBody: { required: true, content: { "application/json": { schema: { "$ref": "#/components/schemas/Candidacy" } } } }, responses: { "201": { description: "Criado" } } },
    },
    "/candidacies/{id}": {
      get: { tags: ["Candidaturas"], summary: "Buscar candidatura", parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }], responses: { "200": { description: "OK" } } },
      put: { tags: ["Candidaturas"], summary: "Atualizar candidatura", parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }], requestBody: { required: true, content: { "application/json": { schema: { "$ref": "#/components/schemas/Candidacy" } } } }, responses: { "200": { description: "OK" } } },
      delete: { tags: ["Candidaturas"], summary: "Excluir candidatura (admin)", parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }], responses: { "200": { description: "OK" } } },
    },
    // ── Polls ─────────────────────────────────────────────
    "/polls": {
      get: { tags: ["Pesquisas Eleitorais"], summary: "Listar pesquisas", parameters: [{ name: "jurisdictionId", in: "query", schema: { type: "string" } }, { name: "officeId", in: "query", schema: { type: "string" } }, { name: "status", in: "query", schema: { type: "string" } }], responses: { "200": { description: "OK" } } },
      post: { tags: ["Pesquisas Eleitorais"], summary: "Criar pesquisa", requestBody: { required: true, content: { "application/json": { schema: { "$ref": "#/components/schemas/PollResearch" } } } }, responses: { "201": { description: "Criado" } } },
    },
    "/polls/{id}": {
      get: { tags: ["Pesquisas Eleitorais"], summary: "Buscar pesquisa (inclui cenários)", parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }], responses: { "200": { description: "OK" } } },
      put: { tags: ["Pesquisas Eleitorais"], summary: "Atualizar pesquisa", parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }], requestBody: { required: true, content: { "application/json": { schema: { "$ref": "#/components/schemas/PollResearch" } } } }, responses: { "200": { description: "OK" } } },
      delete: { tags: ["Pesquisas Eleitorais"], summary: "Excluir pesquisa e cenários (admin)", parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }], responses: { "200": { description: "OK" } } },
    },
    "/polls/{id}/scenarios": {
      get: { tags: ["Pesquisas Eleitorais"], summary: "Listar cenários da pesquisa", parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }], responses: { "200": { description: "OK" } } },
      post: { tags: ["Pesquisas Eleitorais"], summary: "Criar cenário", parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }], requestBody: { required: true, content: { "application/json": { schema: { type: "object", properties: { name: { type: "string" }, scenarioType: { type: "string", enum: ["ESPONTANEO","ESTIMULADO","REJEICAO","SEGUNDO_TURNO","OUTRO"] } } } } } }, responses: { "201": { description: "Criado" } } },
    },
    "/scenarios/{id}/candidates": {
      get: { tags: ["Pesquisas Eleitorais"], summary: "Listar candidatos do cenário", parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }], responses: { "200": { description: "OK" } } },
      post: { tags: ["Pesquisas Eleitorais"], summary: "Adicionar candidato ao cenário", parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }], requestBody: { required: true, content: { "application/json": { schema: { type: "object", properties: { candidateName: { type: "string" }, partyAcronym: { type: "string" }, orderIndex: { type: "integer" } } } } } }, responses: { "201": { description: "Criado" } } },
    },
    "/scenarios/{id}/indicators": {
      get: { tags: ["Pesquisas Eleitorais"], summary: "Listar indicadores do cenário", parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }], responses: { "200": { description: "OK" } } },
    },
    "/scenarios/{id}/indicators/bulk": {
      post: { tags: ["Pesquisas Eleitorais"], summary: "Salvar indicadores em lote (replace)", parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }], requestBody: { required: true, content: { "application/json": { schema: { type: "array", items: { type: "object", properties: { candidateId: { type: "string" }, indicatorTypeId: { type: "string" }, value: { type: "number" } } } } } } }, responses: { "200": { description: "OK" } } },
    },
    // ── Fake News ─────────────────────────────────────────
    "/fake-news": {
      get: { tags: ["Fake News"], summary: "Listar registros de fake news", parameters: [{ name: "platform", in: "query", schema: { type: "string" } }, { name: "status", in: "query", schema: { type: "string" } }, { name: "severity", in: "query", schema: { type: "string" } }], responses: { "200": { description: "OK" } } },
      post: { tags: ["Fake News"], summary: "Registrar fake news", requestBody: { required: true, content: { "application/json": { schema: { "$ref": "#/components/schemas/FakeNews" } } } }, responses: { "201": { description: "Criado" } } },
    },
    "/fake-news/{id}": {
      get: { tags: ["Fake News"], summary: "Buscar fake news (com mídia, entidades, produtor)", parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }], responses: { "200": { description: "OK" } } },
      put: { tags: ["Fake News"], summary: "Atualizar fake news", parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }], requestBody: { required: true, content: { "application/json": { schema: { "$ref": "#/components/schemas/FakeNews" } } } }, responses: { "200": { description: "OK" } } },
      delete: { tags: ["Fake News"], summary: "Excluir fake news (admin)", parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }], responses: { "200": { description: "OK" } } },
    },
    "/fake-news/{id}/metrics": {
      patch: { tags: ["Fake News"], summary: "Atualizar métricas de alcance/engajamento", parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }], requestBody: { required: true, content: { "application/json": { schema: { type: "object", properties: { reach: { type: "integer" }, views: { type: "integer" }, shares: { type: "integer" }, likes: { type: "integer" }, engagement: { type: "integer" } } } } } }, responses: { "200": { description: "OK" } } },
    },
    "/fake-news/{id}/media": {
      post: { tags: ["Fake News"], summary: "Adicionar mídia à fake news", parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }], requestBody: { required: true, content: { "application/json": { schema: { type: "object", properties: { mediaType: { type: "string", enum: ["IMAGE","VIDEO","AUDIO","DOCUMENT","SCREENSHOT","OTHER"] }, url: { type: "string" }, caption: { type: "string" } } } } } }, responses: { "201": { description: "Criado" } } },
    },
    "/fake-news/{id}/entities": {
      post: { tags: ["Fake News"], summary: "Adicionar entidade citada", parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }], requestBody: { required: true, content: { "application/json": { schema: { type: "object", properties: { entityType: { type: "string" }, entityName: { type: "string" }, role: { type: "string" }, sentiment: { type: "string" } } } } } }, responses: { "201": { description: "Criado" } } },
    },
    "/fake-news/{id}/producer": {
      post: { tags: ["Fake News"], summary: "Registrar/atualizar identificação do produtor", parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }], requestBody: { required: true, content: { "application/json": { schema: { type: "object", properties: { fullName: { type: "string" }, cpf: { type: "string" }, ipAddress: { type: "string" }, identificationStatus: { type: "string" } } } } } }, responses: { "200": { description: "OK" }, "201": { description: "Criado" } } },
    },
    // ── Legal Cases ───────────────────────────────────────
    "/legal-cases": {
      get: { tags: ["Contencioso Jurídico"], summary: "Listar casos jurídicos", parameters: [{ name: "status", in: "query", schema: { type: "string" } }], responses: { "200": { description: "OK" } } },
      post: { tags: ["Contencioso Jurídico"], summary: "Criar caso jurídico", requestBody: { required: true, content: { "application/json": { schema: { type: "object", properties: { electionId: { type: "string" }, caseType: { type: "string", enum: ["RRC","AIRC","AIJE","AIME","REPRESENTACAO","PRESTACAO_CONTAS","OUTRO"] }, caseNumber: { type: "string" }, courtName: { type: "string" } } } } } }, responses: { "201": { description: "Criado" } } },
    },
    "/legal-cases/{id}": {
      get: { tags: ["Contencioso Jurídico"], summary: "Buscar caso jurídico", parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }], responses: { "200": { description: "OK" } } },
      put: { tags: ["Contencioso Jurídico"], summary: "Atualizar caso jurídico", parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }], requestBody: { required: true, content: { "application/json": { schema: { type: "object" } } } }, responses: { "200": { description: "OK" } } },
      delete: { tags: ["Contencioso Jurídico"], summary: "Excluir caso jurídico (admin)", parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }], responses: { "200": { description: "OK" } } },
    },
    // ── Calendar ──────────────────────────────────────────
    "/calendar": {
      get: { tags: ["Calendário Eleitoral"], summary: "Listar eventos do calendário", parameters: [{ name: "cycleId", in: "query", schema: { type: "string" } }], responses: { "200": { description: "OK" } } },
      post: { tags: ["Calendário Eleitoral"], summary: "Criar evento no calendário", requestBody: { required: true, content: { "application/json": { schema: { type: "object", properties: { electionCycleId: { type: "string" }, eventDate: { type: "string" }, title: { type: "string" }, category: { type: "string" }, isDeadline: { type: "boolean" } } } } } }, responses: { "201": { description: "Criado" } } },
    },
    "/calendar/{id}": {
      put: { tags: ["Calendário Eleitoral"], summary: "Atualizar evento", parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }], requestBody: { required: true, content: { "application/json": { schema: { type: "object" } } } }, responses: { "200": { description: "OK" } } },
      delete: { tags: ["Calendário Eleitoral"], summary: "Excluir evento (admin)", parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }], responses: { "200": { description: "OK" } } },
    },
    // ── Intel Brasil ──────────────────────────────────────
    "/intel-brasil/municipalities": {
      get: { tags: ["Intel Brasil"], summary: "Listar perfis municipais", parameters: [{ name: "ufCode", in: "query", schema: { type: "string", example: "SP" } }, { name: "page", in: "query", schema: { type: "integer" } }], responses: { "200": { description: "OK" } } },
    },
    "/intel-brasil/municipalities/{ibgeCode}": {
      get: { tags: ["Intel Brasil"], summary: "Buscar perfil por código IBGE", parameters: [{ name: "ibgeCode", in: "path", required: true, schema: { type: "string", example: "3550308" }, description: "Código IBGE (7 dígitos) ou código RA do DF (DF-RA-01)" }], responses: { "200": { description: "OK" } } },
      post: { tags: ["Intel Brasil"], summary: "Criar ou atualizar perfil municipal", parameters: [{ name: "ibgeCode", in: "path", required: true, schema: { type: "string" } }], requestBody: { required: true, content: { "application/json": { schema: { type: "object", properties: { politicalSpectrum: { type: "string", enum: ["EXTREMA_ESQUERDA","ESQUERDA","CENTRO_ESQUERDA","CENTRO","CENTRO_DIREITA","DIREITA","EXTREMA_DIREITA"] }, mayorPartyAcronym: { type: "string" }, electorateSize: { type: "integer" } } } } } }, responses: { "200": { description: "Atualizado" }, "201": { description: "Criado" } } },
    },
    "/intel-brasil/politicians": {
      get: { tags: ["Intel Brasil"], summary: "Listar políticos", parameters: [{ name: "ibgeCode", in: "query", schema: { type: "string" } }, { name: "ufCode", in: "query", schema: { type: "string" } }], responses: { "200": { description: "OK" } } },
      post: { tags: ["Intel Brasil"], summary: "Criar político", requestBody: { required: true, content: { "application/json": { schema: { type: "object", properties: { personId: { type: "string" }, ibgeCode: { type: "string" }, currentOffice: { type: "string" }, currentPartyAcronym: { type: "string" }, politicalSpectrum: { type: "string" } } } } } }, responses: { "201": { description: "Criado" } } },
    },
    "/intel-brasil/politicians/{id}": {
      get: { tags: ["Intel Brasil"], summary: "Buscar político (com redes sociais e histórico)", parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }], responses: { "200": { description: "OK" } } },
      put: { tags: ["Intel Brasil"], summary: "Atualizar político", parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }], requestBody: { required: true, content: { "application/json": { schema: { type: "object" } } } }, responses: { "200": { description: "OK" } } },
      delete: { tags: ["Intel Brasil"], summary: "Excluir político (admin)", parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }], responses: { "200": { description: "OK" } } },
    },
    "/intel-brasil/politicians/{id}/social-media": {
      post: { tags: ["Intel Brasil"], summary: "Adicionar rede social ao político", parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }], requestBody: { required: true, content: { "application/json": { schema: { type: "object", properties: { platform: { type: "string", enum: ["INSTAGRAM","X_TWITTER","FACEBOOK","YOUTUBE","TIKTOK","LINKEDIN","THREADS","BLUESKY","OUTRO"] }, username: { type: "string" }, followers: { type: "integer" }, engagementRate: { type: "number" } } } } } }, responses: { "201": { description: "Criado" } } },
    },
    "/intel-brasil/politicians/{id}/election-history": {
      post: { tags: ["Intel Brasil"], summary: "Adicionar histórico eleitoral ao político", parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }], requestBody: { required: true, content: { "application/json": { schema: { type: "object", properties: { electionYear: { type: "integer" }, office: { type: "string" }, partyAcronym: { type: "string" }, votes: { type: "integer" }, result: { type: "string", enum: ["ELEITO","NAO_ELEITO","2_TURNO","RENUNCIOU"] } } } } } }, responses: { "201": { description: "Criado" } } },
    },
    // ── Alerts ────────────────────────────────────────────
    "/alerts": {
      get: { tags: ["Alertas"], summary: "Listar alertas", parameters: [{ name: "read", in: "query", schema: { type: "boolean" } }], responses: { "200": { description: "OK" } } },
      post: { tags: ["Alertas"], summary: "Criar alerta", requestBody: { required: true, content: { "application/json": { schema: { type: "object", properties: { title: { type: "string" }, message: { type: "string" }, severity: { type: "string", enum: ["INFO","WARNING","CRITICAL","DANGER"] }, category: { type: "string" } } } } } }, responses: { "201": { description: "Criado" } } },
    },
    "/alerts/{id}": {
      delete: { tags: ["Alertas"], summary: "Excluir alerta (admin)", parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }], responses: { "200": { description: "OK" } } },
    },
    // ── Audit Logs ────────────────────────────────────────
    "/audit-logs": {
      get: { tags: ["Auditoria"], summary: "Listar logs de auditoria (admin)", description: "Requer escopo **admin**.", parameters: [{ name: "entity", in: "query", schema: { type: "string" } }, { name: "severity", in: "query", schema: { type: "string" } }, { name: "page", in: "query", schema: { type: "integer" } }], responses: { "200": { description: "OK" }, "403": { description: "Escopo insuficiente" } } },
    },
    // ── Dashboard ─────────────────────────────────────────
    "/dashboard/stats": {
      get: { tags: ["Dashboard"], summary: "Estatísticas gerais do sistema", responses: { "200": { description: "OK", content: { "application/json": { schema: { type: "object", properties: { electionCycles: { type: "integer" }, activeParties: { type: "integer" }, persons: { type: "integer" }, candidacies: { type: "integer" }, pollResearches: { type: "integer" }, fakeNewsTotal: { type: "integer" } } } } } } } },
    },
  },
  tags: [
    { name: "API Keys", description: "Gestão de chaves de API para integração" },
    { name: "Ciclos Eleitorais", description: "Ciclos eleitorais (Gerais 2026, Municipal 2024...)" },
    { name: "Jurisdições", description: "Estados, municípios e zonas eleitorais" },
    { name: "Partidos", description: "Partidos políticos registrados no TSE" },
    { name: "Pessoas", description: "Cadastro de pessoas físicas" },
    { name: "Eleições", description: "Eleições por cargo e jurisdição" },
    { name: "Candidaturas", description: "Candidaturas registradas" },
    { name: "Pesquisas Eleitorais", description: "Pesquisas, cenários e indicadores de intenção de voto" },
    { name: "Fake News", description: "Monitoramento de desinformação eleitoral" },
    { name: "Contencioso Jurídico", description: "Ações e recursos eleitorais" },
    { name: "Calendário Eleitoral", description: "Prazos e eventos do calendário 2026" },
    { name: "Intel Brasil", description: "Perfis municipais e políticos no mapa interativo" },
    { name: "Alertas", description: "Sistema de alertas e notificações" },
    { name: "Auditoria", description: "Logs de auditoria (somente admin)" },
    { name: "Dashboard", description: "Estatísticas e consolidações" },
  ],
};
