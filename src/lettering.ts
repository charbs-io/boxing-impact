export function labelCanvas(strap: boolean) {
  const label = document.createElement("canvas");
  label.width = 768;
  label.height = 384;
  const c = label.getContext("2d")!;
  c.fillStyle = "#fff";
  c.textBaseline = "middle";
  c.textAlign = "center";
  c.save();
  c.translate(384, 194);
  if (strap) {
    c.transform(0.91, 0, -0.15, 1.04, 0, 0);
    c.font = "1000 198px Barlow, Arial Black, sans-serif";
    c.fillText("IMPACT", 0, -26, 690);
    c.fillRect(-289, 77, 578, 9);
    c.font = "bold 37px Inter, Arial, sans-serif";
    c.letterSpacing = "13px";
    c.fillText("RINGSIDE", 7, 129);
  } else {
    c.scale(1, 0.93);
    c.font = "bold 232px Arial, sans-serif";
    c.fillText("12 OZ", 0, 21, 669);
  }
  c.restore();
  return label;
}
