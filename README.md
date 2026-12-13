# Atlas PIDDAR · Mapa Interativo dos Projetos Adiados da RAM (2026–2027)

Aplicação web interativa em estética **Cartografia Editorial Dark Mode** que cruza os dados oficiais de execução e programação do **PIDDAR da Região Autónoma da Madeira (2026–2027)** com o histórico de portarias de reprogramação plurianual, sobre cartografia oficial CAOP/DGT dos 11 concelhos da Madeira e Porto Santo.

🔗 **Acesso Online:** https://gonvelho.github.io/atlas-piddar/

## Funcionalidades

- **Atlas Geográfico (Madeira & Porto Santo)**: mapa vetorial interativo D3/SVG com coroplético por concelho, *inset* cartográfico do Porto Santo, marcadores proporcionais ao montante por executar/programado e painel integrado para os projetos de **Âmbito Regional (RAM)**.
- **Observatório (100% dos Projetos)**:
  - *Constelação de Projetos (`d3-force`)* agrupável por Secretaria Regional, Anos de Atraso ou Concelho vs. Âmbito Regional.
  - *Linha Temporal de Derrapagem (2016–2030)* evidenciando o prolongamento do horizonte temporal face ao PIDDAR 2026.
- **Ficha de Raio-X por Projeto**: painel lateral com derrapagem temporal, execução 2026 vs. programado 2027, perfil plurianual (2024–2030+) e cronologia das portarias de reprogramação (com referência aos PDFs do JORAM).
- **Design Responsivo**: otimizado para desktop e telemóvel.

## Desenvolvimento Local

```bash
npm install
npm run dev
```

Para gerar o build portátil em ficheiro HTML único (`dist/index.html`):

```bash
npm run build
```
