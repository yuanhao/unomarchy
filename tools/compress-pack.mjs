// Stream a single boot pack to stdout. Only whole-pack GETs use this representation.
import { createReadStream } from "node:fs";
import { pipeline } from "node:stream/promises";
import { createBrotliCompress, constants } from "node:zlib";

await pipeline(createReadStream(process.argv[2]),
  createBrotliCompress({ params: { [constants.BROTLI_PARAM_QUALITY]: 5 } }), process.stdout);
