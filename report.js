// Charts for the Alzheimer's MRI Classification report.
//
// The numbers are the notebook's own saved results (results/*.json: each
// model's training history, classification report and confusion matrix), so
// re-running the notebook updates this page too. Charts are plain SVG or HTML,
// drawn at the width of their container and redrawn when it changes. Every
// chart has a hover tooltip, the same readout from the keyboard (focus the
// chart, then use the arrow keys), and a table view.

const SVG = "http://www.w3.org/2000/svg";
const css = getComputedStyle(document.documentElement);
const token = (name, fallback) => css.getPropertyValue(name).trim() || fallback;
// The site's default chart palette (BRAND_GUIDELINES 7.7): navy for the main
// series, slate for context.
// Read when each chart is drawn (computed styles are live), so the charts
// follow the site's light or dark mode; see onThemeChange below.
const COLOR = {
    get main() { return token("--color-data-main", "#284a63"); },
    get context() { return token("--color-data-context", "#64748b"); },
    get surface() { return token("--color-bg", "#ffffff"); },
    get ink() { return token("--color-text", "#1e293b"); }
};

// Calls back when the page switches between light and dark: the visitor's
// device setting changed, or they used the site header's toggle (which sets
// data-theme on <html>).
function onThemeChange(callback) {
    window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", callback);
    new MutationObserver(callback).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
}

const pct = n => `${(n * 100).toFixed(1)}%`;
const fmt = new Intl.NumberFormat("en-US");

// ---------------------------------------------------------------- helpers

function el(tag, attrs = {}, parent) {
    const node = document.createElementNS(SVG, tag);
    for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
    if (parent) parent.append(node);
    return node;
}

function html(tag, props = {}, ...children) {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) {
        if (k === "class") node.className = v;
        else if (k === "style") node.style.cssText = v;
        else node.setAttribute(k, v);
    }
    for (const child of children) node.append(child instanceof Node ? child : document.createTextNode(String(child)));
    return node;
}

function linear([d0, d1], [r0, r1]) {
    const f = v => r0 + ((v - d0) / (d1 - d0)) * (r1 - r0);
    f.invert = p => d0 + ((p - r0) / (r1 - r0)) * (d1 - d0);
    return f;
}

function niceStep(span, count) {
    const raw = span / count;
    const pow = 10 ** Math.floor(Math.log10(raw));
    const m = raw / pow;
    return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10) * pow;
}

function ticks(lo, hi, count) {
    const step = niceStep(hi - lo, count);
    const out = [];
    for (let v = Math.ceil(lo / step - 1e-9) * step; v <= hi + step * 1e-9; v += step) out.push(+v.toFixed(10));
    return out;
}

function svgFor(container, width, height, label) {
    container.replaceChildren();
    const svg = el("svg", { viewBox: `0 0 ${width} ${height}`, width, height, role: "img", "aria-label": label });
    container.append(svg);
    return svg;
}

function legend(items) {
    return html("div", { class: "chart-legend", "aria-hidden": "true" },
        ...items.map(({ label, color, bar }) => html("span", {}, html("i", { class: bar ? "key-bar" : "", style: `--key:${color}` }), label)));
}

function table(headers, rows, numeric = []) {
    const t = html("table");
    const head = html("tr", {}, ...headers.map((h, i) => html("th", { class: numeric.includes(i) ? "num" : "", scope: "col" }, h)));
    t.append(html("thead", {}, head));
    const body = html("tbody");
    for (const row of rows) body.append(html("tr", {}, ...row.map((c, i) => html("td", { class: numeric.includes(i) ? "num" : "" }, c))));
    t.append(body);
    return t;
}

// ---------------------------------------------------------------- tooltip

const tip = document.getElementById("chart-tip");
const live = document.getElementById("chart-live");

function showTip(content, x, y) {
    tip.replaceChildren(...content);
    tip.hidden = false;
    const { width, height } = tip.getBoundingClientRect();
    let left = x + 14;
    let top = y - height - 10;
    if (left + width > innerWidth - 8) left = x - width - 14;
    if (top < 8) top = y + 16;
    tip.style.left = `${Math.max(8, left)}px`;
    tip.style.top = `${Math.min(innerHeight - height - 8, top)}px`;
}
function hideTip() { tip.hidden = true; }

// Tooltip rows: the value leads, the label follows (dataviz interaction rules).
const tipValue = text => html("span", { class: "tip-value" }, text);
const tipLabel = text => html("span", { class: "tip-label" }, text);

// Hover and keyboard for one chart. `points` are [{x, y, ...}] in SVG
// coordinates; `find` maps a pointer position to a point index; `show`
// draws the highlight and returns the tooltip content.
function interact(container, svg, points, { find, show, clear, describe }) {
    let index = -1;
    container.tabIndex = 0;
    const toScreen = p => {
        const box = svg.getBoundingClientRect();
        const s = box.width / svg.viewBox.baseVal.width;
        return [box.left + p.x * s, box.top + p.y * s];
    };
    const select = (i, fromKeyboard) => {
        index = i;
        clear();
        if (i < 0) { hideTip(); return; }
        const content = show(points[i]);
        const [sx, sy] = toScreen(points[i]);
        showTip(content, sx, sy);
        if (fromKeyboard) live.textContent = describe(points[i]);
    };
    svg.addEventListener("pointermove", event => {
        const box = svg.getBoundingClientRect();
        const s = svg.viewBox.baseVal.width / box.width;
        select(find((event.clientX - box.left) * s, (event.clientY - box.top) * s), false);
    });
    svg.addEventListener("pointerleave", () => select(-1));
    container.addEventListener("keydown", event => {
        const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
        if (event.key === "Escape") { select(-1); return; }
        if (!step) return;
        event.preventDefault();
        const next = index < 0 ? (step > 0 ? 0 : points.length - 1) : Math.min(points.length - 1, Math.max(0, index + step));
        select(next, true);
    });
    container.addEventListener("blur", () => select(-1));
}

// Nearest point by x only (time series), from a sorted array.
function nearestX(points, x) {
    let lo = 0, hi = points.length - 1;
    while (hi - lo > 1) {
        const mid = (lo + hi) >> 1;
        if (points[mid].x < x) lo = mid; else hi = mid;
    }
    return Math.abs(points[lo].x - x) <= Math.abs(points[hi].x - x) ? lo : hi;
}

// Horizontal bars from zero, one row per category.
function barRows(container, width, { rows, domain, tickCount, label, colorOf, valueText, labelClass, directLabel, tipFor, legendItems }) {
    const narrow = width < 600;
    const labelW = narrow ? 0 : Math.min(300, width * 0.36);
    const rowH = narrow ? 40 : 26;
    const m = { top: 8, right: 56, bottom: 26, left: narrow ? 8 : labelW + 12 };
    const height = m.top + rows.length * rowH + m.bottom;
    const x = linear(domain, [m.left, width - m.right]);

    const wrap = html("div");
    if (legendItems) wrap.append(legend(legendItems));
    const holder = html("div");
    wrap.append(holder);
    container.replaceChildren(wrap);
    const svg = svgFor(holder, width, height, label);

    const grid = el("g", { class: "grid" }, svg);
    const axis = el("g", { class: "axis" }, svg);
    const hover = el("rect", { class: "hover-row", x: 0, width, height: rowH, visibility: "hidden" }, svg);
    for (const v of ticks(domain[0], domain[1], tickCount)) {
        el("line", { x1: x(v), x2: x(v), y1: m.top, y2: height - m.bottom }, grid);
        el("text", { x: x(v), y: height - 8, "text-anchor": "middle" }, axis).textContent = valueText(v, true);
    }
    const zero = Math.max(domain[0], 0);
    el("line", { class: "zero-line", x1: x(zero), x2: x(zero), y1: m.top, y2: height - m.bottom }, svg);

    const barH = narrow ? 12 : 14;
    const points = rows.map((row, i) => {
        const top = m.top + i * rowH;
        const barY = narrow ? top + rowH - barH - 6 : top + (rowH - barH) / 2;
        const x0 = x(zero), x1 = x(row.value);
        const left = Math.min(x0, x1), w = Math.max(1, Math.abs(x1 - x0));
        // Square at the baseline, 4px rounded at the data end.
        const r = Math.min(4, w / 2, barH / 2);
        const right = row.value >= zero;
        const path = right
            ? `M${left},${barY} h${w - r} a${r},${r} 0 0 1 ${r},${r} v${barH - 2 * r} a${r},${r} 0 0 1 ${-r},${r} h${-(w - r)} z`
            : `M${left + w},${barY} h${-(w - r)} a${r},${r} 0 0 0 ${-r},${r} v${barH - 2 * r} a${r},${r} 0 0 0 ${r},${r} h${w - r} z`;
        el("path", { d: path, fill: colorOf(row) }, svg);
        const text = el("text", narrow
            ? { x: 8, y: top + 13, class: `row-label ${labelClass?.(row) ?? ""}` }
            : { x: m.left - 12, y: top + rowH / 2 + 4, "text-anchor": "end", class: `row-label ${labelClass?.(row) ?? ""}` }, svg);
        text.textContent = row.label;
        if (directLabel?.(row)) {
            el("text", {
                x: right ? left + w + 6 : left - 6, y: barY + barH / 2 + 4,
                "text-anchor": right ? "start" : "end", class: "value-label"
            }, svg).textContent = valueText(row.value);
        }
        return { ...row, x: right ? left + w : left, y: barY + barH / 2, top };
    });

    interact(container, svg, points, {
        find: (px, py) => {
            const i = Math.floor((py - m.top) / rowH);
            return i >= 0 && i < points.length ? i : -1;
        },
        show(p) { hover.setAttribute("y", p.top); hover.setAttribute("visibility", "visible"); return tipFor(p); },
        clear() { hover.setAttribute("visibility", "hidden"); },
        describe: p => tipFor(p).map(n => n.textContent).join(". ")
    });
}

// Learning curves: accuracy above, loss below, training and validation per
// epoch, with one crosshair across both.
function learningCurves(container, width, { history, name, marker }) {
    const narrow = width < 600;
    const n = history.accuracy.length;
    // A row above the panels for the marker label, when there is one.
    const m = { top: marker ? 26 : 8, right: narrow ? 72 : 92, bottom: 46, left: 48 };
    const panelH = narrow ? 170 : 200;
    const gap = 40;
    const height = m.top + 18 + panelH + gap + 18 + panelH + m.bottom;
    const x = linear([1, Math.max(2, n)], [m.left, width - m.right]);

    const wrap = html("div");
    wrap.append(legend([
        { label: "Validation", color: COLOR.main },
        { label: "Training", color: COLOR.context }
    ]));
    const holder = html("div");
    wrap.append(holder);
    container.replaceChildren(wrap);
    const best = history.val_accuracy.indexOf(Math.max(...history.val_accuracy));
    const svg = svgFor(holder, width, height,
        `${name} learning curves over ${n} epochs. Best validation accuracy ${pct(history.val_accuracy[best])} at epoch ${best + 1}.`);

    const panels = [
        { title: "Accuracy", keys: ["val_accuracy", "accuracy"], top: m.top + 18, format: v => pct(v) },
        { title: "Loss", keys: ["val_loss", "loss"], top: m.top + 18 + panelH + gap + 18, format: v => v.toFixed(3) }
    ];
    const grid = el("g", { class: "grid" }, svg);
    const axis = el("g", { class: "axis" }, svg);

    for (const panel of panels) {
        const values = panel.keys.flatMap(k => history[k]);
        let lo = Math.min(...values), hi = Math.max(...values);
        if (panel.title === "Accuracy") hi = Math.min(1, hi);
        const step = niceStep(hi - lo, 4);
        lo = Math.floor(lo / step) * step;
        hi = Math.ceil(hi / step) * step;
        const y = linear([lo, hi], [panel.top + panelH, panel.top]);
        panel.y = y;
        el("text", { x: m.left, y: panel.top - 8, class: "panel-title" }, svg).textContent = panel.title;
        for (const v of ticks(lo, hi, 4)) {
            el("line", { x1: m.left, x2: width - m.right, y1: y(v), y2: y(v) }, grid);
            el("text", { x: m.left - 8, y: y(v) + 4, "text-anchor": "end" }, axis).textContent =
                panel.title === "Accuracy" ? `${Math.round(v * 100)}%` : v.toFixed(2);
        }
        el("line", { x1: m.left, x2: width - m.right, y1: panel.top + panelH, y2: panel.top + panelH }, axis);
        // Training first, validation on top.
        [...panel.keys].reverse().forEach(key => {
            const color = key.startsWith("val_") ? COLOR.main : COLOR.context;
            const d = history[key].map((v, i) => `${i ? "L" : "M"}${x(i + 1).toFixed(1)},${y(v).toFixed(1)}`).join("");
            el("path", { d, fill: "none", stroke: color, "stroke-width": 2, "stroke-linejoin": "round" }, svg);
        });
        // Direct labels at the line ends, pushed apart when the lines end
        // close together.
        let [vy, ty] = panel.keys.map(k => y(history[k][n - 1]));
        if (Math.abs(vy - ty) < 14) {
            const mid = (vy + ty) / 2, up = vy <= ty ? -1 : 1;
            vy = mid + up * 7;
            ty = mid - up * 7;
        }
        el("text", { x: x(n) + 6, y: vy + 4, class: "value-label" }, svg).textContent = "Validation";
        el("text", { x: x(n) + 6, y: ty + 4, class: "value-label" }, svg).textContent = "Training";
    }
    const epochTicks = ticks(1, n, narrow ? 4 : 8).filter(v => Number.isInteger(v));
    for (const v of [1, ...epochTicks.filter(v => v > 1)]) {
        el("text", { x: x(v), y: height - m.bottom + 18, "text-anchor": "middle" }, axis).textContent = v;
    }
    el("text", { x: (m.left + width - m.right) / 2, y: height - 6, "text-anchor": "middle", class: "axis-title" }, axis).textContent = "Epoch";

    // Where training continued with a lower learning rate (severity model).
    if (marker) {
        const mx = x(marker.epoch + 0.5);
        el("line", { x1: mx, x2: mx, y1: 4, y2: height - m.bottom, class: "marker-line" }, svg);
        // On narrow charts the label goes to the left of the line, so it
        // doesn't run off the edge.
        el("text", narrow
            ? { x: mx - 6, y: 14, "text-anchor": "end", class: "marker-label" }
            : { x: mx + 6, y: 14, class: "marker-label" }, svg).textContent = narrow ? `${marker.short} →` : marker.label;
    }

    const cross = el("line", { class: "crosshair", y1: m.top + 18, y2: height - m.bottom, visibility: "hidden" }, svg);
    const points = history.accuracy.map((_, i) => ({ i, x: x(i + 1), y: panels[0].y(history.val_accuracy[i]) }));
    const tipFor = p => [
        tipValue(`${pct(history.val_accuracy[p.i])} validation accuracy`),
        tipLabel(`Epoch ${p.i + 1} of ${n}`),
        tipLabel(`Training accuracy ${pct(history.accuracy[p.i])}`),
        tipLabel(`Loss: validation ${history.val_loss[p.i].toFixed(3)}, training ${history.loss[p.i].toFixed(3)}`)
    ];
    interact(container, svg, points, {
        find: px => (px < m.left - 10 || px > width - m.right + 10 ? -1 : nearestX(points, px)),
        show(p) { cross.setAttribute("x1", p.x); cross.setAttribute("x2", p.x); cross.setAttribute("visibility", "visible"); return tipFor(p); },
        clear() { cross.setAttribute("visibility", "hidden"); },
        describe: p => tipFor(p).map(node => node.textContent).join(". ")
    });
}

// Dots on a shared scale, one row per model, for metrics that differ by a
// few points near the top of the range (a bar from zero would hide that).
function dotRows(container, width, { rows, domain, label, tipFor }) {
    const narrow = width < 600;
    const labelW = narrow ? 0 : 170;
    const rowH = narrow ? 44 : 32;
    const m = { top: 8, right: 64, bottom: 26, left: narrow ? 12 : labelW + 16 };
    const height = m.top + rows.length * rowH + m.bottom;
    const x = linear(domain, [m.left, width - m.right]);
    const svg = svgFor(container, width, height, label);
    const grid = el("g", { class: "grid" }, svg);
    const axis = el("g", { class: "axis" }, svg);
    const hover = el("rect", { class: "hover-row", x: 0, width, height: rowH, visibility: "hidden" }, svg);
    for (const v of ticks(domain[0], domain[1], narrow ? 4 : 8)) {
        el("line", { x1: x(v), x2: x(v), y1: m.top, y2: height - m.bottom }, grid);
        el("text", { x: x(v), y: height - 8, "text-anchor": "middle" }, axis).textContent = `${Math.round(v * 100)}%`;
    }
    const points = rows.map((row, i) => {
        const top = m.top + i * rowH;
        const cy = narrow ? top + rowH - 12 : top + rowH / 2;
        el("text", narrow
            ? { x: 12, y: top + 14, class: "row-label" }
            : { x: m.left - 16, y: cy + 4, "text-anchor": "end", class: "row-label" }, svg).textContent = row.label;
        el("line", { x1: x(domain[0]), x2: x(row.value), y1: cy, y2: cy, class: "dot-track" }, svg);
        el("circle", { cx: x(row.value), cy, r: 6, fill: COLOR.main, stroke: COLOR.surface, "stroke-width": 2 }, svg);
        el("text", { x: x(row.value) + 12, y: cy + 4, class: "value-label" }, svg).textContent = pct(row.value);
        return { ...row, x: x(row.value), y: cy, top };
    });
    interact(container, svg, points, {
        find: (px, py) => { const i = Math.floor((py - m.top) / rowH); return i >= 0 && i < points.length ? i : -1; },
        show(p) { hover.setAttribute("y", p.top); hover.setAttribute("visibility", "visible"); return tipFor(p); },
        clear() { hover.setAttribute("visibility", "hidden"); },
        describe: p => tipFor(p).map(node => node.textContent).join(". ")
    });
}

// A confusion matrix as a real table: rows are the true class, columns the
// prediction. Shading is the share of each true class (one hue, light to
// dark), so the diagonal reads as recall.
function confusionMatrix(container, { matrix, labels, caption }) {
    const t = html("table", { class: "cm" });
    t.append(html("caption", { class: "sr-only" }, caption));
    const head = html("tr", {}, html("td", { class: "cm-corner" }, html("span", {}, "True ↓ / Predicted →")),
        ...labels.map(l => html("th", { scope: "col" }, l)));
    t.append(html("thead", {}, head));
    const body = html("tbody");
    matrix.forEach((row, r) => {
        const total = row.reduce((a, b) => a + b, 0);
        const tr = html("tr", {}, html("th", { scope: "row" }, labels[r]));
        row.forEach((count, c) => {
            const share = total ? count / total : 0;
            const td = html("td", {
                class: `${r === c ? "cm-hit" : "cm-miss"}${share > 0.5 ? " is-dark" : ""}`,
                style: `--share:${share.toFixed(3)}`,
                title: `True ${labels[r]}, predicted ${labels[c]}: ${count} of ${total} (${pct(share)})`
            }, html("strong", {}, fmt.format(count)), html("span", {}, pct(share)));
            tr.append(td);
        });
        body.append(tr);
    });
    t.append(body);
    container.replaceChildren(t);
}

// ---------------------------------------------------------------- page

const BINARY = ["Non-Demented", "Demented"];
// The notebook orders severity results Non, Very Mild, Mild (labels [1, 2, 0]).
const SEVERITY = ["Non-Demented", "Very Mild", "Mild"];
const MODELS = {
    baseline: { name: "Baseline CNN", file: "baseline_cnn" },
    augmented: { name: "Augmented CNN", file: "augmented_cnn" },
    cropped: { name: "Cropped CNN", file: "cropped_cnn" },
    severity: { name: "Severity CNN", file: "severity_cnn" }
};

async function load() {
    const get = path => fetch(new URL(path, import.meta.url)).then(r => {
        if (!r.ok) throw new Error(path);
        return r.json();
    });
    const data = {};
    await Promise.all(Object.entries(MODELS).map(async ([key, { file }]) => {
        data[key] = { history: await get(`results/${file}_history.json`), val: await get(`results/${file}_val.json`) };
    }));
    data.severity.test = await get("results/severity_cnn_test.json");
    return data;
}

function render(data) {
    const recall = key => data[key].val.report.Demented.recall;
    const missed = key => data[key].val.confusion_matrix[1][0];
    const set = (key, text) => document.querySelectorAll(`[data-stat="${key}"]`).forEach(n => { n.textContent = text; });
    set("aug-acc", pct(data.augmented.val.accuracy));
    set("test-acc", pct(data.severity.test.accuracy));
    set("base-acc", pct(data.baseline.val.accuracy));
    set("crop-acc", pct(data.cropped.val.accuracy));
    set("sev-acc", pct(data.severity.val.accuracy));
    set("base-missed", missed("baseline"));
    set("aug-missed", missed("augmented"));

    // Learning curves, one model at a time.
    let curveModel = "baseline";
    const curves = document.querySelector('[data-chart="curves"]');
    const marker = { epoch: 39, label: "Learning-rate reduction from here", short: "Learning rate reduced" };
    const drawCurves = (c, w) => learningCurves(c, w, {
        history: data[curveModel].history,
        name: MODELS[curveModel].name,
        marker: curveModel === "severity" ? marker : null
    });
    for (const button of document.querySelectorAll("[data-curve]")) {
        button.addEventListener("click", () => {
            curveModel = button.dataset.curve;
            for (const b of document.querySelectorAll("[data-curve]")) {
                const on = b === button;
                b.classList.toggle("selected", on);
                b.setAttribute("aria-pressed", String(on));
            }
            hideTip();
            drawCurves(curves, Math.floor(curves.getBoundingClientRect().width));
        });
    }

    const binaryRows = ["baseline", "augmented", "cropped"].map(key => ({
        key, label: MODELS[key].name, value: data[key].val.accuracy, recall: recall(key), missed: missed(key),
        falseAlarms: data[key].val.confusion_matrix[0][1]
    }));
    const charts = {
        curves: drawCurves,
        accuracy: (c, w) => dotRows(c, w, {
            rows: [...binaryRows, { key: "severity", label: "Severity CNN (3 classes)", value: data.severity.val.accuracy }],
            domain: [0.9, 1],
            label: `Validation accuracy: ${binaryRows.map(r => `${r.label} ${pct(r.value)}`).join(", ")}, Severity CNN ${pct(data.severity.val.accuracy)}.`,
            tipFor: r => [tipValue(`${pct(r.value)} validation accuracy`), tipLabel(r.label),
                ...(r.missed !== undefined ? [tipLabel(`${r.missed} dementia cases missed, ${r.falseAlarms} false alarms`)] : [])]
        }),
        recall: (c, w) => dotRows(c, w, {
            rows: binaryRows.map(r => ({ ...r, value: r.recall })),
            domain: [0.9, 1],
            label: `Demented recall: ${binaryRows.map(r => `${r.label} ${r.recall.toFixed(3)}`).join(", ")}.`,
            tipFor: r => [tipValue(`${r.recall.toFixed(3)} Demented recall`), tipLabel(r.label), tipLabel(`${r.missed} of 470 dementia cases missed`)]
        }),
        classes: (c, w) => barRows(c, w, {
            rows: [
                { label: "Non_Demented", value: 2240 },
                { label: "Very_Mild_Demented", value: 1568 },
                { label: "Mild_Demented", value: 627 }
            ],
            domain: [0, 2400],
            tickCount: 6,
            label: "Training images per class: Non_Demented 2,240, Very_Mild_Demented 1,568, Mild_Demented 627.",
            colorOf: () => COLOR.main,
            valueText: v => fmt.format(v),
            directLabel: () => true,
            tipFor: row => [tipValue(`${fmt.format(row.value)} images`), tipLabel(row.label), tipLabel(`${pct(row.value / 4435)} of the training set`)]
        })
    };

    // Confusion matrices.
    const matrices = {
        "baseline": { matrix: data.baseline.val.confusion_matrix, labels: BINARY, caption: "Baseline CNN, validation set" },
        "augmented": { matrix: data.augmented.val.confusion_matrix, labels: BINARY, caption: "Augmented CNN, validation set" },
        "cropped": { matrix: data.cropped.val.confusion_matrix, labels: BINARY, caption: "Cropped CNN, validation set" },
        "severity-val": { matrix: data.severity.val.confusion_matrix, labels: SEVERITY, caption: "Severity CNN, validation set" },
        "severity-test": { matrix: data.severity.test.confusion_matrix, labels: SEVERITY, caption: "Severity CNN, test set" }
    };
    for (const node of document.querySelectorAll("[data-matrix]")) confusionMatrix(node, matrices[node.dataset.matrix]);

    // Table views.
    const report = (r, cls) => r.report[cls];
    const tables = {
        classes: () => table(["Class", "Train", "Validation", "Test"], [
            ["Non_Demented", "2,240", "480", "480"], ["Very_Mild_Demented", "1,568", "336", "336"],
            ["Mild_Demented", "627", "134", "135"], ["Total", "4,435", "950", "951"]], [1, 2, 3]),
        models: () => table(["Model", "Validation accuracy", "Demented recall", "Missed dementia cases", "False alarms"],
            [...binaryRows.map(r => [r.label, pct(r.value), r.recall.toFixed(3), String(r.missed), String(r.falseAlarms)]),
                ["Severity CNN (3 classes)", pct(data.severity.val.accuracy), "—", "—", "—"]], [1, 2, 3, 4]),
        severity: () => table(["Class", "Split", "Precision", "Recall", "F1", "Images"],
            ["val", "test"].flatMap(split => ["Non_Demented", "Very_Mild_Demented", "Mild_Demented"].map(cls => {
                const r = report(data.severity[split], cls);
                return [cls, split === "val" ? "Validation" : "Test", r.precision.toFixed(2), r.recall.toFixed(2), r["f1-score"].toFixed(2), String(r.support)];
            })), [2, 3, 4, 5]),
        curves: () => table(["Model", "Epochs", "Best validation accuracy", "At epoch"],
            Object.entries(MODELS).map(([key, { name }]) => {
                const v = data[key].history.val_accuracy;
                const best = v.indexOf(Math.max(...v));
                return [name, String(v.length), pct(v[best]), String(best + 1)];
            }), [1, 2, 3])
    };
    for (const [key, make] of Object.entries(tables)) document.querySelector(`[data-table="${key}"]`)?.replaceChildren(make());

    // Draw each chart at its container's width, and again when that changes
    // or the page switches between light and dark.
    const redraws = [];
    for (const container of document.querySelectorAll("[data-chart]")) {
        const draw = charts[container.dataset.chart];
        let lastWidth = 0;
        new ResizeObserver(([entry]) => {
            const width = Math.floor(entry.contentRect.width);
            if (width && width !== lastWidth) {
                lastWidth = width;
                hideTip();
                draw(container, width);
            }
        }).observe(container);
        redraws.push(() => lastWidth && draw(container, lastWidth));
    }
    onThemeChange(() => {
        hideTip();
        redraws.forEach(redraw => redraw());
    });
}

load().then(render).catch(() => {
    for (const c of document.querySelectorAll("[data-chart], [data-matrix]")) {
        c.replaceChildren(html("p", { class: "note" }, "The chart couldn't be loaded."));
    }
});
