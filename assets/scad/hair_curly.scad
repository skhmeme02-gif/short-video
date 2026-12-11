// OpenSCAD Parametric CSG: Curly Girl Voluminous Layered Coily Curls (v3.1)
// Units: mm (+Z up, -Y front). Smooth arched curly hairline crown + lush shoulder-length waves.
$fn = 10;

module curl_cluster(pos, r, sc=[1,1,1]) {
  translate(pos) scale(sc) sphere(r=r);
}

difference() {
  union() {
    // Inner crown volume so zero scalp gaps show through curls
    translate([0, 14, 24]) scale([1.08, 1.12, 1.05]) sphere(r=120);

    // Seamless arched top crown & curly hairline wave (no isolated forehead spheres!)
    curl_cluster([  0, -16, 152], 66, [1.22, 1.00, 0.86]);
    curl_cluster([-64, -28, 138], 62, [1.08, 0.98, 0.92]);
    curl_cluster([ 64, -28, 138], 62, [1.08, 0.98, 0.92]);
    curl_cluster([-32, -52, 128], 46, [1.10, 0.88, 0.85]);
    curl_cluster([ 32, -52, 128], 46, [1.10, 0.88, 0.85]);
    curl_cluster([-42,  46, 140], 68, [1.10, 1.05, 0.92]);
    curl_cluster([ 42,  46, 140], 68, [1.10, 1.05, 0.92]);

    // Symmetrical billowing side curls cascading past shoulders
    for (s = [-1, 1]) {
      curl_cluster([s * 102, -38, 114], 54, [0.95, 0.95, 0.98]);
      curl_cluster([s * 126, -18,  86], 64, [0.92, 1.04, 1.05]);
      curl_cluster([s * 148,  -8,  30], 68, [0.90, 1.02, 1.08]);
      curl_cluster([s * 154,   2, -30], 66, [0.92, 1.00, 1.08]);
      curl_cluster([s * 142,  12, -92], 62, [0.94, 0.98, 1.05]);
      curl_cluster([s * 120,  24, -150], 52, [0.96, 0.92, 1.02]);

      // Mid-back volumetric curls
      curl_cluster([s * 92,  76,  78], 76, [1.05, 0.95, 1.0]);
      curl_cluster([s * 96,  94,   2], 78, [1.05, 0.92, 1.05]);
      curl_cluster([s * 86,  94, -84], 72, [1.05, 0.90, 1.02]);
      curl_cluster([s * 68,  86, -152], 56, [1.05, 0.85, 0.96]);
    }

    // Center back cascade
    curl_cluster([0,  96,  86], 82, [1.18, 0.92, 0.96]);
    curl_cluster([0, 112,   4], 86, [1.18, 0.90, 1.02]);
    curl_cluster([0, 108, -86], 80, [1.16, 0.86, 1.0]);
    curl_cluster([0,  94, -156], 60, [1.15, 0.80, 0.90]);
  }

  // Hollow skull cavity + clean open face clearance
  translate([0, 0, -2]) scale([0.94, 0.99, 1.07]) sphere(r=114);
  translate([0, -110, -26]) cube([186, 160, 186], center=true);
}
