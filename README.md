Fokus skanuje strony w Chromium, wykrywa problemy dostępności i pozwala zatwierdzać poprawki treści w WordPressie.
Nie zastępuje audytu dostępności ani decyzji człowieka i nie wprowadza poprawek bez zatwierdzenia.

# Fokus

Projekt jest w fazie MVP. Rdzeń działa lokalnie. AI jest domyślnie wyłączona. Wtyczka nie dodaje skryptów do stron odwiedzających.

## Najprostszy start na Windows

1. W folderze `dist` kliknij dwukrotnie **Fokus-Start.exe**. Panel otworzy się w przeglądarce.
2. Wpisz adres strony i wybierz **Skanuj stronę**. Możesz też wybrać **Wypróbuj na przykładzie**, bez podawania adresu.
3. Przeczytaj wskazówki i kliknij **Otwórz raport**. Przycisk **Moje raporty** otwiera folder wszystkich skanów.

Panel sprawdza jedną stronę. Ładuje tylko zasoby z podanego hosta, co może wpłynąć na wygląd strony. Jeśli sklep przekierowuje na inny adres, wklej adres po przekierowaniu. Panel nie włącza AI ani nie wymaga konfiguracji WordPressa. Działa lokalnie z zainstalowanym Chromium, Microsoft Edge lub Google Chrome.

Raporty i zrzuty pozostają w `%LOCALAPPDATA%\Fokus\Raporty`. Zamknij kartę po zakończeniu skanu. Lokalny proces kończy pracę po około trzech minutach bez połączenia. Ponowne otwarcie programu uruchamia nową sesję.

Budowanie panelu ze źródeł na Windows wymaga zainstalowania zależności opisanych niżej i wykonania `bun run build:desktop`.

## Skan z wiersza poleceń

W systemie Windows możesz uruchomić skompilowany program `dist\fokus.exe` zamiast `bun run fokus`. Przykładowe polecenie dla uruchomionego sklepu testowego

```powershell
.\dist\fokus.exe scan http://127.0.0.1:18764/ --config fokus.config.example.json --journey woocommerce
```

Aby samodzielnie zbudować program ze źródeł, wykonaj po instalacji zależności `bun build packages/cli/index.ts --compile --outfile dist/fokus.exe`. Do instalacji przeglądarki potrzebny jest Bun.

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

## Odczytywanie raportu

Kliknij jedną z trzech liczb, żeby przejść do odpowiedniej kategorii. Sekcja **Od czego zacząć** wskazuje pierwszą grupę według pewności, wpływu i liczby wystąpień. Rozwiń grupę, żeby zobaczyć wskazówkę i miejsca na stronie. **Szczegóły techniczne** zawierają dane dla osoby, która będzie poprawiać kod. Link **Jak przebiegał skan?** prowadzi do opisu testów, listy zbadanych widoków i kryteriów poza ich zakresem.

* Otwórz `report.html` lokalnie. Znajdziesz tam dowody oraz wykaz kryteriów poza zakresem automatycznych testów.
* [Schemat](docs/report.schema.json) definiuje format `report.json`. W katalogu `focus` znajdują się obrazy kolejnych kontrolek. Zachowaj ten katalog razem z raportem.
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

`record` wymaga modelu. Przesyła cel, historię działań, nazwy kontrolek i ścieżki adresów do skonfigurowanego API. Przejrzyj zapis przed odtworzeniem. Zwykły skan wykonuje wyłącznie kroki JSON. `blockedNames` rozszerza listę zabronionych nazw. `maxSteps` ogranicza liczbę kroków.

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

## Opcjonalna ocena AI

Dla natywnego API Ollamy użyj `provider: "ollama"` i adresu zakończonego `/api/chat`. W tym trybie model otrzymuje schemat odpowiedzi, a limit oczekiwania na CPU wynosi 120 sekund. W [konfiguracji pomiaru](docs/eval.config.json) użyto lokalnego portu 18765.

Ustaw `judge.endpoint` na pełny URL usługi OpenAI-compatible lub Anthropic i podaj `judge.model`. Dla Anthropic ustaw `provider` na `anthropic`. Klucz trafia do zmiennej środowiskowej `FOKUS_API_KEY`. Zewnętrzny endpoint wymaga HTTPS i dodatniej stawki `costPerCall`. Ustaw `maxCost` w tej samej walucie i `maxCalls`. Limit kosztu korzysta z podanej przez Ciebie górnej granicy kosztu wywołania. Nie odczytuje rachunku dostawcy.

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
