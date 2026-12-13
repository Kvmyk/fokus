# Serwer MCP Fokusa: projekt

Stan: zatwierdzony. Data: 13 grudnia 2026.

## 1. Cel

Fokus ma być narzędziem dla harnessów AI (Claude Code, Codex, Cursor, VS Code z Copilotem, Claude Desktop, Gemini CLI), które poprawiają kod sklepu. Harness zleca pomiar, Fokus mierzy deterministycznie, a model harnessu ocenia wyniki i poprawia kod. Potem harness prosi o ponowny pomiar i widzi, czy problem zniknął.

Powód: badania i test Deque pokazują, że sam model w roli audytora ma precyzję ok. 50–65% i za każdym razem daje inne wyniki. Ten sam model korzystający z deterministycznego narzędzia ma wysoką precyzję i powtarzalne wyniki (podsumowanie w §4, źródła w §10). Fokus ma tu przewagę, której brakuje innym serwerom MCP: otwarty test klawiatury, etykiety pewności, zrzuty z zaznaczeniem i plik `agent.md`.

Serwer realizuje zasadę ze specyfikacji (§5): „kod mierzy, model ocenia, agent odkrywa”. Model nie steruje przeglądarką Fokusa. Wywołuje tylko pomiary.

## 2. Cele, nie-cele, anty-cele

**Cele**
- Agent w repozytorium motywu lub sklepu może zeskanować stronę, przejrzeć wyniki w kolejności ważności, obejrzeć zbliżenie elementu, poprawić kod i jednym wywołaniem sprawdzić, co się zmieniło.
- Wyniki są takie same jak z `fokus scan` dla tych samych ustawień. Serwer korzysta z tej samej funkcji `scan()`.
- Te same zabezpieczenia co w CLI: lista dozwolonych domen, blokada przycisków płatności w ścieżkach, brak zapisu czegokolwiek w sklepie.
- Działa lokalnie, bez kluczy API i bez wysyłania danych przez Fokusa gdziekolwiek. Dane trafiają tylko do modelu, którego używa harness.
- Podłączenie do harnessów zajmuje jedno kliknięcie w panelu albo jedno polecenie, także dla osoby bez wiedzy technicznej (§5.7).
- Wyniki mieszczą się w limitach hostów: Claude Code ostrzega powyżej 10 000 tokenów, domyślnie obcina na 25 000, a Claude Desktop kończy wywołanie po 240 s.

**Nie-cele (w tej wersji)**
- Narzędzia do klikania i wpisywania tekstu. Kto chce, żeby model sam obsługiwał stronę, łączy w harnessie Fokusa z Playwright MCP.
- Serwer zdalny (HTTP). Fokus musi uruchamiać lokalne Chromium i sięgać do `localhost`.
- Pakiet MCPB dla Claude Desktop, widok raportu w MCP Apps, zdolności (Abilities) we wtyczce WordPress. Są w §9.
- Ocena AI (warstwa 3) po stronie Fokusa. Oceniającym modelem jest model harnessu.

**Anty-cele (porażka, nawet jeśli działa)**
- Serwer pozwala modelowi otworzyć dowolny adres, np. panel routera w sieci lokalnej, i odczytać jego HTML.
- Teksty serwera sugerują zgodność z WCAG lub EAA.
- Opisy narzędzi wydają modelowi polecenia („zawsze”, „musisz”). Recenzja katalogu Anthropic traktuje to jako prompt injection.
- Serwer zapisuje na stdout cokolwiek poza protokołem, co psuje połączenie stdio.
- Wynik jednego wywołania zalewa kontekst modelu tysiącami pozycji.
- Fokus zmienia ustawienia innych programów bez zgody człowieka albo je psuje, np. nadpisuje cudze wpisy lub zostawia plik, którego harness nie potrafi odczytać.

## 3. Ograniczenia

- Specyfikacja projektu: warstwy 1 i 2 deterministyczne, nigdy „zgodne z WCAG”, nic nie zapisuje się w sklepie bez człowieka, ścieżki nie klikają płatności.
- Hosty: Claude Code przyjmuje dowolne polecenie stdio i obsługuje elicitation od wersji 2.1.76. Obrazy PNG i JPEG w wynikach narzędzi są pokazywane modelowi. Claude Desktop ma limit 240 s na wywołanie i ok. 150 000 znaków wyniku. Na stdio wywołanie bez odpowiedzi i bez postępu kończy się po 30 minutach.
- SDK: `@modelcontextprotocol/sdk` 1.32.2 (TypeScript), działa z zod 4, którego używa projekt. Importujemy tylko serwer i transport stdio, bez części HTTP.
- Kod rdzenia nie może używać API specyficznych dla Bun (specyfikacja §6). Serwer MCP może, tak jak `cli`.
- Elicitation nie wszędzie działa tak samo. Claude Code (od 2.1.76), Codex (od kwietnia 2026) i VS Code ją obsługują. W Cursorze zgłaszane są błędy, w tym zawieszanie się na Windows. W Claude Desktop obsługa nie jest potwierdzona. Dlatego główną drogą jest lista domen z podłączenia (§5.7), a elicitation tylko ją uzupełnia.
- Systemy (*decyzja właściciela*): Windows, macOS i Linux. Panel zostaje programem dla Windows, ale serwer MCP i wspólne moduły, których używa, działają na trzech systemach.

## 4. Rozważone podejścia

| Podejście | Ocena |
|---|---|
| **A. Serwer MCP wystawiający pomiary Fokusa** | **Wybrane.** Zgodne z zasadą „kod mierzy, model ocenia”. Mały koszt: cienka warstwa nad `scan()`. Pętlę, wybór modelu i zatwierdzanie działań zapewnia harness. Pasuje do istniejącego `agent.md`. |
| B. Własny agent we Fokusie, który klika po stronie i zapisuje sugestie | Odrzucone teraz. To wariant A ze specyfikacji (§5), odrzucony jako wolny, drogi i niepowtarzalny. Badania z 2026 r. dają takim agentom precyzję 41–64%. Wymagałby obsługi wywołań narzędzi w trzech rodzinach API, a modele lokalne radzą sobie z tym nierówno. Do tego jest podatny na prompt injection z treści strony. |
| C. Agent odkrywa nowe stany strony (menu, filtry, koszyk) i zapisuje je jako ścieżki | Później (§9). To rozszerzenie `fokus record`, a zwykły skan odtwarza takie ścieżki deterministycznie. |

W ramach A:

| Decyzja | Wybór | Odrzucone |
|---|---|---|
| Transport | stdio, polecenie `fokus mcp` w istniejącym `fokus.exe` | HTTP: wystawiałby skaner w sieci i nie sięgnąłby do `localhost` użytkownika. MCPB: później, dla Claude Desktop. |
| Długie skany | Zadanie w tle i odpytywanie stanu | Synchronicznie z postępem: Claude Desktop przerywa po 240 s. Rozszerzenie MCP tasks: nowe i nierówno obsługiwane. |
| Układ narzędzi | Jedno narzędzie na czynność (8 narzędzi) | Wyszukaj i wykonaj: potrzebne dopiero przy kilkudziesięciu czynnościach. |
| Podłączanie do harnessów | Wykrycie i jedno potwierdzenie (§5.7) | Ciche dopisywanie przy starcie: zmienia cudze ustawienia bez zgody. Tylko instrukcje w README: za trudne dla właściciela sklepu. MCPB: obsługuje tylko Claude Desktop. |

## 5. Decyzje

### 5.1 Uruchamianie i dystrybucja

- Nowe polecenie: `fokus mcp [--config PLIK] [--out KATALOG]`. Kod w nowym pakiecie `packages/mcp/`. Polecenie trafia do `usage` w `packages/cli/index.ts`.
- `--config` przyjmuje ten sam plik co `fokus scan` (`configSchema`). Bez `--config` lista domen jest pusta i każda domena wymaga zatwierdzenia (§5.3).
- Przy starcie serwer usuwa `FOKUS_TOKEN` i `FOKUS_API_KEY` ze środowiska, tak jak panel. Pole `judge` z konfiguracji jest ignorowane.
- Wyszukiwanie przeglądarki przenosimy z `packages/desktop/index.ts` do wspólnego modułu, z gałęzią dla każdego systemu. Kolejność: `FOKUS_BROWSER`, Chromium z Playwright, potem zainstalowany Edge lub Chrome w typowych miejscach (Windows: `Program Files` i `%LOCALAPPDATA%`; macOS: `/Applications`; Linux: `google-chrome`, `chromium` i `microsoft-edge` w `PATH`). Bez przeglądarki narzędzia zwracają błąd z podpowiedzią `fokus install-browser`.
- Logi tylko na stderr. Żaden kod wywoływany przez serwer nie może pisać na stdout. Test to sprawdza (§7).
- Uruchomienie na macOS i Linuksie: `bun packages/cli/index.ts mcp` z klonu repozytorium albo program zbudowany przez `bun run build:cli` na danym systemie. Gotowy program jest dziś tylko dla Windows. Budowniczy poprawia `build:cli`, żeby nazwa pliku pasowała do systemu.
- README dostaje sekcję „Serwer MCP”. Na początku opisuje podłączenie jednym kliknięciem (§5.7). Potem podaje ręczną konfigurację na wypadek, gdyby podłączenie się nie udało, dla Windows, macOS i Linuksa: Claude Code (`claude mcp add`), Claude Desktop (`claude_desktop_config.json`), Codex (`config.toml`), VS Code (`.vscode/mcp.json`), Cursor (`.cursor/mcp.json`) i Gemini CLI (`~/.gemini/settings.json`). Dokładne formaty budowniczy sprawdza w dokumentacji tych narzędzi w dniu budowy.

### 5.2 Raporty

- Domyślny katalog raportów zależy od systemu i pochodzi ze wspólnej funkcji, z której korzysta też panel:
  - Windows: `%LOCALAPPDATA%\Fokus\Raporty`, ten sam co w panelu, więc raporty z MCP pojawiają się w „Moich raportach”,
  - macOS: `~/Library/Application Support/Fokus/Raporty`,
  - Linux: `$XDG_DATA_HOME/fokus/raporty`, zapasowo `~/.local/share/fokus/raporty`.

  `--out` zmienia katalog.
- Każdy skan to nowy folder `<data>-<host>-<losowy sufiks>`, jak w panelu (`mkdtemp`). Identyfikator raportu (`reportId`) to nazwa folderu.
- Obok `report.json` serwer zapisuje `scan.json`: narzędzie, adres, opcje (`viewport`, `pages`, `journey`), czas startu, wersja Fokusa. Korzystają z niego `list_reports` i porównania.
- Narzędzia nigdy nie przyjmują ścieżek. `reportId` musi pasować do `^[0-9A-Za-z._-]{1,120}$` i wskazywać folder bezpośrednio w katalogu raportów. Inaczej narzędzie zwraca błąd.
- Bez automatycznego usuwania starych raportów, jak w panelu.

### 5.3 Domeny i zatwierdzanie przez człowieka

- Dozwolone hosty to `config.domains` oraz hosty zatwierdzone przez użytkownika w bieżącej sesji serwera. Adres z argumentu narzędzia nigdy sam nie rozszerza listy.
- Jeśli host spoza listy, a klient obsługuje elicitation (`clientCapabilities.elicitation`), serwer pyta użytkownika: „Fokus chce otworzyć <host> w lokalnej przeglądarce i zapisać zrzuty ekranu w <katalog>. Zezwolić w tej sesji?”. Akceptacja dodaje host i jego wariant z `www` albo bez, według reguły `hosts()` z panelu. Zatwierdzenia nie są zapisywane na dysku.
- Bez obsługi elicitation albo po odmowie narzędzie zwraca błąd skierowany do człowieka: poproś użytkownika o zatwierdzenie albo o dopisanie domeny do `domains` w pliku podanym w `--config` i ponowne uruchomienie serwera. Po podłączeniu z §5.7 tym plikiem jest `config.json` w katalogu danych Fokusa, a domenę można dodać także w panelu.
- *Decyzja autora projektu:* plik konfiguracji jest czytany tylko przy starcie serwera. Model, który zmieni plik, nie rozszerzy listy w trwającej sesji. Przy starcie serwer wypisuje listę domen na stderr. README zaleca trzymanie pliku konfiguracji poza repozytorium, w którym pracuje agent. Inaczej zmiana wprowadzona przez model zadziała po najbliższym restarcie, którego człowiek może nie zauważyć.
- Przekierowanie na inny host kończy skan błędem z nazwą tego hosta, jak dziś w silniku. Ponowna próba przechodzi przez tę samą ścieżkę zatwierdzenia.
- `localhost` i adresy prywatne traktujemy jak każdy host: wymagają konfiguracji albo zatwierdzenia.
- *Decyzja autora projektu:* ścieżka WooCommerce dodaje produkt do koszyka i wpisuje dane testowe w polach zamówienia, nigdy go nie składając. Dlatego każde wywołanie z `journey` wymaga osobnego potwierdzenia przez elicitation, z opisem tych skutków i nazwą hosta. Bez obsługi elicitation ścieżka działa tylko na hostach z `config.domains`. Zatwierdzenie samej domeny nie wystarcza. Potwierdzenie w oknie elicitation działa niezależnie od zgód na narzędzia w harnessie.

### 5.4 Wykonanie skanów

- Jeden skan naraz w całym serwerze, bo Chromium jest ciężkie. Drugie żądanie w trakcie skanu dostaje błąd z identyfikatorem trwającego zadania i podpowiedzią (`get_scan_status`, `cancel_scan`).
- *Decyzja autora projektu:* każdy skan jest zadaniem w tle. `scan_page` uruchamia zadanie dla jednej strony (`maxPages: 1`, `concurrency: 1`) i czeka na nie najwyżej 200 s od początku wywołania, licząc też czas zatwierdzania domeny. To mniej niż 240 s w Claude Desktop. Jeśli skan skończy się wcześniej, wynik jest pełny. Na sklepie testowym trwa to ok. 10–20 s na widok. Jeśli nie, narzędzie zwraca `state: "running"` i `jobId`, a skan trwa dalej i można go śledzić przez `get_scan_status`. Limit samego zadania to 300 s na każdą parę strona i widok, jak w panelu.
- `start_site_scan` uruchamia zadanie i od razu zwraca `jobId`. Stan zadań jest w pamięci procesu i znika po restarcie serwera, ale raporty zostają na dysku.
- Postęp: `onProgress` z `scan()` zamieniamy na `notifications/progress`, gdy klient przyśle `progressToken`. Etapy: wczytanie, reguły, klawiatura, okna dialogowe, raport. Liczba kroków Tab trafia do opisu postępu.
- Przerwanie: sygnał przerwania z SDK przekazujemy do `scan()` (`opts.signal`).

### 5.5 Rozmiar i język wyników

- Każde narzędzie zwraca `structuredContent` zgodny z `outputSchema` oraz ten sam JSON jako tekst dla hostów, które nie czytają danych strukturalnych.
- Limity: `scan_page` pokazuje do 15 grup wyników, po 5 identyfikatorów na grupę. `list_findings` zwraca domyślnie 20, najwyżej 50 pozycji. `get_finding` obcina HTML do 2000 znaków, a kolejność Tab do 20 kroków. `get_tab_order` zwraca do 100 kroków. Każde obcięcie jest opisane w wyniku („pokazano 20 z 143”).
- Opisy narzędzi i instrukcje serwera po angielsku. Teksty wyników (tytuł, porada, komunikat) w języku z `config.language`, domyślnie po polsku, tymi samymi funkcjami co raport (`guidance`, `groups`).
- HTML i uwagi przechodzą przez `redact` z `core`. Pola z treścią strony (`html`, `name`, `note`, `message` z warstwy 3) są w schemacie opisane jako treść strony, a nie polecenia.

### 5.6 Adnotacje i błędy

- Każde narzędzie ma `title`, `readOnlyHint`, `destructiveHint`, `idempotentHint` i `openWorldHint`. Narzędzia skanujące mają `openWorldHint: true`. `start_site_scan` ma `readOnlyHint: false`, bo ścieżka WooCommerce dodaje produkt do koszyka w sklepie. `cancel_scan` ma `readOnlyHint: false` i `destructiveHint: false`. Pozostałe narzędzia są tylko do odczytu. Zapis raportu w katalogu raportów nie liczy się jako zmiana w środowisku użytkownika.
- Błędy to wyniki z `isError: true` i podpowiedzią następnego kroku, nie wyjątki zrywające połączenie. Przykłady: nieznany `reportId` (podpowiedź: `list_reports`), domena spoza listy, brak przeglądarki (podpowiedź: `fokus install-browser`), skan w toku.

### 5.7 Podłączanie do harnessów jednym kliknięciem

*Prośba właściciela:* Fokus ma się sam skonfigurować we wszystkich harnessach. *Decyzja autora projektu:* Fokus sam wykrywa harnessy i przygotowuje wpisy, ale zapisuje je dopiero po jednym potwierdzeniu człowieka. Nie robi tego po cichu przy starcie. Powody:
- Zmiana ustawień innych programów bez pytania podważa zaufanie i przypomina działanie złośliwego oprogramowania.
- Jeden błąd w `~/.codex/config.toml` wyłącza naraz Codex CLI, rozszerzenie IDE i aplikację.

**Gdzie to się dzieje**
- **Panel.** Przy pierwszym uruchomieniu panel pokazuje kartę „Asystenci AI”. Karta zawiera:
  - listę wykrytych harnessów, wszystkie zaznaczone,
  - pole „Sklepy, które asystent może skanować”, wypełnione hostami ostatnio skanowanego sklepu według reguły `hosts()`,
  - przycisk „Podłącz Fokusa”.

  „Nie teraz” chowa kartę. Decyzja jest zapisana w katalogu danych Fokusa, a karta zostaje dostępna z instrukcji panelu. Po podłączeniu panel pokazuje wynik dla każdego harnessu i następny krok, np. „Uruchom ponownie Claude Desktop”. Akcja ma te same zabezpieczenia co pozostałe akcje panelu. Wygląd karty dopasowujemy do obecnego panelu.
- **CLI.** `fokus mcp install [--domain HOST]... [--only LISTA] [--yes]` wypisuje plan: harness, plik albo polecenie i wpis. Potem pyta o potwierdzenie. Bez terminala i bez `--yes` tylko wypisuje plan i nic nie zmienia. `fokus mcp uninstall` usuwa wpisy Fokusa.

**Co się dzieje po potwierdzeniu**
1. **Program trafia do stałego miejsca:**
   - Windows: `%LOCALAPPDATA%\Fokus\bin\fokus.exe`,
   - macOS: `~/Library/Application Support/Fokus/bin/fokus`,
   - Linux: `~/.local/share/fokus/bin/fokus`.

   Wpisy w harnessach wskazują ten plik, więc przeniesienie albo usunięcie pobranego pliku niczego nie psuje. Z klonu repozytorium (bez kompilacji) wpis wskazuje bezwzględne ścieżki do `bun` i `packages/cli/index.ts`. Ponowne podłączenie podmienia program także wtedy, gdy harness go używa. Na Windows działającego programu nie da się nadpisać (tak jak przy `Fokus-Start.exe`), ale można zmienić jego nazwę. Dlatego stary plik dostaje inną nazwę i jest usuwany przy następnym uruchomieniu.
2. **Plik konfiguracji serwera** `config.json` powstaje w katalogu danych Fokusa, obok raportów. Zawiera domeny z formularza albo z `--domain`. Jeśli plik już istnieje, zostaje, a nowe domeny są do niego dopisywane. Plik leży poza repozytoriami, w których pracują agenci (§5.3). Wpis w harnessie to `<program> mcp --config <ten plik>`.
3. **Wpis `fokus`** trafia do każdego wybranego harnessu w sposób podany w tabeli.

| Harness | Jak go wykrywamy | Jak zapisujemy wpis |
|---|---|---|
| Claude Code | `claude` w `PATH` | `claude mcp add --scope user fokus -- <program> mcp --config <plik>` (wszystkie projekty użytkownika) |
| Codex (CLI, rozszerzenie IDE, aplikacja) | `codex` w `PATH` albo folder `~/.codex` | `codex mcp add fokus -- <program> mcp --config <plik>`. Bez CLI dopisujemy tabelę `[mcp_servers.fokus]` na końcu `~/.codex/config.toml`, tylko jeśli jej tam nie ma. Ścieżki zapisujemy jako literały TOML w apostrofach. |
| VS Code (Copilot) | `code` albo `code-insiders` w `PATH` | `code --add-mcp '{"name":"fokus","command":…,"args":[…]}'` (profil użytkownika) |
| Cursor | folder `~/.cursor` | scalenie wpisu `mcpServers.fokus` w `~/.cursor/mcp.json` |
| Claude Desktop | folder konfiguracji: Windows `%APPDATA%\Claude` oraz wariant ze Sklepu Microsoft w `%LOCALAPPDATA%\Packages\Claude_*\LocalCache\Roaming\Claude`, macOS `~/Library/Application Support/Claude` | scalenie `mcpServers.fokus` w `claude_desktop_config.json`, potem informacja o pełnym restarcie aplikacji |
| Gemini CLI | `gemini` w `PATH` albo folder `~/.gemini` | `gemini mcp add --scope user fokus <program> mcp --config <plik>`. Bez CLI scalenie w `~/.gemini/settings.json`. |

**Zasady zapisu**
- Jeśli harness ma własne polecenie do dodawania serwerów, Fokus używa tego polecenia zamiast edytować pliki. Format i miejsce pliku zna wtedy sam harness.
- Pliki edytujemy przez scalenie: zmienia się tylko wpis `fokus`, reszta pliku zostaje bez zmian. Pliku, którego nie da się odczytać jako JSON (np. z komentarzami), nie ruszamy. Taki harness dostaje oznaczenie „pominięty” i gotowy fragment do wklejenia.
- Przed pierwszą zmianą pliku powstaje kopia `<plik>.fokus-kopia`, tylko raz i bez nadpisywania. Zapis jest atomowy: najpierw plik tymczasowy w tym samym folderze, potem zmiana nazwy.
- Ponowne podłączenie aktualizuje wpis i nie tworzy duplikatów.
- `uninstall` usuwa tylko wpisy `fokus`: poleceniem `mcp remove` danego harnessu albo przez scalenie pliku. VS Code nie ma polecenia usuwania, więc usuwamy klucz `servers.fokus` z pliku `mcp.json` profilu użytkownika (`%APPDATA%\Code\User`, `~/Library/Application Support/Code/User`, `~/.config/Code/User`), jeśli plik da się odczytać jako JSON. Jeśli nie, wyświetlamy instrukcję usunięcia w VS Code. Program, `config.json` i raporty zostają.
- Harnessów, których nie wykryto, Fokus nie rusza. Harnessy spoza tabeli konfiguruje się ręcznie według README.

## 6. Interfejs

### 6.1 Narzędzia

1. **`scan_page`**: skanuje jedną stronę (reguły, klawiatura, okna dialogowe, zrzuty z zaznaczeniem).
   - Wejście: `url` (http/https), `viewport` (`desktop` 1280×800 albo `mobile` 390×844, opcjonalnie, domyślnie widoki z konfiguracji), `compareWith` (opcjonalny `reportId` wcześniejszego raportu).
   - Wyjście: `state` (`done` albo `running`). Przy `running` jest tylko `jobId`, a dalszy wynik daje `get_scan_status`. Przy `done`:
     - `reportId`, `url`, `summary` (`confirmed`, `likely`, `needsReview`), `warnings`,
     - `groups[]`: `ruleId`, `title`, `certainty`, `wcag[]`, `count`, `findingIds[]`. Kolejność jak w raporcie: pewność, wpływ, liczba miejsc,
     - `untestedCriteria` (liczba), `files` (bezwzględne ścieżki do `report.html` i `agent.md`).
     - Z `compareWith` dochodzi `diff`: `resolved[]` i `new[]` (do 30 pozycji: `id`, `ruleId`, `title`, `url`, `selector`) oraz `unchanged` (liczba). Do tego uwaga, że zmiana selektora wygląda jak para „rozwiązany + nowy”.
   - Adnotacje: tylko odczyt, idempotentne, świat zewnętrzny.
2. **`start_site_scan`**: uruchamia w tle skan wielu stron albo ścieżki.
   - Wejście: `url`, `pages` (`sitemap` albo lista adresów, najwyżej `config.maxPages`), `journey` (`woocommerce`, opcjonalnie), `viewport`, `compareWith`.
   - Wyjście: `jobId`.
   - Adnotacje: nie tylko odczyt, niedestrukcyjne, nieidempotentne, świat zewnętrzny.
3. **`get_scan_status`**: stan zadania w tle.
   - Wejście: `jobId`.
   - Wyjście: `state` (`running`, `done`, `failed`, `cancelled`), `stage`, `pagesDone`, `pagesTotal`, `tabs`, `error`. Po zakończeniu to samo co `scan_page`.
4. **`cancel_scan`**: przerywa zadanie w tle.
   - Wejście: `jobId`.
   - Wyjście: końcowy stan zadania.
5. **`list_reports`**: ostatnie raporty z katalogu raportów.
   - Wejście: `limit` (1–50, domyślnie 10), `url` (opcjonalny filtr po hoście).
   - Wyjście: `reportId`, `url`, `createdAt`, `summary`, `kind` (`page` albo `site`).
6. **`list_findings`**: wyniki z raportu.
   - Wejście: `reportId`, filtry `certainty`, `ruleId`, `url`, `limit` (1–50, domyślnie 20), `offset`.
   - Wyjście: `total`, `offset`, `items[]`: `id`, `ruleId`, `certainty`, `severity`, `title`, `message`, `url`, `journeyStep`, `selector`, `hasScreenshots`.
7. **`get_finding`**: szczegóły jednego wyniku z obrazami.
   - Wejście: `reportId`, `findingId` (64 znaki szesnastkowe), `images` (`zoom`, `both` albo `none`, domyślnie `zoom`).
   - Wyjście:
     - tytuł i porada z `guidance`, `ruleId`, WCAG, EN 301 549, pewność, wpływ, adres, krok ścieżki, selektor,
     - HTML, uwagi, kolejność Tab, propozycja zmiany treści, ścieżki plików.
     - Obrazy jako treść `image/jpeg`: zbliżenie, przy `both` także widok strony. Przy `kbd:focus-visible` także para PNG „bez fokusu / po Tab”.
8. **`get_tab_order`**: kolejność zatrzymań klawisza Tab na zbadanej stronie.
   - Wejście: `reportId`, `page` (indeks z `report.pages`, domyślnie 0).
   - Wyjście: adres, krok ścieżki, widok i lista kroków: `name`, `role`, `selector`, `y`.

### 6.2 Zasoby i polecenie

- Zasób z szablonem `fokus://reports/{reportId}/agent.md` (`text/markdown`). Lista zwraca ostatnie raporty.
- Polecenie (prompt) `fix_accessibility` z argumentem `url`. Treść opisuje przebieg pracy: `scan_page`, przegląd i `get_finding`, poprawki w kodzie źródłowym, `scan_page` z `compareWith`. Zasady pracy pochodzą z tych samych stałych co `agent.md`, więc jest jedno źródło tekstu.

### 6.3 Instrukcje serwera

Krótki opis faktów (do ok. 120 słów, po angielsku), bez poleceń:
- co mierzy Fokus,
- co znaczą `confirmed`, `likely` i `needs-review`,
- że wyniki nie są dowodem zgodności,
- że raporty powstają w katalogu raportów,
- typowy przebieg: skan, szczegóły, poprawka, skan z `compareWith`.

## 7. Testy i kryteria odbioru

Testy w `tests/mcp.test.ts` z klientem z SDK. Transport w pamięci do testów logiki, a jeden test uruchamia `fokus mcp` przez stdio. Strony testowe z `fixtures/` serwuje lokalny serwer, jak w pozostałych testach.

- Lista narzędzi: 8 narzędzi, nazwy do 64 znaków, każde z kompletem adnotacji.
- `scan_page` na stronie testowej zwraca `reportId`, liczby i grupy, a pliki istnieją.
- `list_findings` stronicuje poprawnie.
- `get_finding` zwraca obraz `image/jpeg` i nie przekracza limitów z §5.5.
- `compareWith`: serwer testowy zmienia stronę między skanami, a `diff.resolved` zawiera poprawiony wynik.
- Domena spoza listy:
  - klient bez elicitation dostaje błąd z instrukcją,
  - klient z elicitation po akceptacji skanuje,
  - po odmowie dostaje błąd.
- Drugi skan w trakcie pierwszego dostaje błąd z `jobId`. `cancel_scan` kończy zadanie stanem `cancelled`.
- `scan_page`, gdy skan przekroczy czas oczekiwania (w teście skrócony), zwraca `state: "running"` i `jobId`, a `get_scan_status` później zwraca pełny wynik.
- `start_site_scan` z `journey`:
  - klient z elicitation po potwierdzeniu uruchamia ścieżkę, a po odmowie dostaje błąd,
  - klient bez elicitation uruchamia ścieżkę tylko na hoście z `config.domains`.
- Niepoprawny `reportId` (np. `..\\..`) daje błąd bez dostępu do dysku poza katalogiem raportów.
- Przez stdio na stdout trafiają wyłącznie komunikaty JSON-RPC. Ten test działa też w CI na Linuksie.
- Funkcje wyboru katalogu raportów i przeglądarki mają testy jednostkowe dla trzech systemów, z podstawionymi zmiennymi środowiskowymi i nazwą systemu.
- Lista zasobów i polecenie `fix_accessibility` są dostępne.
- Podłączanie (§5.7) testujemy na podstawionym katalogu domowym. Zmienne `HOME`, `USERPROFILE`, `APPDATA`, `LOCALAPPDATA` i `XDG_*` wskazują folder tymczasowy, a w `PATH` są atrapy `claude`, `codex`, `code` i `gemini`, które zapisują swoje argumenty. Sprawdzamy, że:
  - bez potwierdzenia nic się nie zmienia,
  - scalenie zachowuje inne serwery i ustawienia, a drugie podłączenie nie tworzy duplikatu,
  - plik, którego nie da się odczytać, zostaje nietknięty i trafia do raportu jako „pominięty”,
  - kopia zapasowa powstaje raz,
  - tabela Codex jest dopisywana tylko wtedy, gdy jej brak,
  - `uninstall` usuwa tylko wpisy `fokus`,
  - `config.json` dostaje domeny i zachowuje te, które już w nim były,
  - akcja panelu zwraca wykryte harnessy i po potwierdzeniu robi to samo co `fokus mcp install`.

Odbiór ręczny podłączenia: podłączenie z panelu na Windows z zainstalowanymi harnessami. Po restarcie każdy z nich widzi narzędzia Fokusa, a `uninstall` przywraca pliki do stanu sprzed podłączenia, z dokładnością do formatowania.

Odbiór ręczny serwera: Claude Code z serwerem i lokalnym sklepem z `compose.yaml`. Polecenie „popraw dostępność strony głównej” prowadzi do skanu, odczytu wyników ze zbliżeniem i ponownego skanu z porównaniem. Wszystkie dotychczasowe testy przechodzą, a `fokus scan` daje te same wyniki co przed zmianą.

## 8. Do decyzji budowniczego

- Wewnętrzny podział `packages/mcp/` (serwer, narzędzia, zadania, zatwierdzanie domen).
- Dokładne brzmienie opisów narzędzi i instrukcji, w granicach §2 i §6.3.
- Dokładne kształty schematów, w granicach §6.1.
- Czy wyszukiwanie przeglądarki trafi do `engine` czy do osobnego małego modułu.
- Wersja SDK w obrębie 1.x, o ile działa z zod 4 i kompilacją `bun build --compile`.
- Dokładne polecenia, ścieżki i formaty z tabeli w §5.7, sprawdzone w dokumentacji każdego harnessu w dniu budowy. Ścieżkę Claude Desktop ze Sklepu Microsoft potwierdza tylko jedno źródło spoza Anthropic.
- Program, który rejestruje panel: `fokus.exe` leżący obok `Fokus-Start.exe` albo sam `Fokus-Start.exe` w trybie `mcp`. Drugi wariant daje jeden plik do pobrania, ale budowniczy musi najpierw sprawdzić, że program zbudowany z `--windows-hide-console` działa jako serwer stdio.
- Budowa listy harnessów w kodzie. Dodanie kolejnego harnessu ma wymagać jednego opisu.

## 9. Później

- Pakiet MCPB dla Claude Desktop (serwer w postaci gotowego programu).
- Widok raportu w czacie przez MCP Apps.
- Zdolności tylko do odczytu we wtyczce WordPress przez Abilities API i MCP Adapter: lista propozycji zmian i link do zatwierdzenia w panelu. Zatwierdzanie zostaje w panelu WordPress.
- Rozszerzenie MCP tasks zamiast odpytywania, gdy hosty je obsłużą.
- Wariant C z §4: agent odkrywa stany strony i zapisuje je jako ścieżki.
- Kolejne harnessy w §5.7, np. Windsurf, Zed, JetBrains i Cline, oraz linki instalacyjne Cursora i VS Code w README. Link Cursora był według zgłoszeń na forum zepsuty.

## 10. Źródła

- Deque, „Get predictable results using Claude for accessibility testing”: sam Claude 43% wykrytych błędów przy precyzji 64%, a liczba zgłoszeń wahała się od 9 do 29 między uruchomieniami. Claude z deterministycznym narzędziem miał precyzję 100% i stałe 18 zgłoszeń. Jedna aplikacja, raport producenta. https://www.deque.com/get-predictable-results-using-claude-for-accessibility-testing/
- A11yLTLNav (arXiv 2609.17959): agent miał precyzję 57,2%, a metoda bez LLM 88,7%. https://arxiv.org/html/2609.17959v1
- LLM Based Web Accessibility Repair (arXiv 2605.27716): agent miał precyzję 0,50 przy czułości 0,94. Iteracyjne poprawki zwiększały koszt o 52%. https://arxiv.org/html/2605.27716v1
- InterA11y (arXiv 2610.39488): narzędzia interaktywne obniżyły odsetek fałszywych wyników z 26,7% do 9,4%, ale dodały 19 przeoczeń. https://arxiv.org/html/2610.39488v1
- Limity Claude Code dla MCP (wyniki, obrazy, czas): https://code.claude.com/docs/en/mcp
- Limity Claude Desktop i MCPB: https://claude.com/docs/connectors/building/mcpb
- Dodawanie serwerów MCP: Codex https://developers.openai.com/codex/mcp, VS Code https://code.visualstudio.com/docs/copilot/customization/mcp-servers, Cursor https://cursor.com/docs/context/mcp, Claude Desktop https://modelcontextprotocol.io/docs/develop/connect-local-servers, Gemini CLI https://www.geminicli.com/docs/tools/mcp-server
- Elicitation w Cursorze na Windows: https://forum.cursor.com/t/mcp-elicitation-create-hangs-agent-on-windows-in-cursor-3-10-20-but-works-on-macos/165391
- WordPress MCP Adapter: https://developer.wordpress.org/news/2026/02/from-abilities-to-ai-agents-introducing-the-wordpress-mcp-adapter/
