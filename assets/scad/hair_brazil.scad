// OpenSCAD Parametric CSG: Brazil Guy Center-Parted Frosted Wavy Surf Hair
// Units: mm (+Z up, -Y front). Uses chained hull() ribbons + difference() scalp hollowing.
$fn = 16;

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
    // Full crown base cap
    translate([0, 8, 52]) scale([1.06, 1.12, 0.82]) sphere(r=112);

    // Symmetrical center-parted front swept waves (iconic @memesps2 Brazil guy curtains!)
    for (s = [-1, 1]) {
      // Main sweeping front wave lock
      ribbon([
        [[s * 16,  -72, 112], 32, [1.1, 0.9, 0.78]],
        [[s * 62,  -84, 104], 38, [1.15, 0.95, 0.82]],
        [[s * 106, -54,  86], 40, [0.95, 1.1, 0.88]],
        [[s * 116,   6,  52], 38, [0.85, 1.15, 0.95]],
        [[s * 96,   64,  18], 34, [0.9, 1.0, 1.0]],
      ]);
      // Upper crown textured surf wave
      ribbon([
        [[s * 14,  -44, 128], 30, [1.1, 1.0, 0.72]],
        [[s * 54,  -28, 134], 36, [1.1, 1.05, 0.75]],
        [[s * 96,   16, 112], 38, [1.0, 1.1, 0.82]],
        [[s * 104,  74,  68], 36, [0.95, 1.0, 0.95]],
      ]);
      // Side temple tousled layer
      ribbon([
        [[s * 98,  -38,  48], 28, [0.8, 1.1, 0.9]],
        [[s * 112,  14,  18], 32, [0.8, 1.15, 0.95]],
        [[s * 90,   72, -16], 30, [0.85, 1.0, 0.95]],
      ]);
    }
    // Voluminous layered back hair tapering to nape
    ribbon([
      [[0,  64, 102], 78, [1.32, 0.78, 0.72]],
      [[0,  94,  48], 84, [1.26, 0.72, 0.85]],
      [[0,  92, -18], 70, [1.15, 0.65, 0.78]],
      [[0,  76, -64], 46, [1.18, 0.55, 0.62]],
    ]);
  }
  // Hollow inner head cavity so hair wraps cleanly around skull without cutting face
  translate([0, 0, -2]) scale([0.94, 0.98, 1.05]) sphere(r=115);
  // Open front face cutout below forehead hairline
  translate([0, -110, -24]) cube([210, 150, 175], center=true);
}
