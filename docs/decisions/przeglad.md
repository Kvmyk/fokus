# Przegląd po M6

Przegląd kodu z 13 grudnia 2026 wykazał fałszywe wyniki warstwy 2 na poprawnych wzorcach. Każdy przypadek ma teraz stronę w `fixtures/` i test w `tests/keyboard.test.ts`.

**Ramki.** Gdy fokus wchodzi do `iframe`, `document.activeElement` przez kolejne kroki wskazuje tę samą ramkę. Wcześniej cztery takie kroki dawały pułapkę z pewnością `confirmed`, np. przy osadzonej mapie, filmie lub reCAPTCHA. Teraz kroki w ramce nie liczą się jako zatrzymanie fokusu. Pułapkę zgłaszamy jako `likely` dopiero po 50 krokach w jednej ramce. Wnętrza ramki nie widać ze strony nadrzędnej, więc nie porównujemy tam zrzutów.

**Shadow DOM.** Aktywny element jest teraz odczytywany w głąb otwartych korzeni cienia. Selektor łączy części ścieżki znakami ` >>> `, tak jak cele axe-core, a `fokusFind` odczytuje obie postaci. Test zasłonięcia sprawdza przodków z uwzględnieniem hosta komponentu.

**Grupy z jednym przystankiem Tab.** Przyciski opcji o tej samej nazwie oraz elementy wewnątrz `tablist`, `menu`, `menubar`, `radiogroup`, `listbox`, `tree`, `treegrid`, `grid` i `toolbar` tworzą grupę. Jeśli Tab dotarł do jednego elementu grupy, pozostałych nie zgłaszamy jako `kbd:unreachable`. Wzorzec ARIA zakłada poruszanie się po nich strzałkami.

**Elementy złożone.** Element wewnątrz kontrolki, która sama przyjmuje fokus, np. `span` w `role=combobox` z select2, uznajemy za osiągnięty razem z tą kontrolką. Pomijamy też elementy pod `aria-hidden="true"`, bo strona celowo ukrywa je przed użytkownikiem, np. natywny `select` zastąpiony własnym polem. Na formularzu zamówienia WooCommerce usunęło to cztery fałszywe wyniki `kbd:unreachable` dla pól kraju i województwa.

**Kolejność fokusu.** Prostokąt elementu jest liczony względem okna, a przeglądarka przewija stronę razem z fokusem. Na długiej stronie zwykły ruch w dół wyglądał jak skok w górę. Skok liczymy teraz we współrzędnych dokumentu. Próg 180 px i 35% wysokości okna pozostaje bez zmian.

**Ukryte nagłówki i zmiana szerokości.** Reguła `structure:heading-level` pomija nagłówki niewidoczne, np. pod `hidden`, `aria-hidden="true"` albo `display:none`. Czytnik ekranu ich nie odczytuje, więc nie tworzą luki w strukturze. Po zmianie szerokości okna na 320 px i z powrotem skaner czeka dwie klatki animacji, żeby skrypty responsywne zdążyły przebudować układ.

**Budżet AI.** Po wyczerpaniu `maxCalls` lub `maxCost` każdy kolejny element dostawał wynik „Brak oceny AI”. Na stronie ze 150 linkami dawało to ok. 130 pustych pozycji. Teraz `JudgeStop` kończy ocenę na stronie, a raport dostaje jedno ostrzeżenie z liczbą pominiętych elementów. Tak samo traktujemy brak połączenia oraz kody 401, 403 i 404. Przekroczenie czasu dotyczy jednego elementu i nie przerywa oceny. Kolejność oceny: wyniki klawiatury, formularze, obrazy, przyciski, linki.

**Blokada nazw.** Fraza musi zaczynać słowo. Wcześniej „pay” blokowało „Display”, a nazwa klasy CSS potrafiła zatrzymać ścieżkę.

**Nagłówki w edytorze blokowym.** Zmiana `<h4>` na `<h2>` bez zmiany komentarza `<!-- wp:heading {"level":4} -->` powodowała błąd walidacji bloku. Wtyczka aktualizuje teraz poziom w komentarzu bezpośrednio przed nagłówkiem. Nie zmienia pozostałych atrybutów.

**Panel Windows.** Panel dopuszcza wariant adresu z `www` i bez niego. Przy przekierowaniu na inną domenę, błędzie HTTP, nieznanej domenie lub błędzie certyfikatu pokazuje konkretną przyczynę.

**Wygląd.** Panel, raport i szkic deklaracji korzystają z jednego zestawu tokenów w `packages/report/styles.ts`. Wskaźnikiem fokusu jest dwukolorowy pierścień, granat z żółtym (technika W3C C40). Granat zapewnia kontrast na jasnym tle, a żółty na ciemnym. Pewność oznacza wypełnienie znacznika: pełny, połówka i pusty okrąg. Kolor i słowo zawsze towarzyszą znacznikowi. Z panelu usunięto ilustrację z ptaszkiem, bo sugerowała pozytywny wynik zgodności (§3 i §14 specyfikacji). Nagłówki używają systemowego kroju Bahnschrift (DIN Alternate na macOS), więc raport nadal nie pobiera czcionek.

**Sprawdzone bez zmian.** Na sklepie Storefront bez przypisanego menu skaner zgłasza ok. 7 wyników `kbd:focus-visible` na stronę. Wyniki są prawdziwe. Motyw renderuje zapasowe menu w liście z `max-height: 0` i `overflow: hidden`, ale jego linki nadal przyjmują fokus. Fokus znika wtedy z ekranu, a zrzuty z fokusem i bez niego są identyczne.
