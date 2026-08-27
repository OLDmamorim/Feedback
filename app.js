"use strict";

const FORMATS = {
  instagram: {
    width: 1080,
    height: 1350,
    ratio: "4:5",
    fileLabel: "instagram",
    baseWidth: 1080,
    baseHeight: 1350,
    reviewArea: { x: 417, y: 341, width: 609, height: 792, radius: 40 },
    templateSrc: "assets/feedback-base-instagram-v2.jpg",
    foregroundSrc: "assets/bimby-foreground-instagram-v2.png",
  },
  stories: {
    width: 1080,
    height: 1920,
    ratio: "9:16",
    fileLabel: "stories",
    baseWidth: 1080,
    baseHeight: 1920,
    reviewArea: { x: 394, y: 464, width: 625, height: 1228, radius: 55 },
    templateSrc: "assets/feedback-base-stories-v2.jpg",
    foregroundSrc: "assets/bimby-foreground-stories-v2.png",
  },
};
const COVER_OVERSCAN = 1.18;
const MIN_VISIBLE_EDGE = 48;

const canvas = document.querySelector("#previewCanvas");
const context = canvas.getContext("2d", { alpha: false });
const emptyUpload = document.querySelector("#emptyUpload");
const canvasLoading = document.querySelector("#canvasLoading");
const gestureHint = document.querySelector("#gestureHint");
const fileName = document.querySelector("#fileName");
const uploadLabel = document.querySelector("#uploadLabel");
const uploadError = document.querySelector("#uploadError");
const adjustGroup = document.querySelector("#adjustGroup");
const zoomSlider = document.querySelector("#zoomSlider");
const zoomValue = document.querySelector("#zoomValue");
const fitButton = document.querySelector("#fitButton");
const fillButton = document.querySelector("#fillButton");
const downloadButton = document.querySelector("#downloadButton");
const downloadLabel = document.querySelector("#downloadLabel");
const formatPill = document.querySelector("#formatPill");
const formatButtons = Array.from(document.querySelectorAll("[data-format]"));
const fileInputs = Array.from(document.querySelectorAll('input[type="file"]'));

const formatAssets = Object.fromEntries(
  Object.keys(FORMATS).map((name) => [name, {
    template: new Image(),
    foreground: new Image(),
    templateReady: false,
    foregroundReady: false,
  }]),
);
let feedbackImage = null;
let currentFormat = "instagram";
let outputWidth = FORMATS[currentFormat].width;
let outputHeight = FORMATS[currentFormat].height;
let zoom = 1;
let offset = { x: 0, y: 0 };
let objectUrl = null;
const pointers = new Map();
let dragStart = null;
let pinchStart = null;

function clamp(value, minimum, maximum) {
  return Math.min(maximum, Math.max(minimum, value));
}

function roundedRect(ctx, x, y, width, height, radius) {
  const r = Math.min(radius, width / 2, height / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + width, y, x + width, y + height, r);
  ctx.arcTo(x + width, y + height, x, y + height, r);
  ctx.arcTo(x, y + height, x, y, r);
  ctx.arcTo(x, y, x + width, y, r);
  ctx.closePath();
}

function getBaseLayout() {
  const format = FORMATS[currentFormat];
  const scale = Math.min(outputWidth / format.baseWidth, outputHeight / format.baseHeight);
  const width = format.baseWidth * scale;
  const height = format.baseHeight * scale;
  return {
    scale,
    width,
    height,
    x: (outputWidth - width) / 2,
    y: (outputHeight - height) / 2,
  };
}

function getReviewArea() {
  const sourceArea = FORMATS[currentFormat].reviewArea;
  const layout = getBaseLayout();
  return {
    x: layout.x + sourceArea.x * layout.scale,
    y: layout.y + sourceArea.y * layout.scale,
    width: sourceArea.width * layout.scale,
    height: sourceArea.height * layout.scale,
    radius: sourceArea.radius * layout.scale,
  };
}

function getCoverScale() {
  if (!feedbackImage) return 1;
  const reviewArea = getReviewArea();
  return Math.max(
    reviewArea.width / feedbackImage.naturalWidth,
    reviewArea.height / feedbackImage.naturalHeight,
  ) * COVER_OVERSCAN;
}

function constrainOffset(nextOffset, nextZoom = zoom) {
  if (!feedbackImage) return { x: 0, y: 0 };
  const reviewArea = getReviewArea();
  const scale = getCoverScale() * nextZoom;
  const drawWidth = feedbackImage.naturalWidth * scale;
  const minVisibleEdge = MIN_VISIBLE_EDGE * getBaseLayout().scale;
  const maxX = Math.max(0, (reviewArea.width + drawWidth) / 2 - minVisibleEdge);
  const maxY = Math.max(0, (feedbackImage.naturalHeight * scale - reviewArea.height) / 2);
  return {
    x: clamp(nextOffset.x, -maxX, maxX),
    y: clamp(nextOffset.y, -maxY, maxY),
  };
}

function draw() {
  const assets = formatAssets[currentFormat];
  if (!assets.templateReady) {
    context.fillStyle = "#f2ece4";
    context.fillRect(0, 0, outputWidth, outputHeight);
    return;
  }

  const layout = getBaseLayout();
  const reviewArea = getReviewArea();
  context.clearRect(0, 0, outputWidth, outputHeight);
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = "high";

  const background = context.createLinearGradient(0, 0, 0, outputHeight);
  background.addColorStop(0, "#f5f0e9");
  background.addColorStop(1, "#eee8df");
  context.fillStyle = background;
  context.fillRect(0, 0, outputWidth, outputHeight);
  context.drawImage(assets.template, layout.x, layout.y, layout.width, layout.height);

  if (!feedbackImage) return;

  const coverScale = getCoverScale();
  const scale = coverScale * zoom;
  const drawWidth = feedbackImage.naturalWidth * scale;
  const drawHeight = feedbackImage.naturalHeight * scale;
  const drawX = reviewArea.x + (reviewArea.width - drawWidth) / 2 + offset.x;
  const drawY = reviewArea.y + (reviewArea.height - drawHeight) / 2 + offset.y;

  context.save();
  context.shadowColor = "rgba(28, 48, 35, 0.16)";
  context.shadowBlur = 22 * layout.scale;
  context.shadowOffsetY = 8 * layout.scale;
  context.fillStyle = "#ffffff";
  roundedRect(context, reviewArea.x, reviewArea.y, reviewArea.width, reviewArea.height, reviewArea.radius);
  context.fill();
  context.restore();

  context.save();
  roundedRect(context, reviewArea.x, reviewArea.y, reviewArea.width, reviewArea.height, reviewArea.radius);
  context.clip();
  context.fillStyle = "#ffffff";
  context.fillRect(reviewArea.x, reviewArea.y, reviewArea.width, reviewArea.height);
  context.drawImage(feedbackImage, drawX, drawY, drawWidth, drawHeight);
  context.restore();

  if (assets.foregroundReady) {
    context.drawImage(assets.foreground, layout.x, layout.y, layout.width, layout.height);
  }
}

function updateControls() {
  const hasFeedback = Boolean(feedbackImage);
  const assets = formatAssets[currentFormat];
  emptyUpload.classList.toggle("hidden", hasFeedback);
  canvas.classList.toggle("is-editable", hasFeedback);
  adjustGroup.classList.toggle("is-disabled", !hasFeedback);
  zoomSlider.disabled = !hasFeedback;
  fitButton.disabled = !hasFeedback;
  fillButton.disabled = !hasFeedback;
  downloadButton.disabled = !hasFeedback || !assets.templateReady || !assets.foregroundReady;
  zoomSlider.value = String(zoom);
  zoomValue.textContent = `${Math.round(zoom * 100)}% de ampliação`;
  uploadLabel.textContent = hasFeedback ? "Trocar o print" : "Escolher da galeria";
  gestureHint.innerHTML = hasFeedback
    ? '<span aria-hidden="true">↔</span> Arrasta livremente · a moldura corta o excedente'
    : '<span aria-hidden="true">↔</span> O print fica automaticamente a preencher o retângulo';
}

function updateFormatUI() {
  const format = FORMATS[currentFormat];
  const reviewArea = getReviewArea();
  formatPill.textContent = `${format.width} × ${format.height} · ${format.ratio}`;
  canvas.style.aspectRatio = `${format.width} / ${format.height}`;
  emptyUpload.style.left = `${((reviewArea.x + reviewArea.width / 2) / outputWidth) * 100}%`;
  emptyUpload.style.top = `${((reviewArea.y + reviewArea.height / 2) / outputHeight) * 100}%`;

  formatButtons.forEach((button) => {
    const isActive = button.dataset.format === currentFormat;
    button.classList.toggle("is-active", isActive);
    button.setAttribute("aria-pressed", String(isActive));
  });
}

function setFormat(formatName) {
  if (!FORMATS[formatName]) return;
  const previousArea = getReviewArea();
  currentFormat = formatName;
  outputWidth = FORMATS[currentFormat].width;
  outputHeight = FORMATS[currentFormat].height;
  canvas.width = outputWidth;
  canvas.height = outputHeight;
  canvasLoading.textContent = "A preparar a imagem…";
  canvasLoading.classList.toggle("hidden", formatAssets[currentFormat].templateReady);

  const nextArea = getReviewArea();
  if (feedbackImage) {
    offset = constrainOffset({
      x: offset.x * (nextArea.width / previousArea.width),
      y: offset.y * (nextArea.height / previousArea.height),
    }, zoom);
  }

  updateFormatUI();
  updateControls();
  draw();
}

formatButtons.forEach((button) => {
  button.addEventListener("click", () => setFormat(button.dataset.format));
});

function loadFeedback(file) {
  if (!file || !file.type.startsWith("image/")) {
    uploadError.textContent = "Escolhe uma imagem JPG, PNG ou screenshot.";
    return;
  }

  uploadError.textContent = "";
  uploadLabel.textContent = "A carregar…";
  fileInputs.forEach((input) => { input.disabled = true; });

  if (objectUrl) URL.revokeObjectURL(objectUrl);
  objectUrl = URL.createObjectURL(file);
  const image = new Image();
  image.decoding = "async";
  image.onload = () => {
    feedbackImage = image;
    zoom = 1;
    offset = { x: 0, y: 0 };
    fileName.textContent = file.name;
    fileInputs.forEach((input) => { input.disabled = false; input.value = ""; });
    updateControls();
    draw();
  };
  image.onerror = () => {
    uploadError.textContent = "A imagem não abriu. Experimenta outro print.";
    fileInputs.forEach((input) => { input.disabled = false; input.value = ""; });
    updateControls();
  };
  image.src = objectUrl;
}

fileInputs.forEach((input) => {
  input.addEventListener("change", (event) => loadFeedback(event.currentTarget.files?.[0]));
});

zoomSlider.addEventListener("input", () => {
  zoom = Number(zoomSlider.value);
  offset = constrainOffset(offset, zoom);
  updateControls();
  draw();
});

fitButton.addEventListener("click", () => {
  if (!feedbackImage) return;
  const reviewArea = getReviewArea();
  const containScale = Math.min(
    reviewArea.width / feedbackImage.naturalWidth,
    reviewArea.height / feedbackImage.naturalHeight,
  );
  zoom = clamp(containScale / getCoverScale(), 0.4, 1);
  offset = { x: 0, y: 0 };
  updateControls();
  draw();
});

fillButton.addEventListener("click", () => {
  zoom = 1;
  offset = { x: 0, y: 0 };
  updateControls();
  draw();
});

function canvasPoint(event) {
  const bounds = canvas.getBoundingClientRect();
  return { x: event.clientX - bounds.left, y: event.clientY - bounds.top };
}

function pointerDistance(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

canvas.addEventListener("pointerdown", (event) => {
  if (!feedbackImage) return;
  event.preventDefault();
  canvas.setPointerCapture(event.pointerId);
  const point = canvasPoint(event);
  pointers.set(event.pointerId, point);

  if (pointers.size === 1) {
    dragStart = { ...point, offsetX: offset.x, offsetY: offset.y };
    pinchStart = null;
  } else if (pointers.size === 2) {
    const points = Array.from(pointers.values());
    pinchStart = { distance: pointerDistance(points[0], points[1]), zoom };
    dragStart = null;
  }
});

canvas.addEventListener("pointermove", (event) => {
  if (!pointers.has(event.pointerId)) return;
  event.preventDefault();
  pointers.set(event.pointerId, canvasPoint(event));

  if (pointers.size === 2 && pinchStart) {
    const points = Array.from(pointers.values());
    zoom = clamp(
      pinchStart.zoom * (pointerDistance(points[0], points[1]) / Math.max(pinchStart.distance, 1)),
      0.65,
      3,
    );
    offset = constrainOffset(offset, zoom);
    updateControls();
    draw();
    return;
  }

  if (pointers.size === 1 && dragStart) {
    const point = Array.from(pointers.values())[0];
    const scale = outputWidth / canvas.getBoundingClientRect().width;
    offset = constrainOffset({
      x: dragStart.offsetX + (point.x - dragStart.x) * scale,
      y: dragStart.offsetY + (point.y - dragStart.y) * scale,
    });
    draw();
  }
});

function endPointer(event) {
  pointers.delete(event.pointerId);
  if (pointers.size === 1) {
    const remaining = Array.from(pointers.values())[0];
    dragStart = { ...remaining, offsetX: offset.x, offsetY: offset.y };
    pinchStart = null;
  } else {
    dragStart = null;
    pinchStart = null;
  }
}

canvas.addEventListener("pointerup", endPointer);
canvas.addEventListener("pointercancel", endPointer);

downloadButton.addEventListener("click", () => {
  if (!feedbackImage) return;
  downloadButton.disabled = true;
  downloadLabel.textContent = "A preparar…";

  canvas.toBlob((blob) => {
    if (!blob) {
      downloadButton.disabled = false;
      downloadLabel.textContent = "Descarregar imagem";
      return;
    }

    const stamp = new Date().toISOString().slice(0, 10);
    const format = FORMATS[currentFormat];
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `feedback-${format.fileLabel}-${stamp}.jpg`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 5000);

    downloadLabel.textContent = "Imagem descarregada";
    window.setTimeout(() => {
      downloadButton.disabled = false;
      downloadLabel.textContent = "Descarregar imagem";
    }, 2200);
  }, "image/jpeg", 0.96);
});

Object.entries(FORMATS).forEach(([name, format]) => {
  const assets = formatAssets[name];
  assets.template.decoding = "async";
  assets.template.onload = () => {
    assets.templateReady = true;
    if (currentFormat === name) canvasLoading.classList.add("hidden");
    updateControls();
    draw();
  };
  assets.template.onerror = () => {
    if (currentFormat === name) {
      canvasLoading.textContent = "Não foi possível carregar a imagem base.";
    }
  };
  assets.template.src = format.templateSrc;

  assets.foreground.decoding = "async";
  assets.foreground.onload = () => {
    assets.foregroundReady = true;
    updateControls();
    draw();
  };
  assets.foreground.src = format.foregroundSrc;
});

setFormat(currentFormat);

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => navigator.serviceWorker.register("service-worker.js"));
}
