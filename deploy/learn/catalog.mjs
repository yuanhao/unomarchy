// A release is a single Omarchy course. Fail closed if the primary site
// still serves a mixed catalog, including when doing a homepage-only build.
const base = "https://unomarchy.com/learn/";
const sequence = ["omarchy","hyprland","workspaces","move-windows","fullscreen","floating","themes","arrange"];

export function releasedCourse(html) {
  const scripts = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)];
  const list = scripts.map(m => JSON.parse(m[1])).find(s => s["@type"] === "ItemList");
  const items = list?.itemListElement;
  const chapter = html.match(/<section class="chapter" id="omarchy">([\s\S]*?)<\/section>/)?.[1];
  if (!Array.isArray(items) || items.length !== sequence.length || !chapter ||
      [...html.matchAll(/data-lesson="/g)].length !== sequence.length)
    throw Error("Expected the eight Omarchy lessons. Publish the matching primary course first.");

  const entries = [...chapter.matchAll(/<a [^>]*data-lesson="([^"]+)" href="([^"]+)"[^>]*>[\s\S]*?<span class="duration">(\d+) min<\/span><\/a>/g)];
  const lessons = items.map(({url,name,position},i) => {
    const id = sequence[i];
    const [,slug,path,duration] = entries[i] || [];
    const minutes = Number(duration);
    if (url !== base+id || position !== i+1 || id !== slug || path !== "/learn/"+id ||
        !Number.isInteger(minutes) || minutes < 1 || minutes > 60 ||
        typeof name !== "string" || !name.trim() || name.length > 100)
      throw Error("Invalid or mismatched Omarchy guide at position " + (i+1));
    return {id,name,minutes};
  });
  return {lessons};
}

// Check the actual content as well as status. A fallback can return HTTP 200.
export async function verifyPublishedCourse(get, expected) {
  const course = releasedCourse(await get("/learn"));
  if (expected && JSON.stringify(course) !== JSON.stringify(expected))
    throw Error("The published course differs from this checkout. Publish the matching primary course first.");
  const check = async (path,...markers) => {
    const html = await get(path);
    if (!markers.every(marker => html.includes(marker))) throw Error("Unexpected page at " + path);
  };
  for (const {id} of course.lessons) {
    await Promise.all([
      check("/learn/"+id,`rel="canonical" href="${base}${id}"`,`href="/play/${id}"`),
      check("/embed/learn/"+id,'src="/embed.mjs"'),
      check("/play/"+id,'src="/fast.mjs"'),
    ]);
  }
  return course;
}
