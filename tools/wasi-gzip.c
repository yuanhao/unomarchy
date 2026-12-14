// Single-member gzip filter for pipelines. No filename or timestamp metadata.
#include <stdio.h>
#include "zlib.h"

static unsigned char in[131072], out[131072];

int main(void) {
    z_stream z = {0};
    if (deflateInit2(&z, 6, Z_DEFLATED, 31, 8, Z_DEFAULT_STRATEGY) != Z_OK) return 1;
    int status;
    do {
        z.next_in = in;
        z.avail_in = fread(in, 1, sizeof in, stdin);
        if (ferror(stdin)) goto fail;
        int flush = feof(stdin) ? Z_FINISH : Z_NO_FLUSH;
        do {
            z.next_out = out;
            z.avail_out = sizeof out;
            status = deflate(&z, flush);
            if (status != Z_OK && status != Z_STREAM_END) goto fail;
            size_t n = sizeof out - z.avail_out;
            if (fwrite(out, 1, n, stdout) != n) goto fail;
        } while (z.avail_in || (flush == Z_FINISH && status != Z_STREAM_END));
    } while (status != Z_STREAM_END);
    return deflateEnd(&z) == Z_OK && fflush(stdout) == 0 ? 0 : 1;
fail:
    deflateEnd(&z);
    return 1;
}
