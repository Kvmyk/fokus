import type { Finding } from "../core";

export type Language = "pl" | "en";
type Tip = [title: string, action: string];
const tips: Record<string, Record<Language, Tip>> = {
  "axe:color-contrast": {
    pl: [
      "Tekst ma zbyt słaby kontrast",
      "Przyciemnij tekst na jasnym tle lub rozjaśnij go na ciemnym. Jeśli ten sam napis powtarza się na wielu stronach, zacznij od ustawień kolorów w szablonie.",
    ],
    en: [
      "Text has low contrast",
      "Darken text on a light background or lighten it on a dark one. If the same text appears on multiple pages, check the theme colours first.",
    ],
  },
  "axe:image-alt": {
    pl: [
      "Obraz bez opisu",
      "Dla zdjęcia produktu uzupełnij pole „Tekst alternatywny” krótkim opisem istotnych cech. Dla ozdoby ustaw pusty opis.",
    ],
    en: [
      "Image missing a description",
      "Describe key product features in the alternative text. Use empty alternative text for purely decorative images.",
    ],
  },
  "axe:label": {
    pl: [
      "Pole formularza bez etykiety",
      "Dodaj widoczną etykietę, np. „Adres e-mail”, i powiąż ją z polem. Sprawdź, czy kliknięcie etykiety przenosi kursor do pola.",
    ],
    en: [
      "Form field missing a label",
      "Add a visible label such as “Email address” and associate it with the field. Check that clicking the label focuses the field.",
    ],
  },
  "axe:label-content-name-mismatch": {
    pl: [
      "Nazwa elementu różni się od napisu na ekranie",
      "Sprawdź, czy nazwa odczytywana przez czytnik ekranu zawiera cały widoczny napis. Dzięki temu można też wybrać ten element głosem.",
    ],
    en: [
      "The accessible name differs from the visible text",
      "Make sure the name read aloud contains the full visible label. This also helps people select the control by voice.",
    ],
  },
  "axe:link-name": {
    pl: [
      "Link bez nazwy",
      "Nadaj linkowi nazwę, która mówi, dokąd prowadzi, np. „Zasady zwrotów”.",
    ],
    en: [
      "Link missing a name",
      "Give the link a name that explains where it leads, such as “Returns policy”.",
    ],
  },
  "axe:button-name": {
    pl: [
      "Przycisk bez nazwy",
      "Dodaj nazwę opisującą działanie przycisku. Przykładowo przycisk z ikoną lupy może mieć nazwę „Szukaj”.",
    ],
    en: [
      "Button missing a name",
      "Describe what the button does. For example, label a magnifying glass button “Search”.",
    ],
  },
  "axe:document-title": {
    pl: [
      "Brak tytułu strony",
      "W edytorze strony wpisz tytuł, który pozwoli odróżnić ją od innych kart przeglądarki.",
    ],
    en: [
      "Missing page title",
      "Set a page title that identifies the page among open browser tabs.",
    ],
  },
  "axe:html-has-lang": {
    pl: [
      "Nie określono języka strony",
      "Ustaw język strony w ustawieniach witryny, żeby czytnik ekranu dobrał odpowiednią wymowę.",
    ],
    en: [
      "Missing page language",
      "Set the page language so screen readers can choose the right pronunciation.",
    ],
  },
  "kbd:focus-visible": {
    pl: [
      "Trudno zauważyć zaznaczenie klawiaturą",
      "Przechodź po stronie klawiszem Tab. Jeśli nie widzisz, który element jest aktywny, poproś o dodanie wyraźnej obwódki.",
    ],
    en: [
      "Keyboard focus may be hard to see",
      "Press Tab through the page. If you cannot tell which element is active, add a distinct focus outline.",
    ],
  },
  "kbd:focus-trap": {
    pl: [
      "Nie można przejść dalej klawiszem Tab",
      "Sprawdź Tab i Shift + Tab w tym miejscu. Jeśli nie da się opuścić elementu, przekaż osobie obsługującej sklep poniższą kolejność przejść.",
    ],
    en: [
      "Keyboard focus gets stuck",
      "Try Tab and Shift + Tab. If you cannot leave the element, share the sequence below with your developer.",
    ],
  },
  "kbd:unreachable": {
    pl: [
      "Klawisz Tab pomija element",
      "Spróbuj dotrzeć do elementu bez myszy. W menu lub grupie opcji użyj też strzałek. Sprawdź, czy możesz wykonać tę samą czynność.",
    ],
    en: [
      "Tab skips an element",
      "Try reaching the control without a mouse. In menus or groups of options, also try arrow keys. Check whether you can perform the same action.",
    ],
  },
  "kbd:focus-order": {
    pl: [
      "Kolejność przechodzenia klawiaturą",
      "Przejdź po stronie klawiszem Tab i sprawdź, czy po wskazanym skoku nadal wiadomo, gdzie kontynuować.",
    ],
    en: [
      "Keyboard navigation order",
      "Press Tab through the page and check whether it is clear how to continue after the jump.",
    ],
  },
  "form:error": {
    pl: [
      "Błąd w formularzu trudno zauważyć lub zrozumieć",
      'Wyślij formularz z pustym albo błędnym polem. Komunikat powinien być powiązany z polem atrybutem aria-describedby, pole oznaczone jako aria-invalid="true", a błąd ogłoszony, np. przez przeniesienie fokusu do pola albo w regionie aria-live. Treść powinna mówić, jak poprawić błąd.',
    ],
    en: [
      "Form error is hard to notice or understand",
      'Submit the form with an empty or invalid field. The message should be linked to the field with aria-describedby, the field marked aria-invalid="true" and the error announced, for example by moving focus to the field or through an aria-live region. The text should say how to fix the error.',
    ],
  },
  "kbd:focus-obscured": {
    pl: [
      "Pasek może zasłaniać aktywny element",
      "Użyj Tab i sprawdź, czy przyklejony nagłówek lub baner nie zakrywa aktywnego pola lub przycisku.",
    ],
    en: [
      "A bar may hide the active control",
      "Use Tab and check whether a sticky header or banner hides the active field or button.",
    ],
  },
  "structure:heading-level": {
    pl: [
      "Kolejność nagłówków",
      "Sprawdź, czy nagłówki tworzą logiczny spis treści. Po głównym tytule H1 użyj H2 dla sekcji, a H3 dla jej podsekcji.",
    ],
    en: [
      "Heading order",
      "Check that headings form a logical outline. Use H2 for sections below the H1 title and H3 for subsections.",
    ],
  },
  "layout:reflow": {
    pl: [
      "Treść wychodzi poza wąski ekran",
      "Sprawdź stronę na wąskim ekranie. Tekst powinien się zawijać, żeby można było go czytać bez przewijania w bok.",
    ],
    en: [
      "Content extends beyond a narrow screen",
      "On a narrow screen, check that text wraps so it can be read without sideways scrolling.",
    ],
  },
  "layout:zoom": {
    pl: [
      "Powiększony tekst może być ucięty",
      "Powiększ tekst do 200% i sprawdź, czy widać całe napisy. Jeśli znikają, poproś o usunięcie ograniczenia wysokości lub szerokości pola.",
    ],
    en: [
      "Enlarged text may be clipped",
      "Double the text size and check that all words remain visible. If text disappears, check fixed heights and widths.",
    ],
  },
  "layout:text-spacing": {
    pl: [
      "Po zwiększeniu odstępów może znikać tekst",
      "Sprawdź, czy po zwiększeniu odstępów między literami i wierszami pole rozszerza się wraz z tekstem.",
    ],
    en: [
      "Text may disappear after increasing spacing",
      "Check that the container grows with the text after increasing letter and line spacing.",
    ],
  },
};
export function guidance(f: Finding, lang: Language): Tip {
  const pl = lang === "pl";
  if (f.certainty === "needs-review" && f.ruleId === "axe:color-contrast")
    return pl
      ? [
          "Kontrast wymaga pomiaru",
          "Skaner nie ustalił kontrastu. Sprawdź kolory napisu i tła w tym miejscu, zwłaszcza gdy tekst leży na zdjęciu lub innym elemencie.",
        ]
      : [
          "Contrast needs a manual check",
          "The scanner could not determine the contrast. Check text against the actual background, especially over images or other elements.",
        ];
  const tip = tips[f.ruleId]?.[lang];
  if (
    f.certainty === "needs-review" &&
    f.layer === "rules" &&
    f.ruleId.startsWith("axe:")
  )
    return [
      f.message[lang],
      tip?.[1] ??
        (pl
          ? "Sprawdź ten element ręcznie. Skaner nie mógł wykonać pełnej oceny."
          : "Check the element manually. The scanner could not complete its assessment."),
    ];
  if (tip) return tip;
  const action = f.ruleId.startsWith("modal:")
    ? pl
      ? "Otwórz okno klawiszem Enter. Sprawdź, czy Tab pozostaje w oknie i czy Escape zamyka je oraz przywraca zaznaczenie poprzedniego przycisku."
      : "Open the dialog with Enter. Check that Tab stays inside and Escape closes it and returns focus to the opener."
    : f.layer === "judge"
      ? pl
        ? "Zweryfikuj sugestię modelu w kontekście strony."
        : "Review the model suggestion in context."
      : pl
        ? "Sprawdź wskazane miejsce na stronie. Jeśli zmiana wymaga edycji kodu, przekaż szczegóły techniczne osobie obsługującej witrynę."
        : "Inspect the listed element. Share the technical details with your developer if the change requires editing code.";
  return [f.message[lang], action];
}

const severity = { critical: 0, serious: 1, moderate: 2, minor: 3 };
export function groups(findings: Finding[], certainty: Finding["certainty"]) {
  const byRule = new Map<string, Finding[]>();
  for (const f of findings) {
    if (f.certainty !== certainty) continue;
    const key = f.ruleId;
    if (!byRule.has(key)) byRule.set(key, []);
    byRule.get(key)!.push(f);
  }
  const rank = (a: Finding, b: Finding) =>
    severity[a.severity] - severity[b.severity];
  return [...byRule.values()]
    .map((g) => g.sort(rank))
    .sort((a, b) => rank(a[0], b[0]) || b.length - a.length);
}
