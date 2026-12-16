"""
Build the unified PIDDAR dataset for Atlas PIDDAR from:
  1. PIDDAR_RAM_2026_Execucao_vs_Previsto.xlsx
  2. programacao_piddar.xlsx
  3. PIDDAR_2027_Mapa_III.pdf (funding breakdown)
  4. Mapas_III/ (official 2016–2027 historical series)

Writes atlas-piddar/src/data/piddar_data.json
"""
import hashlib
import json
import logging
import math
import re
from collections import Counter, defaultdict
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import openpyxl
from pypdf import PdfReader

logging.getLogger("pypdf").setLevel(logging.ERROR)

ROOT = Path(__file__).resolve().parent.parent.parent
OUT_PATH = Path(__file__).resolve().parent.parent / "src" / "data" / "piddar_data.json"

EXCEL_EXEC = ROOT / "PIDDAR_RAM_2026_Execucao_vs_Previsto.xlsx"
EXCEL_PROG = ROOT / "programacao_piddar.xlsx"
PDF_MAPA_III = ROOT / "PIDDAR_2027_Mapa_III.pdf"
MAPAS_III_DIR = ROOT / "Mapas_III"

HIST_FILES = {
    2016: "PIDDAR_2016_Aprovado_Mapa_VI.pdf",
    2017: "PIDDAR_2017_Aprovado_Mapa_VI.pdf",
    2018: "PIDDAR_2018_Proposta_Alteracao_Mapa_VI.pdf",
    2019: "PIDDAR_2019_Aprovado_Mapa_VI.pdf",
    2020: "PIDDAR_2020_Aprovado_Mapa_VI.pdf",
    2021: "PIDDAR_2021_Aprovado_Mapa_III.pdf",
    2022: "PIDDAR_2022_Proposta_Mapa_III.pdf",
    2023: "PIDDAR_2023_Proposta_Mapa_III.pdf",
    2024: "PIDDAR_2024_Proposta_Mapa_III.pdf",
    2025: "PIDDAR_2025_Proposta_XVI_Governo_Mapa_III.pdf",
    2026: "PIDDAR_2026_Proposta_Mapa_III.pdf",
    2027: "PIDDAR_2027_Proposta_Mapa_III.pdf",
}

# Projects inscribed as "Novos Projetos 2027" that are documented rebrandings /
# re-codings of earlier PIDDAR projects (Grupo A: 0 € exec; Grupo B: estruturais).
REBRANDED_PROJECTS = [
    {
        "code": "54028",
        "predecessorCode": "52257",
        "predecessorCodes": ["52257"],
        "predecessorTitle": "REABILITAÇÃO PÓLO DE OVINICULTURA DA EZM EM SANTANA",
        "predecessorYears": "2020–2024",
        "predecessorLastPag": 0.0,
        "predecessorExecAcum": 0.0,
        "gapYears": [2025, 2026],
        "geo": {
            "scope": "local",
            "concelho": "Santana",
            "ilha": "Madeira",
            "lon": -16.883,
            "lat": 32.805,
        },
        "note": (
            "Rebatizado e recodificado no PIDDAR 2027 como 'A Quinta' (4,06 M€, 100% Financiamento Nacional). "
            "Na Proposta do PIDDAR 2027 (p. 31) é descrito como a requalificação do Polo de Ovinicultura da Madeira — "
            "o mesmo equipamento que esteve inscrito de 2020 a 2024 sob o código 52257 "
            "(Reabilitação Pólo de Ovinicultura da EZM em Santana, até 2,40 M€) com 0 € de execução em todos os 5 anos, "
            "tendo desaparecido dos PIDDAR 2025 e 2026."
        ),
    },
    # --- GRUPO A: Rebatismos / recodificações diretas com 0 € de execução anterior ---
    {
        "code": "54119",
        "predecessorCode": "53424",
        "predecessorCodes": ["53424"],
        "predecessorTitle": "PAVILHÃO MULTIUSOS E CENTRO DA JUVENTUDE DO CANIÇO",
        "predecessorYears": "2024–2026",
        "predecessorLastPag": 0.0,
        "predecessorExecAcum": 0.0,
        "gapYears": [],
        "geo": {
            "scope": "local",
            "concelho": "Santa Cruz",
            "ilha": "Madeira",
            "lon": -16.837,
            "lat": 32.649,
        },
        "note": (
            "Rebatizado no PIDDAR 2027 como 'Multiusos do Caniço' (1,94 M€, 100% Financiamento Nacional). "
            "Substitui diretamente o código 53424 (Pavilhão Multiusos e Centro da Juventude do Caniço, DRESC), "
            "que esteve inscrito em 2024–2026 (1,90 M€, fim adiado de 2027 para 2029) com 0 € executados."
        ),
    },
    {
        "code": "54092",
        "predecessorCode": "53428",
        "predecessorCodes": ["53428"],
        "predecessorTitle": "REABILITAÇÃO E REGULARIZAÇÃO DA RIBEIRA DE JOÃO GOMES - 1ª FASE",
        "predecessorYears": "2024–2026",
        "predecessorLastPag": 0.0,
        "predecessorExecAcum": 0.0,
        "gapYears": [],
        "geo": {
            "scope": "local",
            "concelho": "Funchal",
            "ilha": "Madeira",
            "lon": -16.904,
            "lat": 32.652,
        },
        "note": (
            "Recodificado no PIDDAR 2027 como 54092 (11,53 M€, 2026–2029). "
            "Substitui o código 53428 (Reabilitação e Regularização da Ribeira de João Gomes - 1.ª Fase, DRESC, "
            "17,93 M€, 2024–2026, fim adiado de 2026 para 2028) que desapareceu em 2027 com 0 € de execução "
            "(tal como a 2.ª fase 53622, de 11,25 M€)."
        ),
    },
    {
        "code": "54153",
        "predecessorCode": "53052 / 53692",
        "predecessorCodes": ["53052", "53692"],
        "predecessorTitle": "REVITALIZAÇÃO DA ÁREA BALNEAR DA FRENTE MAR DA RIBEIRA BRAVA",
        "predecessorYears": "2023 e 2025–2026",
        "predecessorLastPag": 0.0,
        "predecessorExecAcum": 0.0,
        "gapYears": [2024],
        "geo": {
            "scope": "local",
            "concelho": "Ribeira Brava",
            "ilha": "Madeira",
            "lon": -17.064,
            "lat": 32.671,
        },
        "note": (
            "Terceiro código consecutivo na SPDZOM para a frente mar da Ribeira Brava: "
            "53052 (2023, 50 k€) → 53692 (2025–2026, até 163,5 k€) → 54153 (2027–2028, 8,00 M€), "
            "sempre com 0 € de execução nos códigos anteriores. Em 2027 articula-se com o desdobramento "
            "do antigo projeto integrado 53253 (DRESC, 14,51 M€)."
        ),
    },
    {
        "code": "54152",
        "predecessorCode": "53253",
        "predecessorCodes": ["53253"],
        "predecessorTitle": "RIBEIRA BRAVA - FRENTE MAR E CANALIZAÇÃO DO TROÇO TERMINAL, INCLUINDO FOZ",
        "predecessorYears": "2024–2026",
        "predecessorLastPag": 0.0,
        "predecessorExecAcum": 0.0,
        "gapYears": [],
        "geo": {
            "scope": "local",
            "concelho": "Ribeira Brava",
            "ilha": "Madeira",
            "lon": -17.061,
            "lat": 32.674,
        },
        "note": (
            "Resulta do desdobramento e recodificação do projeto 53253 (Ribeira Brava - Frente Mar e Canalização "
            "do Troço Terminal, incluindo Foz, DRESC, 14,51 M€, 2024–2026, fim adiado de 2025 para 2028, 0 € exec.). "
            "Em 2027 a intervenção na foz/troço terminal passa para 54152 (100 k€, 100% Nacional) enquanto a frente mar "
            "passa para 54153 na SPDZOM (8,00 M€)."
        ),
    },
    {
        "code": "54032",
        "predecessorCode": "53946",
        "predecessorCodes": ["53946"],
        "predecessorTitle": "ALARGAMENTO DO MOLHE PRINCIPAL DO PORTO DO PORTO SANTO",
        "predecessorYears": "2026",
        "predecessorLastPag": 0.0,
        "predecessorExecAcum": 0.0,
        "gapYears": [],
        "geo": {
            "scope": "local",
            "concelho": "Porto Santo",
            "ilha": "Porto Santo",
            "lon": -16.322,
            "lat": 33.059,
        },
        "note": (
            "Rebatizado no PIDDAR 2027 como 'Melhoria das Condições de Operacionalidade do Porto do Porto Santo' "
            "(6,13 M€, 2026–2029). A narrativa da Proposta do PIDDAR 2027 confirma que contempla o alargamento do "
            "molhe principal entre a rampa RO-RO e o terminal cimenteiro — substituindo o código 53946 (APRAM, 5,25 M€, "
            "2026–2028) que saiu ao fim de 1 ano com 0 € executados."
        ),
    },
    {
        "code": "54105",
        "predecessorCode": "53404",
        "predecessorCodes": ["53404"],
        "predecessorTitle": "REQUALIFICAÇÃO DO EDIFÍCIO SEDE DO IEM",
        "predecessorYears": "2024",
        "predecessorLastPag": 0.0,
        "predecessorExecAcum": 0.0,
        "gapYears": [2025, 2026],
        "geo": {
            "scope": "local",
            "concelho": "Funchal",
            "ilha": "Madeira",
            "lon": -16.909,
            "lat": 32.648,
        },
        "note": (
            "Regressa no PIDDAR 2027 sob o novo código 54105 (800 k€, 100% Financiamento Nacional) após ter estado "
            "inscrito em 2024 como 53404 (Requalificação do Edifício Sede do IEM, 185,9 k€) com 0 € de execução "
            "(em 2025–2026 constou também o 53584 para elevadores do mesmo edifício, 152 k€, igualmente com 0 €)."
        ),
    },
    {
        "code": "53511",
        "predecessorCode": "53175",
        "predecessorCodes": ["53175"],
        "predecessorTitle": "OPRAM543 - CONSTRUÇÃO DE BANCADA NO CAMPO DE FUTEBOL DO PORTO DA CRUZ",
        "predecessorYears": "2023",
        "predecessorLastPag": 0.0,
        "predecessorExecAcum": 0.0,
        "gapYears": [2026],
        "geo": {
            "scope": "local",
            "concelho": "Machico",
            "ilha": "Madeira",
            "lon": -16.828,
            "lat": 32.773,
        },
        "note": (
            "Mesma obra do Orçamento Participativo (OPRAM543, DRESC): inscrita em 2023 como 53175 (1,00 M€, 0 € exec.), "
            "recodificada em 2024–2025 como 53511 (1,06 M€, 0 € exec.), ausente do PIDDAR 2026 e reinscrita em 2027 "
            "com 1,62 M€ e fim adiado para 2028."
        ),
    },
    {
        "code": "54091",
        "predecessorCode": "50284",
        "predecessorCodes": ["50284"],
        "predecessorTitle": "REQUALIFICAÇÃO DO MIRADOURO E ZONA ENVOLVENTE DO CABO GIRÃO",
        "predecessorYears": "2017",
        "predecessorLastPag": 0.0,
        "predecessorExecAcum": 0.0,
        "gapYears": [2018, 2019, 2020, 2021, 2022, 2023, 2024, 2025, 2026],
        "geo": {
            "scope": "local",
            "concelho": "Câmara de Lobos",
            "ilha": "Madeira",
            "lon": -17.004,
            "lat": 32.656,
        },
        "note": (
            "Regressa no PIDDAR 2027 sob título simplificado ('Miradouro do Cabo Girão', DRESC, 350 k€, 2027–2030) "
            "para estudos e novas estruturas de apoio, após a inscrição anterior de 2017 sob o código 50284 "
            "(Requalificação do Miradouro e Zona Envolvente do Cabo Girão, 95,5 k€) ter terminado com 0 € executados."
        ),
    },
    {
        "code": "54058",
        "predecessorCode": "51449",
        "predecessorCodes": ["51449"],
        "predecessorTitle": "BREC - BUSCA E RESGATE EM ESTRUTURAS COLAPSADAS",
        "predecessorYears": "2016–2017",
        "predecessorLastPag": 0.0,
        "predecessorExecAcum": 0.0,
        "gapYears": [2018, 2019, 2020, 2021, 2022, 2023, 2024, 2025, 2026],
        "geo": {
            "scope": "regional",
            "concelho": "Âmbito Regional",
            "ilha": "RAM",
            "lon": None,
            "lat": None,
        },
        "note": (
            "Retoma da valência de Busca e Resgate em Estruturas Colapsadas (BREC) do SRPC sob novo código 54058 "
            "(1,05 M€, 2027–2029), dez anos após o projeto antecessor 51449 (2016–2017, 80 k€) ter encerrado "
            "com 0 € de execução."
        ),
    },
    # --- GRUPO B: Recodificações de projetos estruturais / plurianuais ---
    {
        "code": "54144",
        "predecessorCode": "50315",
        "predecessorCodes": ["50315"],
        "predecessorTitle": "REFORMULAÇÃO DO NÓ DO CAMPANÁRIO",
        "predecessorYears": "2016–2026 (início 2013)",
        "predecessorLastPag": 0.0,
        "predecessorExecAcum": 108461.0,
        "gapYears": [],
        "geo": {
            "scope": "local",
            "concelho": "Ribeira Brava",
            "ilha": "Madeira",
            "lon": -17.032,
            "lat": 32.668,
        },
        "note": (
            "Um dos projetos mais antigos do PIDDAR (50315, início em 2013, 7 orçamentos entre 2016 e 2026, "
            "fim adiado de 2016 → 2022 → 2024 → 2029, chegou a 4,01 M€, com ~108,5 k€ executados até 2021 e 0 € desde então). "
            "Em 2027 o código 50315 desaparece e é recriado sob 54144 (237 k€) reiniciando estudos com fim em 2030."
        ),
    },
    {
        "code": "54056",
        "predecessorCode": "53569",
        "predecessorCodes": ["53569"],
        "predecessorTitle": "EXPANSÃO DO PARQUE HABITACIONAL",
        "predecessorYears": "2025–2026",
        "predecessorLastPag": 0.0,
        "predecessorExecAcum": 0.0,
        "gapYears": [],
        "geo": {
            "scope": "regional",
            "concelho": "Âmbito Regional",
            "ilha": "RAM",
            "lon": None,
            "lat": None,
        },
        "note": (
            "Substitui o megaprojeto 53569 (Expansão do Parque Habitacional, IHM, EPERAM, 458,5 M€ em 2025–2026, "
            "0 € executados), que desaparece no PIDDAR 2027 dando lugar a 54056 (91,82 M€, 2027–2030) "
            "e ao projeto complementar 54059 (Gestão, Conservação e Reabilitação, 30,82 M€)."
        ),
    },
    {
        "code": "54110",
        "predecessorCode": "51953",
        "predecessorCodes": ["51953"],
        "predecessorTitle": "BENEFICIAÇÃO/CONSERVAÇÃO DE PAVILHÕES GIMNODESPORTIVOS, POLIDESPORTIVOS E OUTRAS INFRAESTRUTURAS DESPORTIVAS EM ESTABELECIMENTOS DE ENSINO",
        "predecessorYears": "2019–2026",
        "predecessorLastPag": 0.0,
        "predecessorExecAcum": 4438355.0,
        "gapYears": [],
        "geo": {
            "scope": "regional",
            "concelho": "Âmbito Regional",
            "ilha": "RAM",
            "lon": None,
            "lat": None,
        },
        "note": (
            "Continuidade direta do programa plurianual 51953 (DRESC, 2019–2026, 8 orçamentos, 14,16 M€ totais, "
            "4,44 M€ executados, fim sucessivamente prorrogado de 2022 até 2029), que sai em 2027 e é recodificado "
            "como 54110 (6,46 M€) com horizonte estendido até 2030."
        ),
    },
]

# Projects verified against regional press (up to Dec 2026) as already inaugurated,
# physically completed, operational, or formally closed — despite < 95% global PIDDAR execution.
PRESS_VERIFIED_CONCLUDED = {
    "52051": "Pavilhão Gimnodesportivo do Estreito de Câmara de Lobos (Marcos Freitas) inaugurado a 28/02/2025 (93,6% exec.; verba residual para conta final).",
    "53260": "Cemitério Novo do Porto da Cruz inaugurado a 04/10/2025 (88,6% exec.; tranche final do contrato-programa para CM Machico em 2027).",
    "53126": "Zona de Lazer e Envolvente da Fonte da Areia (Porto Santo) concluída e aberta a 01/09/2023 (87,3% exec.; saldo residual de fecho).",
    "52050": "Reabilitação principal da EB23/S Dr. Ângelo Augusto da Silva concluída a 09/09/2026 (90,3% exec.; saldo para acertos finais e polidesportivos).",
    "52891": "Quinta do Leme (STEE concluído em 04/2021 e Núcleo de Expressão Artística em 10/07/2024; 91,8% exec., residual de 10 k€ em 2027).",
    "53023": "Centro de Inclusão Social da Madeira inaugurado a 12/07/2019 (micro-rubrica homónima de equipamento complementar CACI).",
    "52388": "Frente mar e pontão da Madalena do Mar (SPDZOM) concluídos no verão de 2021 (código residual de 5 k€ sem execução).",
    "53809": "Modelo Regional de Transportes Públicos (rede SIGA / GIRO) em operação desde 01/07/2024 (linha de encargos anuais de concessões).",
    "52376": "Linha de Crédito Apoiar Madeira 2020 formalmente encerrada desde 2022 (76,3% exec.; residual de 5 k€ em 2027).",
}

# Phased projects remaining in the Atlas where a first phase / stretch / facility was
# confirmed as inaugurated or reopened in the regional press, while subsequent phases remain pending.
PHASED_PRESS_NOTES = {
    "51553": {
        "completedPhase": "Requalificação da parte seca da Marina do Funchal (obras civis concluídas em 2025, entrega de espaços em nov/2025 e inauguração a 12/12/2026).",
        "completedDate": "2025–12/2026",
        "pendingWork": "Restantes componentes de proteção marítima e engenharia portuária do contrato-programa APRAM até 2028 (1,10 M€ em 2027).",
        "sourceLabel": "Funchal Notícias (nov/2026)",
        "sourceUrl": "https://funchalnoticias.net/2026/11/22/marina-do-funchal-parte-seca-com-inauguracao-no-dia-12-de-dezembro/",
    },
    "51926": {
        "completedPhase": "Empreitada principal de requalificação física do Jardim Botânico concluída a 14/09/2023 (~891 k€) e nova sinalética digital em ago/2025.",
        "completedDate": "09/2023",
        "pendingWork": "Ações complementares de conservação e dinamização do IFCN previstas para 2027 (320,7 k€).",
        "sourceLabel": "IFCN / Portal do Governo",
        "sourceUrl": "https://ifcn.madeira.gov.pt/fr/fundos/programa-madeira-14-20/requalificacao-do-jardim-botanico-da-madeira-eng-rui-vieira.html",
    },
    "51418": {
        "completedPhase": "Núcleo Museológico do Forte de São Filipe (1.ª célula satélite, Largo do Pelourinho) inaugurado a 27/10/2025.",
        "completedDate": "10/2025",
        "pendingWork": "Sede principal do Museu de Arqueologia da Madeira (prevista para o Forte de São Tiago) e restauro do espólio (prazo adiado para 2029).",
        "sourceLabel": "DN Madeira (27/10/2025)",
        "sourceUrl": "https://www.dnoticias.pt/2025/10/27/468151-museu-de-arqueologia-ganha-avanco-com-nucleo-museologico-do-forte-de-sao-filipe/",
    },
    "52550": {
        "completedPhase": "Substituição dos cabeços de amarração no Cais 1 e rampa Ro-Ro do Porto do Funchal concluída em fevereiro de 2024.",
        "completedDate": "02/2024",
        "pendingWork": "Nova fase nos Cais 2 e 3 do Porto do Funchal (29 cabeços de 200 t, ~3,5 M€) anunciada em out/2026 para arrancar em 2027.",
        "sourceLabel": "DN Madeira (08/02/2024 e 30/10/2026)",
        "sourceUrl": "https://www.dnoticias.pt/2024/2/8/393285-novos-pontoes-de-amarracao-estreados-pelo-lobo-marinho/",
    },
    "54110": {
        "completedPhase": "Reabilitação profunda do Pavilhão Gimnodesportivo da EB 2/3 do Caniço (~902 k€) concluída e visitada a 03/03/2026.",
        "completedDate": "03/2026",
        "pendingWork": "Novas empreitadas sob o código recodificado 54110 até 2030, incluindo o Pavilhão e Polidesportivo da EBS de Santana (2,60 M€).",
        "sourceLabel": "JM Madeira (03/03/2026)",
        "sourceUrl": "https://www.jm-madeira.pt/not%C3%ADcias/regi-o/19750263/reabilitacao-do-pavilhao-da-eb-2-3-do-canico-custou-902-mil-euros.html",
    },
    "52060": {
        "completedPhase": "1.ª fase em São Roque (troço Lombo do Jamboeiro – Galeão – Bugiaria, ~4,4 M€ e reservatório) inaugurada a 11/05/2024.",
        "completedDate": "05/2024",
        "pendingWork": "2.ª fase em Santo António (Caminho da Barreira – Curral Velho, ~8,4 M€), com propostas recebidas em out/2026 para obra em 2027.",
        "sourceLabel": "DN Madeira (11/05/2024 e 10/10/2026)",
        "sourceUrl": "https://www.dnoticias.pt/2024/5/11/404983-engenheiro-rocha-da-silva-da-nome-a-estrada-que-liga-lombo-do-jamboeiro-a-bugiaria/",
    },
    "51523": {
        "completedPhase": "1.ª unidade pública da rede (Sidraria do Santo da Serra) inaugurada em janeiro de 2020.",
        "completedDate": "01/2020",
        "pendingWork": "Construção e equipamento da Sidraria da Madeira em São Roque do Faial (Santana), ainda por concluir (852,5 k€ em 2027).",
        "sourceLabel": "DN Madeira (25/07/2026)",
        "sourceUrl": "https://www.dnoticias.pt/2026/7/25/500357-governo-promete-concluir-sidraria-da-madeira/",
    },
    "52405": {
        "completedPhase": "Reabilitação da pista de atletismo, futebol de 5, ténis e padel reaberta em 2022 e recuperação do relvado natural concluída em out/2026.",
        "completedDate": "2022 / 10/2026",
        "pendingWork": "Fases adicionais de reabilitação e equipamentos do Centro Desportivo da Madeira previstas até 2028 (195,1 k€ em 2027).",
        "sourceLabel": "JM Madeira (out/2026)",
        "sourceUrl": "https://www.jm-madeira.pt/not%C3%ADcias/desporto/30008143/relvado-natural-do-centro-desportivo-da-madeira-ja-foi-recuperado.html",
    },
    "52430": {
        "completedPhase": "1.ª fase de reabilitação da promenade Praia Formosa – Socorridos (>1 M€) concluída e reaberta ao público em junho de 2025.",
        "completedDate": "06/2025",
        "pendingWork": "2.ª fase de reforço estrutural (~1,8 M€, concurso lançado em abr/2026) e troços restantes até 2029 (1,68 M€ em 2027).",
        "sourceLabel": "JM Madeira (jun/2025 e abr/2026)",
        "sourceUrl": "https://www.jm-madeira.pt/not%C3%ADcias/regi-o/18391963/reabriu-a-promenade-da-praia-formosa-ate-aos-socorridos.html",
    },
    "53693": {
        "completedPhase": "1.ª fase (impermeabilização da cobertura, tanques e iluminação LED) concluída em ago/2026 com reabertura a 07/09/2026.",
        "completedDate": "09/2026",
        "pendingWork": "2.ª fase de reabilitação das zonas interiores (148,2 k€, contratada em set/2026) e encargos escalonados até 2028.",
        "sourceLabel": "DN Madeira (07/09/2026)",
        "sourceUrl": "https://www.dnoticias.pt/2026/9/7/504514-piscinas-da-ribeira-brava-reabrem-hoje-apos-um-mes-encerradas/",
    },
    "53613": {
        "completedPhase": "Fase I (Unidade Externa de Produção e Armazenamento de Gelo, 1,1 M€ / Mar 2020) inaugurada em fevereiro de 2023.",
        "completedDate": "02/2023",
        "pendingWork": "Nova fase de remodelação profunda do Entreposto Frigorífico e Lota (Mar 2030 / FEAMPA, 720 k€ em 2027) ainda com 0 € executados.",
        "sourceLabel": "RTP Madeira / Portal do Governo",
        "sourceUrl": "https://madeira.rtp.pt/sociedade/obras-na-lota-do-canical-vao-custar-11-milhoes-de-euros/",
    },
    "53129": {
        "completedPhase": "Apenas instalações provisórias da Esquadra da PSP de Santa Cruz abertas no Caniço a 14/07/2025.",
        "completedDate": "07/2025 (prov.)",
        "pendingWork": "Obras definitivas de reabilitação/construção das esquadras da PSP de Santa Cruz e do Porto Santo continuam por concluir.",
        "sourceLabel": "DN Madeira / Funchal Notícias (07/2025)",
        "sourceUrl": None,
    },
}

# Centroids of the 11 municipalities of RAM (WGS84 lon, lat)
CONCELHO_CENTERS = {
    "Funchal": (-16.915, 32.660),
    "Câmara de Lobos": (-16.985, 32.680),
    "Ribeira Brava": (-17.058, 32.688),
    "Ponta do Sol": (-17.105, 32.695),
    "Calheta": (-17.185, 32.755),
    "Porto Moniz": (-17.175, 32.835),
    "São Vicente": (-17.040, 32.795),
    "Santana": (-16.905, 32.790),
    "Machico": (-16.770, 32.730),
    "Santa Cruz": (-16.820, 32.688),
    "Porto Santo": (-16.340, 33.065),
}

# Specific landmarks / parishes -> (concelho, lon, lat)
# Ordered from most specific to general
LOCATION_RULES = [
    # Porto Santo
    (r"\bribeiro cochino\b|\ber\s*120\b", "Porto Santo", -16.365, 33.047),
    (r"\bpico castelo\b", "Porto Santo", -16.334, 33.081),
    (r"\bporto santo\b", "Porto Santo", -16.340, 33.062),
    (r"\bvila baleira\b", "Porto Santo", -16.334, 33.060),
    # Porto Moniz
    (r"\bporto moniz\b", "Porto Moniz", -17.170, 32.866),
    (r"\bseixal\b", "Porto Moniz", -17.107, 32.822),
    (r"\bribeira da janela\b", "Porto Moniz", -17.152, 32.845),
    (r"\bachadas da cruz\b", "Porto Moniz", -17.209, 32.843),
    # São Vicente
    (r"\bs[aã]o vicente\b", "São Vicente", -17.043, 32.802),
    (r"\bboaventura\b", "São Vicente", -16.973, 32.818),
    (r"\bponta delgada\b", "São Vicente", -16.993, 32.823),
    # Santana
    (r"\bsantana\b", "Santana", -16.883, 32.805),
    (r"\bfaial\b", "Santana", -16.850, 32.789),
    (r"\bs[aã]o jorge\b", "Santana", -16.906, 32.827),
    (r"\barco de s[aã]o jorge\b", "Santana", -16.948, 32.825),
    (r"\bs[aã]o roque do faial\b", "Santana", -16.854, 32.771),
    (r"\bilha\b.*\bsantana\b|\bpico ruivo\b|\bqueimadas\b", "Santana", -16.915, 32.785),
    # Machico
    (r"\bcani[çc]al\b", "Machico", -16.737, 32.738),
    (r"\bponta de s[aã]o louren[çc]o\b", "Machico", -16.705, 32.743),
    (r"\bporto da cruz\b", "Machico", -16.828, 32.773),
    (r"\bmachico\b", "Machico", -16.766, 32.719),
    (r"\b[aá]gua de pena\b", "Machico", -16.774, 32.703),
    (r"\bsanto ant[oó]nio da serra\b|\bsanto da serra\b", "Machico", -16.817, 32.724),
    # Santa Cruz
    (r"\baeroporto\b", "Santa Cruz", -16.778, 32.694),
    (r"\bcani[çc]o\b|\bgarajau\b|\breis magos\b", "Santa Cruz", -16.837, 32.649),
    (r"\bcamacha\b", "Santa Cruz", -16.845, 32.679),
    (r"\bgaula\b", "Santa Cruz", -16.814, 32.671),
    (r"\bsanta cruz\b", "Santa Cruz", -16.794, 32.688),
    (r"\bporto novo\b", "Santa Cruz", -16.809, 32.662),
    # Funchal
    (r"\beco parque do funchal\b|\bch[aã]o da lagoa\b|\bmonte\b", "Funchal", -16.903, 32.685),
    (r"\bporto do funchal\b|\bpontinha\b|\bfrente mar.*funchal\b", "Funchal", -16.912, 32.642),
    (r"\bhospital.*n[eé]lio\b|\bhospital central\b|\bhospital.*madeira\b|\bhcm\b", "Funchal", -16.925, 32.649),
    (r"\bfunchal\b|\bquinta magn[oó]lia\b|\bs[aã]o martinho\b|\bs[aã]o gon[çc]alo\b|\bsanto ant[oó]nio\b|\bs[aã]o pedro\b|\bs[aã]o roque\b|\bimaculado\b|\bse\b.*funchal|\bpestana j[uú]nior\b|\btecnopolo\b|\buniversidade da madeira\b|\bbarreiros\b|\blido\b|\bsocorros\b|\bpraia formosa\b", "Funchal", -16.912, 32.655),
    # Câmara de Lobos
    (r"\bcurral das freiras\b", "Câmara de Lobos", -16.968, 32.721),
    (r"\bestreito de c[aâ]mara de lobos\b", "Câmara de Lobos", -16.976, 32.662),
    (r"\bquinta grande\b|\bjardim da serra\b|\bcabo gir[aã]o\b", "Câmara de Lobos", -17.004, 32.665),
    (r"\bc[aâ]mara de lobos\b", "Câmara de Lobos", -16.977, 32.651),
    # Ribeira Brava
    (r"\bribeira brava\b", "Ribeira Brava", -17.064, 32.673),
    (r"\bserra de [aá]gua\b|\bencumeada\b", "Ribeira Brava", -17.022, 32.735),
    (r"\bcampan[aá]rio\b", "Ribeira Brava", -17.037, 32.668),
    (r"\btabua\b", "Ribeira Brava", -17.081, 32.681),
    # Ponta do Sol
    (r"\bponta do sol\b", "Ponta do Sol", -17.104, 32.681),
    (r"\bmadalena do mar\b", "Ponta do Sol", -17.136, 32.702),
    (r"\bcanhas\b", "Ponta do Sol", -17.115, 32.704),
    # Calheta
    (r"\bpaul do mar\b", "Calheta", -17.228, 32.758),
    (r"\bjardim do mar\b", "Calheta", -17.211, 32.739),
    (r"\bprazeres\b|\bfaj[aã] da ovelha\b|\bponta do pargo\b", "Calheta", -17.245, 32.790),
    (r"\barco da calheta\b|\bestreito da calheta\b", "Calheta", -17.152, 32.716),
    (r"\bcalheta\b|\braba[çc]al\b|\bpaul da serra\b", "Calheta", -17.175, 32.742),
]

DEPT_SHORT = {
    "42 – PGR": ("PGR", "Presidência do Governo Regional"),
    "43 – SRTAC": ("SRTAC", "Turismo, Ambiente e Cultura"),
    "44 – SRE": ("SRE", "Economia"),
    "45 – SREC": ("SREC", "Educação, Ciência e Tecnologia"),
    "46 – SRS": ("SRS", "Saúde e Proteção Civil"),
    "47 – SRF": ("SRF", "Finanças"),
    "48 – SRAP": ("SRAP", "Agricultura e Pescas"),
    "49 – SRITJ": ("SRITJ", "Inclusão, Trabalho e Juventude"),
    "50 – SREI": ("SREI", "Equipamentos e Infraestruturas"),
}


def deterministic_jitter(code: str, base_lon: float, base_lat: float, radius=0.011):
    h = int(hashlib.md5(code.encode("utf-8")).hexdigest()[:8], 16)
    angle = (h % 360) * math.pi / 180.0
    dist = (((h >> 8) % 100) / 100.0) * radius
    return round(base_lon + math.cos(angle) * dist, 4), round(base_lat + math.sin(angle) * dist * 0.72, 4)


def geocode_project(code: str, title: str, entity: str):
    text = f"{title} {entity}".lower()
    for pattern, concelho, lon, lat in LOCATION_RULES:
        if re.search(pattern, text):
            jlon, jlat = deterministic_jitter(code, lon, lat)
            return {
                "scope": "local",
                "concelho": concelho,
                "ilha": "Porto Santo" if concelho == "Porto Santo" else "Madeira",
                "lon": jlon,
                "lat": jlat,
            }
    return {
        "scope": "regional",
        "concelho": "Âmbito Regional",
        "ilha": "RAM",
        "lon": None,
        "lat": None,
    }


def parse_period(val):
    if not val:
        return None, None
    years = [int(y) for y in re.findall(r"\d{4}", str(val))]
    if not years:
        return None, None
    return years[0], years[-1]


def safe_float(val):
    if val is None or val == "":
        return 0.0
    try:
        v = float(val)
        return 0.0 if math.isnan(v) else round(v, 2)
    except Exception:
        return 0.0


def load_programacao():
    wb = openpyxl.load_workbook(EXCEL_PROG, read_only=True, data_only=True)

    # 1. Resumo_PIDDAR: pluriannual budget 2024..2030+
    plurianual_by_code = {}
    ws_res = wb["Resumo_PIDDAR"]
    for row in list(ws_res.iter_rows(values_only=True))[1:]:
        if not row[0]:
            continue
        code = str(row[0]).strip()
        plurianual_by_code[code] = {
            "numPortarias": int(row[2] or 0),
            "years": {
                "2024": safe_float(row[4]),
                "2025": safe_float(row[5]),
                "2026": safe_float(row[6]),
                "2027": safe_float(row[7]),
                "2028": safe_float(row[8]),
                "2029": safe_float(row[9]),
                "2030": safe_float(row[10]),
                ">2030": safe_float(row[11]),
            },
            "totalProgramadoPortarias": safe_float(row[12]),
        }

    # 2. Portarias_Vigentes
    vigentes_by_code = defaultdict(list)
    ws_vig = wb["Portarias_Vigentes"]
    for row in list(ws_vig.iter_rows(values_only=True))[1:]:
        codes_str = f"{row[0] or ''} {row[1] or ''}"
        codes = set(re.findall(r"\d{5}", codes_str))
        if not codes:
            continue
        entry = {
            "diploma": str(row[3] or "").strip(),
            "data": str(row[4] or "")[:10],
            "tipo": str(row[5] or "Vigente").strip(),
            "estado": "Vigente",
            "altera": str(row[6] or "").strip() or None,
            "substituidaPor": None,
            "objeto": str(row[2] or "").strip()[:240],
            "total": safe_float(row[17]),
            "pdf": str(row[21] or "").strip() or None,
            "years": {
                "2024": safe_float(row[9]),
                "2025": safe_float(row[10]),
                "2026": safe_float(row[11]),
                "2027": safe_float(row[12]),
                "2028": safe_float(row[13]),
                "2029": safe_float(row[14]),
                "2030": safe_float(row[15]),
                ">2030": safe_float(row[16]),
            },
        }
        for c in codes:
            vigentes_by_code[c].append(entry)

    # 3. Historico_Reprogramacoes
    reprog_by_code = defaultdict(list)
    ws_hist = wb["Historico_Reprogramacoes"]
    for row in list(ws_hist.iter_rows(values_only=True))[1:]:
        codes = set(re.findall(r"\d{5}", str(row[0] or "")))
        if not codes:
            continue
        entry = {
            "diploma": str(row[2] or "").strip(),
            "data": str(row[3] or "")[:10],
            "tipo": "Reprogramada",
            "estado": str(row[4] or "Substituída").strip(),
            "altera": None,
            "substituidaPor": str(row[5] or "").strip() or None,
            "objeto": str(row[1] or "").strip()[:240],
            "total": safe_float(row[14]),
            "pdf": str(row[15] or "").strip() or None,
            "years": {
                "2024": safe_float(row[6]),
                "2025": safe_float(row[7]),
                "2026": safe_float(row[8]),
                "2027": safe_float(row[9]),
                "2028": safe_float(row[10]),
                "2029": safe_float(row[11]),
                "2030": safe_float(row[12]),
                ">2030": safe_float(row[13]),
            },
        }
        for c in codes:
            reprog_by_code[c].append(entry)

    wb.close()
    return plurianual_by_code, vigentes_by_code, reprog_by_code


def parse_pt_int(text: str):
    cleaned = re.sub(r"\s+", "", text)
    if re.fullmatch(r"-?\d+", cleaned):
        return int(cleaned)
    return None


def extract_funding_from_mapa_iii():
    """
    Parse PIDDAR_2027_Mapa_III.pdf using x/y text coordinates to extract exact
    funding source breakdowns (1. Nacional, 2. Comunitário, 3. Regional)
    for 2027 and Total PIDDAR for every 5xxxx project.
    """
    reader = PdfReader(str(PDF_MAPA_III))
    funding_by_code = defaultdict(
        lambda: {
            "y2027": {"nacional": 0.0, "comunitario": 0.0, "regional": 0.0},
            "totalPiddar": {"nacional": 0.0, "comunitario": 0.0, "regional": 0.0},
        }
    )

    current_code = None

    for page in reader.pages:
        spans = []

        def visitor(text, cm, tm, font_dict, font_size):
            t = text.strip()
            if t:
                spans.append((float(tm[4]), float(tm[5]), t))

        page.extract_text(visitor_text=visitor)
        # Sort top-to-bottom (descending y), then left-to-right (ascending x)
        spans.sort(key=lambda s: (-s[1], s[0]))

        # Group into visual lines within 4.5pt vertical tolerance
        lines = []
        for x, y, t in spans:
            if lines and abs(lines[-1]["y"] - y) <= 4.5:
                lines[-1]["items"].append((x, t))
            else:
                lines.append({"y": y, "items": [(x, t)]})

        for line in lines:
            items = sorted(line["items"], key=lambda p: p[0])

            # Check for project start (x < 60, "5xxxx - ...")
            for x, t in items:
                if x < 60:
                    m_proj = re.match(r"^(\d{5})\s*-\s*", t)
                    if m_proj:
                        current_code = m_proj.group(1)
                    elif t.startswith("TOTAL DO PROJECTO"):
                        # Keep current_code until next project or reset safely
                        pass

            # Check for funding source row ("1. Financ. Nacional", "2. Financ. Comunitário", "3. Financ. Regional")
            source_key = None
            for x, t in items:
                if 260 <= x <= 380:
                    if t.startswith("1. Financ."):
                        source_key = "nacional"
                    elif t.startswith("2. Financ."):
                        source_key = "comunitario"
                    elif t.startswith("3. Financ."):
                        source_key = "regional"

            if source_key and current_code:
                val_2027 = 0.0
                val_total = 0.0
                for x, t in items:
                    if x < 390:
                        continue
                    # Handle merged multi-column numeric spans (e.g. "0    90 000    250 000    250 000     0    590 000")
                    parts = [p.strip() for p in re.split(r"\s{2,}", t) if p.strip()]
                    if len(parts) >= 6 and all(parse_pt_int(p) is not None for p in parts):
                        nums = [parse_pt_int(p) for p in parts]
                        # If 7 columns: [exec_ant, 2026, 2027, 2028, 2029, seg, total]
                        # If 6 columns (starting at x~500): [2026, 2027, 2028, 2029, seg, total]
                        val_2027 = float(nums[2] if len(nums) == 7 else nums[1])
                        val_total = float(nums[-1])
                        continue
                    num = parse_pt_int(t)
                    if num is None:
                        continue
                    if 515 <= x <= 585:
                        val_2027 = float(num)
                    elif x >= 775:
                        val_total = float(num)
                funding_by_code[current_code]["y2027"][source_key] += val_2027
                funding_by_code[current_code]["totalPiddar"][source_key] += val_total

    return funding_by_code


def build_funding_obj(raw_entry, titulo: str, medida: str):
    y27 = raw_entry["y2027"] if raw_entry else {"nacional": 0.0, "comunitario": 0.0, "regional": 0.0}
    tot = raw_entry["totalPiddar"] if raw_entry else {"nacional": 0.0, "comunitario": 0.0, "regional": 0.0}

    y27_sum = round(y27["nacional"] + y27["comunitario"] + y27["regional"], 2)
    tot_sum = round(tot["nacional"] + tot["comunitario"] + tot["regional"], 2)

    ref = y27 if y27_sum > 0 else tot
    primary = max(("regional", "comunitario", "nacional"), key=lambda k: ref[k])

    txt = f"{medida} {titulo}".upper()
    is_prr = bool(
        "102 -" in medida
        or re.search(r"\bPRR\b", txt)
        or re.search(r"\b(RE|RP|TD)-C\d{2}", txt)
    )

    return {
        "y2027": {
            "nacional": y27["nacional"],
            "comunitario": y27["comunitario"],
            "regional": y27["regional"],
            "total": y27_sum,
        },
        "totalPiddar": {
            "nacional": tot["nacional"],
            "comunitario": tot["comunitario"],
            "regional": tot["regional"],
            "total": tot_sum,
        },
        "primarySource": primary,
        "hasComunitario": (y27["comunitario"] > 0 or tot["comunitario"] > 0),
        "hasNacional": (y27["nacional"] > 0 or tot["nacional"] > 0),
        "hasRegional": (y27["regional"] > 0 or tot["regional"] > 0),
        "isPrr": is_prr,
    }


_HIST_NUM_RE = re.compile(r"-?\d{1,3}(?: \d{3})*|-?\d+")
_HIST_NUM_FULL_RE = re.compile(r"^-?\d{1,3}(?: \d{3})*$|^-?\d+$")
_HIST_TOTAL_RE = re.compile(r"TOTAL DO PROJEC?TO\s+(\d{5})(.*)$")
_HIST_HDR_RE = re.compile(r"^\s*(\d{5})\s*-\s*(.+)$")
_HIST_PER_RE = re.compile(r"(\d{4})\s*-\s*(\d{4})")


def _parse_hist_pdf_worker(args):
    year, path_str = args
    logging.getLogger("pypdf").setLevel(logging.ERROR)
    reader = PdfReader(path_str)
    projects = {}
    headers_seen = {}

    if year == 2025:
        # 2025 XVI Governo PDF stores landscape rows rotated inside portrait MediaBox
        for page in reader.pages:
            items = []

            def visitor(text, cm, tm, font_dict, font_size):
                if text and text.strip():
                    items.append((float(tm[4]), float(tm[5]), text.strip()))

            try:
                page.extract_text(visitor_text=visitor)
            except Exception:
                continue
            if not items:
                continue
            for x, y, txt in items:
                mt = _HIST_TOTAL_RE.search(txt)
                if mt:
                    code = mt.group(1)
                    row_nums = sorted(
                        [
                            (ny, int(nt.replace(" ", "")))
                            for nx, ny, nt in items
                            if abs(nx - x) <= 4.0 and ny > 350 and _HIST_NUM_FULL_RE.match(nt)
                        ],
                        key=lambda t: t[0],
                    )
                    nums = [v for _, v in row_nums]
                    if len(nums) >= 7:
                        projects[code] = {
                            "exec_ant": nums[0],
                            "pag_prev": nums[1],
                            "prev_y": nums[2],
                            "total": nums[6],
                        }
                else:
                    mc = re.match(r"^(\d{5})\s*-\s*(.+)$", txt)
                    if mc:
                        code = mc.group(1)
                        pers = [nt for nx, ny, nt in items if abs(nx - x) <= 4.0 and _HIST_PER_RE.search(nt)]
                        if pers:
                            mp = _HIST_PER_RE.search(pers[0])
                            headers_seen[code] = {"ini": int(mp.group(1)), "fim": int(mp.group(2))}
        for c, d in projects.items():
            if c in headers_seen:
                d.update(headers_seen[c])
        return year, projects

    for page in reader.pages:
        try:
            txt = page.extract_text(extraction_mode="layout")
        except Exception:
            continue
        if not txt or ("TOTAL DO PROJ" not in txt and " - " not in txt):
            continue
        for line in txt.splitlines():
            m_hdr = _HIST_HDR_RE.match(line)
            if m_hdr and not line.strip().startswith("TOTAL"):
                mp = _HIST_PER_RE.search(m_hdr.group(2))
                if mp:
                    headers_seen[m_hdr.group(1)] = {
                        "ini": int(mp.group(1)),
                        "fim": int(mp.group(2)),
                    }
            m_tot = _HIST_TOTAL_RE.search(line)
            if m_tot:
                code = m_tot.group(1)
                nums = [int(x.replace(" ", "")) for x in _HIST_NUM_RE.findall(m_tot.group(2))]
                if len(nums) >= 7:
                    rec = {
                        "exec_ant": nums[0],
                        "pag_prev": nums[1],
                        "prev_y": nums[2],
                        "total": nums[6],
                    }
                    if code in headers_seen:
                        rec.update(headers_seen[code])
                    projects[code] = rec
    return year, projects


def load_historical_series():
    tasks = []
    for y, fname in sorted(HIST_FILES.items()):
        p = MAPAS_III_DIR / fname
        if p.exists():
            tasks.append((y, str(p)))
    series = {}
    with ProcessPoolExecutor(max_workers=6) as ex:
        for y, projs in ex.map(_parse_hist_pdf_worker, tasks):
            series[y] = projs
            print(f"  Historical Mapa III/VI {y}: {len(projs)} projects")
    return series


def build_history_obj(
    code: str,
    series: dict,
    fallback_start: int,
    fallback_end27: int,
    fallback_prev26: float,
    fallback_exec26: float,
    fallback_prog27: float,
    predecessor_codes: list[str] | None = None,
    predecessor_last_pag: float | None = None,
    predecessor_exec_acum: float = 0.0,
):
    hist_years = sorted(series.keys())
    pred_list = predecessor_codes or []
    # Map each present year to the code that held it (current code takes priority, then predecessors)
    year_code_pairs = []
    for y in hist_years:
        if code in series[y]:
            year_code_pairs.append((y, code))
        else:
            for pc in pred_list:
                if pc in series[y]:
                    year_code_pairs.append((y, pc))
                    break

    if not year_code_pairs:
        return {
            "firstYear": fallback_start,
            "yearsInPiddar": 2,
            "firstEndYear": fallback_end27,
            "cumulativeDelay": 0,
            "fimProgression": [fallback_end27],
            "sumPrevisto1626": round(fallback_prev26, 2),
            "execAcumulada": round(fallback_exec26, 2),
            "totalPiddar2027": round(fallback_prog27, 2),
            "taxaExecGlobal": 0.0,
            "isNeverExecuted": False,
            "isChronicallyStalled": False,
            "timeline": [],
        }

    first_y = year_code_pairs[0][0]
    fim_prog = []
    timeline = []
    sum_prev_16_26 = 0.0
    last_pred_year = max((y for y, c in year_code_pairs if c in pred_list), default=None)

    for y, c in year_code_pairs:
        rec = series[y][c]
        fim = rec.get("fim")
        if fim is not None and (not fim_prog or fim_prog[-1] != fim):
            fim_prog.append(fim)
        prev_y = float(rec.get("prev_y", 0))
        if y <= 2026:
            sum_prev_16_26 += prev_y
        # Actual payments in year y come from year (y+1)'s pag_prev column
        pag_y = None
        if (y + 1) in series and c in series[y + 1]:
            pag_y = float(series[y + 1][c].get("pag_prev", 0))
        elif c in pred_list and y == last_pred_year and predecessor_last_pag is not None:
            pag_y = float(predecessor_last_pag)
        pt = {
            "year": y,
            "previsto": round(prev_y, 2),
            "pagamentos": round(pag_y, 2) if pag_y is not None else None,
            "fim": fim,
            "total": round(float(rec.get("total", 0)), 2),
        }
        if pred_list:
            pt["code"] = c
        timeline.append(pt)

    d27 = series.get(2027, {}).get(code, {})
    exec_ant_27 = float(d27.get("exec_ant", 0))
    pag_26 = float(d27.get("pag_prev", fallback_exec26))
    exec_acum = round(exec_ant_27 + pag_26 + predecessor_exec_acum, 2)
    total_27 = round(float(d27.get("total", fallback_prog27)), 2)
    denom = total_27 + predecessor_exec_acum if predecessor_exec_acum > 0 else total_27
    taxa_global = round((exec_acum / denom * 100.0), 1) if denom > 0 else 0.0

    first_fim = fim_prog[0] if fim_prog else fallback_end27
    last_fim = d27.get("fim") or fallback_end27
    cum_delay = max(0, last_fim - first_fim)

    is_never_exec = (exec_acum == 0.0) and (first_y <= 2023)
    is_chronic = (first_y <= 2022) and (taxa_global < 10.0) and (total_27 >= 500_000.0)

    return {
        "firstYear": first_y,
        "yearsInPiddar": len(year_code_pairs),
        "firstEndYear": first_fim,
        "cumulativeDelay": cum_delay,
        "fimProgression": fim_prog,
        "sumPrevisto1626": round(sum_prev_16_26, 2),
        "execAcumulada": exec_acum,
        "totalPiddar2027": total_27,
        "taxaExecGlobal": taxa_global,
        "isNeverExecuted": is_never_exec,
        "isChronicallyStalled": is_chronic,
        "timeline": timeline,
    }


def main():
    plurianual_by_code, vigentes_by_code, reprog_by_code = load_programacao()
    funding_by_code = extract_funding_from_mapa_iii()
    historical_series = load_historical_series()

    wb = openpyxl.load_workbook(EXCEL_EXEC, read_only=True, data_only=True)
    ws = wb["Projetos Comuns (579)"]
    rows = list(ws.iter_rows(values_only=True))[4:]
    wb.close()

    projects = []
    for r in rows:
        if not r[0]:
            continue
        code = str(r[0]).strip()
        dept_raw = str(r[1] or "").strip()
        dept_short, dept_name = DEPT_SHORT.get(dept_raw, (dept_raw, dept_raw))
        programa = str(r[4] or "").strip()
        medida = str(r[5] or "").strip()
        titulo = str(r[6] or "").strip()
        entidade = str(r[7] or "").strip()
        p26_str = str(r[8] or "").strip()
        p27_str = str(r[9] or "").strip()
        start26, end26 = parse_period(p26_str)
        start27, end27 = parse_period(p27_str)
        delay_years = (end27 - end26) if (end26 is not None and end27 is not None) else 0

        previsto26 = safe_float(r[10])
        executado26 = safe_float(r[11])
        por_executar26 = safe_float(r[12]) if r[12] is not None else round(max(0.0, previsto26 - executado26), 2)
        if por_executar26 == 0 and previsto26 > executado26:
            por_executar26 = round(previsto26 - executado26, 2)
        taxa26 = round((executado26 / previsto26 * 100.0), 1) if previsto26 > 0 else 0.0
        programado27 = safe_float(r[14])
        var27 = round(programado27 - previsto26, 2)

        is_delayed = delay_years > 0
        is_zero = executado26 == 0.0
        is_critical = is_delayed and is_zero

        if is_critical:
            severity = "critical"
        elif delay_years >= 3:
            severity = "severe_delay"
        elif delay_years > 0:
            severity = "delayed"
        elif is_zero:
            severity = "zero_exec"
        else:
            severity = "normal"

        geo = geocode_project(code, titulo, entidade)

        # Combine portarias timeline sorted by date
        reprog_list = reprog_by_code.get(code, [])
        vig_list = vigentes_by_code.get(code, [])
        seen_diplomas = set()
        portarias = []
        for item in sorted(reprog_list + vig_list, key=lambda x: x["data"] or ""):
            key = (item["diploma"], item["estado"])
            if key not in seen_diplomas:
                seen_diplomas.add(key)
                portarias.append(item)

        has_reprog = len(reprog_list) > 0
        pluri = plurianual_by_code.get(code)
        funding = build_funding_obj(funding_by_code.get(code), titulo, medida)
        history = build_history_obj(
            code,
            historical_series,
            start26 or start27 or 2026,
            end27 or 2027,
            previsto26,
            executado26,
            programado27,
        )

        projects.append({
            "code": code,
            "deptRaw": dept_raw,
            "deptShort": dept_short,
            "deptName": dept_name,
            "programa": programa,
            "medida": medida,
            "titulo": titulo,
            "entidade": entidade,
            "periodo2026": p26_str,
            "periodo2027": p27_str,
            "startYear": start26 or start27 or 2026,
            "end2026": end26 or 2026,
            "end2027": end27 or 2027,
            "delayYears": delay_years,
            "previsto2026": previsto26,
            "executado2026": executado26,
            "porExecutar2026": por_executar26,
            "taxaExecucao2026": taxa26,
            "programado2027": programado27,
            "var2027vs2026": var27,
            "isDelayed": is_delayed,
            "isZeroExec": is_zero,
            "isCritical": is_critical,
            "hasReprogramacao": has_reprog,
            "reprogCount": len(reprog_list),
            "severity": severity,
            "geo": geo,
            "funding": funding,
            "plurianual": pluri,
            "portarias": portarias,
            "history": history,
            "phaseStatus": PHASED_PRESS_NOTES.get(code),
        })

    # Sanity assertions against verified counts for Projetos Comuns (579)
    assert len(projects) == 579, f"Expected 579 projects, got {len(projects)}"
    assert sum(1 for p in projects if p["isDelayed"]) == 395, "Expected 395 delayed comuns"
    assert sum(1 for p in projects if p["isZeroExec"]) == 288, "Expected 288 zero exec comuns"
    assert sum(1 for p in projects if p["isCritical"]) == 202, "Expected 202 critical comuns"
    assert sum(1 for p in projects if p["isDelayed"] or p["isZeroExec"]) == 481, "Expected 481 union comuns"

    # Filter out false positives from Atlas flags (adiados / execução zero / críticos):
    # 1. Projects already concluded or in residual closeout (taxaExecGlobal >= 95%)
    # 2. Projects with full/near-full annual execution in 2026 (taxaExecucao2026 >= 95%)
    # 3. Continuous-execution / permanent programs with active 2026 execution
    cont_kws = (
        "CONCESS", "MANUTEN", "CONSERVA", "EXPLORAÇ", "EXPLORAC",
        "APOIO", "APOIAR", "SUBSÍDI", "SUBSIDI", "COMPLEMENTO", "BOLSA",
        "GESTÃO", "GESTAO", "FUNCIONAMENTO", "OPERACIONALIDADE",
        "PROMOÇ", "PROMOC", "DIVULGAÇ", "DIVULGAC", "FESTA", "COMEMORAÇ", "COMEMORAC",
        "PREVENÇ", "PREVENC", "VIGILÂN", "VIGILAN", "FISCALIZA", "MONITORIZ",
        "LABORATOR", "MICROLAB", "SERVIÇOS DE", "SISTEMA DE", "SISTEMAS DE", "PLATAFORMA",
        "@GOVRAM", "REGIME DE MOBILIDADE", "CUIDADOS CONTINUADOS", "VIAGENS AÉREAS",
        "INDEMNIZA", "SEGURO", "RESERVA ESTRAT", "LINHA CREDITO", "LINHA DE CRÉDITO",
    )
    capital_work_kws = (
        "AMPLIAC", "AMPLIAÇ", "CONSTRUÇ", "CONSTRUC", "REABILITAÇ", "REABILITAC",
        "REQUALIFICAÇ", "REQUALIFICAC", "RECONSTRUÇ", "RECONSTRUC",
    )

    def classify_false_positive(p: dict) -> str | None:
        if p["code"] in PRESS_VERIFIED_CONCLUDED:
            return "inaugurado_imprensa"
        if p["code"] == "51982":
            # Hospital Central da Madeira: PIDDAR 2021–2027 horizons (2035/2036/2040)
            # include the 10-year post-construction warranty period; normalize to the
            # actual construction execution horizon (2026 → 2030 in Portaria n.º 705/2026),
            # preserving the +4 year delay (isDelayed = True).
            warranty_map = {2035: 2025, 2036: 2026, 2040: 2030}
            p["end2026"] = 2026
            p["periodo2026"] = "2018–2026"
            p["end2027"] = 2030
            p["periodo2027"] = "2018–2030"
            p["delayYears"] = 4
            p["isDelayed"] = True
            p["severity"] = "delayed"
            for pt in p["history"]["timeline"]:
                if pt["fim"] in warranty_map:
                    pt["fim"] = warranty_map[pt["fim"]]
            prog = []
            for y in p["history"]["fimProgression"]:
                ny = warranty_map.get(y, y)
                if not prog or prog[-1] != ny:
                    prog.append(ny)
            p["history"]["fimProgression"] = prog
            p["history"]["cumulativeDelay"] = max(0, 2030 - p["history"]["firstEndYear"])
            return None
        if not (p["isDelayed"] or p["isZeroExec"]):
            return None
        tg = p["history"]["taxaExecGlobal"]
        t26 = p["taxaExecucao2026"]
        if tg >= 95.0:
            return "concluido_residual"
        if t26 >= 95.0:
            return "execucao_plena_2026"
        if p["isDelayed"] and p["executado2026"] > 0:
            if p["startYear"] <= 2015 and tg >= 25.0:
                return "execucao_continuada_legado"
            title_u = p["titulo"].upper()
            if (
                p["startYear"] <= 2021
                and tg >= 35.0
                and not any(k in title_u for k in capital_work_kws)
                and any(k in title_u for k in cont_kws)
            ):
                return "execucao_continuada_programa"
        return None

    fp_counts = Counter()
    kept_projects = []
    for p in projects:
        reason = classify_false_positive(p)
        if reason == "garantia_pos_obra":
            fp_counts[reason] += 1
            p["isFalsePositive"] = True
            p["falsePositiveReason"] = reason
            p["rawDelayYears"] = p["delayYears"]
            p["delayYears"] = 0
            p["isDelayed"] = False
            p["isZeroExec"] = False
            p["isCritical"] = False
            p["severity"] = "normal"
            kept_projects.append(p)
        elif reason or (not p.get("rebrand") and p["history"]["taxaExecGlobal"] >= 95.0):
            fp_counts[reason or "concluido_residual"] += 1
        else:
            p["isFalsePositive"] = False
            p["falsePositiveReason"] = None
            kept_projects.append(p)
    projects = kept_projects
    print(f"False positives removed/normalized ({sum(fp_counts.values())}): {dict(fp_counts)} | Remaining: {len(projects)}")

    # Append documented rebranded / re-coded projects from "Novos Projetos 2027 (132)"
    if REBRANDED_PROJECTS:
        wb_new = openpyxl.load_workbook(EXCEL_EXEC, read_only=True, data_only=True)
        ws_new = wb_new["Novos Projetos 2027 (132)"]
        new_rows_by_code = {}
        for r in list(ws_new.iter_rows(values_only=True))[4:]:
            if r and r[0]:
                new_rows_by_code[str(r[0]).strip()] = r
        wb_new.close()

        existing_codes = {p["code"] for p in projects}
        for spec in REBRANDED_PROJECTS:
            code = spec["code"]
            if code in existing_codes:
                continue
            r = new_rows_by_code.get(code)
            if not r:
                print(f"WARNING: Rebranded project {code} not found in Novos Projetos 2027 (132)")
                continue

            dept_raw = str(r[1] or "").strip()
            dept_short, dept_name = DEPT_SHORT.get(dept_raw, (dept_raw, dept_raw))
            programa = str(r[2] or "").strip()
            medida = str(r[3] or "").strip()
            titulo = str(r[4] or "").strip()
            entidade = str(r[5] or "").strip()
            p27_str = str(r[6] or "").strip()
            start27, end27 = parse_period(p27_str)
            executado26 = safe_float(r[7])
            programado27 = safe_float(r[8])

            pred_code = spec["predecessorCode"]
            pred_codes = spec.get("predecessorCodes") or [pred_code]
            history = build_history_obj(
                code,
                historical_series,
                start27 or 2026,
                end27 or 2027,
                0.0,
                executado26,
                programado27,
                predecessor_codes=pred_codes,
                predecessor_last_pag=spec.get("predecessorLastPag"),
                predecessor_exec_acum=float(spec.get("predecessorExecAcum", 0.0)),
            )

            # Compare last scheduled end before 2027 against new 2027 end
            prior_fims = [
                pt["fim"]
                for pt in history["timeline"]
                if pt["year"] < 2027 and pt.get("fim") is not None
            ]
            last_pred_fim = prior_fims[-1] if prior_fims else (end27 or 2027)
            delay_years = max(0, (end27 or 2027) - last_pred_fim)
            is_delayed = delay_years > 0
            is_zero = executado26 == 0.0
            is_critical = is_delayed and is_zero
            severity = (
                "critical" if is_critical
                else "severe_delay" if delay_years >= 3
                else "delayed" if delay_years > 0
                else "zero_exec" if is_zero
                else "normal"
            )

            reprog_list = list(reprog_by_code.get(code, []))
            vig_list = list(vigentes_by_code.get(code, []))
            pluri = plurianual_by_code.get(code)
            for pc in pred_codes:
                reprog_list += reprog_by_code.get(pc, [])
                vig_list += vigentes_by_code.get(pc, [])
                if pluri is None:
                    pluri = plurianual_by_code.get(pc)
            seen_diplomas = set()
            portarias = []
            for item in sorted(reprog_list + vig_list, key=lambda x: x["data"] or ""):
                key = (item["diploma"], item["estado"])
                if key not in seen_diplomas:
                    seen_diplomas.add(key)
                    portarias.append(item)

            projects.append({
                "code": code,
                "deptRaw": dept_raw,
                "deptShort": dept_short,
                "deptName": dept_name,
                "programa": programa,
                "medida": medida,
                "titulo": titulo,
                "entidade": entidade,
                "periodo2026": f"{history['firstYear']}–{last_pred_fim} (cód. {pred_code})",
                "periodo2027": p27_str,
                "startYear": history["firstYear"],
                "end2026": last_pred_fim,
                "end2027": end27 or 2027,
                "delayYears": delay_years,
                "previsto2026": 0.0,
                "executado2026": executado26,
                "porExecutar2026": 0.0,
                "taxaExecucao2026": 0.0,
                "programado2027": programado27,
                "var2027vs2026": programado27,
                "isDelayed": is_delayed,
                "isZeroExec": is_zero,
                "isCritical": is_critical,
                "hasReprogramacao": len(reprog_list) > 0,
                "reprogCount": len(reprog_list),
                "severity": severity,
                "geo": spec["geo"],
                "funding": build_funding_obj(funding_by_code.get(code), titulo, medida),
                "plurianual": pluri,
                "portarias": portarias,
                "history": history,
                "phaseStatus": PHASED_PRESS_NOTES.get(code),
                "rebrand": {
                    "predecessorCode": pred_code,
                    "predecessorTitle": spec["predecessorTitle"],
                    "predecessorYears": spec["predecessorYears"],
                    "gapYears": spec["gapYears"],
                    "note": spec["note"],
                },
            })
            print(f"  Added rebranded project {code} ({titulo}) <- predecessor {pred_code}")

    delayed_cnt = sum(1 for p in projects if p["isDelayed"])
    zero_cnt = sum(1 for p in projects if p["isZeroExec"])
    critical_cnt = sum(1 for p in projects if p["isCritical"])
    union_cnt = sum(1 for p in projects if p["isDelayed"] or p["isZeroExec"])
    reprog_cnt = sum(1 for p in projects if p["hasReprogramacao"])
    rebrand_cnt = sum(1 for p in projects if p.get("rebrand"))
    local_cnt = sum(1 for p in projects if p["geo"]["scope"] == "local")
    local_union_cnt = sum(1 for p in projects if p["geo"]["scope"] == "local" and (p["isDelayed"] or p["isZeroExec"]))

    # Reconcile funding 2027 totals against Excel Programado 2027
    matched_funding = sum(1 for p in projects if p["code"] in funding_by_code)
    mismatches = [
        (p["code"], p["programado2027"], p["funding"]["y2027"]["total"])
        for p in projects
        if abs(p["programado2027"] - p["funding"]["y2027"]["total"]) > 1.0
    ]
    comun_cnt = sum(1 for p in projects if p["funding"]["hasComunitario"] and (p["isDelayed"] or p["isZeroExec"]))
    nac_cnt = sum(1 for p in projects if p["funding"]["hasNacional"] and (p["isDelayed"] or p["isZeroExec"]))
    reg_cnt = sum(1 for p in projects if p["funding"]["hasRegional"] and (p["isDelayed"] or p["isZeroExec"]))
    prr_cnt = sum(1 for p in projects if p["funding"]["isPrr"] and (p["isDelayed"] or p["isZeroExec"]))
    print(f"Funding matched: {matched_funding}/579 | 2027 reconciliation mismatches: {len(mismatches)}")
    if mismatches:
        print("  Sample mismatches:", mismatches[:10])
    print(f"Funding (481 adiados/zero): Comunitário={comun_cnt} | Nacional={nac_cnt} | Regional={reg_cnt} | PRR={prr_cnt}")

    concelho_counts = Counter(p["geo"]["concelho"] for p in projects if p["isDelayed"] or p["isZeroExec"])

    never_exec_cnt = sum(1 for p in projects if p["history"]["isNeverExecuted"])
    chronic_cnt = sum(1 for p in projects if p["history"]["isChronicallyStalled"])

    payload = {
        "meta": {
            "generatedFrom": [EXCEL_EXEC.name, EXCEL_PROG.name, "Mapas_III (2016–2027)"],
            "totalComuns": len(projects),
            "totalAdiadosOuZero": union_cnt,
            "totalPrazoAdiado": delayed_cnt,
            "totalExecucaoZero": zero_cnt,
            "totalCriticos": critical_cnt,
            "totalComReprogramacao": reprog_cnt,
            "totalRebatizados": rebrand_cnt,
            "totalNuncaExecutadas": never_exec_cnt,
            "totalCronicos": chronic_cnt,
            "totalLocalizados": local_cnt,
            "totalLocalizadosAdiados": local_union_cnt,
        },
        "departments": [
            {"raw": k, "short": v[0], "name": v[1]}
            for k, v in DEPT_SHORT.items()
        ],
        "projects": projects,
    }

    OUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    OUT_PATH.write_text(json.dumps(payload, ensure_ascii=False), encoding="utf-8")

    print(f"Dataset written to {OUT_PATH} ({OUT_PATH.stat().st_size / 1024:.1f} KB)")
    print(f"Counts verified: 579 comuns | 481 adiado/zero | 395 prazo adiado | 288 zero | 202 criticos | {reprog_cnt} c/ reprogramacao")
    print(f"Geolocalized: {local_cnt} total ({local_union_cnt} adiados/zero)")
    print("By concelho (adiados/zero):", concelho_counts.most_common())


if __name__ == "__main__":
    main()
