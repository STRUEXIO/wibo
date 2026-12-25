import test from "node:test";
import assert from "node:assert/strict";
import sharp from "sharp";
import {
  exportItems,
  exportBounds,
  rasterSize,
  wrapText,
  renderSvg,
} from "../src/export.ts";
import { newItem } from "../src/model.ts";
import { group } from "../src/editor.ts";
import { makeStroke, connectorPath } from "../src/geometry.ts";
const measure = (s, size) => [...s].length * size * 0.55;
const render = (items, images = new Map(), white = true, all = items) =>
  renderSvg({ elements: all, files: {} }, items, images, measure, white);

test("transparent and cropped images composite correctly over board content or export backgrounds", async () => {
  const rgba = Buffer.alloc(100 * 100 * 4);
  for (let y = 0; y < 100; y++)
    for (let x = 25; x < 75; x++) {
      const offset = (y * 100 + x) * 4;
      rgba.set([32, 96, 192, x < 50 ? 128 : 255], offset);
    }
  const png = await sharp(rgba, {
    raw: { width: 100, height: 100, channels: 4 },
  })
    .png()
    .toBuffer();
  const assetId = crypto.randomUUID(),
    images = new Map([
      [assetId, `data:image/png;base64,${png.toString("base64")}`],
    ]);
  const original = {
    ...newItem("image", 0, 0),
    width: 100,
    height: 100,
    assetId,
    z: 2,
  };
  for (const crop of [undefined, { x: 0.2, y: 0.1, width: 0.6, height: 0.8 }]) {
    const image = crop
      ? { ...original, x: 20, y: 10, width: 60, height: 80, crop }
      : original;
    for (const mode of ["transparent", "white", "underlay"]) {
      const items =
        mode === "underlay"
          ? [
              {
                ...newItem("box", 0, 0, "#fff0ab"),
                width: 100,
                height: 100,
                text: "",
                z: 1,
              },
              image,
            ]
          : [image];
      const { svg } = renderSvg(
        { elements: items, files: {} },
        items,
        images,
        measure,
        mode === "white",
        { x: 0, y: 0, width: 100, height: 100 },
      );
      const { data, info } = await sharp(Buffer.from(svg))
        .ensureAlpha()
        .raw()
        .toBuffer({ resolveWithObject: true });
      const sample = (x) => [
        ...data.subarray(
          (50 * info.width + x) * 4,
          (50 * info.width + x) * 4 + 4,
        ),
      ];
      assert.deepEqual(sample(65), [32, 96, 192, 255]);
      if (mode === "transparent") {
        assert.equal(sample(22)[3], 0);
        assert.ok(Math.abs(sample(35)[3] - 128) <= 1);
      } else {
        const background = mode === "white" ? [255, 255, 255] : [255, 240, 171];
        assert.deepEqual(sample(22), [...background, 255]);
        const blended = [32, 96, 192].map((color, index) =>
          Math.round((color * 128 + background[index] * 127) / 255),
        );
        assert.ok(
          sample(35)
            .slice(0, 3)
            .every((color, index) => Math.abs(color - blended[index]) <= 2),
        );
      }
      assert.ok(svg.includes(png.toString("base64")));
    }
  }
});

test("export selection includes complete groups and frame contents including locked items", () => {
  const frame = newItem("frame", 0, 0);
  const children = group([newItem("box", 30, 60), newItem("text", 300, 100)]);
  children[0].lock = "all";
  const removed = { ...newItem("box", 800, 800), isDeleted: true };
  const all = [frame, ...children, removed];
  assert.equal(exportItems(all, [frame.id]).length, 3);
  assert.equal(exportItems(all, [children[0].id]).length, 2);
  assert.equal(exportItems(all).length, 3);
  assert.throws(() => exportItems(all, []), /Keine/);
});

test("export follows current orthogonal connector geometry even without selected targets", () => {
  const a = newItem("box", 0, 0),
    b = newItem("box", 500, 300);
  const arrow = {
    ...makeStroke(
      "arrow",
      [
        { x: 200, y: 80 },
        { x: 500, y: 380 },
      ],
      [a, b],
    ),
    routing: "orthogonal",
  };
  a.x = 100;
  const all = [a, b, arrow],
    result = render([arrow], new Map(), true, all);
  const points = connectorPath(arrow, all);
  assert.ok(result.box.x <= Math.min(...points.map((p) => p.x)) - 24);
  assert.match(result.svg, /marker-end="url\(#arrow0\)"/);
  assert.equal((result.svg.match(/<polyline/g) || []).length, 1);
  assert.doesNotMatch(result.svg, /data-item|foreignObject|http.*\/api\//);
});

test("PNG dimensions are bounded for extreme landscape, portrait and square boards", () => {
  for (const [width, height] of [
    [100, 200],
    [1000000, 10],
    [10, 1000000],
    [10000, 10000],
  ]) {
    const b = { x: 0, y: 0, width, height };
    for (const scale of [1, 2]) {
      const size = rasterSize(b, scale);
      assert.ok(
        size.width >= 1 &&
          size.height >= 1 &&
          size.width <= 4096 &&
          size.height <= 4096,
      );
      assert.ok(size.width * size.height <= 16000000);
    }
  }
  assert.deepEqual(rasterSize({ x: 0, y: 0, width: 200, height: 100 }, 2), {
    width: 400,
    height: 200,
  });
});

test("text wrapping respects words, line breaks, long words and visible height", () => {
  const width = (s) => [...s].length;
  assert.deepEqual(wrapText("eins zwei drei", 9, 8, width), [
    "eins zwei",
    "drei",
  ]);
  assert.deepEqual(wrapText("abcdefghij", 4, 2, width), ["abcd", "efgh"]);
  assert.deepEqual(wrapText("A\r\n\nB", 20, 8, width), ["A", "", "B"]);
  assert.deepEqual(wrapText("😀😀😀", 2, 2, width), ["😀😀", "😀"]);
});

test("SVG escapes text, rejects external image URLs and malformed geometry", () => {
  const text = {
    ...newItem("text", 0, 0),
    text: '<script>alert("x")</script> & test',
    width: 700,
  };
  const svg = render([text]).svg;
  assert.match(svg, /&lt;script&gt;/);
  assert.match(svg, /&amp;/);
  assert.doesNotMatch(svg, /<script|foreignObject|onload=/);
  const image = { ...newItem("image", 0, 0), assetId: crypto.randomUUID() };
  assert.throws(() => render([image]), /Bild/);
  assert.throws(
    () =>
      render(
        [image],
        new Map([[image.assetId, "https://example.com/image.png"]]),
      ),
    /Bild/,
  );
  assert.throws(() => render([{ ...text, color: "url(https://example.com)" }]));
});

test("standalone SVG embeds raster bytes and renders transparency and colors without services", async () => {
  const png = await sharp({
    create: { width: 20, height: 10, channels: 4, background: "#ff0000" },
  })
    .png()
    .toBuffer();
  const image = {
    ...newItem("image", 0, 0),
    assetId: crypto.randomUUID(),
    width: 200,
    height: 100,
  };
  const result = render(
    [image],
    new Map([
      [image.assetId, "data:image/png;base64," + png.toString("base64")],
    ]),
    false,
  );
  const { data, info } = await sharp(Buffer.from(result.svg))
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  assert.equal(info.width, 248);
  assert.equal(info.height, 148);
  assert.equal(data[3], 0);
  const pixel = (70 * info.width + 70) * 4;
  assert.deepEqual([...data.subarray(pixel, pixel + 4)], [255, 0, 0, 255]);
  const white = render(
    [image],
    new Map([
      [image.assetId, "data:image/png;base64," + png.toString("base64")],
    ]),
    true,
  );
  const opaque = await sharp(Buffer.from(white.svg))
    .ensureAlpha()
    .raw()
    .toBuffer();
  assert.deepEqual([...opaque.subarray(0, 4)], [255, 255, 255, 255]);
});

test("every vector object type renders as a standalone SVG and preserves stacking", async () => {
  const items = ["frame", "rectangle", "box", "ellipse", "diamond", "text"].map(
    (type, n) => ({
      ...newItem(type, n * 230, 40),
      text: "Änderung & Idee",
      z: n,
    }),
  );
  items.push(
    makeStroke(
      "pen",
      [
        { x: 0, y: 500 },
        { x: 80, y: 560 },
      ],
      [],
    ),
  );
  items.push(makeStroke("pen", [{ x: 100, y: 500 }], []));
  items.push(
    makeStroke(
      "line",
      [
        { x: 500, y: 500 },
        { x: 800, y: 600 },
      ],
      [],
    ),
  );
  const { svg, box } = render(items);
  const metadata = await sharp(Buffer.from(svg)).metadata();
  assert.equal(metadata.width, Math.round(box.width));
  assert.match(svg, /<ellipse/);
  assert.match(svg, /<polygon/);
  assert.match(svg, /<text/);
  assert.match(svg, /<circle/);
  assert.ok(svg.indexOf('fill-opacity=".4"') < svg.indexOf("<ellipse"));
});

test("large boards can export a small selection without exporting hidden or deleted objects", () => {
  const items = Array.from({ length: 2001 }, (_, n) =>
    newItem("box", n * 10, 0),
  );
  assert.throws(() => exportItems(items), /2.000/);
  const selection = exportItems(items, [items[0].id]);
  const output = render(selection, new Map(), true, items);
  assert.deepEqual(output.box, exportBounds(selection, items));
  assert.equal((output.svg.match(/<g transform/g) || []).length, 1);
});
