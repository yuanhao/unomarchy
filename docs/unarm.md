# Compare UnARM and kwemu on the desktop

This branch adds two local launch commands. Both use the same Linux build configuration, ARM64 CPU source revision, JavaScript host, boot files and desktop image. The difference is the optional [UnARM compiler](https://github.com/yuanhao/unarm/tree/35efca0490c69a5d6bb43a84eb7cb26c02843b36/compat/abi9). The normal `npm start` command still uses the installed unkernel package on port 8790. Deployment files are unchanged.

## Try it

After preparation, run either command from the project directory. Each starts a loopback server and prints a link.

| Command | Desktop | Expected `uname -v` build ID |
| --- | --- | --- |
| `npm run unarm` | [UnARM on port 8791](http://127.0.0.1:8791/desktop?relay=/wisp/&cpus=6&mem=1536&keep=0) | `#088610a7bad2` |
| `npm run kwemu` | [kwemu on port 8792](http://127.0.0.1:8792/desktop?relay=/wisp/&cpus=6&mem=1536&keep=0) | `#a1ee0521e388` |

Open **one desktop at a time** in the same browser. The links use six virtual CPUs, 1536 MiB of guest RAM and the local network relay. With `keep=0`, changes inside the guest disappear when you close the tab. Omit that option to keep separate disks on the two ports. For offline use replace `relay=/wisp/` with `net=0`. Use `cpus=1` for the single-CPU kernel.

Open a terminal with Alt+Enter and run `uname -v` to check which kernel booted. For a speed comparison, repeat the same task in both desktops and alternate which runs first. Compare a local workload as well as a live website. Network response times and page contents vary.

## Prepare a fresh checkout

1. Use Node.js 24 and follow [Run it locally](../README.md#run-it-locally) to install the dependencies and prepare a desktop image and its matching pack. Preview commands use `arch-next.erofs` if present and fall back to `arch.erofs`. Set `IMAGE` to use the same alternative on both ports.
2. Get the [pinned unkernel fork](https://github.com/yuanhao/unkernel/tree/7995239ae592fb2a1149de5265f48acb9cf1ca1c) and build the four kernels below, or use a trusted matching build with its `SHA256SUMS`. Keep the stock and UnARM files together.
3. In this directory run `npm run prepare:engines -- /path/to/unkernel /path/to/matched`. Run `node --test test/cpu-preview.test.mjs` to check the selector. Then use either launch command.

The preparation step executes code from the local fork. Use a trusted checkout. It checks the source pins, build IDs, file hashes, ABI, architecture and UP/SMP pairing. It reuses the installed initramfs, command line, blank data disk and graphics assets for both CPUs. It rebuilds and verifies the SMP patch for each kernel and writes the two bundles plus one shared JS host to the ignored `vendor/` directory. No guest image or compiled kernel goes into Git.

## Build the matched kernels

Use a Linux build environment with the fork's [build prerequisites](https://github.com/yuanhao/unkernel/blob/7995239ae592fb2a1149de5265f48acb9cf1ca1c/kernel/README.md#build) including Zig 0.16.0 and the patched LLVM linker. The [test workflow](https://github.com/yuanhao/unkernel/blob/2f0a1e31e86567c4249c9c51fa6920c32bfaf5e5/.github/workflows/unarm-test.yml) records the exact toolchain setup. Run the following in Bash from an empty directory.

```bash
set -eu
git clone -b codex/unarm-matched-485 https://github.com/yuanhao/unkernel.git
git clone -b codex/abi9-kwemu-485 https://github.com/yuanhao/unarm.git
git -C unkernel checkout --detach 7995239ae592fb2a1149de5265f48acb9cf1ca1c
git -C unarm checkout --detach 35efca0490c69a5d6bb43a84eb7cb26c02843b36
mkdir -p matched/{stock,unarm}
(
  cd unkernel
  unset KWEMU_PAIR
  export KW_BUILD="$PWD/vendor/build"
  kernel/build.sh toolchain
  kernel/tools/unarm.sh ../unarm "$PWD/vendor/cpu"
  for engine in stock unarm; do
    if [[ $engine == unarm ]]; then
      export KWEMU_PAIR="$PWD/vendor/cpu"
      touch "$KWEMU_PAIR"/{up,smp}/lib/libkwemu.a
    fi
    kernel/build.sh kernel
    kernel/build.sh smp
    cp "$KW_BUILD/kernel/vmlinux32.wasm" "../matched/$engine/up.wasm"
    cp "$KW_BUILD/kernel-smp/vmlinux32.wasm" "../matched/$engine/smp.wasm"
  done
)
(cd matched && sha256sum {stock,unarm}/{up,smp}.wasm > SHA256SUMS)
```

The [upstream CPU revision](https://github.com/pithings/unkernel/commit/9778918b710f532ae86d45bea5eb0da45ffb9049) provides the decoder, interpreter, memory model and fault handling. This experiment uses the ABI 9 source adapter. The standalone UnARM SDK uses a different CPU ABI. See the [UnARM notices](https://github.com/yuanhao/unarm/blob/35efca0490c69a5d6bb43a84eb7cb26c02843b36/NOTICE.md) and [unkernel license](https://github.com/yuanhao/unkernel/blob/7995239ae592fb2a1149de5265f48acb9cf1ca1c/LICENSE) before redistributing any builds.
