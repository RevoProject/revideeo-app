# Efekty wideo

Efekty wideo to małe shadery GLSL ES 1.0. ReVideeo uruchamia je na GPU zarówno w podglądzie, jak i podczas renderowania filmu w przeglądarce. Serwer renderujący ich nie obsługuje, więc projekt z efektami jest zawsze renderowany w przeglądarce.

## Import pliku z efektem

Otwórz **Narzędzia → Efekty**, wybierz **Importuj efekt** i wskaż plik `.revfx.json`. **Pobierz przykładowy efekt** daje działający punkt wyjścia. Zaimportowane efekty są przechowywane w tej przeglądarce; projekt otwarty gdzie indziej wymaga zaimportowania tego samego efektu.

Shader może czytać tylko obrazy, które dostaje, więc import efektu nie daje mu dostępu do projektów ani plików. Bardzo ciężki shader może jednak spowolnić edytor.

```json
{
  "format": "revideeo-effect",
  "id": "my.fade-to-red",
  "name": "Przejście w czerwień",
  "params": [{ "key": "amount", "label": "Siła", "min": 0, "max": 1, "step": 0.01, "default": 0.5 }],
  "fragment": "vec4 effect(vec2 uv) { vec4 c = texture2D(uImage, uv); return vec4(mix(c.rgb, vec3(1.0, 0.0, 0.0), amount), c.a); }"
}
```

| Pole | Znaczenie |
|------|-----------|
| `id` | Unikalny identyfikator, 2–64 znaki: litery, cyfry, `.`, `_`, `:` lub `-`. Import tego samego id zastępuje efekt. |
| `name` | Nazwa widoczna w panelu. |
| `params` | Do 12 ustawień. Liczby przyjmują `min`, `max`, `step`, `default`; kolory `"type": "color"` i `default` w formacie `#rrggbb`. |
| `fragment` | Jeden shader albo `passes` z maksymalnie 4 shaderami uruchamianymi po kolei. |

## Co dostaje shader

Zdefiniuj `vec4 effect(vec2 uv)` i zwróć kolor bez premultiplikacji alfa. `uv` biegnie od `(0, 0)` w lewym dolnym rogu do `(1, 1)` w prawym górnym. Każdy parametr jest uniformem o tej samej nazwie (`float`, a dla koloru `vec3`).

| Uniform | Znaczenie |
|---------|-----------|
| `uImage` | Klatka albo wynik poprzedniego przebiegu |
| `uSource` | Klatka przed pierwszym przebiegiem tego efektu |
| `uResolution`, `uTexel` | Rozmiar klatki w pikselach i rozmiar jednego piksela w `uv` |
| `uTime` | Sekundy od początku klipu |
| `uScale` | Wysokość klatki / 720. Mnóż przez nią odległości w pikselach, aby podgląd i eksport były zgodne. |

## Rejestracja efektu z wtyczki

Mając uprawnienie `effects:register`, przekaż te same pola do `context.effects.registerEffect`:

```typescript
context.effects.registerEffect({
  id: 'my-plugin:invert',
  name: 'Negatyw',
  fragment: 'vec4 effect(vec2 uv) { vec4 c = texture2D(uImage, uv); return vec4(1.0 - c.rgb, c.a); }',
});
```
