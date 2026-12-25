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

// Serve the exact reviewed sources for this build, regardless of the image tag.
import { readFile, lstat } from "node:fs/promises";
import { execFileSync } from "node:child_process";
const manifest = (await readFile(new URL("SOURCE.txt", root), "utf8")).trim().split(/\r?\n/);
for (const name of manifest) {
  if (!/^[a-zA-Z0-9._][a-zA-Z0-9._/-]*$/.test(name) ||
      name.split("/").includes("..") || /^\.git(hub)?\/|^\.forgejo\/|^\.env(?!\.example$)/.test(name) ||
      !(await lstat(new URL(name, root))).isFile()) throw new Error("Invalid source entry");
}
execFileSync("tar", ["-czf", "public/wibo-source.tar.gz", "SOURCE.txt", ...manifest], { cwd: root });
