// OpenSCAD Parametric CSG: Athletic Male Torso with Sloped Trapezius & Sculpted Chest
// Units: mm (scaled x0.001 to meters in Three.js). +Z up, -Y front.
$fn = 24;

module slice(z, rx, ry, yoff=0, h=4) {
  translate([0, yoff, z])
    scale([rx, ry, 1])
      cylinder(h=h, r=1, center=true);
}

module loft_pair(a, b) {
  hull() {
    slice(a[0], a[1], a[2], a[3]);
    slice(b[0], b[1], b[2], b[3]);
  }
}

// Anatomical cross-section profile: [z, rx, ry, yoff]
profile = [
  [  0, 158, 108,  0],  // waist / hem
  [ 80, 154, 106, -2],  // lower obliques
  [180, 168, 114, -4],  // ribcage
  [290, 192, 126, -8],  // chest / lats
  [380, 212, 124, -6],  // broad upper chest / shoulders
  [445, 206, 108, -2],  // shoulder cap line
  [485, 168,  92,  2],  // trapezius slope
  [520,  96,  72,  4],  // upper trapezius / collar
  [545,  64,  62,  4],  // neck socket base
];

union() {
  for (i = [0 : len(profile) - 2]) {
    loft_pair(profile[i], profile[i + 1]);
  }
  // Subtle rounded deltoid shoulder blends
  for (s = [-1, 1]) {
    hull() {
      translate([s * 185, -2, 425]) scale([1.0, 0.92, 0.95]) sphere(r=44);
      translate([s * 130, -2, 465]) scale([1.0, 0.85, 0.72]) sphere(r=42);
    }
  }
}
