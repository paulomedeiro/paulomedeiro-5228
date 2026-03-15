# POLITIKOS - Task Tracker v2

## Status: EVOLUÇÃO DO MÓDULO DE PESQUISAS

## Objetivo desta sprint
Reestruturar completamente o módulo de pesquisas para suportar:

1. **Filtros**: região, município, partido, cargo
2. **Cenários múltiplos por pesquisa**: cada poll_research pode ter N cenários
   - ESPONTANEO: sem apresentar nomes
   - ESTIMULADO_1, ESTIMULADO_2...: conjuntos diferentes de candidatos
   - REJEICAO: cenário de rejeição
3. **Indicadores por candidato por cenário**:
   - % aprovação, % rejeição, % branco/nulo, % indecisos, % intenção de voto etc.
4. **CRUD de Indicadores**: tabela configurável de indicadores por cenário

## Novo modelo de dados

### poll_scenario (cenários de uma pesquisa)
- id, poll_research_id, name, scenario_type (ESPONTANEO|ESTIMULADO|REJEICAO), order_index
- description

### poll_indicator_type (tipos de indicadores configuráveis)
- id, code, label, description, value_type (PERCENTAGE|COUNT|BOOLEAN)
- is_per_candidate (true=por candidato, false=geral da pesquisa)
- display_order

### poll_scenario_candidate (candidatos de um cenário)
- id, poll_scenario_id, candidacy_id (nullable), person_id (nullable), party_id (nullable)
- candidate_name, ballot_number, order_index

### poll_indicator_value (valores dos indicadores)
- id, poll_scenario_id
- poll_scenario_candidate_id (nullable - se null é indicador geral)
- indicator_type_id
- value (real)
- notes

## Filtros a adicionar
- Por jurisdiction_id (estado/município)
- Por office_id (cargo)
- Por party_id (partido)
- Por scenario_type
- Por status
- Por date range

## Arquivos a modificar
- src/api/database/schema.ts (adicionar tabelas)
- src/api/index.ts (novas rotas)
- bun db:generate + bun db:migrate
- src/web/pages/pesquisas.tsx (UI completa nova)

## Seed a atualizar
- Criar poll_indicator_types padrão
- Criar cenários para as pesquisas existentes
- Criar candidatos por cenário
- Criar valores de indicadores
