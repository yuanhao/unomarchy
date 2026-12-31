// Mobile browsers can deliver just text, without a physical key code. Convert
// that text and the touch bar into the same key events the desktop and wland
// receive from a US keyboard. Never keep a Linux key held between touches.
const plain = "`1234567890-=[]\\;',./";
const shifted = "~!@#$%^&*()_+{}|:\"<>?";
const codes = ["Backquote", "Digit1", "Digit2", "Digit3", "Digit4", "Digit5", "Digit6", "Digit7", "Digit8", "Digit9", "Digit0", "Minus", "Equal", "BracketLeft", "BracketRight", "Backslash", "Semicolon", "Quote", "Comma", "Period", "Slash"];
const named = new Set(["Enter", "Backspace", "Tab", "Escape", "ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Delete"]);
const modifiers = { Control: "ctrlKey", Shift: "shiftKey", Alt: "altKey", Meta: "metaKey" };

function keyFor(ch, shift) {
  if (named.has(ch)) return { code: ch, key: ch, shift };
  if (ch === " ") return { code: "Space", key: ch, shift };
  if (/^[A-Za-z]$/.test(ch)) {
    const upper = ch.toUpperCase();
    return { code: "Key" + upper, key: shift ? upper : ch, shift: shift || ch === upper };
  }
  if (ch.length !== 1) return null;
  const i = plain.indexOf(ch), index = i < 0 ? shifted.indexOf(ch) : i;
  if (index < 0) return null;
  return { code: codes[index], key: shift ? shifted[index] : ch, shift: shift || i < 0 };
}

export function touchDevice() {
  return navigator.maxTouchPoints > 0 && (matchMedia("(pointer: coarse)").matches ||
    /iPhone|iPad|iPod|Android/.test(navigator.userAgent));
}

// Keep Linux windows at up to 2x on iPhones. On a 3x display this
// more than halves the number of pixels per buffer, including on resize.
// Leave the browser UI and other devices at their native resolution.
export function phoneScale() {
  return /iPhone|iPod/.test(navigator.userAgent) ? Math.min(2, devicePixelRatio || 1) : undefined;
}

function createBar(desktop, pending, press, keyboard) {
  const bar = document.createElement("div");
  bar.id = "touch-keys";
  bar.setAttribute("role", "group");
  bar.setAttribute("aria-label", "Keyboard shortcuts");
  const extra = document.createElement("div"), main = document.createElement("div");
  extra.id = "more-keys";
  bar.append(extra, main);
  const controls = new Map();
  function button(parent, text, action, label) {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = text;
    if (label) b.setAttribute("aria-label", label);
    b.onclick = action;
    parent.append(b);
    return b;
  }
  function modifier(row, key, label) {
    const b = button(row, label, () => {
      if (pending.has(key)) pending.delete(key);
      else pending.add(key);
      show(pending.size > 0);
    });
    controls.set(key, b);
  }
  function key(row, label, value = label, name) {
    const b = button(row, label, () => press(value), name);
    if (value === "Escape") b.id = "escape";
  }
  function show(open) {
    extra.hidden = !open;
    more.setAttribute("aria-expanded", String(open));
    for (const [mod, b] of controls) b.setAttribute("aria-pressed", String(pending.has(mod)));
  }

  modifier(main, desktop ? "Super" : "Alt", desktop ? "Super" : "Alt");
  modifier(main, "Control", "Ctrl");
  modifier(main, "Shift", "Shift");
  key(main, "Esc", "Escape", "Escape");
  key(main, "Tab");
  key(main, "Enter");
  const abc = button(main, "ABC", () => {
    show(false);
    keyboard(pending.size > 0 || !document.body.classList.contains("typing"));
  }, "Show or hide keyboard");
  abc.className = "keyboard";
  const more = button(main, "⋯", () => show(extra.hidden), "More keys");
  more.setAttribute("aria-controls", extra.id);

  const letters = document.createElement("div"), nav = document.createElement("div");
  extra.append(letters, nav);
  if (desktop) modifier(letters, "Alt", "Alt");
  for (const ch of desktop ? "cdfktw" : "cdlu/") key(letters, ch.toUpperCase(), ch);
  if (!desktop) key(letters, ":");
  key(letters, "Z", "z");
  key(nav, "1");
  key(nav, "2");
  key(nav, "Space", " ");
  for (const [arrow, dir] of [["←", "Left"], ["↑", "Up"], ["↓", "Down"], ["→", "Right"]]) {
    key(nav, arrow, "Arrow" + dir, "Arrow " + dir.toLowerCase());
  }
  // Keep the editable element focused while the visitor taps a combination.
  bar.onpointerdown = bar.onmousedown = e => e.preventDefault();
  show(false);
  document.body.append(bar);
  document.body.classList.add("with-keys");
  return { bar, close: () => show(false) };
}

export function softKeys(root, { desktop = false, metaSuper = false, focus, blocked = () => false } = {}) {
  const sink = root.querySelector('[contenteditable="true"][aria-hidden="true"][inputmode]');
  if (!sink) return;
  const pending = new Set();
  const controller = new AbortController();
  const on = (el, type, fn) => el.addEventListener(type, fn, { capture: true, signal: controller.signal });
  let controls, settle, frame, keyboardVisible = false;
  function reset() {
    pending.clear();
    controls?.close();
  }
  function keyboard(show) {
    if (blocked()) return;
    if (show) {
      if (document.activeElement !== sink) focus?.();
      sink.dataset.soft = "1";
      if (document.activeElement === sink && sink.inputMode === "text" && keyboardVisible) return;
      sink.inputMode = "text";
      // iOS needs a focus change inside a user gesture to present its keyboard.
      sink.blur();
      sink.focus({ preventScroll: true });
    } else {
      delete sink.dataset.soft;
      sink.inputMode = "none";
      sink.blur();
    }
  }
  function press(ch) {
    const key = keyFor(ch, pending.has("Shift"));
    if (!key || blocked()) { reset(); return false; }
    const shell = pending.has("Super");
    const flags = { bubbles: true, cancelable: true };
    const fire = (type, code, key) => sink.dispatchEvent(new KeyboardEvent(type, { ...flags, code, key }));
    if (shell) {
      // Super belongs to the desktop even with no focused window. Keep
      // modifier presses out of Linux when a shortcut switches windows.
      flags[metaSuper ? "metaKey" : "altKey"] = true;
      flags[metaSuper ? "altKey" : "metaKey"] = pending.has("Alt");
      flags.ctrlKey = pending.has("Control");
      flags.shiftKey = key.shift;
      reset();
      for (const type of ["keydown", "keyup"]) window.dispatchEvent(new KeyboardEvent(type, { ...flags, code: key.code, key: key.key }));
    } else {
      if (document.activeElement !== sink) focus?.();
      const mods = [...pending];
      if (key.shift && !pending.has("Shift")) mods.push("Shift");
      reset();
      for (const mod of mods) {
        flags[modifiers[mod]] = true;
        fire("keydown", mod + "Left", mod);
      }
      fire("keydown", key.code, key.key);
      fire("keyup", key.code, key.key);
      for (const mod of mods.reverse()) {
        flags[modifiers[mod]] = false;
        fire("keyup", mod + "Left", mod);
      }
    }
    return true;
  }
  const type = text => [...text].map(ch => press(ch === "\n" ? "Enter" : ch));
  window.softType = type;
  on(window, "keydown", e => {
    if (!e.isTrusted || e.target !== sink || blocked() || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.isComposing || e.keyCode === 229 || e.key === "Unidentified") {
      // Let the browser produce beforeinput without a desktop menu
      // cancelling the unidentifiable key first.
      if (sink.dataset.soft) e.stopImmediatePropagation();
      return;
    }
    if ((e.code && !pending.size) || Object.hasOwn(modifiers, e.key)) return;
    if (press(e.key)) { e.preventDefault(); e.stopImmediatePropagation(); }
  });
  on(sink, "beforeinput", e => {
    if (!e.isTrusted || sink.inputMode !== "text" || !sink.dataset.soft || e.isComposing) return;
    const t = e.inputType;
    let handled = false;
    if (t === "insertText" && e.data) handled = type(e.data).some(Boolean);
    else if (t === "deleteContentBackward") handled = press("Backspace");
    else if (t === "insertLineBreak" || t === "insertParagraph") handled = press("Enter");
    if (handled) e.preventDefault();
  });
  // The prompt can be on the canvas or a separate input region. Include
  // the window padding while Foot repaints, but exclude the wallpaper.
  const surface = target => target.matches?.("canvas[data-wland], [data-wland-hit], [data-wland-window]") ||
    (desktop ? target.matches?.(".tile:not(.out)") : target === root);
  const tap = e => {
    if (surface(e.target)) {
      // Cancel the iOS follow-up mouse event that steals editable focus.
      if (e.cancelable) e.preventDefault();
      keyboard(true);
    } else if (sink.dataset.soft) keyboard(false);
  };
  let start;
  on(root, "touchstart", e => {
    start = e.touches.length === 1 ? e.touches[0] : null;
  });
  on(root, "touchcancel", () => { start = null; });
  root.addEventListener("touchend", e => {
    const first = start, last = e.changedTouches[0];
    start = null;
    if (!first || !last || first.identifier !== last.identifier || blocked() ||
        Math.hypot(last.clientX - first.clientX, last.clientY - first.clientY) > 12) return;
    tap(e);
  }, { capture: true, passive: false, signal: controller.signal });
  on(root, "pointerup", e => {
    if (e.pointerType === "mouse" || (e.pointerType === "touch" && "ontouchend" in window)) return;
    if (surface(e.target)) keyboard(true);
    else if (sink.dataset.soft) keyboard(false);
  });
  // Some browser / accessibility taps arrive as a click without touchend.
  // A genuine touchend above cancels its follow-up mouse event.
  on(root, "click", e => {
    if (e.isTrusted && surface(e.target) && (e.pointerType === "touch" ||
        e.sourceCapabilities?.firesTouchEvents || (e.detail === 0 && touchDevice()))) tap(e);
  });

  if (touchDevice()) {
    sink.setAttribute("autocapitalize", "off");
    sink.setAttribute("autocorrect", "off");
    sink.spellcheck = false;
    sink.style.fontSize = "16px";
    // Foot can also request text input when it places the caret. Safari
    // may show its keyboard before the first tap, e.g. after switching
    // windows. Route this text to Linux even if ABC was never pressed.
    const arm = () => {
      if (document.activeElement === sink && sink.inputMode === "text") sink.dataset.soft = "1";
    };
    on(sink, "focus", arm);
    arm();
    controls = createBar(desktop, pending, press, keyboard);
    on(window, "pointerdown", e => { if (!controls.bar.contains(e.target)) reset(); });
    on(window, "blur", e => { if (e.target === window) reset(); });
    on(document, "visibilitychange", reset);
    on(sink, "blur", () => queueMicrotask(() => {
      if (document.activeElement !== sink) reset();
    }));
    // Safari shrinks the visual viewport, leaving fixed elements underneath
    // the keyboard. Follow the visible bottom edge without reacting to zoom.
    const vv = window.visualViewport;
    if (vv) {
      // Move the keys immediately. Wait for the keyboard animation to
      // settle before reallocating Linux surfaces, once per opening/close.
      let requested = 0, applied = 0;
      const resize = () => {
        if (Math.abs(vv.scale - 1) > 0.01) return;
        const inset = Math.max(0, Math.round(innerHeight - vv.height - vv.offsetTop));
        if (requested === inset) return;
        requested = inset;
        keyboardVisible = inset > 80;
        controls.bar.style.bottom = inset + "px";
        clearTimeout(settle);
        if (applied === inset) return;
        settle = setTimeout(() => {
          applied = inset;
          document.body.classList.add("sizing-keys");
          document.body.style.setProperty("--keyboard-inset", inset + "px");
          document.body.classList.toggle("typing", keyboardVisible);
          // Keep the new window frame aligned with the canvas on the
          // ResizeObserver pass, including when dismissing the keyboard.
          cancelAnimationFrame(frame);
          frame = requestAnimationFrame(() => {
            frame = requestAnimationFrame(() => document.body.classList.remove("sizing-keys"));
          });
        }, 120);
      };
      on(vv, "resize", resize);
      on(vv, "scroll", resize);
      resize();
    }
  }
  return () => {
    controller.abort();
    clearTimeout(settle);
    cancelAnimationFrame(frame);
    controls?.bar.remove();
    document.body.classList.remove("with-keys", "typing", "sizing-keys");
    document.body.style.removeProperty("--keyboard-inset");
    delete window.softType;
  };
}
