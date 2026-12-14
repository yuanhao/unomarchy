// Fixed-string stdin search. One literal, numbered lines or a line count.
#define _GNU_SOURCE
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

int main(int argc, char **argv) {
    int count = argc == 3 && !strcmp(argv[1], "-c");
    if ((!count && argc != 2) || strchr(argv[argc-1], '\n')) {
        fputs("usage: uno-search [-c] literal < file\n", stderr);
        return 2;
    }
    const char *needle = argv[argc-1];
    size_t len = strlen(needle), cap = 0;
    unsigned long long lines = 0, hits = 0;
    char *line = NULL;
    static char buf[131072];
    setvbuf(stdin, buf, _IOFBF, sizeof buf);
    for (;;) {
        ssize_t size = getline(&line, &cap, stdin);
        if (size < 0) break;
        lines++;
        if (len && !memmem(line, (size_t)size, needle, len)) continue;
        hits++;
        if (!count) {
            printf("%llu:", lines);
            if (fwrite(line, 1, size, stdout) != (size_t)size) { free(line); return 2; }
            if (line[size-1] != '\n') putchar('\n');
        }
    }
    free(line);
    if (!feof(stdin) || ferror(stdin)) return 2;
    if (count) printf("%llu\n", hits);
    if (fflush(stdout) || ferror(stdout)) return 2;
    return hits ? 0 : 1;
}
