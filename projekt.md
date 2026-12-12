\# Fokus — otwarty skaner i naprawiacz dostępności dla sklepów internetowych



> Nazwa robocza. Przed publikacją sprawdzić dostępność nazwy (npm, GitHub, wordpress.org).

> Dokument jest specyfikacją dla agenta, który będzie budował projekt. Oznaczenia:

> \*\*\[decyzja]\*\* — ustalone z właścicielem projektu, nie zmieniać bez pytania;

> \*\*\[propozycja]\*\* — sensowny domyślny wybór, agent może go zmienić, jeśli ma powód (i zapisać ten powód).



\---



\## 1. Po co to jest



Od 28 czerwca 2025 r. Europejski Akt o Dostępności (EAA), w Polsce wdrożony ustawą z 26 kwietnia 2024 r. (tzw. Polski Akt o Dostępności, PAD), wymaga, żeby sklepy internetowe obsługujące konsumentów były dostępne dla osób z niepełnosprawnościami. Standardem odniesienia jest norma EN 301 549 (wersja v4.1.1 opiera się na WCAG 2.2 AA). Większość sklepów tego nie spełnia.



Na rynku są dwa rodzaje narzędzi i oba mają lukę:



\- \*\*Skanery automatyczne\*\* (np. axe-core) wykrywają tylko część problemów (axe-core deklaruje średnio ok. 57%). Pomijają obsługę klawiaturą, kolejność fokusu, okna modalne i sens tekstów alternatywnych.

\- \*\*Overlaye\*\* (widżety JS poprawiające stronę w przeglądarce gościa) nie naprawiają źródła. FTC ukarała accessiBe za obietnice zgodności, a firmy z takimi widżetami nadal są pozywane.



\*\*Fokus\*\* to narzędzie open source, które:



1\. skanuje sklep warstwowo: kod deterministyczny, potem skrypty obsługujące stronę klawiaturą jak człowiek, a na końcu ocena modelu AI tam, gdzie potrzebny jest osąd;

2\. przypisuje każdy problem do jego źródła (treść w bazie, szablon, inna wtyczka, nieznane);

3\. proponuje poprawki treści, które właściciel zatwierdza i które zapisują się na stałe w CMS (nie w przeglądarce gościa);

4\. uczciwie raportuje, czego nie umie naprawić ani rozstrzygnąć.



\*\*\[decyzja]\*\* Projekt jest w pełni open source i niekomercyjny. Nie projektujemy wersji płatnej, kont ani backendu w chmurze.



\## 2. Dla kogo



\- \*\*Właściciel / zespół małego lub średniego sklepu\*\* (pierwsza platforma: WooCommerce): chce wiedzieć, co jest nie tak, i naprawić tyle, ile się da, bez programisty.

\- \*\*Agencje i freelancerzy WordPress/WooCommerce\*\*: skanują sklepy klientów, generują raport i deklarację dostępności.

\- \*\*Programiści\*\*: uruchamiają skaner w CI (GitHub Action) na dowolnej stronie, nie tylko WooCommerce.



\## 3. Cele, poza zakresem, anty-cele



\### Cele

\- Skan dowolnej strony z wiersza poleceń, z raportem JSON (kanoniczny), HTML i SARIF.

\- Testy klawiatury i fokusu, których nie robi axe-core.

\- Ocena AI z jawną etykietą pewności, działająca również na lokalnym modelu (bez wysyłania danych na zewnątrz).

\- Ścieżki użytkownika (np. produkt, koszyk, kasa) nagrywane raz przez agenta i odtwarzane deterministycznie.

\- Wtyczka WordPress: import wyników, kolejka poprawek do zatwierdzenia, zapis poprawek treści z możliwością cofnięcia.

\- Szkic deklaracji dostępności (PL i EN) z mapowaniem na WCAG 2.2 i EN 301 549.



\### Poza zakresem (na razie)

\- Aplikacje mobilne, dokumenty PDF, wideo.

\- Automatyczne poprawki szablonów motywu (planowane po MVP, patrz §9.3).

\- Platformy inne niż WooCommerce po stronie naprawiania (skaner jest od początku niezależny od platformy).

\- Hostowana wersja, panel w chmurze, konta użytkowników.



\### Anty-cele (porażka, nawet jeśli „technicznie działa”)

\- \*\*Overlay.\*\* Żadnego JavaScriptu poprawiającego stronę w przeglądarce odwiedzającego.

\- \*\*Obietnica zgodności.\*\* Narzędzie nigdy nie pisze, że strona „jest zgodna z WCAG/EAA”. Najwyżej: „nie wykryto problemów automatycznie; X kryteriów wymaga sprawdzenia przez człowieka”.

\- \*\*Poprawki bez zgody.\*\* Nic nie trafia do bazy sklepu bez zatwierdzenia przez człowieka.

\- \*\*Ryzyko dla sprzedaży.\*\* Żadnych automatycznych zmian w koszyku, kasie i koncie klienta. Te strony są tylko skanowane.

\- \*\*Ciche wysyłanie danych.\*\* Zrzuty ekranu i HTML trafiają do zewnętrznego modelu wyłącznie po świadomym włączeniu przez użytkownika.

\- \*\*Niepowtarzalność.\*\* Warstwy 1 i 2 muszą dawać ten sam wynik dla tej samej strony. Losowość dopuszczalna tylko w warstwie 3 i wtedy oznaczona.



\## 4. Krajobraz (żeby nie wymyślać koła na nowo)



| Narzędzie | Co robi | Czym Fokus się różni |

|---|---|---|

| axe-core (Deque, MPL-2.0) | Silnik reguł automatycznych | Używamy go jako warstwy 1, nie konkurujemy |

| Axe MCP Server (Deque) | Skan axe-core dla agentów AI, zaawansowane testy płatne | Testy klawiatury i ścieżki u nas są otwarte |

| @accesslint/mcp | Silnik reguł pod agentów | j.w., plus naprawa w CMS |

| github/accessibility-scanner | GitHub Action, poprawki przez Copilota w repozytorium | Fokus działa też bez repozytorium (CMS) |

| Equalize Digital Accessibility Checker | Wtyczka WP, ok. 40 testów, 10 automatycznych poprawek, WooCommerce w Pro | Fokus: testy klawiatury, ocena AI, całość otwarta |

| AP Accessibility Fixer for WooCommerce i podobne | Automatyczne poprawki w kodzie WooCommerce | Fokus: warstwowy skan, ścieżki, lokalne modele, otwarty rdzeń poza WP |



Wniosek: wartość Fokusa leży w \*\*warstwie 2 (klawiatura i fokus)\*\*, \*\*ścieżkach nagrywanych przez agenta\*\* oraz \*\*całkowitej otwartości z obsługą lokalnych modeli\*\*. Te części mają być najlepiej dopracowane.



\## 5. Podejścia rozważone



| Podejście | Ocena |

|---|---|

| A. Agent AI klika po stronie przy każdym skanie | Odrzucone: wolne, drogie, niepowtarzalne, trudne do zaufania |

| B. Wyłącznie kod deterministyczny | Odrzucone: nie oceni sensu tekstu alternatywnego ani zrozumiałości komunikatów |

| \*\*C. Hybryda: kod mierzy, model ocenia, agent tylko odkrywa nowe ścieżki\*\* | \*\*\[decyzja] Wybrane\*\* |



Zasada nadrzędna: \*\*kod mierzy, model ocenia, agent odkrywa.\*\* Model nigdy nie steruje przeglądarką podczas zwykłego skanu.



\## 6. Stos technologiczny



\### 6.1 Wybór

\- \*\*\[decyzja]\*\* Rdzeń w \*\*TypeScript na Bun\*\*.

\- \*\*\[propozycja]\*\* Sterowanie przeglądarką: \*\*Playwright\*\* (biblioteka `playwright-core`, Chromium). Od Bun 1.4 (sierpień 2026) Playwright działa na Bun, a Playwright 1.65 (listopad 2026) oficjalnie wspiera uruchamianie pod Bun. \*\*Warunek:\*\* potwierdzić w spike'u M0 (patrz §12), że wszystko, czego używamy (klawiatura, sesja CDP, zrzuty, wiele kontekstów równolegle), działa pod Bun. Jeśli coś nie działa, rdzeń musi dać się uruchomić na Node bez zmian w kodzie (unikać API specyficznych dla Bun w pakietach rdzenia; API Bun dozwolone w `cli`).

\- \*\*\[propozycja]\*\* Reguły warstwy 1: \*\*axe-core\*\* (MPL-2.0), wstrzykiwany do strony bez modyfikacji.

\- \*\*\[propozycja]\*\* Walidacja danych i odpowiedzi modelu: \*\*zod\*\*.

\- \*\*\[decyzja wymuszona przez platformę]\*\* Wtyczka WordPress w \*\*PHP\*\* (min. PHP 8.1, WP 6.4+, WooCommerce 8+; do potwierdzenia).

\- \*\*\[propozycja]\*\* Dystrybucja CLI: paczka npm uruchamiana przez `bunx fokus`, a dodatkowo jeden plik wykonywalny z `bun build --compile`, jeśli spike potwierdzi, że kompilacja działa z Playwright. Przeglądarka pobierana osobno komendą `fokus install-browser`.



\### 6.2 Dlaczego nie Rust (teraz)

Rozważany był rdzeń w Rust (biblioteka CDP `chromey`, fork `chromiumoxide`). Odłożony, bo:

\- \*\*wąskim gardłem jest Chromium (renderowanie) i wywołania modelu\*\*, nie język. Rust nie przyspieszy żadnego z nich;

\- axe-core i tak jest JavaScriptem wykonywanym w stronie;

\- Playwright daje gotowe, przetestowane API (klawiatura, oczekiwanie na stan, migawki ARIA, nagrywanie), które w Rust trzeba by napisać samemu;

\- dla projektu open source TypeScript oznacza znacznie więcej potencjalnych współtwórców.



\*\*Kiedy wrócić do Rust:\*\* jeśli profilowanie pokaże wąskie gardło po naszej stronie (np. przetwarzanie tysięcy stron, porównywanie zrzutów, crawler). Wtedy jako osobny moduł z jasnym interfejsem, np. silnik porównywania obrazów. Architektura (§7.2) ma interfejs `BrowserDriver`, więc w przyszłości da się dodać implementację na `chromey` bez ruszania reguł.



\*\*Bun.WebView\*\* (wbudowana automatyzacja przeglądarki w Bun 1.4): nie używać w MVP. To nowe API i nie wiadomo, czy daje dostęp do drzewa dostępności i CDP, których potrzebujemy. Można ocenić później.



\### 6.3 Model AI

\- \*\*\[decyzja]\*\* Bez płatnego backendu: użytkownik podaje własny klucz API albo używa lokalnego modelu.

\- \*\*\[propozycja]\*\* Interfejs `JudgeProvider` z implementacjami: dowolne API zgodne z OpenAI (pokrywa też Ollamę, LM Studio, vLLM) oraz Anthropic. Model musi obsługiwać obrazy (ocena tekstów alternatywnych, widoczność fokusu na zrzutach).

\- Domyślnie warstwa 3 jest \*\*wyłączona\*\*. Włącza się ją flagą lub w konfiguracji.



\## 7. Architektura



\### 7.1 Monorepo

\*\*\[propozycja]\*\* Bun workspaces:



```

fokus/

├─ packages/

│  ├─ core/        # typy, model Finding/Fix, mapowanie WCAG ↔ EN 301 549, konfiguracja

│  ├─ engine/      # BrowserDriver (Playwright), ładowanie stron, viewporty, CDP, zrzuty

│  ├─ rules/       # Warstwa 1: axe-core + własne testy deterministyczne

│  ├─ interact/    # Warstwa 2: chodzenie klawiaturą, modale, formularze

│  ├─ judge/       # Warstwa 3: providery modeli, prompty, cache, schematy odpowiedzi

│  ├─ journeys/    # format ścieżek, odtwarzacz, agent-odkrywca (nagrywanie)

│  ├─ report/      # JSON (kanoniczny), HTML, SARIF, deklaracja dostępności PL/EN

│  └─ cli/         # komenda `fokus`

├─ wp-plugin/      # wtyczka WordPress (PHP)

├─ action/         # GitHub Action

├─ fixtures/       # strony testowe ze znanymi błędami + oczekiwane wyniki

└─ docs/

```



\### 7.2 Kluczowe interfejsy



```ts

interface BrowserDriver {

&#x20; newPage(opts: { viewport: { width: number; height: number }; locale?: string }): Promise<PageHandle>;

&#x20; close(): Promise<void>;

}



interface PageHandle {

&#x20; goto(url: string): Promise<void>;

&#x20; evaluate<T>(fn: string | ((...a: any\[]) => T), ...args: any\[]): Promise<T>;

&#x20; pressKey(key: string): Promise<void>;         // prawdziwe zdarzenie klawiatury (nie syntetyczne JS)

&#x20; focusedElement(): Promise<ElementInfo | null>;

&#x20; axTree(): Promise<AxNode>;                    // drzewo dostępności (CDP Accessibility)

&#x20; screenshot(opts?: { clip?: Rect }): Promise<Uint8Array>;

&#x20; close(): Promise<void>;

}



type Certainty = "confirmed" | "likely" | "needs-review";

type Layer = "rules" | "interact" | "judge";

type Source = "content" | "template" | "plugin" | "script" | "unknown";

type Fixability = "auto-content" | "auto-template" | "manual";



interface Finding {

&#x20; id: string;                 // stabilny hash (ruleId + url + selektor), żeby porównywać skany

&#x20; ruleId: string;             // np. "axe:image-alt", "kbd:focus-trap", "judge:alt-meaningful"

&#x20; layer: Layer;

&#x20; certainty: Certainty;       // warstwa 3 NIGDY nie zwraca "confirmed"

&#x20; severity: "critical" | "serious" | "moderate" | "minor";

&#x20; wcag: string\[];             // np. \["1.1.1"]

&#x20; en301549: string\[];         // np. \["9.1.1.1"]

&#x20; url: string;

&#x20; journeyStep?: string;

&#x20; selector: string;

&#x20; source: Source;

&#x20; sourceRef?: string;         // np. "wp:attachment:123", "wp:post:45:content"

&#x20; fixability: Fixability;

&#x20; evidence: {

&#x20;   html?: string;            // przycięty fragment

&#x20;   screenshot?: string;      // ścieżka względna w katalogu raportu

&#x20;   focusSequence?: ElementInfo\[];

&#x20;   note?: string;

&#x20; };

&#x20; message: { pl: string; en: string };

}



interface Fix {

&#x20; findingId: string;

&#x20; kind: "alt-text" | "link-name" | "button-name" | "heading-level" | "form-label";

&#x20; target: { platform: "wordpress"; ref: string; field: string };

&#x20; before: string;

&#x20; after: string;

&#x20; rationale: string;

&#x20; producedBy: "rule" | "judge";

}

```



Raport JSON ma wersjonowany schemat (`schemaVersion`), publikowany jako JSON Schema w `docs/`. Wtyczka WP czyta wyłącznie ten format.



\## 8. Przebieg skanu



\### 8.1 Wejście

`fokus scan <url> \[--journey woocommerce] \[--pages sitemap|list.txt] \[--judge] \[--out ./raport]`



Konfiguracja `fokus.config.json`: dozwolone domeny (\*\*skanujemy tylko domeny z tej listy\*\*), limit stron, liczba równoległych stron, viewporty, provider modelu, język raportu.



\### 8.2 Wybór stron

1\. Lista podana przez użytkownika albo `sitemap.xml` (z limitem).

2\. Ścieżki (`journeys`), np. domyślna ścieżka WooCommerce: strona główna → kategoria → produkt → dodaj do koszyka → koszyk → kasa (wypełnienie formularza danymi testowymi, \*\*bez składania zamówienia i bez płatności\*\*).



\### 8.3 Warstwa 1 — reguły (kod)

\- axe-core z tagami WCAG 2.0/2.1/2.2 A i AA. Wyniki `incomplete` z axe trafiają do raportu jako `needs-review`.

\- Własne testy deterministyczne:

&#x20; - \*\*Reflow (1.4.10):\*\* viewport 320 CSS px, test `scrollWidth > clientWidth` dokumentu i dużych kontenerów.

&#x20; - \*\*Odstępy w tekście (1.4.12):\*\* wstrzyknięcie CSS (wysokość linii 1.5, odstęp akapitu 2em, odstęp liter 0.12em, odstęp słów 0.16em), potem wykrycie ucinania (elementy z `overflow: hidden`, gdzie `scrollHeight > clientHeight` albo `scrollWidth > clientWidth`) w porównaniu ze stanem przed zmianą.

&#x20; - \*\*Powiększenie 200% (1.4.4):\*\* to samo wykrywanie ucinania.

\- Każdy test ma identyfikator, mapowanie WCAG i EN 301 549 oraz stronę testową w `fixtures/`.



\### 8.4 Warstwa 2 — interakcja (kod)

Wymaga prawdziwych zdarzeń klawiatury z poziomu sterownika przeglądarki (syntetyczne zdarzenia JS nie przesuwają fokusu).



\*\*Chodzenie klawiaturą (Tab walk):\*\*

1\. Załaduj stronę, ustaw fokus na początku dokumentu.

2\. Naciskaj Tab do N razy (domyślnie 200) albo do powrotu na pierwszy element.

3\. Po każdym kroku zapisz: selektor, rolę i nazwę dostępną (z drzewa dostępności), prostokąt elementu, zrzut obszaru wokół elementu.

4\. Wykryj:

&#x20;  - \*\*pułapkę klawiatury (2.1.2):\*\* fokus nie zmienia się przez k kolejnych kroków (k = 3) albo krąży w małej grupie elementów, która nie obejmuje reszty strony;

&#x20;  - \*\*elementy niedostępne z klawiatury (2.1.1):\*\* elementy interaktywne według drzewa dostępności lub heurystyk (`onclick`, `cursor: pointer`, `role=button`), których nie ma w sekwencji. Heurystyki dają `likely`, nie `confirmed`;

&#x20;  - \*\*niewidoczny fokus (2.4.7):\*\* porównanie zrzutu elementu z fokusem i bez niego. Brak różnicy powyżej progu daje `likely`;

&#x20;  - \*\*fokus zasłonięty (2.4.11):\*\* prostokąt elementu z fokusem całkowicie przykryty przez element `position: fixed/sticky`;

&#x20;  - \*\*kolejność fokusu (2.4.3):\*\* duże skoki wstecz w układzie strony dają `needs-review` (nigdy `confirmed`).



\*\*Okna modalne:\*\* znajdź wyzwalacze (`aria-haspopup`, `aria-controls` wskazujące na `dialog`, znane wzorce WooCommerce, np. szybki podgląd produktu), aktywuj klawiszem Enter i sprawdź, że: fokus przechodzi do okna, Tab nie wychodzi poza okno, Escape zamyka okno, a fokus wraca na wyzwalacz.



\*\*Formularze (w ścieżkach):\*\* wyślij pusty lub błędny formularz i sprawdź, czy błędy są powiązane z polami (`aria-describedby` / `aria-invalid`) i ogłaszane (region live albo przeniesienie fokusu). Zebrane komunikaty idą jako dowód do warstwy 3.



\### 8.5 Warstwa 3 — ocena (model)

Model dostaje \*\*pakiet dowodów\*\* (fragment HTML, zrzut, kontekst: nazwa produktu, nagłówek sekcji) i odpowiada wyłącznie JSON-em zgodnym ze schematem zod. Odpowiedź niezgodna ze schematem jest odrzucana i ponawiana raz, a przy kolejnym błędzie zapisywana jako `needs-review` z notatką.



Pytania w MVP:

\- Czy tekst alternatywny opisuje obraz w kontekście produktu? Jeśli nie, propozycja nowego tekstu (zostaje `Fix` z `producedBy: "judge"`).

\- Czy obraz jest dekoracyjny (powinien mieć pusty `alt`)?

\- Czy nazwa linku lub przycisku ma sens w kontekście („Więcej”, „Kliknij tutaj”)?

\- Czy na zrzutach z warstwy 2 widać wskaźnik fokusu (potwierdzenie lub odrzucenie wyniku `likely`)?

\- Czy komunikaty błędów formularza są zrozumiałe i mówią, jak poprawić błąd?



Zasady:

\- `temperature = 0`, wersjonowane prompty w repozytorium.

\- Cache: klucz = sha256(pakiet dowodów + wersja promptu + nazwa modelu). Powtórny skan niezmienionej strony nie kosztuje nic.

\- Limit kosztu i limit liczby wywołań na skan w konfiguracji.

\- Przed wysłaniem do zewnętrznego API: usunięcie wartości pól formularzy, adresów e-mail i numerów telefonów z HTML.



\### 8.6 Ścieżki i agent-odkrywca

\- Format ścieżki: deklaratywny JSON/YAML (np. `goto`, `click {role, name}`, `fill {label, value}`, `press`, `waitFor`, `assertUrl`). \*\*Nie\*\* generowany kod Playwright. Taki format jest bezpieczniejszy, czytelny, da się go edytować ręcznie i walidować.

\- Lokatory oparte na rolach i nazwach dostępnych (przy okazji testują dostępność), z selektorem CSS jako zapasem.

\- `fokus record <url> --goal "dodaj produkt do koszyka i przejdź do kasy"`: agent (model z narzędziami sterującymi przeglądarką) przechodzi ścieżkę raz i zapisuje plik ścieżki. Człowiek go przegląda.

\- Zwykły skan \*\*tylko odtwarza\*\* zapisane ścieżki. Gdy krok przestaje działać, skan zgłasza to wyraźnie i podpowiada ponowne nagranie.

\- Twarde blokady agenta: zakaz klikania elementów z nazwą zawierającą np. „Zamawiam i płacę”, „Kupuję”, „Place order”, „Pay” (lista konfigurowalna), zakaz wychodzenia poza dozwolone domeny, limit kroków.



\### 8.7 Przypisanie do źródła

Bez współpracy z CMS skaner zna tylko HTML, więc `source = "unknown"`. Gdy skanowany jest WordPress z wtyczką Fokus, wtyczka w \*\*trybie skanowania\*\* dodaje atrybuty źródła:



\- `data-fokus-src="wp:attachment:123"` na obrazkach (filtr `wp\_get\_attachment\_image\_attributes`),

\- znaczniki wokół treści wpisu/produktu (filtr `the\_content`, opis i krótki opis produktu WooCommerce),

\- `data-fokus-src="wp:menu-item:77"` w menu (filtr `nav\_menu\_link\_attributes`).



Tryb skanowania włącza się tylko dla żądań z jednorazowym tokenem generowanym w panelu (nagłówek lub parametr). \*\*Zwykli odwiedzający nigdy nie dostają tych atrybutów.\*\* Dzięki temu znalezisko wskazuje dokładnie, który rekord w bazie poprawić.



\### 8.8 Raport

\- `report.json` (kanoniczny), `report.html` (samodzielny plik, sam w sobie dostępny: nagłówki, tabele z nagłówkami, obsługa klawiaturą), `report.sarif` (GitHub code scanning).

\- Podsumowanie mówi wprost: ile znalezisk `confirmed` / `likely` / `needs-review` oraz \*\*lista kryteriów WCAG 2.2 AA, których narzędzie w ogóle nie testuje\*\* (muszą być sprawdzone ręcznie).

\- `fokus diff old.json new.json`: co naprawiono, co nowe.

\- Szkic deklaracji dostępności (PL/EN) z listą znanych niezgodności. Wyraźnie oznaczony jako szkic do uzupełnienia przez człowieka.



\## 9. Wtyczka WordPress



\### 9.1 Co robi w MVP

1\. \*\*Import raportu:\*\* wgranie `report.json` albo pobranie go z lokalnego CLI. Wtyczka sama nie uruchamia przeglądarki; skan robi CLI, np. na komputerze użytkownika lub w CI.

2\. \*\*Widok problemów:\*\* lista z filtrami (strona, kryterium WCAG, pewność, możliwość naprawy) i podglądem dowodów.

3\. \*\*Kolejka poprawek:\*\* każda propozycja `Fix` z podglądem „przed i po”. Zatwierdzanie pojedynczo lub zbiorczo. Edycja propozycji przed zatwierdzeniem.

4\. \*\*Zapis poprawek treści\*\* przez API WordPressa:

&#x20;  - tekst alternatywny załącznika (`\_wp\_attachment\_image\_alt`),

&#x20;  - poprawki w treści wpisów/produktów (zmiana poziomu nagłówków, nazwy pustych linków) jako nowa rewizja,

&#x20;  - etykiety pozycji menu.

5\. \*\*Cofanie:\*\* dziennik zmian wtyczki z możliwością przywrócenia wartości `before`.

6\. \*\*Nowe treści:\*\* przy zapisie produktu wtyczka pokazuje uwagi (np. obrazek bez tekstu alternatywnego). Generowanie propozycji przez model tylko na żądanie i tylko z kluczem/modelem skonfigurowanym przez użytkownika.



\### 9.2 Twarde zasady

\- Nic nie jest zapisywane bez zatwierdzenia.

\- Strony koszyka, kasy i konta: tylko raport, żadnych automatycznych zmian.

\- Wtyczka nie dodaje żadnego JavaScriptu na stronach publicznych.

\- Zgodność z wymaganiami katalogu wordpress.org (licencja GPL, brak zdalnego kodu, escaping, nonce, uprawnienia `manage\_options` / `manage\_woocommerce`).

\- Interfejs wtyczki spełnia WCAG 2.2 AA. Narzędzie do dostępności z niedostępnym panelem byłoby kompromitacją.



\### 9.3 Po MVP: poprawki szablonu

Poprawki generowane jako kod w motywie potomnym (nadpisania szablonów WooCommerce, filtry PHP, dodatkowy CSS dla kontrastu i widocznego fokusu). Zawsze z podglądem i możliwością wyłączenia. Nigdy nie edytować plików motywu nadrzędnego. Kreatory stron (Elementor itp.) i blokowa kasa WooCommerce wymagają osobnych adapterów i są poza MVP.



\## 10. Wymagania niefunkcjonalne

\- \*\*Powtarzalność:\*\* warstwy 1 i 2 deterministyczne (stałe viewporty, wyłączone animacje przez `prefers-reduced-motion`, oczekiwanie na stabilny stan sieci i DOM).

\- \*\*Wydajność \[propozycja]:\*\* cel < 10 s na stronę dla warstw 1+2 na zwykłym laptopie. Równoległość przez osobne konteksty przeglądarki (domyślnie 4).

\- \*\*Grzeczność wobec serwera:\*\* limit żądań na sekundę, wyłącznie domeny z listy dozwolonych.

\- \*\*Prywatność:\*\* warstwa 3 domyślnie wyłączona, redakcja danych przed wysłaniem, jawna informacja, co zostanie wysłane.

\- \*\*i18n:\*\* komunikaty PL i EN od początku (klucze, nie teksty w kodzie).

\- \*\*Licencje \[propozycja, do potwierdzenia przez właściciela]:\*\* rdzeń (`packages/\*`, CLI, Action): MIT lub Apache-2.0; `wp-plugin`: GPL-2.0-or-later (wymóg ekosystemu WordPress). axe-core (MPL-2.0) dołączany bez modyfikacji, z plikiem licencji.



\## 11. Testy

\- \*\*Korpus stron testowych\*\* w `fixtures/`: każda reguła i każdy test warstwy 2 ma co najmniej jedną stronę z błędem i jedną poprawną, plus oczekiwany wynik (testy złote). Można korzystać z przypadków testowych W3C ACT Rules.

\- \*\*Testy warstwy 2:\*\* gotowe strony z pułapką klawiatury, modalem bez zarządzania fokusem, niewidocznym fokusem, elementem zasłoniętym przez sticky header.

\- \*\*Ewaluacja warstwy 3:\*\* ręcznie oznaczony zestaw (np. 100 obrazków produktów z ocenami tekstów alternatywnych). Mierzymy trafność i odsetek fałszywych alarmów dla każdego modelu i wersji promptu. Wyniki w `docs/eval.md`.

\- \*\*Środowisko WooCommerce:\*\* `docker compose` z WordPressem, WooCommerce, motywem Storefront i przykładowymi produktami. Na nim testy end-to-end CLI i wtyczki.

\- \*\*Wtyczka:\*\* PHPUnit (testy integracyjne WP) i test zapis → cofnięcie dla każdego rodzaju `Fix`.

\- \*\*CI:\*\* GitHub Actions uruchamia testy rdzenia, skan korpusu i porównuje wyniki ze złotymi.



\## 12. Plan etapów (MVP)



| Etap | Zakres | Gotowe, gdy |

|---|---|---|

| \*\*M0 — spike\*\* | Bun + Playwright + axe-core na 3 stronach z `fixtures/`; prawdziwy Tab; sesja CDP i drzewo dostępności; `bun build --compile` | Notatka w `docs/spike-m0.md`: co działa pod Bun, co nie, decyzja Bun/Node i sposób dystrybucji |

| \*\*M1 — warstwa 1 + raport\*\* | `fokus scan`, axe-core, reflow, odstępy tekstu, powiększenie; JSON + HTML | Złote testy korpusu przechodzą |

| \*\*M2 — warstwa 2\*\* | Tab walk, pułapki, niedostępne elementy, widoczność i zasłonięcie fokusu, modale | j.w. dla stron testowych warstwy 2 |

| \*\*M3 — warstwa 3\*\* | Providery (OpenAI-compatible/Ollama, Anthropic), ocena tekstów alternatywnych i nazw linków, cache, redakcja danych | Ewaluacja na oznaczonym zestawie opisana w `docs/eval.md` |

| \*\*M4 — ścieżki\*\* | Format ścieżek, odtwarzacz, `fokus record` z blokadami, domyślna ścieżka WooCommerce | Ścieżka nagrana na lokalnym Storefront odtwarza się powtarzalnie 10/10 razy |

| \*\*M5 — wtyczka WP\*\* | Tryb skanowania z atrybutami źródła, import raportu, kolejka poprawek, zapis i cofanie tekstów alternatywnych i treści | Pełny obieg na lokalnym sklepie: skan → propozycja → zatwierdzenie → ponowny skan pokazuje naprawę |

| \*\*M6 — zgodność i CI\*\* | Mapowanie EN 301 549, SARIF, GitHub Action, szkic deklaracji PL/EN, `fokus diff` | Action działa na przykładowym repozytorium |



Każdy etap kończy się działającym, przetestowanym stanem. Po każdym etapie krótka notatka w `docs/decisions/` z decyzjami podjętymi samodzielnie przez agenta.



\## 13. Decyzje i pytania otwarte



\*\*Ustalone z właścicielem projektu:\*\*

\- Projekt open source, bez monetyzacji.

\- Hybryda (kod mierzy, model ocenia, agent odkrywa).

\- TypeScript na Bun. Rust rozważony i odłożony (§6.2).

\- Pierwsza platforma do naprawiania: WooCommerce. Skaner niezależny od platformy.

\- Brak overlaya, brak obietnic zgodności, brak zmian bez zatwierdzenia.



\*\*Do rozstrzygnięcia przez agenta (zapisać uzasadnienie w `docs/decisions/`):\*\*

\- Szczegóły formatu ścieżek i lokatorów.

\- Progi heurystyk warstwy 2 (porównywanie zrzutów, wykrywanie pułapek) na podstawie korpusu testowego.

\- Struktura promptów warstwy 3.

\- Biblioteka do generowania raportu HTML (preferowane: bez frameworka, statyczny plik).



\*\*Do potwierdzenia przez właściciela projektu:\*\*

\- Ostateczna nazwa projektu.

\- Licencja rdzenia (MIT czy Apache-2.0).

\- Minimalne wersje PHP / WordPress / WooCommerce.

\- Czy domyślny model lokalny ma być rekomendowany z nazwy w dokumentacji.



\## 14. Język komunikatów (ważne)

W raporcie, w README i w interfejsie wtyczki:

\- Nie pisać: „zgodny z WCAG”, „spełnia EAA”, „w pełni dostępny”, „naprawia automatycznie wszystkie problemy”.

\- Pisać: „wykryte automatycznie”, „prawdopodobny problem”, „wymaga sprawdzenia przez człowieka”, „tych kryteriów narzędzie nie testuje”.

\- README zaczyna się od zdania, co narzędzie robi, a zaraz potem od tego, czego \*\*nie\*\* robi.

