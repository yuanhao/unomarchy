import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { apps, experience, isGuide, pageFor } from "../site/routes.mjs";
import { lessons as catalog } from "../site/lessons.mjs";
import { themes } from "../site/theme-list.mjs";

const read = path => readFileSync(new URL("../site/" + path, import.meta.url), "utf8");
const guide = path => read(path.slice(1) + ".html");
const lessons = readdirSync(new URL("../site/learn/", import.meta.url)).filter(s => s.endsWith(".html")).map(s => s.slice(0, -5));
const sitemap = new Set([...read("sitemap.xml").matchAll(/<loc>https:\/\/unomarchy\.com([^<]+)<\/loc>/g)].map(m => m[1]));

test("all guides have canonical URLs and all their links resolve", () => {
  for (const path of sitemap) {
    if (!isGuide(path) || path === "/about") continue;
    const html = guide(path);
    assert.ok(html.includes(`<link rel="canonical" href="https://unomarchy.com${path}">`), path);
    for (const [, href] of html.matchAll(/<a [^>]*href="(\/[^"]*)"/g)) {
      const target = new URL(href, "https://unomarchy.com").pathname;
      if (isGuide(target)) assert.ok(sitemap.has(target), `${path} → ${href} missing from sitemap`);
      if (experience(target)) assert.ok(!sitemap.has(target), "temporary sessions should not be indexed");
      const file = (pageFor(target) || target).slice(1);
      assert.ok(read(file).length, `${path} → ${href}`);
    }
    for (const [, content] of html.matchAll(/<script type="application\/ld\+json">(.+?)<\/script>/g)) {
      assert.ok(JSON.parse(content)["@type"]);
    }
  }
});

test("each guide opens one supported lesson and shares the instructions", () => {
  assert.deepEqual(lessons.sort(), catalog.map(l=>l.slug).sort());
  const index = guide("/learn");
  for (const id of lessons) {
    const path = "/learn/" + id;
    assert.ok(sitemap.has(path));
    assert.ok(index.includes(`href="${path}"`));
    assert.equal(experience("/play/" + id)?.id, id);
    const html = guide(path);
    assert.ok(html.includes(`href="/play/${id}"`));
    assert.ok(html.includes(`data-copy="${path}"`));
    assert.ok(html.includes("temporary") || html.includes("fresh session"));
  }
});

test("the gallery has one copy target for every app, theme and lesson", () => {
  const html = guide("/explore");
  const targets = [...html.matchAll(/data-copy="([^"]+)"/g)].map(m => m[1]);
  const expected = [
    ...apps.map(id => "/app/" + id),
    ...themes.map(t => "/hyprland/" + t.slug),
    ...lessons.map(id => "/learn/" + id),
  ];
  assert.deepEqual(targets.sort(), expected.sort());
  for (const { slug } of themes) {
    assert.ok(html.includes(`href="/try/${slug}"`));
    assert.ok(html.includes(`href="/hyprland/${slug}"`));
    const path = "/themes/" + slug;
    assert.ok(sitemap.has(path));
    const page = guide(path);
    assert.ok(page.includes(`href="/try/${slug}"`));
    assert.ok(page.includes(`href="/hyprland/${slug}"`));
    assert.ok(page.includes(`data-copy="/hyprland/${slug}"`));
  }
  for (const [, name] of html.matchAll(/data-audience="([^"]+)"/g)) {
    if (name === "all") continue;
    assert.ok([...html.matchAll(/data-for="([^"]+)"/g)].some(m => m[1].split(" ").includes(name)), name);
  }
});
