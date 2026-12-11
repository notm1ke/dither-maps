// The React entry runs in the browser only; Next's app router needs the directive at the top of the built file.
const file = "dist/react.js";
const source = await Bun.file(file).text();
if (!source.startsWith('"use client"')) await Bun.write(file, `"use client";\n${source}`);
export {};
