// Write a single gzip member or decode concatenated members from stdin.
#include <stdio.h>
#include <string.h>
#include "zlib.h"

static unsigned char in[131072], out[131072];

static int encode(void) {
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

static int decode(void) {
    z_stream z = {0};
    if (inflateInit2(&z, 31) != Z_OK) return 1;
    int ended = 0;
    for (;;) {
        if (!z.avail_in) {
            z.next_in = in;
            z.avail_in = fread(in, 1, sizeof in, stdin);
            if (ferror(stdin)) goto fail;
            if (!z.avail_in) break;
        }
        if (ended && inflateReset(&z) != Z_OK) goto fail;
        z.next_out = out;
        z.avail_out = sizeof out;
        int status = inflate(&z, Z_NO_FLUSH);
        if (status != Z_OK && status != Z_STREAM_END) goto fail;
        size_t n = sizeof out - z.avail_out;
        if (fwrite(out, 1, n, stdout) != n) goto fail;
        ended = status == Z_STREAM_END;
    }
    return inflateEnd(&z) == Z_OK && ended && fflush(stdout) == 0 ? 0 : 1;
fail:
    inflateEnd(&z);
    fputs("invalid gzip stream or I/O error\n", stderr);
    return 1;
}

int main(int argc, char **argv) {
    if (argc == 1) return encode();
    if (argc == 2 && !strcmp(argv[1], "-d")) return decode();
    fputs("usage: uno-gzip [-d] < input > output\n", stderr);
    return 2;
}
