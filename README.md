# Letter Rain

A calm typing background. Type a word and it gathers under a cloud, then drops when you pause and settles on a growing pile at the bottom of the screen. The clouds are dithered pixels that drift slowly inside, the **Rain** button lets soft pixel rain fall on your words, and **Clear** blows everything away with a gust of wind.

**[Live demo →](https://andersontsan.github.io/letter-rain/)**

- Letters gather into a word under a cloud as you type, and the word drops after a short pause (or right away on space or Enter)
- Words fall as a chain: each letter is linked to the next, so a word bends over the pile but keeps its spacing. Physics by [matter-js](https://brm.io/matter-js/)
- Clouds are dithered plasma in three layers, fainter at the back; the pattern inside them drifts slowly while the outlines stay still
- Rain is off until you press **Rain**. Drops fall from under the clouds and splash on the ground or on the first letter they hit
- **Backspace** edits the word you're typing; once it has dropped, Backspace removes the last letter on the pile
- **Clear** sends a left-to-right gust that throws every word off screen
- Typing is desktop only; on phones and tablets the clouds and rain still work
- Pauses when scrolled off screen, only listens to keys while the effect is mostly visible, and holds the clouds still for people who prefer reduced motion

There are two files:

| File | For |
| --- | --- |
| [`letter-rain.js`](letter-rain.js) | Any website, no framework or build step. This is the current version. |
| [`LetterRain.tsx`](LetterRain.tsx) | Framer (code component). Still the earlier version, with drifting ASCII clouds and smiley rain. |

## Any website

Copy [`letter-rain.js`](letter-rain.js) next to your page, then:

```html
<link href="https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;500;600&display=swap" rel="stylesheet" />

<section class="hero"></section>

<style>
  .hero { height: 100vh; }
</style>

<script type="module">
  import { createLetterRain } from "./letter-rain.js"

  const rain = createLetterRain(document.querySelector(".hero"), {
    fontFamily: `"IBM Plex Mono", ui-monospace, monospace`,
    fontSize: 13,
  })
</script>
```

It fills whatever element you pass in. To put your own content on top, give it `position: relative; z-index: 1`. Serve the page from a web server (or GitHub Pages): browsers block JavaScript modules on pages opened straight from disk.

`createLetterRain` returns:

- `clear()` blows every letter away, like pressing **Clear**
- `setRain(n)` sets the rain to `n` drops per second; `0` turns it off
- `destroy()` stops the effect and removes it from the page

[`index.html`](index.html) is a complete example.

## Framer

[`LetterRain.tsx`](LetterRain.tsx) hasn't been updated to the new version yet. To use it as it is:

1. In your project, open **Assets → Code → + → New Code File**, name it `LetterRain`, and paste in [`LetterRain.tsx`](LetterRain.tsx).
2. Drag **LetterRain** into your hero section.
3. Set it to **Position: Absolute** with top, right, bottom and left at **0**, and move it to the bottom of the hero's layers so your content stays on top.
4. Give the hero a height (for example 100vh) and **Overflow: Hidden**.
5. Adjust it from the right panel, then use **Preview** to try typing. Typing is off on the editor canvas, which shows "Hello" falling instead.

## Options

These are the `createLetterRain` options.

| Option | Default | What it does |
| --- | --- | --- |
| `fontSize` | `11` | Size of the letters, in px ([`index.html`](index.html) uses `13`) |
| `fontWeight` | `400` | Weight of the letters |
| `fontFamily` | `"Open Runde", system-ui, sans-serif` | Font for letters, hint and buttons ([`index.html`](index.html) uses IBM Plex Mono) |
| `color` | `#081F5C` | Letter and button colour |
| `cloudPalette` | `["#C9D1EA", "#8090C4", "#3A4C86"]` | Cloud tones from light to dark; the page shows through below the lightest |
| `cloudLayers` | `[0.35, 0.6, 1]` | Opacity of the far, middle and near clouds |
| `cloudSpeed` | `1` | How fast the pattern inside the clouds drifts; `0` holds it still |
| `cloudPixel` | `3` | Size of one cloud and rain pixel, in px |
| `cloudTop` | `96` | Distance from the top to the clouds, in px |
| `gravity` | `1` | How fast letters fall |
| `rain` | `0` | Drops per second at the start; `0` starts with rain off |
| `rainRate` | `7` | Drops per second when the **Rain** button turns rain on |
| `rainColor` | `rgba(8, 31, 92, 0.55)` | Rain colour |
| `showRainControl` | `true` | Show the **Rain** button |
| `wordPause` | `700` | Milliseconds without typing before the word drops |
| `wordStagger` | `160` | Milliseconds from a word's middle letters falling to its ends |
| `maxLetters` | `500` | Past this, the oldest letters shrink away |
| `hint` | `Type something` | Text at the bottom until someone types; empty to hide |
| `hintColor` | `rgba(8, 31, 92, 0.45)` | Hint colour |
| `clearLabel` | `Clear` | Clear button text |
| `buttonPosition` | `bottom-left` | `bottom-left`, `bottom-right`, `top-left` or `top-right`; buttons sit 24px from the edges |

## Credits

Physics by [matter-js](https://github.com/liabru/matter-js) (MIT), loaded from [esm.sh](https://esm.sh).

Made by [Anderson Tsan](https://anderson-tsan.framer.website/).
