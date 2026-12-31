// Both the previous release and the new course expose an ordered Schema.org
// list. Keep the public landing independent of unreleased exercises.
const base = "https://unomarchy.com/learn/";
const desktop = new Set(["omarchy","hyprland","workspaces","move-windows","fullscreen","floating","themes","arrange"]);
const tools = new Set(["vim","python","git"]);

export function releasedCourse(html) {
  const scripts = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)];
  const list = scripts.map(m => JSON.parse(m[1])).find(s => s["@type"] === "ItemList");
  if (!Array.isArray(list?.itemListElement)) throw Error("No lesson catalog in the Learn guide");
  const ids = new Set();
  const lessons = list.itemListElement.map(({url,name}) => {
    const id = typeof url === "string" && url.startsWith(base) && url.slice(base.length);
    if (!id || id.length > 48 || !/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/.test(id) || ids.has(id) ||
        typeof name !== "string" || !name.trim() || name.length > 100)
      throw Error("Invalid or duplicate guide in the lesson catalog");
    ids.add(id);
    return {id, name, section: desktop.has(id) ? "desktop" : tools.has(id) ? "tools" : "shell"};
  });
  for (const id of ["omarchy","linux","themes","hyprland",...tools]) {
    if (!ids.has(id)) throw Error("Missing required guide " + id);
  }
  return {lessons, editor: html.includes('href="/create-lesson"')};
}
