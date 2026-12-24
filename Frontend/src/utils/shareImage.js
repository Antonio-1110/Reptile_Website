import qrcode from "qrcode-generator";

// The picture "Share image" makes for LINE, Facebook or Instagram: the cover photo, then the title,
// morph, price and place, and a QR code that opens the listing. 1080 × 1350 (4:5) fills a phone feed.
// Only what the public listing page shows goes in: never the seller's contact details.
export const SHARE_IMAGE_WIDTH = 1080;
export const SHARE_IMAGE_HEIGHT = 1350;
const PHOTO_HEIGHT = 1080;
const PADDING = 48;
const QR_SIZE = 200;

// The lines of text under the photo, worked out apart from drawing so they can be tested.
export function shareImageLines(t, { title, genes = [], sexKey = "", priceText = "", locationText = "" }) {
  const details = [genes.join(" / "), sexKey ? t(`createListing.sex.${sexKey}`) : ""].filter(Boolean).join(" · ");
  return {
    title: title || "",
    details,
    price: priceText,
    place: locationText,
    scan: t("shareImage.scan"),
  };
}

// Draws `text` cut to fit `maxWidth`, with an ellipsis when it doesn't.
function fitText(context, text, maxWidth) {
  if (context.measureText(text).width <= maxWidth) return text;
  let end = text.length;
  while (end > 0 && context.measureText(`${text.slice(0, end)}…`).width > maxWidth) end -= 1;
  return `${text.slice(0, end)}…`;
}

function drawCover(context, image, x, y, width, height) {
  const scale = Math.max(width / image.width, height / image.height);
  const sourceWidth = width / scale;
  const sourceHeight = height / scale;
  context.drawImage(
    image,
    (image.width - sourceWidth) / 2, (image.height - sourceHeight) / 2, sourceWidth, sourceHeight,
    x, y, width, height,
  );
}

function drawQr(context, text, x, y, size) {
  const code = qrcode(0, "M");
  code.addData(text, "Byte");
  code.make();
  const count = code.getModuleCount();
  const margin = 2;
  const cell = size / (count + margin * 2);
  context.fillStyle = "#ffffff";
  context.fillRect(x, y, size, size);
  context.fillStyle = "#111111";
  for (let row = 0; row < count; row += 1) {
    for (let col = 0; col < count; col += 1) {
      if (code.isDark(row, col)) {
        context.fillRect(x + (col + margin) * cell, y + (row + margin) * cell, Math.ceil(cell), Math.ceil(cell));
      }
    }
  }
}

export function loadImage(src) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    // The canvas may only be exported when the photo's server allows it (the API's share-photo
    // action does, and so does Wikimedia for seeded photos).
    image.crossOrigin = "anonymous";
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("photo"));
    image.src = src;
  });
}

// Draws the share image and resolves to a PNG Blob. `photo` is a loaded image or null (a plain panel).
export function drawShareImage(canvas, { photo, lines, url, fontFamily = "sans-serif" }) {
  canvas.width = SHARE_IMAGE_WIDTH;
  canvas.height = SHARE_IMAGE_HEIGHT;
  const context = canvas.getContext("2d");
  context.fillStyle = "#fbfbf6";
  context.fillRect(0, 0, SHARE_IMAGE_WIDTH, SHARE_IMAGE_HEIGHT);
  if (photo) {
    drawCover(context, photo, 0, 0, SHARE_IMAGE_WIDTH, PHOTO_HEIGHT);
  } else {
    context.fillStyle = "#e3e6d9";
    context.fillRect(0, 0, SHARE_IMAGE_WIDTH, PHOTO_HEIGHT);
  }

  // The site's name on the photo, on a pill so it reads on any picture.
  context.font = `700 40px ${fontFamily}`;
  const brandWidth = context.measureText("Reptilian").width + 48;
  context.fillStyle = "rgba(255, 255, 255, 0.88)";
  context.beginPath();
  context.roundRect?.(PADDING - 8, PADDING - 8, brandWidth, 64, 32);
  if (!context.roundRect) context.rect(PADDING - 8, PADDING - 8, brandWidth, 64);
  context.fill();
  context.fillStyle = "#16a34a";
  context.textBaseline = "middle";
  context.fillText("Reptilian", PADDING + 16, PADDING + 24);

  const textWidth = SHARE_IMAGE_WIDTH - PADDING * 3 - QR_SIZE;
  const top = PHOTO_HEIGHT + 34;
  context.textBaseline = "top";
  context.fillStyle = "#1e2a22";
  context.font = `700 46px ${fontFamily}`;
  context.fillText(fitText(context, lines.title, textWidth), PADDING, top);
  context.font = `400 32px ${fontFamily}`;
  context.fillStyle = "#39443b";
  if (lines.details) context.fillText(fitText(context, lines.details, textWidth), PADDING, top + 66);
  context.font = `800 56px ${fontFamily}`;
  context.fillStyle = "#166534";
  const priceText = fitText(context, lines.price, textWidth);
  context.fillText(priceText, PADDING, top + 118);
  if (lines.place) {
    const priceWidth = context.measureText(priceText).width;
    context.font = `400 32px ${fontFamily}`;
    context.fillStyle = "#535b4e";
    context.fillText(fitText(context, `· ${lines.place}`, Math.max(0, textWidth - priceWidth - 20)), PADDING + priceWidth + 20, top + 136);
  }

  const qrX = SHARE_IMAGE_WIDTH - PADDING - QR_SIZE;
  const qrY = PHOTO_HEIGHT + 20;
  drawQr(context, url, qrX, qrY, QR_SIZE);
  context.font = `400 22px ${fontFamily}`;
  context.fillStyle = "#535b4e";
  context.textAlign = "center";
  context.fillText(fitText(context, lines.scan, QR_SIZE + 40), qrX + QR_SIZE / 2, qrY + QR_SIZE + 8);
  context.textAlign = "start";

  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("export"))), "image/png");
  });
}
