import { expect, it } from "vitest";
import { formatarBytes } from "@/lib/explorar";

it("usa unidades decimais", () => {
  expect(formatarBytes(3606715979)).toBe("3,61 GB");
  expect(formatarBytes(94700)).toBe("94,7 KB");
  expect(formatarBytes(512)).toBe("512 B");
});
