import { cp, mkdir } from "node:fs/promises";
const root = new URL("../", import.meta.url);
for (const directory of ["cmaps", "standard_fonts"]) {
  const target = new URL(`public/pdfjs/${directory}/`, root);
  await mkdir(target, { recursive: true });
  await cp(new URL(`node_modules/pdfjs-dist/${directory}/`, root), target, {
    recursive: true,
  });
}
await cp(
  new URL("node_modules/pdfjs-dist/LICENSE", root),
  new URL("public/pdfjs/LICENSE", root),
);
