// OpenSCAD Parametric CSG: Stylized Female Torso with Cinched Waist, Natural Bust & Collarbones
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

profile = [
  [  0, 146, 102,  0],  // hip top
  [ 75, 124,  88, -2],  // cinched waist
  [165, 126,  90, -3],  // lower ribcage
  [255, 144, 104, -8],  // mid chest
  [335, 152, 106, -9],  // bust level
  [410, 160,  94, -3],  // upper chest / shoulder line
  [455, 144,  78,  0],  // delicate sloped shoulders
  [485,  88,  62,  3],  // collarbone / trap transition
  [512,  54,  54,  3],  // slender neck socket
];

union() {
  for (i = [0 : len(profile) - 2]) {
    loft_pair(profile[i], profile[i + 1]);
  }
  // Smooth organic bust contour blended via hull() into chest wall
  for (s = [-1, 1]) {
    hull() {
      translate([s * 54, -92, 315]) scale([1.05, 0.85, 0.92]) sphere(r=44);
      translate([s * 50, -52, 375]) scale([1.0, 0.8, 0.7]) sphere(r=36);
      translate([s * 52, -46, 265]) scale([1.0, 0.8, 0.65]) sphere(r=34);
    }
  }
}
