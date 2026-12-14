// Letter Rain: letters fall and pile up as visitors type, dithered rain streaks fall from
// pixel clouds when rain is on, and "Clear" blows everything away. No framework needed.
//
//   import { createLetterRain } from "./letter-rain.js"
//   const rain = createLetterRain(document.querySelector(".hero"), { color: "#081F5C" })
//   rain.destroy() // when you're done
//
// This is the plain-JavaScript twin of LetterRain.tsx (the Framer component).

import Matter from "https://esm.sh/matter-js@0.19.0"

// Collision categories: blown-away letters stop colliding with the walls
const LETTER = 0x0001
const WALL = 0x0002

// 4x4 ordered-dither (Bayer) thresholds: cloud edges get sparse pixels, the core solid ones
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16)

const DEFAULTS = {
    fontSize: 11,
    fontWeight: 400,
    fontFamily: `"Open Runde", system-ui, sans-serif`,
    color: "#081F5C",
    cloudPalette: ["#C9D1EA", "#8090C4", "#3A4C86"], // cloud tones from light to dark; paper shows through below the first
    cloudLayers: [0.35, 0.6, 1], // opacity of the far, middle and near clouds
    cloudSpeed: 1, // how fast the plasma inside the clouds drifts; 0 holds it still
    cloudPixel: 3, // size of one cloud pixel, in px
    cloudTop: 96,
    gravity: 1,
    rain: 0, // raindrops per second at the start; 0 = off
    rainRate: 7, // raindrops per second when the Rain button turns rain on
    rainColor: "rgba(8, 31, 92, 0.55)",
    showRainControl: true,
    maxLetters: 500,
    wordPause: 700, // ms without typing before the word you're typing drops
    wordStagger: 160, // ms from the middle letters falling to the ends
    hint: "Type something",
    hintColor: "rgba(8, 31, 92, 0.45)",
    clearLabel: "Clear",
    buttonPosition: "bottom-left", // bottom-left | bottom-right | top-left | top-right
}

const RAIN_ICON = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 14.899A7 7 0 1 1 15.71 8h1.79a4.5 4.5 0 0 1 2.5 8.242"/><path d="M16 14v6"/><path d="M8 14v6"/><path d="M12 16v6"/></svg>`
const WIND_ICON = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12.8 19.6A2 2 0 1 0 14 16H2"/><path d="M17.5 8a2.5 2.5 0 1 1 2 4H2"/><path d="M9.8 4.4A2 2 0 1 1 11 8H2"/></svg>`

function el(tag, style = {}, props = {}) {
    const node = document.createElement(tag)
    Object.assign(node.style, style)
    Object.assign(node, props)
    return node
}

/**
 * Fills `target` (usually your hero section) with the Letter Rain effect.
 * Returns { clear, setRain, destroy }.
 */
export function createLetterRain(target, options = {}) {
    const o = { ...DEFAULTS, ...options }
    const { Engine, Bodies, Body, Composite, Constraint, Query, Sleeping } = Matter
    const touch = window.matchMedia("(hover: none)").matches
    const corner = o.buttonPosition.split("-")

    // ---- DOM -------------------------------------------------------------------

    if (getComputedStyle(target).position === "static") target.style.position = "relative"

    const root = el("div", { position: "absolute", inset: "0", overflow: "hidden", pointerEvents: "none", zIndex: "0" })
    const canvas = el("canvas", { position: "absolute", inset: "0", width: "100%", height: "100%" })
    root.append(canvas)

    const hint = el(
        "div",
        {
            position: "absolute",
            left: "0",
            right: "0",
            bottom: "32px",
            textAlign: "center",
            font: `500 14px ${o.fontFamily}`,
            color: o.hintColor,
            transition: "opacity 0.4s",
        },
        { textContent: o.hint }
    )
    if (!touch && o.hint) root.append(hint)

    // Controls sit in a corner of the screen, 24px from the edges, stacked: Rain above Clear
    const bar = el("div", { position: "absolute", [corner[0]]: "24px", left: "24px", right: "24px" })
    const row = el("div", {
        display: "flex",
        flexDirection: corner[0] === "top" ? "column-reverse" : "column",
        alignItems: corner[1] === "right" ? "flex-end" : "flex-start",
        gap: "8px",
    })
    bar.append(row)
    root.append(bar)

    const clearBtn = el(
        "button",
        {
            display: "flex",
            alignItems: "center",
            gap: "6px",
            boxSizing: "border-box",
            height: "36px",
            padding: "0 16px 0 13px",
            border: "none",
            borderRadius: "999px",
            background: "#171717",
            color: "#fff",
            font: `600 14px ${o.fontFamily}`,
            cursor: "pointer",
            transition: "opacity 0.25s, transform 0.25s",
        },
        { type: "button", innerHTML: WIND_ICON }
    )
    clearBtn.append(o.clearLabel)
    clearBtn.addEventListener("click", () => blow())
    row.append(clearBtn)

    let rainRate = o.rain
    let showRain = () => {}
    if (o.showRainControl) {
        const rainBtn = el(
            "button",
            {
                display: "flex",
                alignItems: "center",
                gap: "6px",
                boxSizing: "border-box",
                height: "36px", // same as the Clear button
                padding: "0 16px 0 13px",
                borderRadius: "999px",
                font: `600 14px ${o.fontFamily}`,
                cursor: "pointer",
                pointerEvents: "auto",
                transition: "background 0.2s, color 0.2s, border-color 0.2s",
            },
            { type: "button", innerHTML: RAIN_ICON }
        )
        rainBtn.append("Rain")
        showRain = () => {
            const on = rainRate > 0
            rainBtn.setAttribute("aria-pressed", String(on))
            rainBtn.style.background = on ? o.color : "rgba(255, 255, 255, 0.6)"
            rainBtn.style.color = on ? "#fff" : o.color
            rainBtn.style.border = `1px solid ${on ? o.color : "#E3E1E1"}`
        }
        rainBtn.addEventListener("click", () => {
            rainRate = rainRate > 0 ? 0 : o.rainRate
            showRain()
        })
        showRain()
        row.prepend(rainBtn)
    }

    target.prepend(root)

    // ---- Simulation ------------------------------------------------------------

    const ctx = canvas.getContext("2d")
    // Canvas text doesn't trigger a web font download, so ask for the letter font up front
    document.fonts?.load(`${o.fontWeight} ${o.fontSize}px ${o.fontFamily}`)
    const engine = Engine.create({ enableSleeping: true, positionIterations: 8, velocityIterations: 6 })
    engine.gravity.y = o.gravity
    const letters = []
    const drops = [] // rain streaks: purely visual, they don't touch the letters
    const splashes = [] // droplets thrown up where rain hits the ground
    let clouds = []
    let walls = []
    let w = 0
    let h = 0
    let dpr = 1
    let ratio = 1 // how much of the effect is on screen

    const rand = (a, b) => a + Math.random() * (b - a)
    const live = () => letters.filter((l) => !l.blown && !l.popAt).length

    // Show the Clear button only when there's something to clear
    function sync() {
        const has = live() > 0
        clearBtn.style.opacity = has ? "1" : "0"
        clearBtn.style.transform = has ? "none" : "translateY(6px) scale(0.96)"
        clearBtn.style.pointerEvents = has ? "auto" : "none"
        clearBtn.tabIndex = has ? 0 : -1
    }

    function layout() {
        w = root.offsetWidth
        h = root.offsetHeight
        dpr = Math.min(window.devicePixelRatio || 1, 2)
        canvas.width = Math.round(w * dpr)
        canvas.height = Math.round(h * dpr)
        Composite.remove(engine.world, walls)
        const T = 400
        const opts = { isStatic: true, collisionFilter: { category: WALL, mask: LETTER } }
        walls = [
            Bodies.rectangle(w / 2, h + T / 2, w + T * 2, T, opts),
            Bodies.rectangle(-T / 2, 0, T, h * 3, opts),
            Bodies.rectangle(w + T / 2, 0, T, h * 3, opts),
        ]
        Composite.add(engine.world, walls)
        for (const l of letters) Sleeping.set(l.body, false)
        makeClouds()
    }

    // Clouds sit still across the top in three layers: far ones are smaller and fainter,
    // near ones larger and solid. They may overlap; the nearer cloud owns every cell inside
    // its outline, so its pale rim draws a gap that keeps the two apart.
    // A fixed seed keeps the same sky through resizes.
    const cloudSeed = Math.floor(Math.random() * 2 ** 31)
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches
    let sky = null // one canvas pixel per cloud cell, scaled up when drawn
    let skyCells = null // the cells inside any cloud, with what doesn't change precomputed
    let skyPlasmaSeed = 0
    let skyDrawnAt = -Infinity

    function makeClouds() {
        const r = seeded(cloudSeed)
        const n = Math.max(4, Math.round(w / 170))
        const P = o.cloudPixel
        clouds = Array.from({ length: n }, (_, i) => {
            const depth = i % 3 // 0 far, 1 middle, 2 near
            const W = r.range(180, 300) * (0.75 + depth * 0.15)
            const H = W * r.range(0.38, 0.46)
            const x = ((i + r.range(0.1, 0.9)) / n) * w - W / 2
            const y = o.cloudTop + (2 - depth) * -6 + depth * 18 + r.range(-10, 14)
            const k = cloudShape(Math.max(-W * 0.15, Math.min(w - W * 0.85, x)), y, W, H, r)
            k.depth = depth
            return k
        }).sort((a, b) => a.depth - b.depth) // far first, near last
        skyPlasmaSeed = r.range(0, 1000)

        const bottom = Math.max(...clouds.map((k) => k.y + k.h))
        const cols = Math.ceil(w / P)
        const rows = Math.ceil(bottom / P)
        // The nearest cloud with this cell inside its outline owns it
        const owner = new Int16Array(cols * rows).fill(-1)
        const body = new Float32Array(cols * rows)
        const shade = new Float32Array(cols * rows)
        clouds.forEach((k, ci) => {
            const i0 = Math.max(0, Math.floor(k.x / P))
            const j0 = Math.max(0, Math.floor(k.y / P))
            const i1 = Math.min(cols, Math.ceil((k.x + k.w) / P))
            const j1 = Math.min(rows, Math.ceil((k.y + k.h) / P))
            for (let j = j0; j < j1; j++) {
                for (let i = i0; i < i1; i++) {
                    const f = k.shape((i + 0.5) * P, (j + 0.5) * P)
                    if (f <= 0) continue
                    const c = j * cols + i
                    owner[c] = ci
                    body[c] = Math.min(1, f * 2.6) // 0 at the rim, 1 a little way in
                    shade[c] = ((j + 0.5) * P - k.y) / k.h // heavier underside
                }
            }
        })
        const idx = []
        for (let c = 0; c < owner.length; c++) if (owner[c] >= 0) idx.push(c)
        skyCells = { cols, rows, idx: Int32Array.from(idx), owner, body, shade }

        // Each layer's palette, faded by its opacity, as RGBA bytes
        const rgb = o.cloudPalette.map(hexToRgb)
        const layers = clouds.map((k) => {
            const a = Math.round(255 * o.cloudLayers[k.depth])
            return rgb.map(([R, G, B]) => [R, G, B, a])
        })
        skyCells.layers = layers

        sky = document.createElement("canvas")
        sky.width = cols
        sky.height = rows
        skyCells.img = sky.getContext("2d").createImageData(cols, rows)
        skyDrawnAt = -Infinity
    }

    function hexToRgb(hex) {
        let h = hex.replace("#", "")
        if (h.length === 3) h = [...h].map((c) => c + c).join("")
        const n = parseInt(h, 16)
        return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
    }

    // A slowly drifting plasma: a few sine waves, one circling a centre, bent by a gentle
    // warp. `t` moves the waves. Returns 0..1 at any point on the page.
    function plasma(x, y, seed, t) {
        const s = 0.045
        const wx = x + 18 * Math.sin(y * 0.021 + seed + t * 0.7)
        const wy = y + 18 * Math.sin(x * 0.017 + seed * 1.7 - t * 0.5)
        const v =
            Math.sin(wx * s + seed + t) +
            Math.sin((wy * 0.8 + wx * 0.6) * s * 1.3 + seed * 0.5 - t * 1.3) +
            Math.sin(Math.hypot(wx - 300 - (seed % 200), wy - 40) * s * 0.9 - t * 0.8) +
            Math.sin((wx - wy) * s * 0.7 + seed * 2.1 + t * 0.6)
        return (v + 4) / 8
    }

    // Repaint the cloud cells: tone from the cloud's shape mixed with the plasma, snapped
    // between the two nearest palette tones by the Bayer threshold. Only cells inside a
    // cloud are touched, so the motion never leaks past the outlines. ~20 fps is plenty
    // for something this slow.
    function drawSky(now) {
        if (!skyCells || now - skyDrawnAt < 50) return
        skyDrawnAt = now
        const P = o.cloudPixel
        const { cols, idx, owner, body, shade, layers, img } = skyCells
        const data = img.data
        const levels = o.cloudPalette.length
        const t = still ? 0 : (now / 1000) * 0.12 * o.cloudSpeed
        for (let n = 0; n < idx.length; n++) {
            const c = idx[n]
            const i = c % cols
            const j = (c - i) / cols
            const v = Math.min(1, body[c] * (0.2 + 0.75 * plasma((i + 0.5) * P, (j + 0.5) * P, skyPlasmaSeed, t) + 0.2 * shade[c]))
            const tt = v * levels
            const lo = Math.floor(tt)
            const tone = Math.min(levels, tt - lo > BAYER[(j % 4) * 4 + (i % 4)] ? lo + 1 : lo)
            const o4 = c * 4
            if (tone <= 0) {
                data[o4 + 3] = 0
                continue
            }
            const col = layers[owner[c]][tone - 1]
            data[o4] = col[0]
            data[o4 + 1] = col[1]
            data[o4 + 2] = col[2]
            data[o4 + 3] = col[3]
        }
        sky.getContext("2d").putImageData(img, 0, 0)
    }

    // A puffy cloud (overlapping circles on a flat base) at (X, Y), size W x H.
    // shape() is above 0 inside the cloud and grows towards its core.
    function cloudShape(X, Y, W, H, r) {
        const base = H * 0.82
        const puffs = []
        const n = 4 + Math.floor(r.range(0, 3))
        for (let i = 0; i < n; i++) {
            const t = i / (n - 1)
            // Bigger puffs in the middle make the bumpy top
            const rad = H * (0.22 + 0.24 * Math.sin(Math.PI * t)) * r.range(0.85, 1.15)
            puffs.push({ x: W * (0.16 + 0.68 * t) + r.range(-10, 10), y: base - rad * r.range(0.6, 0.95), r: rad })
        }
        // Smaller puffs hanging underneath make the bottom lumpy instead of flat
        for (let i = 0; i < n - 1; i++) {
            const rad = H * r.range(0.14, 0.2)
            puffs.push({ x: W * (0.24 + (0.52 * i) / Math.max(1, n - 2)) + r.range(-15, 15), y: base - rad * r.range(0.1, 0.5), r: rad })
        }
        const shape = (gx, gy) => {
            const x = gx - X
            const y = gy - Y
            let f = 1 - Math.hypot((x - W / 2) / (W * 0.4), (y - (base - H * 0.2)) / (H * 0.18))
            for (const p of puffs) f = Math.max(f, 1 - Math.hypot(x - p.x, y - p.y) / p.r)
            return f
        }
        return { x: X, y: Y, w: W, h: H, shape }
    }

    function seeded(seed) {
        let a = seed >>> 0
        const next = () => {
            a = (a + 0x6d2b79f5) >>> 0
            let t = a
            t = Math.imul(t ^ (t >>> 15), t | 1)
            t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
            return ((t ^ (t >>> 14)) >>> 0) / 4294967296
        }
        return { range: (lo, hi) => lo + next() * (hi - lo) }
    }

    // A raindrop starts under a cloud and falls straight down, leaving a fading tail
    function spawnRain() {
        if (!clouds.length) return
        const P = o.cloudPixel
        const k = clouds[Math.floor(Math.random() * clouds.length)]
        drops.push({
            x: Math.floor((k.x + k.w * rand(0.15, 0.85)) / P) * P, // on the pixel grid, so it stays one column wide
            y: k.y + k.h * rand(0.6, 0.85),
            vy: rand(240, 320),
            len: rand(14, 26), // tail length in px
            floor: Infinity, // where it landed: the ground or the top of a letter
        })
    }

    // Where a drop lands, a few droplets hop up and out and fall back to that height
    function splash(x, y) {
        const P = o.cloudPixel
        const n = 3 + Math.floor(Math.random() * 3)
        for (let i = 0; i < n; i++) {
            const side = i % 2 ? 1 : -1
            splashes.push({ x, y: y - P, floor: Math.min(h, y + P), vx: side * rand(25, 70), vy: -rand(70, 130), age: 0, life: rand(280, 420) })
        }
    }

    // The first point between y0 and y1 (going down) where a drop at x meets a letter
    function hitLetter(bodies, x, y0, y1) {
        const step = 2
        for (let y = y0; y <= y1; y += step) if (Query.point(bodies, { x, y }).length) return y
        return null
    }

    const bayerAt = (c, r) => BAYER[(((r % 4) + 4) % 4) * 4 + (((c % 4) + 4) % 4)]

    // Each streak is walked cell by cell from the head: the head is solid and the tail
    // steps down through three flat shades, so it fades with no gaps (a gap made short
    // drops look like the letter "i")
    function drawRain(dt) {
        const P = o.cloudPixel
        const ground = Math.floor(h / P) // first cell row below the visible ground
        // Rain lands on letters too (not ones being blown away)
        const bodies = letters.filter((l) => !l.blown && !l.popAt).map((l) => l.body)
        ctx.fillStyle = o.rainColor
        for (let i = drops.length - 1; i >= 0; i--) {
            const d = drops[i]
            const y0 = d.y
            d.y += (d.vy * dt) / 1000
            if (d.floor === Infinity) {
                const hit = bodies.length ? hitLetter(bodies, d.x + P / 2, y0, Math.min(d.y, h)) : null
                if (hit !== null || d.y >= h) {
                    d.floor = hit ?? h
                    splash(d.x + P / 2, d.floor)
                }
            }
            if (d.y - d.len > d.floor) {
                drops.splice(i, 1)
                continue
            }
            const c = d.x / P
            const head = Math.floor(d.y / P)
            const steps = Math.ceil(d.len / P)
            const stop = Math.min(ground, Math.floor(d.floor / P)) // rows at or below where it landed are swallowed
            for (let s = 0; s <= steps; s++) {
                const r = head - s
                if (r >= stop) continue
                ctx.globalAlpha = Math.ceil((1 - s / (steps + 1)) * 3) / 3
                ctx.fillRect(c * P, r * P, P, P)
            }
        }
        ctx.globalAlpha = 1

        // Splash droplets: single pixels on a little arc that thin out as they fade
        const g = 900
        for (let i = splashes.length - 1; i >= 0; i--) {
            const p = splashes[i]
            p.age += dt
            p.vy += (g * dt) / 1000
            p.x += (p.vx * dt) / 1000
            p.y += (p.vy * dt) / 1000
            if (p.age >= p.life || p.y >= p.floor) {
                splashes.splice(i, 1)
                continue
            }
            const c = Math.floor(p.x / P)
            const r = Math.floor(p.y / P)
            if (r < ground && 1 - p.age / p.life > bayerAt(c, r) * 0.8) ctx.fillRect(c * P, r * P, P, P)
        }
    }

    // ---- Words -------------------------------------------------------------------
    // Typed letters gather under a cloud as a word. When typing pauses (or on space or
    // Enter) the word drops as a chain: each letter is its own body, hinged to the next
    // on the baseline where the font would join them, so the spacing stays true and the
    // word drapes over the pile like a string of beads. The middle letters let go first
    // and the ends follow, so the word sags into a smile and falls level. A one-sided
    // stagger would set the word spinning and land it end-first.

    let pending = null // { chars, cloud, born[], timer }

    // Glyph boxes for a word, laid out left to right as the font would set them
    function layoutWord(chars) {
        const font = `${o.fontWeight} ${o.fontSize}px ${o.fontFamily}`
        ctx.font = font
        let pen = 0
        const glyphs = chars.map((ch) => {
            const m = ctx.measureText(ch)
            const left = m.actualBoundingBoxLeft
            const right = m.actualBoundingBoxRight
            const asc = m.actualBoundingBoxAscent
            const desc = m.actualBoundingBoxDescent
            const g = {
                ch,
                font,
                bw: Math.max(left + right, o.fontSize * 0.25) + 1,
                bh: Math.max(asc + desc, o.fontSize * 0.25) + 1,
                ox: -(right - left) / 2, // from the box centre to the text origin
                oy: (asc - desc) / 2,
                cx: pen + (right - left) / 2, // box centre, from the word's start
                end: pen + m.width, // where the next letter starts
            }
            pen += m.width
            return g
        })
        return { glyphs, width: pen }
    }

    // Where the word hangs: centred under its cloud, kept on screen
    function wordOrigin(width) {
        const k = pending.cloud
        const cx = k ? k.x + k.w / 2 : w / 2
        const x = Math.max(12, Math.min(w - 12 - width, cx - width / 2))
        const y = k ? k.y + k.h + o.fontSize + 6 : o.cloudTop
        return { x, y }
    }

    function type(ch) {
        if (!pending) {
            const visible = clouds.filter((k) => k.x >= 0 && k.x + k.w <= w)
            pending = { chars: [], born: [], cloud: visible[Math.floor(Math.random() * visible.length)], timer: 0 }
        }
        pending.chars.push(ch)
        pending.born.push(performance.now())
        hint.style.opacity = "0"
        if (pending.chars.length >= 24) return release()
        clearTimeout(pending.timer)
        pending.timer = setTimeout(release, o.wordPause)
    }

    function unType() {
        if (!pending) return pop()
        pending.chars.pop()
        pending.born.pop()
        clearTimeout(pending.timer)
        if (pending.chars.length) pending.timer = setTimeout(release, o.wordPause)
        else pending = null
    }

    function release() {
        if (!pending) return
        clearTimeout(pending.timer)
        const { glyphs, width } = layoutWord(pending.chars)
        const origin = wordOrigin(width)
        pending = null
        if (!glyphs.length) return

        const now = performance.now()
        const mid = (glyphs.length - 1) / 2
        const made = glyphs.map((g, i) => {
            // Each letter floats weightless until its turn to fall (see floatLetters)
            // The hit box is a little narrower than the ink, so neighbours sit at true
            // spacing without shoving each other, yet a word still can't fold through itself
            const body = Bodies.rectangle(origin.x + g.cx, origin.y - g.oy, g.bw * 0.8, g.bh, {
                chamfer: { radius: Math.min(g.bw, g.bh) * 0.2 },
                restitution: 0.1,
                friction: 0.6,
                frictionAir: 0.02,
                collisionFilter: { category: LETTER, mask: LETTER | WALL },
            })
            Composite.add(engine.world, body)
            const l = { body, ch: g.ch, font: g.font, color: o.color, ox: g.ox, oy: g.oy, links: [], freeAt: now + (Math.abs(i - mid) / Math.max(1, mid)) * o.wordStagger }
            letters.push(l)
            return { l, g }
        })
        // Hinge each pair on the baseline, at the point where one letter ends and the next begins
        for (let i = 1; i < made.length; i++) {
            const a = made[i - 1]
            const b = made[i]
            const link = Constraint.create({
                bodyA: a.l.body,
                bodyB: b.l.body,
                pointA: { x: a.g.end - a.g.cx, y: a.g.oy },
                pointB: { x: a.g.end - b.g.cx, y: b.g.oy },
                length: 0,
                stiffness: 0.9,
                damping: 0.05,
            })
            Composite.add(engine.world, link)
            a.l.links.push(link)
            b.l.links.push(link)
        }
        // A soft brace between every other letter lets a word bend but not fold in half,
        // so it lands reading the right way up
        for (let i = 2; i < made.length; i++) {
            const a = made[i - 2]
            const b = made[i]
            const brace = Constraint.create({
                bodyA: a.l.body,
                bodyB: b.l.body,
                pointA: { x: 0, y: a.g.oy },
                pointB: { x: 0, y: b.g.oy },
                stiffness: 0.06,
                damping: 0.05,
            })
            Composite.add(engine.world, brace)
            a.l.links.push(brace)
            b.l.links.push(brace)
        }

        // Over the limit: the oldest letters shrink away and the pile settles
        const extra = live() - o.maxLetters
        for (let i = 0, n = 0; n < extra && i < letters.length; i++) {
            if (!letters[i].blown && !letters[i].popAt) {
                shrink(letters[i])
                n++
            }
        }
        sync()
    }

    // Letting go of a letter also cuts its links, so its neighbours fall free
    function unlink(l) {
        for (const c of l.links) Composite.remove(engine.world, c)
        l.links = []
    }

    function shrink(l) {
        l.popAt = performance.now()
        unlink(l)
    }

    // The typed word hangs under its cloud, each letter fading in as it's typed
    function drawPending(now) {
        if (!pending || !pending.chars.length) return
        const { glyphs, width } = layoutWord(pending.chars)
        const origin = wordOrigin(width)
        ctx.textBaseline = "alphabetic"
        ctx.fillStyle = o.color
        glyphs.forEach((g, i) => {
            ctx.globalAlpha = Math.min(1, (now - pending.born[i]) / 180)
            ctx.font = g.font
            ctx.fillText(g.ch, origin.x + g.cx + g.ox, origin.y)
        })
        ctx.globalAlpha = 1
    }

    function pop() {
        for (let i = letters.length - 1; i >= 0; i--) {
            if (!letters[i].blown && !letters[i].popAt) {
                shrink(letters[i])
                break
            }
        }
        sync()
    }

    function blow() {
        const now = performance.now()
        for (const l of letters) {
            if (l.blown || l.popAt) continue
            // A gust sweeping left to right
            l.blowAt = now + (Math.max(0, l.body.position.x) / w) * 350 + rand(0, 90)
            l.blown = true
        }
        sync()
    }

    // Letters waiting for their turn get a force that cancels gravity. The word stays
    // linked the whole time, so the falling middle tugs the ends after it.
    function floatLetters() {
        const g = engine.gravity.y * engine.gravity.scale
        for (const l of letters) if (l.freeAt !== undefined) l.body.force.y -= l.body.mass * g
    }

    function free(l) {
        l.freeAt = undefined
    }

    function gust(l) {
        free(l)
        const b = l.body
        Sleeping.set(b, false)
        b.collisionFilter.mask = LETTER
        Body.setVelocity(b, { x: rand(10, 22), y: -rand(9, 20) })
        Body.setAngularVelocity(b, rand(-0.35, 0.35))
        l.blowAt = undefined
    }

    layout()
    sync()
    const ro = new ResizeObserver(layout)
    ro.observe(root)

    const io = new IntersectionObserver(([e]) => (ratio = e.intersectionRatio), {
        threshold: [0, 0.25, 0.5, 0.75, 1],
    })
    io.observe(root)

    let raf = 0
    let last = performance.now()
    let drizzle = 0
    function frame(now) {
        raf = requestAnimationFrame(frame)
        const dt = Math.min(now - last, 50)
        last = now
        if (ratio === 0) return

        for (const l of letters) {
            if (l.freeAt !== undefined && now >= l.freeAt) free(l)
            if (l.blowAt !== undefined && now >= l.blowAt) gust(l)
        }

        // Rain: `rainRate` streaks per second
        drizzle += (rainRate * dt) / 1000
        for (; drizzle >= 1; drizzle--) spawnRain()

        // Two substeps keep small letters from tunnelling through each other
        floatLetters()
        Engine.update(engine, dt / 2)
        floatLetters()
        Engine.update(engine, dt / 2)

        // Clear in device pixels: w and h are rounded, so clearing those would leave a sliver
        ctx.setTransform(1, 0, 0, 1, 0, 0)
        ctx.clearRect(0, 0, canvas.width, canvas.height)
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
        ctx.textAlign = "left"

        ctx.imageSmoothingEnabled = false
        drawSky(now)
        if (sky) ctx.drawImage(sky, 0, 0, sky.width * o.cloudPixel, sky.height * o.cloudPixel)
        ctx.imageSmoothingEnabled = true
        drawRain(dt)

        ctx.textBaseline = "alphabetic"
        for (let i = letters.length - 1; i >= 0; i--) {
            const l = letters[i]
            const { x, y } = l.body.position
            const scale = l.popAt ? 1 - (now - l.popAt) / 160 : 1
            if (scale <= 0 || (l.blown && (y > h + 300 || x > w + 300 || x < -300))) {
                Composite.remove(engine.world, l.body)
                unlink(l)
                letters.splice(i, 1)
                continue
            }
            ctx.save()
            ctx.translate(x, y)
            ctx.rotate(l.body.angle)
            if (scale !== 1) ctx.scale(scale, scale)
            ctx.font = l.font
            ctx.fillStyle = l.color
            ctx.fillText(l.ch, l.ox, l.oy)
            ctx.restore()
        }
        drawPending(now)
    }
    raf = requestAnimationFrame(frame)

    function onKey(e) {
        if (ratio < 0.5 || e.ctrlKey || e.metaKey || e.altKey) return
        const t = e.target
        if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return
        if (e.key === "Backspace") return unType()
        if (e.key === " " || e.key === "Enter") {
            e.preventDefault() // don't scroll the page mid-sentence
            return release()
        }
        if ([...e.key].length === 1) type(e.key)
    }
    // Typing is desktop only; on phones and tablets it just rains
    if (!touch) window.addEventListener("keydown", onKey)

    return {
        /** Blow every letter away, like pressing Clear */
        clear: blow,
        /** Change the rain rate (streaks per second; 0 turns rain off) */
        setRain(n) {
            rainRate = n
            showRain()
        },
        /** Stop everything and remove the effect from the page */
        destroy() {
            cancelAnimationFrame(raf)
            if (pending) clearTimeout(pending.timer)
            ro.disconnect()
            io.disconnect()
            window.removeEventListener("keydown", onKey)
            Engine.clear(engine)
            root.remove()
        },
    }
}
