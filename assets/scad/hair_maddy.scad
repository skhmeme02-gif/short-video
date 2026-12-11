// OpenSCAD Parametric CSG: Maddy Sleek Center-Parted Long Flowing Hair
// Units: mm (+Z up, -Y front). Smooth arched hull() curves with zero boxy blocks.
$fn = 18;

module ribbon(pts) {
  for (i = [0 : len(pts) - 2]) {
    hull() {
      translate(pts[i][0]) scale(pts[i][2]) sphere(r=pts[i][1]);
      translate(pts[i+1][0]) scale(pts[i+1][2]) sphere(r=pts[i+1][1]);
    }
  }
}

difference() {
  union() {
    // Smooth sleek crown shell
    translate([0, 12, 22]) scale([1.02, 1.08, 1.08]) sphere(r=120);

    // Symmetrical sleek center-parted face-framing waves flowing over shoulders!
    for (s = [-1, 1]) {
      // Smooth forehead arch -> cheek sweep -> shoulder drape
      ribbon([
        [[s * 18,  -46, 122], 24, [1.2, 0.9, 0.65]],
        [[s * 68,  -56,  98], 28, [0.95, 1.05, 0.8]],
        [[s * 106, -34,  40], 30, [0.72, 1.15, 0.95]],
        [[s * 116, -24, -46], 30, [0.68, 1.05, 1.0]],
        [[s * 124, -20, -148], 28, [0.78, 0.85, 1.0]],
        [[s * 126, -16, -248], 24, [0.85, 0.68, 1.0]],
        [[s * 118,  -8, -328], 16, [0.88, 0.52, 1.0]],
      ]);
      // Mid-side volume behind ear connecting smoothly to back curtain
      ribbon([
        [[s * 92,   18,  68], 36, [0.75, 1.0, 1.0]],
        [[s * 108,  34, -40], 38, [0.78, 0.95, 1.0]],
        [[s * 114,  52, -170], 36, [0.82, 0.85, 1.0]],
        [[s * 102,  66, -300], 26, [0.90, 0.65, 1.0]],
      ]);
    }

    // Flowing long silky back hair curtain tapering gently
    ribbon([
      [[0,  64,  78], 82, [1.26, 0.72, 0.78]],
      [[0,  92, -30], 94, [1.28, 0.65, 0.85]],
      [[0, 108, -165], 96, [1.30, 0.56, 0.85]],
      [[0, 118, -305], 88, [1.26, 0.44, 0.80]],
      [[0, 122, -405], 64, [1.18, 0.30, 0.72]],
    ]);
  }
  // Inner skull cutout + wide clean front face clearance
  translate([0, 0, -4]) scale([0.92, 0.98, 1.06]) sphere(r=114);
  translate([0, -108, -28]) cube([178, 160, 178], center=true);
}
