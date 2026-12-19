import qrcode from "qrcode-generator";

// One A4 sheet of 21 stickers (3 across, 7 down, 63.5 × 38.1 mm), the layout of Avery L7160 and
// the common "A4 21格" label sheets sold in Taiwan. The page CSS uses the same numbers.
export const LABELS_PER_SHEET = 21;

// Keeper shorthand for sex (males.females.unsexed), which is how the API stores it already; an
// unsexed animal is "0.0.1".
export function sexNotation(code) {
  if (code === "1.0" || code === "0.1") return code;
  return "0.0.1";
}

export function sexWordKey(code) {
  if (code === "1.0") return "male";
  if (code === "0.1") return "female";
  return "unsexed";
}

// A QR code as one SVG path, so it prints as sharp vectors at any size. `margin` is the white
// border in modules: the spec asks for 4, but the label around it is white too, so 2 saves room.
export function qrCodePath(text, margin = 2) {
  const code = qrcode(0, "M");
  code.addData(text, "Byte");
  code.make();
  const count = code.getModuleCount();
  const parts = [];
  for (let row = 0; row < count; row += 1) {
    for (let col = 0; col < count; col += 1) {
      if (code.isDark(row, col)) parts.push(`M${col + margin} ${row + margin}h1v1h-1z`);
    }
  }
  return { size: count + margin * 2, d: parts.join("") };
}

// Splits the chosen listings into sheets. `skip` leaves that many stickers blank at the start of
// the first sheet, so a half-used sheet can go back in the printer. Blank slots are `null`.
export function layoutSheets(items, skip = 0) {
  const blanks = Math.min(Math.max(Math.trunc(Number(skip) || 0), 0), LABELS_PER_SHEET - 1);
  const slots = [...Array(blanks).fill(null), ...items];
  const sheets = [];
  for (let start = 0; start < slots.length; start += LABELS_PER_SHEET) {
    sheets.push(slots.slice(start, start + LABELS_PER_SHEET));
  }
  return sheets;
}
