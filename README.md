# Mar Aberto · ES

Mapa de pesca oceânica para o litoral do Espírito Santo e do Rio de Janeiro (escolha ES ou RJ no alto da tela): temperatura da superfície, clorofila (cor da água), correntes, vento, ondas, pressão atmosférica, profundidade e pontos sugeridos para marlim-azul e marlim-branco.

Site: https://luizunelo.github.io/mar-aberto/

## Como funciona

- `worker/collect.py` busca os dados a cada 3 horas (GitHub Actions, `.github/workflows/atualizar.yml`), recorta as áreas do ES e do RJ e grava em `web/public/data` (RJ em `data/rj`).
- `web/` é o site (Next.js, exportado como páginas estáticas) publicado no GitHub Pages.
- Clorofila, correntes e previsão de temperatura vêm do Copernicus Marine e precisam dos segredos `COPERNICUSMARINE_SERVICE_USERNAME` e `COPERNICUSMARINE_SERVICE_PASSWORD` (Settings › Secrets and variables › Actions). Sem eles o site sai só com os dados da NOAA.

## Fontes

NASA JPL MUR SST e NOAA ETOPO via NOAA CoastWatch ERDDAP; NOAA GFS e WaveWatch III via PacIOOS ERDDAP; Copernicus Marine Service (UE); linha de costa geo-maps (OpenStreetMap, ODbL).

Ferramenta de planejamento. Não substitui carta náutica, previsão oficial da Marinha nem o bom senso a bordo.
