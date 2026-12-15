// The normal suite permits software rendering in CI. Hardware runs use an
// isolated installed Chrome profile and fail closed on an unknown renderer.
import { chromium } from "playwright";

export async function launchBrowser() {
  if (process.env.HARDWARE_GPU !== "1") {
    return chromium.launch({ args: ["--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
  }
  const browser = await chromium.launch({ channel: "chrome" });
  try {
    const page = await browser.newPage();
    const renderer = await page.evaluate(() => {
      const gl = document.createElement("canvas").getContext("webgl2", { failIfMajorPerformanceCaveat: true });
      const debug = gl?.getExtension("WEBGL_debug_renderer_info");
      return debug ? gl.getParameter(debug.UNMASKED_RENDERER_WEBGL) : "";
    });
    await page.close();
    console.error("Chrome", browser.version(), "WebGL2", renderer);
    if (!/Apple|Intel|NVIDIA|Radeon|AMD|Adreno|Mali/i.test(renderer) ||
        /swiftshader|llvmpipe|software|basic render|warp/i.test(renderer)) {
      throw Error("Hardware WebGL2 could not be verified");
    }
    return browser;
  } catch (error) {
    await browser.close();
    throw error;
  }
}
