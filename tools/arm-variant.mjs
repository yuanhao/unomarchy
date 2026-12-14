import { thresholdKernel } from "./arm-threshold.mjs";
import { vectorKernel } from "./arm-vector.mjs";

// A fixed allowlist also keeps the server's HTML marker free of user input.
export async function labKernel(variant) {
  switch (variant) {
    case "stock": return thresholdKernel(131072);
    case "defer": return thresholdKernel(524288);
    case "simd": return vectorKernel();
    default: throw Error("ARM_VARIANT must be stock, defer or simd");
  }
}
