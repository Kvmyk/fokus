# Zrzuty z zaznaczeniem i plik dla agenta

**Co.** Po testach każdego widoku skaner fotografuje element każdego wyniku dwa razy. Pierwszy obraz to cały ekran, pomniejszony do 720 px szerokości: element ma obrys, a reszta strony jest przyciemniona. Drugi to zbliżenie elementu z marginesem, wyrenderowane w skali od 1 do 3. Zbliżenie nie powstaje, gdy wycinek zająłby ponad połowę ekranu. Wtedy wystarcza pierwszy obraz. Pliki trafiają do `shots/`, a `report.json` wskazuje je w `evidence.overview` i `evidence.zoom`.

**Dlaczego obrys rysuje przeglądarka.** Obrys to tymczasowy element w warstwie najwyższej (`popover="manual"`), więc leży nad przyklejonymi nagłówkami i otwartymi oknami. Rysowanie na gotowym PNG wymagałoby dekodowania i kodowania obrazu w JavaScripcie. Nie dałoby się też zapisać JPEG bez nowej zależności. Element usuwamy zaraz po zdjęciach i przywracamy przewinięcie strony. Zrzuty powstają po wszystkich testach widoku, więc nie wpływają na wyniki warstw 1–3.

**Dlaczego zbliżenie przez CDP.** `Page.captureScreenshot` z `clip.scale` renderuje wycinek w większej rozdzielczości. Tekst w zbliżeniu jest ostry, a nie rozmyty jak przy powiększaniu pikseli. Grubość obrysu i odstęp od elementu dzielimy przez skalę, więc w każdym obrazie mają tyle samo pikseli.

**Rozmiar.** Raport HTML osadza obrazy w pliku, bo panel serwuje go z `img-src data:`. JPEG (jakość 70 dla ekranu, 82 dla zbliżenia) jest kilka razy mniejszy od PNG. Raport pokazuje zrzuty przy pierwszych trzech miejscach w grupie, a skaner oznacza najwyżej 40 elementów na widok, zaczynając od wyników `confirmed`. Na lokalnym sklepie (7 widoków, 70 wyników) raport ma ok. 600 KB.

**Schemat.** Nowe pola są opcjonalne, więc `schemaVersion` pozostaje `1.0`, a wtyczka WordPress przyjmuje raporty jak dotąd. Walidator ścisłego schematu z poprzedniej wersji `docs/report.schema.json` odrzuci nowe pola. Trzeba użyć aktualnego pliku.

**`agent.md`.** Lista zadań dla asystenta AI pracującego w repozytorium motywu lub sklepu. Zawiera zasady wynikające ze specyfikacji: bez nakładek, bez zmian w działaniu koszyka i kasy, bez zmian treści w bazie z pominięciem człowieka, bez stwierdzeń o zgodności. Do tego weryfikacja wyników `likely` i `needs-review` przed zmianą oraz ponowny skan z `diff` na końcu. Każda grupa ma najwyżej 20 miejsc, a resztę zawiera `report.json`. HTML przechodzi przez `redact` z `core`, tę samą funkcję co dane wysyłane do modelu.
