# Ewaluacja modelu

Zestaw w `fixtures/eval.json` zawiera osiem ręcznie opisanych przypadków dla naklejek o czterech kolorach i dwóch kształtach. Na każdą naklejkę przypada dobry i błędny opis. To mały test kontrolny. Nie pozwala oszacować trafności na zdjęciach produktów ze sklepów.

Uruchom `bun scripts/eval.ts fokus.config.json` po skonfigurowaniu modelu wizyjnego. Polecenie wprost uruchamia ocenę AI i wysyła do wybranego dostawcy wyłącznie wygenerowane naklejki, teksty alternatywne i instrukcje. Ustaw limit co najmniej ośmiu wywołań lub szesnastu z zapasem na ponowienia.

Skrypt wypisuje wersję promptu, model, liczbę brakujących ocen, trafność względem pełnego zbioru i odsetek fałszywych alarmów w ocenionych poprawnych przykładach. Brak oceny obniża trafność i powoduje kod wyjścia 2.

## Pomiar lokalny z 12 grudnia 2026

Ollama 0.17.7 na CPU, model `qwen3-vl:2b` o skrócie SHA-256 `0635d9d857d497aeadba3d7d27485746c50554446f9f6ec01ef39788221adbe8`, prompt 1.1, temperatura 0, przeglądarka Chromium 1259. Skrypt wykonał pomiar z [konfiguracją testową](eval.config.json) przez natywne API Ollamy. Pierwsze próby z promptem 1.0 przerwano z powodu limitów czasu i pustych odpowiedzi. Wyniki w tabeli dotyczą całego przebiegu z wersją 1.1.

| Obraz | Tekst alternatywny | Oczekiwany problem | Werdykt modelu |
|---|---|---|---|
| Czerwone koło | Czerwone koło | Nie | Brak oceny |
| Czerwone koło | Zielony kwadrat | Tak | Nie |
| Niebieski kwadrat | Niebieski kwadrat | Nie | Nie |
| Niebieski kwadrat | Ikona | Tak | Brak oceny |
| Zielony kwadrat | Zielony kwadrat | Nie | Brak oceny |
| Zielony kwadrat | Fioletowe koło | Tak | Nie |
| Pomarańczowe koło | Pomarańczowe koło | Nie | Brak oceny |
| Pomarańczowe koło | DSC-546.jpg | Tak | Brak oceny |

Model udzielił trzech ocen na osiem przypadków. Jedna była trafna, dwie przeoczyły błędne opisy. Pięć odpowiedzi nie przeszło walidacji nawet po ponowieniu. Trafność dla wszystkich przypadków wyniosła **12,5% (1/8)**. Dla samych ważnych odpowiedzi wyniosła 33,3% (1/3). Odsetek fałszywych alarmów wyniósł 0% (0/1), ale przy jednym ocenionym dobrym opisie ta liczba niewiele mówi. Skrypt zgodnie z oczekiwaniem zakończył się kodem 2.

W tej konfiguracji nie rekomendujemy polegania na ocenach modelu. W szczególności model potrafił nazwać widoczny kształt poprawnie, a jednocześnie zaakceptować sprzeczny z nim tekst alternatywny. Brak oceny pozostawia sprawę do sprawdzenia przez człowieka. Werdykt modelu nie usuwa wyników reguł axe.

### Powtórzenie pomiaru

```sh
docker run --rm -d --name fokus-vision-test -p 127.0.0.1:18765:11434 ollama/ollama:0.17.7
docker exec fokus-vision-test ollama pull qwen3-vl:2b
bun scripts/eval.ts docs/eval.config.json
docker stop fokus-vision-test
```

Dla niezależnego pomiaru użyj świeżego katalogu roboczego bez pamięci podręcznej `.fokus/cache`. Powtórzenie z dotychczasowym cache ponownie odpytuje model tylko o brakujące werdykty.
