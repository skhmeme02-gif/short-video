// OpenSCAD Parametric CSG: Marco Slicked-Back Wavy Mediterranean Flow Hair
// Units: mm (+Z up, -Y front). Matches head_ps2.scad skull cavity cleanly.
$fn = 14;

module wave_lock(pts) {
  for (i = [0 : len(pts) - 2]) {
    hull() {
      translate(pts[i][0]) scale(pts[i][2]) sphere(r=pts[i][1]);
      translate(pts[i+1][0]) scale(pts[i+1][2]) sphere(r=pts[i+1][1]);
    }
  }
}

difference() {
  union() {
    // Full crown shell
    translate([0, 12, 46]) scale([1.05, 1.12, 0.86]) sphere(r=112);

    // Swept-back pompadour / Mediterranean front quiff wave
    wave_lock([
      [[-18, -88, 104], 34, [1.2, 0.85, 0.78]],
      [[ 12, -74, 134], 42, [1.3, 0.95, 0.75]],
      [[ 16,  -8, 142], 46, [1.35, 1.0, 0.72]],
      [[  8,  72, 114], 48, [1.3, 0.95, 0.82]],
    ]);

    // Symmetrical slicked-back wavy temples tucking behind ears
    for (s = [-1, 1]) {
      wave_lock([
        [[s * 54, -76,  98], 30, [1.0, 0.9, 0.80]],
        [[s * 98, -32,  76], 34, [0.85, 1.1, 0.88]],
        [[s * 112, 26,  38], 34, [0.82, 1.1, 0.95]],
        [[s * 92,  82, -14], 32, [0.88, 1.0, 0.95]],
      ]);
      wave_lock([
        [[s * 42, -32, 130], 34, [1.1, 1.0, 0.72]],
        [[s * 84,  24, 104], 38, [0.95, 1.1, 0.82]],
        [[s * 88,  84,  48], 38, [0.95, 1.0, 0.92]],
      ]);
    }

    // Layered nape waves tapering down back of neck
    wave_lock([
      [[0,  68,  92], 78, [1.26, 0.78, 0.72]],
      [[0,  94,  34], 82, [1.22, 0.72, 0.82]],
      [[0,  88, -36], 66, [1.14, 0.62, 0.74]],
      [[0,  72, -82], 46, [1.12, 0.50, 0.58]],
    ]);
  }
  // Hollow skull cavity + clean front face clearance
  translate([0, 0, -2]) scale([0.95, 0.99, 1.05]) sphere(r=114);
  translate([0, -112, -26]) cube([210, 150, 178], center=true);
}
