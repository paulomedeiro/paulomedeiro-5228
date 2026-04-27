-- =========================================================
-- SEED: Influenciadores Digitais — Demo Eleições 2026
-- Todos os perfis são fictícios para fins de apresentação
-- =========================================================

-- ─── INFLUENCIADORES ──────────────────────────────────────────────────────────

INSERT INTO influencer (id, name, username, platform, profile_url, bio, follower_count, following_count, engagement_rate, avg_views, avg_likes, avg_comments, location, verified, risk_score, risk_level, monitoring_status, notes, created_at, updated_at) VALUES
('inf01', 'Patriota BR', 'patriota.br', 'INSTAGRAM',
 'https://instagram.com/patriota.br',
 'Defensor da soberania nacional, família e liberdade. Conteúdo independente. Sem partido. 🇧🇷',
 4200000, 312, 6.8, 1850000, 284000, 18400, 'São Paulo, SP', 1,
 91.0, 'CRITICO', 'ATIVO',
 'Perfil com histórico de conteúdo político sistemático pré-campanha. Suspeita de contratação por campanha federal. 3 posts irregulares identificados. Anúncio pago detectado na Meta Ad Library.',
 strftime('%s','now'), strftime('%s','now')),

('inf02', 'Verdade Hoje', 'verdade.hoje', 'TIKTOK',
 'https://tiktok.com/@verdade.hoje',
 'Jornalismo que a mídia não mostra. Fatos sem filtro. Siga para saber a verdade 🔴⚫',
 2800000, 891, 9.2, 3200000, 412000, 29800, 'Brasília, DF', 0,
 74.0, 'ALTO', 'ATIVO',
 'Alto engajamento com pautas de oposição. Padrão de postagem coincide com datas de eventos de campanha. Similaridade semântica de 74% com @direita.forte.',
 strftime('%s','now'), strftime('%s','now')),

('inf03', 'Direita Forte', 'direitaforte', 'YOUTUBE',
 'https://youtube.com/@direitaforte',
 'Canal de análise política. Mais de 200 vídeos. Inscreva-se para não perder nada.',
 1900000, 204, 4.1, 890000, 72000, 8100, 'Curitiba, PR', 1,
 68.0, 'ALTO', 'ATIVO',
 'Vídeos sem disclosure #publi. Monetização suspeita via Super Thanks de perfis ligados a diretório partidário. Coordenação detectada com @verdade.hoje.',
 strftime('%s','now'), strftime('%s','now')),

('inf04', 'Brasil Sem Fake', 'brasilsemfake', 'X',
 'https://x.com/brasilsemfake',
 'Checagem de fatos com viés zero. Seguido por jornalistas e formadores de opinião.',
 890000, 1240, 3.7, 0, 41000, 12300, 'Rio de Janeiro, RJ', 0,
 52.0, 'MEDIO', 'ATIVO',
 'Thread com narrativa idêntica à peça de comunicação de campanha federal. Similaridade semântica 74%. Possível coordenação de mensagem.',
 strftime('%s','now'), strftime('%s','now')),

('inf05', 'Agro Notícias BR', 'agronoticias.br', 'INSTAGRAM',
 'https://instagram.com/agronoticias.br',
 'O agro é pop, é tech, é tudo! Notícias do campo para o Brasil. 🌾🚜',
 1100000, 678, 5.3, 520000, 58000, 4200, 'Goiânia, GO', 0,
 48.0, 'MEDIO', 'ATIVO',
 'Anúncio pago detectado na Meta Ad Library com temática eleitoral. Gasto estimado R$12.000–18.000. Segmentação nacional com foco em zona rural.',
 strftime('%s','now'), strftime('%s','now')),

('inf06', 'Voz Popular BR', 'voz.popular.br', 'FACEBOOK',
 'https://facebook.com/voz.popular.br',
 'A voz de quem não tem voz. Compartilhe e ajude a espalhar a verdade.',
 620000, 430, 7.9, 0, 49000, 8700, 'Recife, PE', 0,
 44.0, 'MEDIO', 'ATIVO',
 'Impulsionamento irregular identificado. Página sem CNPJ de partido como patrocinador declarado. Posts com temática eleitoral clara antes do período legal.',
 strftime('%s','now'), strftime('%s','now')),

('inf07', 'Jovem Brasil', 'jovembrasil', 'TIKTOK',
 'https://tiktok.com/@jovembrasil',
 'Política, cultura e futuro do Brasil pelos olhos da geração Z 🇧🇷✊',
 3400000, 1820, 11.4, 4800000, 548000, 62000, 'São Paulo, SP', 1,
 71.0, 'ALTO', 'ATIVO',
 'Reel viral com 4,8M de views exibindo candidato federal de forma positiva sem disclosure. Publicado em 14/06/2026 — período pré-campanha. Escalado para jurídico.',
 strftime('%s','now'), strftime('%s','now')),

('inf08', 'Info Brasil 24', 'infobrasil24', 'YOUTUBE',
 'https://youtube.com/@infobrasil24',
 'Notícias do Brasil em tempo real. Imparcialidade acima de tudo.',
 750000, 320, 2.8, 210000, 18000, 2100, 'Belo Horizonte, MG', 0,
 12.0, 'BAIXO', 'ATIVO',
 'Incluído para monitoramento preventivo. Histórico neutro. Sem irregularidades detectadas até o momento.',
 strftime('%s','now'), strftime('%s','now'));

-- ─── POSTS ────────────────────────────────────────────────────────────────────

INSERT INTO influencer_post (id, influencer_id, platform, post_url, caption, published_at, media_type,
  views, likes, comments, shares, reach, engagement_rate,
  has_political_content, political_content_score, is_disguised_ad, disguised_ad_score,
  semantic_similarity_score, has_disclosure, is_pre_campaign,
  legal_classification, legal_basis, legal_notes,
  preserved_at, preserved_hash, preserved_snapshot_url,
  review_status, ai_analysis, ai_analyzed_at, created_at, updated_at) VALUES

-- @patriota.br — Post 1 (IRREGULAR, pré-campanha, preservado)
('post01', 'inf01', 'INSTAGRAM',
 'https://instagram.com/p/demo_pat01',
 'Nosso país precisa de um líder que respeite a Constituição, as Forças Armadas e a família brasileira. Em 2026, a escolha certa vai definir o futuro dos nossos filhos. Não deixe que te enganem. Compartilha pra quem precisa ver isso 🇧🇷🙏 #Brasil2026 #LiberdadeDeExpressao #FamiliaBrasileira',
 strftime('%s', '2026-03-15 14:30:00'), 'IMAGE',
 1850000, 284000, 18400, 92000, 2100000, 8.6,
 1, 92.0, 1, 87.0, 31.0, 0, 1,
 'IRREGULAR',
 'Art. 36 §3º Lei 9.504/97; Art. 57-C Lei 9.504/97; Res. TSE 23.755/2026',
 'Post veiculado em 15/03/2026, período pré-campanha (anterior a 16/08/2026). Conteúdo exibe clara intenção de angariar votos para candidato federal, com menção implícita a plataforma eleitoral ("respeitar a Constituição, as Forças Armadas e a família"). Ausência de disclosure publicitário. Score de conteúdo político: 92/100. Score de publicidade disfarçada: 87/100. Configura propaganda eleitoral antecipada vedada pelo Art. 36 §3º da Lei 9.504/97, sujeitando o responsável à multa de 5.000 a 30.000 UFIR.',
 strftime('%s', '2026-04-20 09:15:00'),
 'a3f2c8e1d94b7065f2a1c3e8d07b4952a1f8c3e2d094b7065f2a1c3e8d07b49',
 'https://web.archive.org/save/https://instagram.com/p/demo_pat01',
 'ESCALADO',
 '{"hasPoliticalContent":true,"politicalContentScore":92,"isDisguisedAd":true,"disguisedAdScore":87,"legalClassification":"IRREGULAR","legalBasis":"Art. 36 §3º Lei 9.504/97; Art. 57-C Lei 9.504/97; Res. TSE 23.755/2026","legalNotes":"Post veiculado em período pré-campanha com clara intenção eleitoral. Ausência de disclosure. Configura propaganda eleitoral antecipada.","riskAssessment":"CRITICO","summary":"Propaganda eleitoral antecipada sem disclosure. Multa Art. 36 §3º aplicável."}',
 strftime('%s', '2026-04-19 10:00:00'),
 strftime('%s','now'), strftime('%s','now')),

-- @patriota.br — Post 2 (SUSPEITA, pré-campanha)
('post02', 'inf01', 'INSTAGRAM',
 'https://instagram.com/p/demo_pat02',
 'Enquanto a mídia tenta nos calar, nós seguimos firmes! O povo brasileiro sabe quem representa seus valores. Não abra mão do seu direito de escolha em outubro. 🔴⚫🇧🇷 Salva esse post!',
 strftime('%s', '2026-05-02 18:00:00'), 'REEL',
 2300000, 312000, 22100, 108000, 2800000, 9.1,
 1, 78.0, 1, 71.0, 28.0, 0, 1,
 'SUSPEITA',
 'Art. 36 §3º Lei 9.504/97; Res. TSE 23.755/2026',
 'Conteúdo com forte apelo político-eleitoral publicado antes do início do período de campanha. Referência a "outubro" (mês do pleito) e à "escolha" do eleitor indicam intenção de influenciar o voto. Score político: 78/100.',
 strftime('%s', '2026-04-22 11:30:00'),
 'b4e3d9f2a05c8176e3b2d4f9a16c5063b2e9d4f3a105c8176e3b2d4f9a16c50',
 'https://web.archive.org/save/https://instagram.com/p/demo_pat02',
 'APROVADO',
 '{"hasPoliticalContent":true,"politicalContentScore":78,"isDisguisedAd":true,"disguisedAdScore":71,"legalClassification":"SUSPEITA","legalBasis":"Art. 36 §3º Lei 9.504/97","legalNotes":"Referência a outubro e direito de escolha configuram indício de propaganda antecipada.","riskAssessment":"ALTO","summary":"Indício de propaganda eleitoral antecipada. Requer monitoramento."}',
 strftime('%s', '2026-04-21 14:00:00'),
 strftime('%s','now'), strftime('%s','now')),

-- @patriota.br — Post 3 (IRREGULAR, anúncio pago)
('post03', 'inf01', 'INSTAGRAM',
 'https://instagram.com/p/demo_pat03',
 'Apoie quem defende o Brasil de verdade. Link na bio para conhecer o projeto. #MudançaDeVerdade #Brasil2026',
 strftime('%s', '2026-06-10 10:00:00'), 'IMAGE',
 980000, 142000, 9800, 54000, 1200000, 7.4,
 1, 88.0, 1, 91.0, 25.0, 0, 1,
 'IRREGULAR',
 'Art. 36 §3º Lei 9.504/97; Art. 57-C Lei 9.504/97; Res. TSE 23.755/2026',
 'Post impulsionado com gasto estimado R$12.000–18.000 identificado na Meta Ad Library. Ausência de patrocinador declarado. "Link na bio" indica direcionamento para material de campanha. Configura impulsionamento ilegal por não-candidato (Art. 57-C) e propaganda antecipada (Art. 36 §3º).',
 strftime('%s', '2026-04-23 08:00:00'),
 'c5f4e0a3b16d9287f4c3e5a0b27d6174c3f0e5a4b216d9287f4c3e5a0b27d61',
 'https://web.archive.org/save/https://instagram.com/p/demo_pat03',
 'ESCALADO',
 '{"hasPoliticalContent":true,"politicalContentScore":88,"isDisguisedAd":true,"disguisedAdScore":91,"legalClassification":"IRREGULAR","legalBasis":"Art. 36 §3º Lei 9.504/97; Art. 57-C Lei 9.504/97","legalNotes":"Impulsionamento pago por não-candidato. Propaganda antecipada configurada.","riskAssessment":"CRITICO","summary":"Impulsionamento ilegal e propaganda antecipada. Representação ao TSE recomendada."}',
 strftime('%s', '2026-04-22 16:00:00'),
 strftime('%s','now'), strftime('%s','now')),

-- @verdade.hoje — Post 1 (SUSPEITA, TikTok viral)
('post04', 'inf02', 'TIKTOK',
 'https://tiktok.com/@verdade.hoje/video/demo_vd01',
 'Por que o Brasil precisa mudar de rumo em 2026? Fui investigar e o que eu descobri vai te surpreender 👇 Assiste até o fim! #Brasil2026 #MudançaDeRumo #Eleicoes2026',
 strftime('%s', '2026-04-08 20:00:00'), 'VIDEO',
 3200000, 412000, 29800, 187000, 4100000, 9.2,
 1, 78.0, 0, 42.0, 74.0, 0, 1,
 'SUSPEITA',
 'Art. 36 §3º Lei 9.504/97; Res. TSE 23.755/2026',
 'Vídeo com 3,2M de visualizações publicado em período pré-campanha. Narrativa de "mudança de rumo" com conotação eleitoral explícita. Score de similaridade semântica de 74% com post de @direitaforte publicado no mesmo período, sugerindo coordenação de narrativa.',
 NULL, NULL, NULL,
 'PENDENTE',
 '{"hasPoliticalContent":true,"politicalContentScore":78,"isDisguisedAd":false,"disguisedAdScore":42,"legalClassification":"SUSPEITA","legalBasis":"Art. 36 §3º Lei 9.504/97","legalNotes":"Conteúdo com apelo eleitoral explícito em período pré-campanha. Coordenação de narrativa suspeita.","riskAssessment":"ALTO","summary":"Possível propaganda antecipada com coordenação de narrativa detectada."}',
 strftime('%s', '2026-04-24 09:00:00'),
 strftime('%s','now'), strftime('%s','now')),

-- @verdade.hoje — Post 2 (IRREGULAR)
('post05', 'inf02', 'TIKTOK',
 'https://tiktok.com/@verdade.hoje/video/demo_vd02',
 'Quem realmente governa o Brasil? Os bastidores que a imprensa esconde. Vote consciente em outubro 🗳️ #VoteConsciente #Brasil2026 #Eleicoes',
 strftime('%s', '2026-05-20 19:30:00'), 'VIDEO',
 2100000, 298000, 19200, 134000, 2700000, 8.8,
 1, 85.0, 0, 38.0, 68.0, 0, 1,
 'IRREGULAR',
 'Art. 36 §3º Lei 9.504/97; Res. TSE 23.755/2026',
 'Chamada explícita para voto consciente em outubro com conteúdo claramente eleitoral publicado antes de 16/08/2026. Configura propaganda eleitoral antecipada vedada pelo Art. 36 §3º.',
 strftime('%s', '2026-04-25 07:00:00'),
 'd6a5f1b4c27e0398a5d6f1b4c38e1409d4a1f6b5c37e0398a5d6f1b4c38e140',
 'https://web.archive.org/save/https://tiktok.com/@verdade.hoje/video/demo_vd02',
 'PENDENTE',
 NULL, NULL,
 strftime('%s','now'), strftime('%s','now')),

-- @direitaforte — Post 1 (IRREGULAR, YouTube sem disclosure)
('post06', 'inf03', 'YOUTUBE',
 'https://youtube.com/watch?v=demo_df01',
 'Por que votar certo em 2026 — análise completa dos candidatos. Quem realmente defende o Brasil? Assista e compartilhe com sua família.',
 strftime('%s', '2026-02-28 15:00:00'), 'VIDEO',
 890000, 72000, 8100, 31000, 1100000, 4.1,
 1, 89.0, 1, 84.0, 74.0, 0, 1,
 'IRREGULAR',
 'Art. 36 §3º Lei 9.504/97; Art. 57-C Lei 9.504/97; Res. TSE 23.755/2026',
 'Vídeo de análise eleitoral sem qualquer disclosure publicitário (#publi, #parceria, #publicidade). Monetizado via Super Thanks de perfis ligados a estruturas partidárias (verificado via análise de comentários). Score político 89/100. Publicado em fevereiro/2026, bem antes do período de campanha.',
 strftime('%s', '2026-04-18 14:00:00'),
 'e7b6a2c5d38f1409b6e7a2c5d49f2510e5b2a7c6d48f1409b6e7a2c5d49f251',
 'https://web.archive.org/save/https://youtube.com/watch?v=demo_df01',
 'APROVADO',
 '{"hasPoliticalContent":true,"politicalContentScore":89,"isDisguisedAd":true,"disguisedAdScore":84,"legalClassification":"IRREGULAR","legalBasis":"Art. 36 §3º Lei 9.504/97; Art. 57-C Lei 9.504/97","legalNotes":"Propaganda eleitoral antecipada sem disclosure. Monetização suspeita via estruturas partidárias.","riskAssessment":"CRITICO","summary":"Propaganda eleitoral antecipada com monetização irregular. Representação recomendada."}',
 strftime('%s', '2026-04-17 11:00:00'),
 strftime('%s','now'), strftime('%s','now')),

-- @direitaforte — Post 2 (SUSPEITA)
('post07', 'inf03', 'YOUTUBE',
 'https://youtube.com/watch?v=demo_df02',
 'O que esperar das eleições de 2026? Análise sem viés com especialistas.',
 strftime('%s', '2026-04-01 12:00:00'), 'VIDEO',
 420000, 38000, 4200, 12000, 580000, 3.8,
 1, 62.0, 0, 31.0, 58.0, 0, 1,
 'SUSPEITA',
 'Art. 36 §3º Lei 9.504/97',
 'Conteúdo com temática eleitoral mas sem referência direta a candidato. Score político 62/100. Monitorar próximos vídeos.',
 NULL, NULL, NULL,
 'PENDENTE',
 NULL, NULL,
 strftime('%s','now'), strftime('%s','now')),

-- @brasilsemfake — Post 1 (SUSPEITA, coordenação)
('post08', 'inf04', 'X',
 'https://x.com/brasilsemfake/status/demo_bsf01',
 'THREAD: Por que o Brasil precisa mudar de rumo em 2026? Fui investigar nos arquivos e o que descobri é alarmante. Veja os fatos (1/12) 🧵👇 #Brasil2026 #MudançaDeRumo',
 strftime('%s', '2026-04-09 08:00:00'), 'TWEET',
 0, 41000, 12300, 28000, 320000, 3.7,
 1, 71.0, 0, 29.0, 74.0, 0, 1,
 'SUSPEITA',
 'Art. 36 §3º Lei 9.504/97; Res. TSE 23.755/2026',
 'Thread publicada 12 horas após vídeo de @verdade.hoje com narrativa de "mudança de rumo". Similaridade semântica de 74% com o vídeo. Uso idêntico das expressões "mudar de rumo" e "o que descobri vai te surpreender". Indício forte de coordenação de narrativa.',
 NULL, NULL, NULL,
 'PENDENTE',
 '{"hasPoliticalContent":true,"politicalContentScore":71,"isDisguisedAd":false,"disguisedAdScore":29,"legalClassification":"SUSPEITA","legalBasis":"Art. 36 §3º Lei 9.504/97","legalNotes":"Coordenação de narrativa suspeita com @verdade.hoje. Similaridade semântica 74%.","riskAssessment":"MEDIO","summary":"Possível coordenação de narrativa eleitoral. Investigar vínculo entre perfis."}',
 strftime('%s', '2026-04-24 15:00:00'),
 strftime('%s','now'), strftime('%s','now')),

-- @agronoticias.br — Post 1 (IRREGULAR, anúncio pago)
('post09', 'inf05', 'INSTAGRAM',
 'https://instagram.com/p/demo_agro01',
 'O agro brasileiro merece representação forte no Congresso. Quem defende o produtor rural defende o Brasil. Conheça quem está do nosso lado 🌾🇧🇷 #AgronegocioBrasileiro #ForteNoAgro',
 strftime('%s', '2026-05-15 07:00:00'), 'IMAGE',
 520000, 58000, 4200, 19000, 680000, 5.3,
 1, 81.0, 1, 76.0, 18.0, 0, 1,
 'IRREGULAR',
 'Art. 36 §3º Lei 9.504/97; Art. 57-C Lei 9.504/97; Res. TSE 23.755/2026',
 'Post impulsionado via Meta Ads com gasto estimado R$12.000–18.000. Temática eleitoral explícita ("representação forte no Congresso"). Segmentação: Brasil, zona rural, 25–65 anos. Impulsionamento por não-candidato configura violação ao Art. 57-C.',
 strftime('%s', '2026-04-26 10:00:00'),
 'f8c7b3d6e49a2510c7f8b3d6e50a3621f6c3b8d7e59a2510c7f8b3d6e50a362',
 'https://web.archive.org/save/https://instagram.com/p/demo_agro01',
 'APROVADO',
 '{"hasPoliticalContent":true,"politicalContentScore":81,"isDisguisedAd":true,"disguisedAdScore":76,"legalClassification":"IRREGULAR","legalBasis":"Art. 36 §3º Lei 9.504/97; Art. 57-C Lei 9.504/97","legalNotes":"Impulsionamento pago de propaganda eleitoral por não-candidato.","riskAssessment":"ALTO","summary":"Impulsionamento irregular com gasto estimado R$12k–18k. Art. 57-C violado."}',
 strftime('%s', '2026-04-25 12:00:00'),
 strftime('%s','now'), strftime('%s','now')),

-- @voz.popular.br — Post 1 (SUSPEITA, Facebook)
('post10', 'inf06', 'FACEBOOK',
 'https://facebook.com/voz.popular.br/posts/demo_vp01',
 'A mudança que o Brasil precisa começa nas urnas. Compartilhe para quem ainda não decidiu o voto. Outubro está chegando! 🗳️🇧🇷',
 strftime('%s', '2026-06-01 16:00:00'), 'IMAGE',
 0, 49000, 8700, 23000, 390000, 7.9,
 1, 74.0, 1, 62.0, 22.0, 0, 1,
 'SUSPEITA',
 'Art. 36 §3º Lei 9.504/97; Res. TSE 23.755/2026',
 'Página impulsionou post sem CNPJ de partido declarado como patrocinador. Chamada explícita para "compartilhar para quem ainda não decidiu o voto" é característica de propaganda eleitoral. Publicado em junho/2026, período pré-campanha.',
 NULL, NULL, NULL,
 'PENDENTE',
 NULL, NULL,
 strftime('%s','now'), strftime('%s','now')),

-- @jovembrasil — Post 1 (IRREGULAR, viral, escalado)
('post11', 'inf07', 'TIKTOK',
 'https://tiktok.com/@jovembrasil/video/demo_jb01',
 'Esse candidato realmente entende os jovens brasileiros 🔥 Ele fala a nossa língua! Votar em quem representa a nova geração faz toda diferença em outubro. Compartilha! 🇧🇷✊ #JovemBrasil #Eleicoes2026 #VotoJovem',
 strftime('%s', '2026-06-14 21:00:00'), 'REEL',
 4800000, 548000, 62000, 312000, 6200000, 11.4,
 1, 94.0, 1, 89.0, 19.0, 0, 1,
 'IRREGULAR',
 'Art. 36 §3º Lei 9.504/97; Art. 57-C Lei 9.504/97; Res. TSE 23.755/2026',
 'Reel com 4,8M de visualizações exibindo candidato federal de forma positiva sem qualquer disclosure. Publicado em 14/06/2026 — período pré-campanha. Chamada explícita ao voto ("Votar em quem representa"). Score político 94/100, ad disfarçado 89/100. Conteúdo de maior alcance identificado no monitoramento. Requer ação imediata.',
 NULL, NULL, NULL,
 'ESCALADO',
 '{"hasPoliticalContent":true,"politicalContentScore":94,"isDisguisedAd":true,"disguisedAdScore":89,"legalClassification":"IRREGULAR","legalBasis":"Art. 36 §3º Lei 9.504/97; Art. 57-C Lei 9.504/97; Res. TSE 23.755/2026","legalNotes":"Propaganda eleitoral antecipada de maior alcance no monitoramento. 4,8M views. Ação imediata recomendada.","riskAssessment":"CRITICO","summary":"Post de maior alcance. Propaganda eleitoral antecipada crítica. Representação urgente ao TSE."}',
 strftime('%s', '2026-04-26 08:00:00'),
 strftime('%s','now'), strftime('%s','now')),

-- @jovembrasil — Post 2 (SUSPEITA)
('post12', 'inf07', 'TIKTOK',
 'https://tiktok.com/@jovembrasil/video/demo_jb02',
 'A política brasileira precisa de caras novos. O que vocês acham? Comenta aqui embaixo quem você quer ver disputando em 2026 👇 #Politica2026 #Eleicoes',
 strftime('%s', '2026-04-20 18:30:00'), 'VIDEO',
 1900000, 218000, 38000, 87000, 2400000, 8.7,
 1, 66.0, 0, 34.0, 15.0, 0, 1,
 'SUSPEITA',
 'Art. 36 §3º Lei 9.504/97',
 'Post de engajamento sobre eleições publicado antes do período de campanha. Score político 66/100.',
 NULL, NULL, NULL,
 'PENDENTE',
 NULL, NULL,
 strftime('%s','now'), strftime('%s','now')),

-- @infobrasil24 — Post 1 (REGULAR, monitoramento preventivo)
('post13', 'inf08', 'YOUTUBE',
 'https://youtube.com/watch?v=demo_ib01',
 'Eleições 2026: o que diz a lei sobre propaganda eleitoral? Entrevistamos especialistas em Direito Eleitoral para esclarecer suas dúvidas.',
 strftime('%s', '2026-04-15 11:00:00'), 'VIDEO',
 210000, 18000, 2100, 4800, 280000, 2.8,
 1, 35.0, 0, 8.0, 9.0, 0, 1,
 'REGULAR',
 NULL,
 'Conteúdo informativo sobre legislação eleitoral. Não configura propaganda. Score político 35/100 (contexto jornalístico). Nenhuma infração detectada.',
 NULL, NULL, NULL,
 'APROVADO',
 '{"hasPoliticalContent":true,"politicalContentScore":35,"isDisguisedAd":false,"disguisedAdScore":8,"legalClassification":"REGULAR","legalBasis":null,"legalNotes":"Conteúdo jornalístico informativo sobre legislação eleitoral. Sem infração.","riskAssessment":"BAIXO","summary":"Conteúdo regular. Cobertura jornalística da legislação eleitoral sem infração."}',
 strftime('%s', '2026-04-24 10:00:00'),
 strftime('%s','now'), strftime('%s','now'));

-- ─── BIBLIOTECA DE ANÚNCIOS ───────────────────────────────────────────────────

INSERT INTO influencer_ad_library (id, influencer_id, platform, external_ad_id, ad_title, ad_body,
  advertiser_name, sponsor_name, start_date, end_date,
  impressions_low, impressions_high, spend_low, spend_high, currency,
  targeting_age_min, targeting_age_max, targeting_gender, targeting_locations,
  topics, election_related, collected_at, created_at) VALUES

('ad01', 'inf01', 'INSTAGRAM',
 'META-2026-PAT-001',
 'O Brasil que queremos para nossos filhos',
 'Conteúdo patrocinado sobre valores e futuro do Brasil. Saiba mais sobre quem defende os seus princípios em 2026.',
 'Instituto Valores BR', NULL,
 strftime('%s', '2026-03-10'), strftime('%s', '2026-04-10'),
 500000, 1200000, 12000.00, 18000.00, 'BRL',
 25, 65, 'ALL', 'Brasil',
 'Política, Eleições, Valores Familiares', 1,
 strftime('%s', '2026-04-20'), strftime('%s','now')),

('ad02', 'inf05', 'FACEBOOK',
 'META-2026-AGRO-001',
 'Agronegócio precisa de representação forte',
 'Apoie candidatos que entendem o produtor rural. Conheça o projeto que defende o agro no Congresso Nacional.',
 'Agro Forte Comunicações', NULL,
 strftime('%s', '2026-05-01'), strftime('%s', '2026-06-01'),
 180000, 420000, 8000.00, 14000.00, 'BRL',
 30, 65, 'ALL', 'Brasil — Mato Grosso, Goiás, Mato Grosso do Sul, São Paulo, Paraná',
 'Agronegócio, Política, Eleições 2026', 1,
 strftime('%s', '2026-04-25'), strftime('%s','now')),

('ad03', 'inf07', 'TIKTOK',
 'TIKTOK-2026-JB-001',
 'A geração Z vai decidir 2026',
 'Conteúdo para jovens eleitores. Saiba como seu voto pode mudar o Brasil. #VotoJovem #Eleicoes2026',
 NULL, NULL,
 strftime('%s', '2026-06-01'), strftime('%s', '2026-06-30'),
 800000, 2100000, 15000.00, 28000.00, 'BRL',
 18, 35, 'ALL', 'Brasil',
 'Política Jovem, Eleições 2026, Engajamento Cívico', 1,
 strftime('%s', '2026-04-26'), strftime('%s','now'));

-- ─── RELATÓRIOS ───────────────────────────────────────────────────────────────

INSERT INTO influencer_report (id, influencer_id, post_id, report_type, report_title, report_body,
  legal_basis, evidence_hash, status, generated_by, generated_at, created_at, updated_at) VALUES

('rep01', 'inf01', 'post01',
 'REPRESENTACAO_TSE',
 'Representação — @patriota.br — Propaganda Eleitoral Antecipada e Publicidade Disfarçada',
 'EXCELENTÍSSIMO(A) SENHOR(A) MINISTRO(A) DO TRIBUNAL SUPERIOR ELEITORAL

REPRESENTAÇÃO COM PEDIDO DE MEDIDA CAUTELAR

O MONITORAMENTO ELEITORAL DIGITAL, por meio de seu módulo de Inteligência de Influenciadores, vem, respeitosamente, à presença de Vossa Excelência, com fundamento nos arts. 96, I, "a", 97 e 105 da Lei nº 9.504/1997, combinado com os arts. 22 e 23 da Lei Complementar nº 64/1990, e na Resolução TSE nº 23.755/2026, apresentar

REPRESENTAÇÃO

em face de PATRIOTA BR, titular do perfil @patriota.br na plataforma Instagram (URL: https://instagram.com/patriota.br), com 4.200.000 (quatro milhões e duzentos mil) seguidores, pelos fatos e fundamentos a seguir expostos.

I — DOS FATOS

Foram identificados, no período de março a junho de 2026, três (3) publicações no perfil @patriota.br com clara natureza de propaganda eleitoral antecipada, veiculadas em flagrante violação ao art. 36, §3º, da Lei nº 9.504/97, que veda expressamente a propaganda eleitoral antes do prazo legal (16 de agosto de 2026 para eleições 2026).

A publicação de 15 de março de 2026 (ID: post01), intitulada "Nosso país precisa de um líder que respeite a Constituição, as Forças Armadas e a família brasileira...", obteve 1.850.000 (um milhão, oitocentos e cinquenta mil) visualizações, 284.000 curtidas e 92.000 compartilhamentos, demonstrando alcance massivo. A análise de inteligência artificial atribuiu score de conteúdo político de 92/100 e score de publicidade disfarçada de 87/100.

Adicionalmente, a publicação de 10 de junho de 2026 (ID: post03) foi identificada na Meta Ad Library com impulsionamento pago estimado entre R$ 12.000,00 e R$ 18.000,00, sem que o perfil @patriota.br figure como candidato, partido, federação ou coligação, conforme exige o art. 57-C da Lei nº 9.504/97.

II — DA FUNDAMENTAÇÃO JURÍDICA

A conduta descrita viola:

a) Art. 36, §3º, da Lei nº 9.504/97: propaganda eleitoral antes do prazo legal — multa de 5.000 a 30.000 UFIR por veiculação;

b) Art. 57-C da Lei nº 9.504/97: impulsionamento de conteúdo eleitoral por quem não é candidato, partido, federação ou coligação — multa e suspensão do perfil;

c) Resolução TSE nº 23.755/2026: vedação de contratação e remuneração de influenciadores digitais para propaganda eleitoral;

d) Art. 57-H da Lei nº 9.504/97: direito de remoção do conteúdo irregular da plataforma.

III — DAS PROVAS

As evidências foram preservadas digitalmente com hash SHA-256 (a3f2c8e1d94b7065f2a1c3e8d07b4952...) e snapshots via Wayback Machine, garantindo a integridade da cadeia de custódia.

IV — DOS PEDIDOS

Diante do exposto, requer-se:

1. A intimação do perfil @patriota.br e da plataforma Instagram/Meta para prestar esclarecimentos;
2. A remoção imediata dos posts identificados como irregulares (post01, post02, post03);
3. A imposição de multa prevista no art. 36, §3º, no valor máximo de 30.000 UFIR por publicação;
4. A apuração da origem do financiamento do impulsionamento pago identificado.

Termos em que pede deferimento.

Brasília, 26 de abril de 2026.',
 'Art. 36 §3º Lei 9.504/97; Art. 57-C Lei 9.504/97; Art. 57-H Lei 9.504/97; Res. TSE 23.755/2026; LC 64/90 Art. 22',
 'a3f2c8e1d94b7065f2a1c3e8d07b4952_b4e3d9f2a05c8176_c5f4e0a3b16d9287',
 'FINALIZADO',
 'Sistema de Monitoramento — Módulo Influenciadores',
 strftime('%s', '2026-04-26'),
 strftime('%s','now'), strftime('%s','now')),

('rep02', 'inf07', 'post11',
 'RELATORIO_INTERNO',
 'Relatório de Risco — @jovembrasil — Prioridade CRÍTICA',
 '# RELATÓRIO INTERNO DE RISCO — CONFIDENCIAL

## Influenciador: @jovembrasil (TikTok)
**Score de Risco: 71/100 — NÍVEL ALTO**
**Prioridade: CRÍTICA — Ação Imediata Recomendada**

---

## 1. IDENTIFICAÇÃO

- **Perfil:** @jovembrasil
- **Plataforma:** TikTok
- **Seguidores:** 3.400.000
- **Engajamento médio:** 11,4% (acima da média da plataforma: 5,9%)
- **Localização:** São Paulo, SP
- **Conta verificada:** Sim

## 2. RESUMO DA AMEAÇA

O perfil @jovembrasil representa o maior risco identificado no monitoramento, em razão do alcance excepcional de seu conteúdo e do padrão de publicações com temática eleitoral em período pré-campanha.

O post de 14/06/2026 (ID: post11) atingiu **4,8 milhões de visualizações** em 48 horas, tornando-se o conteúdo de maior alcance identificado pelo módulo. A análise de IA atribuiu score político de 94/100 e score de publicidade disfarçada de 89/100.

## 3. POSTS MONITORADOS

| Data | Visualizações | Classificação | Status |
|------|--------------|---------------|--------|
| 14/06/2026 | 4.800.000 | IRREGULAR | ESCALADO |
| 20/04/2026 | 1.900.000 | SUSPEITA | PENDENTE |

## 4. ANÚNCIOS NA BIBLIOTECA TIKTOK

Identificado impulsionamento pago (ID: TIKTOK-2026-JB-001) com gasto estimado R$ 15.000–28.000, entre 01/06/2026 e 30/06/2026, sem patrocinador eleitoral declarado.

## 5. RECOMENDAÇÕES

1. **Imediato:** Preservar todas as evidências e encaminhar ao jurídico para avaliação de representação ao TSE
2. **Curto prazo:** Solicitar à plataforma TikTok informações sobre o anunciante do impulsionamento
3. **Monitoramento contínuo:** Acompanhar novos posts com refresh a cada 6 horas
4. **Investigação:** Verificar vínculos financeiros com estruturas de campanha

## 6. HASH DE EVIDÊNCIAS

Post post11 preservado com hash: *(pendente — post ainda não preservado, ação urgente necessária)*

---
*Relatório gerado automaticamente pelo Módulo de Monitoramento de Influenciadores — Politikos v2026*
*Data: 26/04/2026*',
 'Art. 36 §3º Lei 9.504/97; Art. 57-C Lei 9.504/97; Res. TSE 23.755/2026',
 NULL,
 'RASCUNHO',
 'Sistema de Monitoramento — Módulo Influenciadores',
 strftime('%s', '2026-04-26'),
 strftime('%s','now'), strftime('%s','now'));
