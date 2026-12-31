// Community lessons describe an outcome under the temporary guest's home.
// The same validation runs at authoring time and immediately before grading.
export function validateChecks(checks) {
  if (!Array.isArray(checks) || checks.length < 1 || checks.length > 8)
    throw new TypeError("Provide 1 to 8 checks.");
  const paths = new Map();
  for (const check of checks) {
    if (!check || Object.getPrototypeOf(check) !== Object.prototype ||
        !Object.hasOwn(check, "kind") || !["file", "directory", "absent"].includes(check.kind))
      throw new TypeError("Each check needs a kind of file, directory or absent.");
    const keys = check.kind === "file" ? ["kind", "path", "content", "mode"] : ["kind", "path"];
    if (Object.keys(check).some(key => !keys.includes(key)))
      throw new TypeError("Unknown check field. Only a file can use content or mode.");
    const { path } = check;
    if (!Object.hasOwn(check, "path") || typeof path !== "string" ||
        path.split("/").length > 4 || path.split("/").some(part => !/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,47}$/.test(part)))
      throw new TypeError("Use a relative path with up to four simple names, each 1–48 characters starting with a letter or digit.");
    if (paths.has(path)) throw new TypeError("Combine checks for the same path in one entry.");
    paths.set(path, check.kind);
    if (Object.hasOwn(check, "content") && (typeof check.content !== "string" ||
        check.content.length > 512 || /[\u0000-\u0009\u000b-\u001f\u007f]/.test(check.content)))
      throw new TypeError("File content allows up to 512 characters including line breaks.");
    if (Object.hasOwn(check, "mode") && (typeof check.mode !== "string" || !/^[0-7]{3}$/.test(check.mode)))
      throw new TypeError("File mode requires three octal digits, such as 600.");
  }
  if (checks.every(check => check.kind === "absent"))
    throw new TypeError("Check at least one file or directory that the learner creates.");
  for (const [path, kind] of paths) {
    if (kind !== "directory" && [...paths.keys()].some(other => other.startsWith(path + "/")))
      throw new TypeError("A path containing another check must be a directory.");
  }
}

// Only positional arguments carry lesson data. Never concatenate it into
// shell source. Reject links in every component and only read regular files.
// A compact exit status identifies the first unmet condition, without
// returning any file text to the page.
const grade = `
cd /home/user || exit 1
failure=10
while (( $# )); do
  IFS=/ read -ra parts <<< "$2"
  target=.
  for part in "\${parts[@]}"; do
    target="$target/$part"
    [[ ! -L "$target" ]] || exit $((failure+3))
  done
  case "$1" in
    directory) [[ -d "$target" ]] || exit "$failure" ;;
    absent) [[ ! -e "$target" ]] || exit "$failure" ;;
    file)
      [[ -f "$target" ]] || exit "$failure"
      if [[ $3 == exact ]]; then
        printf '%s' "$4" | cmp -s -- - "$target" || exit $((failure+1))
      fi
      if [[ -n $5 ]]; then
        mode=$(stat -c %a -- "$target") || exit 1
        printf -v mode '%03d' "$mode"
        [[ $mode == "$5" ]] || exit $((failure+2))
      fi ;;
    *) exit 1 ;;
  esac
  shift 5 || exit 1
  ((failure+=4))
done
`;

// These three application exercises have fixed, project-owned checks.
const extras = {
  vim: {
    script: `test -f /home/user/notes.md && test "$(head -c 12 /home/user/notes.md)" = hello && test "$(wc -c </home/user/notes.md)" -le 6`,
    retry: "Save just the word hello in notes.md. Press Escape, then type :w and press Enter."
  },
  python: {
    script: `test -f /tmp/lesson-answer && test "$(head -c 8 /tmp/lesson-answer)" = pass`,
    retry: "Use check() around an expression that gives 42."
  },
  git: {
    script: `cd /home/user/demo && test -d .git && test -f notes.md && test ! -L notes.md &&
      ! git rev-parse --verify --quiet HEAD >/dev/null &&
      test "$(git ls-files --others --exclude-standard -- notes.md)" = notes.md`,
    retry: "Initialize demo with Git, then leave demo/notes.md untracked. Check its state with git -C demo status."
  }
};

export async function verifyTask(vm, task) {
  const run = async args => (await vm.exec("/usr/bin/bash", args, {
    signal: AbortSignal.timeout(6000), maxBuffer: 4096
  })).exitCode;
  if (task.track === "extra" && Object.hasOwn(extras, task.slug)) {
    const { script, retry } = extras[task.slug];
    return await run(["-c", script]) === 0 ? null : retry;
  }
  validateChecks(task.checks);
  const args = task.checks.flatMap(check => [check.kind, check.path,
    Object.hasOwn(check, "content") ? "exact" : "any", check.content ?? "", check.mode ?? ""]);
  const status = await run(["-c", grade, "check", ...args]);
  if (status === 0) return null;
  const failure = status - 10;
  const check = task.checks[Math.floor(failure / 4)];
  if (!check) throw Error("The lab check could not run.");
  const name = "~/" + check.path;
  switch (failure % 4) {
    case 1:
      if (task.slug === "project" && task.track === "linux") {
        if (check.path.endsWith(".log")) return `Check the four original lines in ${name}. Write the report to a separate file.`;
        const log = check.path.endsWith("remaining.txt") ? "retry.log" : "events.log";
        return `Compare ${name} with ${log}. Include each complete error line once, in alphabetical order.`;
      }
      return check.content === "" ? `Make sure ${name} is empty.` :
      `Check the contents of ${name}, including line order and line breaks.`;
    case 2: return `Check the permissions on ${name}. The goal is ${check.mode}.`;
    case 3: return `Use a direct path for ${name}. A link points elsewhere.`;
    default: return check.kind === "absent" ? `The old path ${name} still exists.` :
      `Look for the ${check.kind} at ${name}. Check the spelling and your current directory.`;
  }
}
