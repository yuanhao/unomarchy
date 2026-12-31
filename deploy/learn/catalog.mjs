// Both the previous release and the new course expose an ordered Schema.org
// list. Keep the public landing independent of unreleased exercises.
const base = "https://unomarchy.com/learn/";
const originalDesktop = new Set(["omarchy","hyprland","themes"]);
const tools = new Set(["vim","python","git"]);

export function releasedCourse(html) {
  const scripts = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)];
  const list = scripts.map(m => JSON.parse(m[1])).find(s => s["@type"] === "ItemList");
  if (!Array.isArray(list?.itemListElement)) throw Error("No lesson catalog in the Learn guide");
  // v0.3.0 has only the introductory guides. Later releases include
  // chapter membership, including a separate section for contributions.
  const sections = new Map(), titles = {omarchy:"desktop", linux:"shell", extra:"tools", community:"community"};
  for (const [,track,contents] of html.matchAll(/<section class="chapter" id="(omarchy|linux|extra|community)">([\s\S]*?)<\/section>/g)) {
    for (const [,slug] of contents.matchAll(/data-lesson="([^"]+)"/g)) {
      if (sections.has(slug)) throw Error("Duplicate lesson in guide chapters");
      sections.set(slug,titles[track]);
    }
  }
  const ids = new Set();
  const lessons = list.itemListElement.map(({url,name}) => {
    const id = typeof url === "string" && url.startsWith(base) && url.slice(base.length);
    if (!id || id === "learn" || id === "create-lesson" || id.length > 48 || !/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/.test(id) || ids.has(id) ||
        typeof name !== "string" || !name.trim() || name.length > 100)
      throw Error("Invalid or duplicate guide in the lesson catalog");
    ids.add(id);
    const section = sections.size ? sections.get(id) :
      originalDesktop.has(id) ? "desktop" : tools.has(id) ? "tools" : id === "linux" ? "shell" : null;
    if (!section) throw Error("Missing chapter for " + id);
    return {id, name, section};
  });
  if (sections.size && sections.size !== ids.size) throw Error("Catalog and chapter lists differ");
  for (const id of [...originalDesktop,"linux",...tools]) {
    if (!ids.has(id)) throw Error("Missing required guide " + id);
  }
  return {lessons, editor: html.includes('href="/create-lesson"')};
}

// A missing route may return the site's HTML fallback with HTTP 200.
// Check the links and entry modules, without loading the Linux image.
export async function verifyPublishedCourse(get, expected) {
  const course = releasedCourse(await get("/learn"));
  if (expected && JSON.stringify(course) !== JSON.stringify(expected))
    throw Error(`The public course (${course.lessons.length} lessons) differs from this checkout (${expected.lessons.length}). Publish the matching primary course first.`);
  const check = async (path,...markers) => {
    const html = await get(path);
    if (!markers.every(marker => html.includes(marker))) throw Error("Unexpected page at " + path);
  };
  if (course.editor) await check("/create-lesson",'src="/create-lesson.mjs"');
  for (const {id,section} of course.lessons) {
    await Promise.all([
      check("/learn/"+id,`rel="canonical" href="${base}${id}"`,`href="/play/${id}"`),
      course.editor && check("/embed/learn/"+id,'src="/embed.mjs"'),
      check("/play/"+id, section === "desktop" ? 'src="/fast.mjs"' : 'src="/solo-ui.mjs"'),
    ]);
  }
  return course;
}
