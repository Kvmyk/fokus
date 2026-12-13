Fokus skanuje strony w Chromium, wykrywa problemy dostępności i pozwala zatwierdzać poprawki treści w WordPressie.
Nie zastępuje audytu dostępności ani decyzji człowieka i nie wprowadza poprawek bez zatwierdzenia.

# Fokus

Projekt jest w fazie MVP. Rdzeń działa lokalnie. AI jest domyślnie wyłączona. Wtyczka nie dodaje skryptów do stron odwiedzających.

## Najprostszy start na Windows

1. W folderze `dist` (powstaje po zbudowaniu programu, opis niżej) kliknij dwukrotnie **Fokus-Start.exe**. Panel otworzy się w przeglądarce.
2. Wpisz adres strony i wybierz **Skanuj stronę**. Możesz też wybrać **Wypróbuj na przykładzie**, bez podawania adresu.
3. Przeczytaj wskazówki i kliknij **Otwórz raport**. Przycisk **Moje raporty** otwiera folder wszystkich skanów.

Panel sprawdza jedną stronę. Ładuje tylko zasoby z podanego hosta i jego wariantu z `www` lub bez `www`, co może wpłynąć na wygląd strony. Jeśli sklep przekierowuje na zupełnie inną domenę, panel pokaże ten adres, żeby można go było wpisać. Panel nie włącza AI ani nie wymaga konfiguracji WordPressa. Działa lokalnie z zainstalowanym Chromium, Microsoft Edge lub Google Chrome.

Raporty i zrzuty pozostają w `%LOCALAPPDATA%\Fokus\Raporty`. Zamknij kartę po zakończeniu skanu. Lokalny proces kończy pracę po około trzech minutach bez połączenia. Ponowne otwarcie programu uruchamia nową sesję.

Budowanie panelu ze źródeł na Windows wymaga zainstalowania zależności opisanych niżej i wykonania `bun run build:desktop`.

## Skan z wiersza poleceń

W systemie Windows możesz uruchomić skompilowany program `dist\fokus.exe` zamiast `bun run fokus`. Przykładowe polecenie dla uruchomionego sklepu testowego

```powershell
.\dist\fokus.exe scan http://127.0.0.1:18764/ --config fokus.config.example.json --journey woocommerce
```

Aby samodzielnie zbudować program ze źródeł, wykonaj po instalacji zależności `bun run build:cli` i `bun run build:desktop` (wymagany Bun 1.4.5 lub nowszy). Skompilowany program sam pobiera pasującą wersję Chromium poleceniem `.\dist\fokus.exe install-browser` i nie wymaga osobnej instalacji Bun.

Użyj Bun 1.4.5 lub nowszego. Próbę na starszej wersji opisuje [M0](docs/spike-m0.md).

```sh
bun install --frozen-lockfile
bun run fokus install-browser
```

W katalogu roboczym utwórz `fokus.config.json`. Możesz skopiować [przykład dla lokalnego sklepu](fokus.config.example.json). Minimalna konfiguracja dla własnej witryny wygląda tak

```json
{
  "domains": ["sklep.example", "www.sklep.example"],
  "language": "pl"
}
```

Wpisz dokładne nazwy hostów, razem z niestandardowym portem. Lista obejmuje przekierowania i zasoby strony, także serwery obrazów i czcionek. Zablokowane zasoby mogą zmienić wygląd strony. Ustaw `FOKUS_BROWSER` na pełną ścieżkę do Chromium, jeśli chcesz użyć własnej instalacji.

```sh
bun run fokus scan https://sklep.example --out raport
bun run fokus scan https://sklep.example --pages sitemap --out kolejne
bun run fokus diff raport/report.json kolejne/report.json
```

Opcja `--pages` przyjmuje również plik z jednym adresem na wiersz. Domyślne limity wynoszą 20 adresów, 4 równoległe konteksty, 10 żądań na sekundę i 200 naciśnięć Tab. Kod zakończenia 2 oznacza ostrzeżenia lub niepełny skan. Kod 1 oznacza błąd polecenia. Wykryte problemy same w sobie nie przerywają CI.

## Jak działa skan

Panel otwiera wpisany adres w osobnej sesji przeglądarki. Nie używa Twoich ciasteczek logowania. Po wczytaniu strony uruchamia testy axe-core. Potem sprawdza widok o szerokości 320 pikseli, zwiększone odstępy w tekście i dwukrotnie większą czcionkę. Te zmiany dotyczą wyłącznie badanej kopii strony.

Następnie Fokus naciska Tab i zapisuje położenie, rolę oraz nazwę aktywnego elementu. Porównuje obraz z zaznaczeniem i bez niego. Licznik w panelu pokazuje liczbę zapisanych kroków. Test kończy się po przejściu dostępnych kontrolek, po wykryciu pętli lub po osiągnięciu limitu. Dla rozpoznanych okien dialogowych skaner sprawdza również wejście do okna, możliwość zamknięcia go klawiszem Escape i powrót na poprzedni element.

Fokus śledzi zaznaczenie także w otwartych komponentach shadow DOM. W osadzonych ramkach, np. z mapą, filmem albo płatnością, liczy kroki Tab, ale nie ocenia widoczności zaznaczenia. Pułapkę w ramce zgłasza jako prawdopodobną dopiero po 50 krokach. Przyciski opcji o tej samej nazwie oraz zakładki, menu i paski narzędzi obsługiwane strzałkami traktuje jako jeden przystanek Tab. Skok zaznaczenia w górę mierzy względem całej strony, a nie widocznego fragmentu.

## Odczytywanie raportu

Kliknij jedną z trzech liczb, żeby przejść do odpowiedniej kategorii. Sekcja **Od czego zacząć** wskazuje pierwszą grupę według pewności, wpływu i liczby wystąpień. Rozwiń grupę, żeby zobaczyć wskazówkę i miejsca na stronie. **Szczegóły techniczne** zawierają dane dla osoby, która będzie poprawiać kod. Link **Jak przebiegał skan?** prowadzi do opisu testów, listy zbadanych widoków i kryteriów poza ich zakresem.

* Otwórz `report.html` lokalnie. Znajdziesz tam dowody oraz wykaz kryteriów poza zakresem automatycznych testów.
* Przy każdym miejscu raport pokazuje zrzut ekranu. Wskazany element ma dwukolorowy obrys, a reszta strony jest przyciemniona. Obok jest zbliżenie elementu, wyrenderowane w większej rozdzielczości, a nie powiększone z pikseli. Zrzuty mają pierwsze trzy miejsca w każdej grupie, a skaner oznacza do 40 elementów na widok. Obrys istnieje tylko na czas zrzutu i nie wpływa na wyniki testów.
* [Schemat](docs/report.schema.json) definiuje format `report.json`. W katalogu `shots` są zrzuty z zaznaczeniem, a w katalogu `focus` obrazy kolejnych kontrolek. Zachowaj oba katalogi razem z raportem.
* `agent.md` to lista poprawek dla asystenta AI, który pracuje w repozytorium motywu lub sklepu, np. Claude Code albo Codex. Zawiera zasady pracy, adres strony, selektor, fragment HTML i ścieżki do zrzutów każdego miejsca. Zasady zabraniają nakładek dostępności, zmian w działaniu koszyka i kasy oraz pisania o zgodności z WCAG. Fragmenty HTML są pozbawione adresów e-mail, numerów telefonów i wartości pól. Przekazując plik zewnętrznej usłudze, wysyłasz jej te dane i zrzuty.
* `report.sarif` zawiera adresy URL i selektory. Pliki `declaration-pl.html` oraz `declaration-en.html` to szkice do weryfikacji.
* `confirmed` oznacza wykrycie przez test automatyczny, `likely` prawdopodobny problem, a `needs-review` potrzebę ręcznego sprawdzenia. Porównuj te same adresy i ustawienia. Zmiana selektora lub pominięcie strony może dać pozorną poprawę w `diff`.

Raporty mogą zawierać dane sklepu i zrzuty ekranu. Ogranicz do nich dostęp. Przed włączeniem CI sprawdź, kto może pobierać artefakty.

## Ścieżki

Korzystaj ze sklepu testowego. Ścieżka WooCommerce dodaje produkt do tymczasowego koszyka, otwiera klasyczną kasę i wypełnia trzy pola danymi testowymi. Nie składa zamówienia. Motywy z niestandardowymi kontrolkami mogą wymagać własnego pliku.

```sh
bun run fokus scan http://127.0.0.1:18764/ --journey woocommerce
bun run fokus record http://127.0.0.1:18764/ --goal "Dodaj produkt do koszyka i przejdź do kasy" --out droga.json
bun run fokus scan http://127.0.0.1:18764/ --journey droga.json
```

`record` wymaga modelu. Przesyła cel, historię działań, nazwy kontrolek i ścieżki adresów do skonfigurowanego API. Przejrzyj zapis przed odtworzeniem. Zwykły skan wykonuje wyłącznie kroki JSON. `blockedNames` rozszerza listę zabronionych nazw. Zabroniona fraza musi zaczynać słowo, więc „pay” blokuje „Pay now” i „PayPal”, ale nie „Display”. `maxSteps` ogranicza liczbę kroków.

```json
[
  {"action":"goto","url":"/"},
  {"action":"click","role":"link","name":"Kontakt","css":"#kontakt"},
  {"action":"assertUrl","url":"/kontakt/"},
  {"action":"waitFor","css":"form"},
  {"action":"fill","label":"E-mail","value":"test"},
  {"action":"press","key":"Tab"},
  {"action":"validate","css":"form"}
]
```

## Serwer MCP

Fokus może działać jako serwer MCP w asystencie AI, który zmienia kod sklepu: w Claude Code, Codex, VS Code, Cursor, Claude Desktop albo Gemini CLI. Asystent sam uruchamia skan, czyta wyniki ze zbliżeniami i po poprawce sprawdza, co się zmieniło. Serwer działa lokalnie, a raporty zapisuje w tym samym folderze co panel. Ocena AI jest w nim zawsze wyłączona, a zmienne `FOKUS_TOKEN` i `FOKUS_API_KEY` są usuwane przy starcie.

### Podłączenie

W panelu wybierz **Podłącz asystentów AI** (karta pojawia się też sama przy pierwszym uruchomieniu, jeśli Fokus znajdzie asystenta). Zaznacz programy, wpisz sklepy, które asystent może skanować, i wybierz **Podłącz Fokusa**. Panel potrzebuje pliku `fokus.exe` obok `Fokus-Start.exe`.

To samo robi polecenie, które najpierw pokazuje plan zmian i pyta o zgodę:

```powershell
.\dist\fokus.exe mcp install --domain sklep.pl --domain localhost:8080
.\dist\fokus.exe mcp install --only claude-code,cursor --yes
```

`--only` przyjmuje identyfikatory `claude-code`, `codex`, `vscode`, `cursor`, `claude-desktop` i `gemini`. Bez terminala zmiany zapisują się tylko z `--yes`. Program trafia do folderu danych Fokusa (`bin`), ustawienia serwera do `config.json` w tym samym folderze:

| System | Folder danych |
|---|---|
| Windows | `%LOCALAPPDATA%\Fokus` |
| macOS | `~/Library/Application Support/Fokus` |
| Linux | `$XDG_DATA_HOME/fokus`, domyślnie `~/.local/share/fokus` |

Przed pierwszą zmianą pliku ustawień asystenta Fokus zapisuje kopię `<plik>.fokus-kopia`. Pliku, którego nie umie odczytać (na przykład JSON z komentarzami), nie zmienia i podaje gotowy wpis do wklejenia. Po podłączeniu uruchom asystenta ponownie albo zacznij nową sesję. `fokus mcp uninstall` usuwa wpisy `fokus` z asystentów, a program i `config.json` zostawia.

### Narzędzia

- `scan_page` skanuje jedną stronę na komputerze albo telefonie i zwraca podsumowanie z grupami problemów. Z `compareWith` pokazuje też, co naprawiono, a co doszło. Skan dłuższy niż 200 sekund przechodzi w tło i zwraca `jobId`.
- `start_site_scan` uruchamia w tle skan listy adresów, mapy witryny albo ścieżki zakupowej WooCommerce i od razu zwraca `jobId`.
- `get_scan_status` podaje stan zadania i wynik po jego zakończeniu.
- `cancel_scan` przerywa trwający skan.
- `list_reports` wypisuje ostatnie raporty, także dla jednej domeny.
- `list_findings` wypisuje wyniki raportu po kolei, z filtrem pewności, reguły i adresu.
- `get_finding` zwraca szczegóły wyniku ze zbliżeniem i zrzutem całego widoku jako obrazem JPEG.
- `get_tab_order` zwraca kolejność, w jakiej klawisz Tab odwiedza elementy strony.

Serwer udostępnia też plik `agent.md` każdego raportu jako zasób `fokus://reports/<reportId>/agent.md` i polecenie `fix_accessibility`, które prowadzi asystenta przez skan, poprawki i ponowny skan.

### Domeny i potwierdzenia

Asystent skanuje bez pytania tylko domeny z listy `domains` w `config.json`. Serwer czyta ten plik raz, przy starcie, więc asystent nie poszerzy listy, edytując plik w trakcie sesji. Plik leży w folderze danych, poza repozytorium sklepu. O inny adres serwer pyta w oknie asystenta, a zgoda obowiązuje do końca sesji. Asystent, który nie umie zadać pytania, dostaje odmowę z nazwą pliku do uzupełnienia. Ścieżka WooCommerce zmienia koszyk sklepu, dlatego wymaga osobnego potwierdzenia nawet dla domeny z listy. Naraz trwa jeden skan.

### Ręczna konfiguracja

W przykładach `<FOKUS>` to ścieżka programu (`%LOCALAPPDATA%\Fokus\bin\fokus.exe`, na macOS i Linuksie `<folder danych>/bin/fokus`), a `<CONFIG>` to ścieżka `config.json`. W plikach JSON na Windows każdy `\` zapisz jako `\`.

- Claude Code: `claude mcp add --scope user fokus -- <FOKUS> mcp --config <CONFIG>`
- Codex: `codex mcp add fokus -- <FOKUS> mcp --config <CONFIG>` albo w `~/.codex/config.toml`:

  ```toml
  [mcp_servers.fokus]
  command = '<FOKUS>'
  args = ['mcp', '--config', '<CONFIG>']
  ```

- VS Code: `code --add-mcp '{"name":"fokus","command":"<FOKUS>","args":["mcp","--config","<CONFIG>"]}'`
- Cursor (`~/.cursor/mcp.json`), Gemini CLI (`~/.gemini/settings.json`) i Claude Desktop (`claude_desktop_config.json` w `%APPDATA%\Claude`, w wersji ze Sklepu Microsoft w `%LOCALAPPDATA%\Packages\Claude_*\LocalCache\Roaming\Claude`, na macOS w `~/Library/Application Support/Claude`; Claude Desktop nie ma wersji na Linuksa):

  ```json
  {
    "mcpServers": {
      "fokus": { "command": "<FOKUS>", "args": ["mcp", "--config", "<CONFIG>"] }
    }
  }
  ```

Przykładowy `config.json`: `{"domains": ["sklep.pl", "www.sklep.pl", "localhost:8080"]}`. Plik przyjmuje też pozostałe pola konfiguracji skanu, na przykład `language` i `maxPages`.

### macOS i Linux

Na macOS i Linuksie uruchom serwer z klonu repozytorium poleceniem `bun packages/cli/index.ts mcp --config <CONFIG>` albo zbuduj program `bun run build:cli` (powstaje `dist/fokus`). Polecenie `bun packages/cli/index.ts mcp install` podłącza asystentów do wersji z repozytorium, a `./dist/fokus mcp install` kopiuje program do folderu danych. Serwer korzysta z przeglądarki pobranej poleceniem `install-browser`, a bez niej z Google Chrome, Chromium albo Microsoft Edge.

## Opcjonalna ocena AI

Dla natywnego API Ollamy użyj `provider: "ollama"` i adresu zakończonego `/api/chat`. W tym trybie model otrzymuje schemat odpowiedzi, a limit oczekiwania na CPU wynosi 120 sekund. W [konfiguracji pomiaru](docs/eval.config.json) użyto lokalnego portu 18765.

Ustaw `judge.endpoint` na pełny URL usługi OpenAI-compatible lub Anthropic i podaj `judge.model`. Dla Anthropic ustaw `provider` na `anthropic`. Klucz trafia do zmiennej środowiskowej `FOKUS_API_KEY`. Zewnętrzny endpoint wymaga HTTPS i dodatniej stawki `costPerCall`. Ustaw `maxCost` w tej samej walucie i `maxCalls`. Limit kosztu korzysta z podanej przez Ciebie górnej granicy kosztu wywołania. Nie odczytuje rachunku dostawcy.

Model ocenia najpierw wyniki klawiatury i formularzy, potem obrazy, przyciski i linki. Po wyczerpaniu limitu albo gdy usługa nie odpowiada (brak połączenia, kod 401, 403 lub 404), skaner kończy ocenę AI na tej stronie. Zapisuje wtedy ostrzeżenie z liczbą elementów bez oceny i nie tworzy dla nich pustych wyników.

Flaga `--judge` lub `judge.enabled` włącza wysyłanie fragmentów treści, kontekstu i obrazów do wybranego modelu. Skaner usuwa wartości pól oraz maskuje typowe adresy e-mail i numery telefonów w tekście. Piksele na zrzutach mogą zawierać dane osobowe. Do oceny obrazów wybierz model wizyjny. Wyniki są przechowywane w `.fokus/cache`. Zobacz [ewaluację](docs/eval.md).

## WordPress

1. Umieść katalog `wp-plugin` jako `wp-content/plugins/fokus` i aktywuj wtyczkę. Wersje minimalne w nagłówku są robocze.
2. W panelu **Fokus** wygeneruj jednorazowy token i ustaw go lokalnie w zmiennej środowiskowej `FOKUS_TOKEN`. Do zdalnego skanu użyj HTTPS. Pomiń cache strony dla nagłówków `X-Fokus-Token` oraz `X-Fokus-Session`.
3. Uruchom skan, usuń zmienną z sesji i zaimportuj `report.json` w panelu. Limit pliku to 10 MiB lub niższy limit PHP.
4. Sprawdź źródło, treść przed zmianą i propozycję. Możesz ją edytować. Zatwierdź wybrane poprawki i wykonaj ponowny skan. Cofanie jest dostępne w dzienniku.

Wtyczka zapisuje teksty alternatywne, etykiety menu, poziomy nagłówków i treść pustych linków. Zmiany wspólnych mediów i menu mogą być widoczne w wielu miejscach. Koszyk, kasa i konto klienta nie przyjmują poprawek. Przy konflikcie lub zmianach HTML przez motyw popraw treść w edytorze.

## Testy i lokalny sklep

```sh
bun run check
bun test tests
bun run schema
docker compose run --rm cli
docker compose exec -T -u www-data wp sh /tests/phpunit.sh
bun scripts/wp-flow.ts
bun scripts/storefront.ts
docker compose down
```

Docker tworzy testowy WordPress pod `http://127.0.0.1:18764`. Login to `fokus`, a hasło to `local-test-only`. Nie wystawiaj tej instalacji do internetu. Skrypty zapisują i cofają zmiany w danych testowych. [GitHub Action](action/action.yml) uruchamia skan i zapisuje artefakty. [Workflow CI](.github/workflows/test.yml) zawiera przykład użycia.

## Stan projektu

Zobacz [specyfikację](projekt.md) oraz [decyzje M0–M6](docs/decisions). Nazwa, licencja rdzenia i minimalne wersje platformy wymagają potwierdzenia przed publikacją. Wtyczka używa GPL-2.0-or-later. Silnik axe-core jest wykorzystywany bez zmian na [MPL-2.0](docs/axe-core-LICENSE).
