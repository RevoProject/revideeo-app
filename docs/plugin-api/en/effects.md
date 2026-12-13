# Video effects

Video effects are small GLSL ES 1.0 shaders. ReVideeo runs them on the GPU, both in the preview and when the browser renders the film. The render server does not know them, so a project that uses effects is always rendered in the browser.

## Import an effect file

Open **Tools → Effects**, choose **Import effect** and pick a `.revfx.json` file. **Download an example effect** gives you a working starting point. Imported effects are stored in this browser; a project opened elsewhere needs the same effect imported there.

A shader can only read the pictures it is given, so importing an effect does not give it access to your projects or files. A very heavy shader can still make the editor slow.

```json
{
  "format": "revideeo-effect",
  "id": "my.fade-to-red",
  "name": "Fade to red",
  "params": [{ "key": "amount", "label": "Amount", "min": 0, "max": 1, "step": 0.01, "default": 0.5 }],
  "fragment": "vec4 effect(vec2 uv) { vec4 c = texture2D(uImage, uv); return vec4(mix(c.rgb, vec3(1.0, 0.0, 0.0), amount), c.a); }"
}
```

| Field | Meaning |
|-------|---------|
| `id` | Unique id, 2–64 letters, digits, `.`, `_`, `:` or `-`. Importing the same id replaces the effect. |
| `name` | Name shown in the panel. |
| `params` | Up to 12 settings. Numbers take `min`, `max`, `step`, `default`; colors take `"type": "color"` and a `#rrggbb` default. |
| `fragment` | One shader, or use `passes` with up to 4 shaders that run in order. |

## What a shader gets

Define `vec4 effect(vec2 uv)` and return straight (not premultiplied) color. `uv` runs from `(0, 0)` at the bottom left to `(1, 1)` at the top right. Each param is a uniform of the same name (`float`, or `vec3` for colors).

| Uniform | Meaning |
|---------|---------|
| `uImage` | The frame, or the previous pass |
| `uSource` | The frame before the first pass of this effect |
| `uResolution`, `uTexel` | Frame size in pixels, and the size of one pixel in `uv` |
| `uTime` | Seconds from the start of the clip |
| `uScale` | Frame height / 720. Multiply pixel distances by it so that preview and export match. |

## Register an effect from a plugin

With the `effects:register` permission, pass the same fields to `context.effects.registerEffect`:

```typescript
context.effects.registerEffect({
  id: 'my-plugin:invert',
  name: 'Invert',
  fragment: 'vec4 effect(vec2 uv) { vec4 c = texture2D(uImage, uv); return vec4(1.0 - c.rgb, c.a); }',
});
```
