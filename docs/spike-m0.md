# M0 – Bun i Playwright

Na Windows x64 Bun 1.2.7 przekroczył limit 180 s podczas startu Chromium. Bun 1.4.5 z playwright-core 1.66.0 i axe-core 4.14.1 obsłużył trzy równoległe konteksty, Tab, CDP Accessibility, PNG oraz axe. Użyto lokalnego Chromium headless shell 1255 przez FOKUS_BROWSER. Wyniki to 14, 17 i 27 węzłów AX dla good, layout i keyboard. Axe znalazł image-alt na layout.

Powtórzenie testu i kompilacja w katalogu projektu

```sh
bun scripts/spike.ts
bun build scripts/spike.ts --compile --outfile spike
bun build packages/cli/index.ts --compile --outfile fokus
```

Obie kompilacje uruchomiono na Windows. Skompilowane CLI przeszło pełną ścieżkę z lokalnym Storefront i zapisało siedem stanów strony. Bazowym środowiskiem jest Bun 1.4.5. Pakiety poza CLI używają standardowych API JS i Node. Przeglądarkę instaluje się osobno. Katalog npm pozostaje prywatny do decyzji o nazwie i licencji.
