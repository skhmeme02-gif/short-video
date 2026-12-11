// OpenSCAD Parametric CSG: Smooth Sculpted Retro-PS2 Anatomical Head (v3.1)
// Units: mm (+Z up, -Y front). Single continuous lofted skull -> cheeks -> smooth tapered jawline -> chin,
// plus a seamlessly blended nose bridge & tip (zero harsh jaw creases!).
$fn = 18;

module slice_head(z, rx, ry, yoff=0, rz=14) {
  translate([0, yoff, z])
    scale([rx, ry, rz])
      sphere(r=1);
}

// Smooth anatomical head cross-sections: [z, rx, ry, yoff, rz]
// Fits cleanly inside hair_brazil.scad, hair_maddy.scad, and hair_curly.scad skull cavities.
profile = [
  [ 106,  66,  78,  10, 18],  // crown top
  [  84,  92, 102,   8, 22],  // upper cranium
  [  52, 101, 108,   2, 24],  // forehead / temples
  [  18, 100, 106,  -2, 24],  // eye plane / brow
  [ -14,  97, 102,  -6, 22],  // cheekbones / malar plane
  [ -48,  86,  94, -10, 20],  // mid-cheek / mouth barrel
  [ -80,  70,  82, -16, 18],  // smooth jawline taper
  [-106,  46,  64, -28, 15],  // lower jaw / chin transition
  [-120,  26,  38, -48, 12],  // smooth rounded chin
];

union() {
  // 1. Continuous smoothly-lofted cranium, face, cheeks, and tapered jaw (zero lumpy creases!)
  for (i = [0 : len(profile) - 2]) {
    hull() {
      slice_head(profile[i][0],   profile[i][1],   profile[i][2],   profile[i][3],   profile[i][4]);
      slice_head(profile[i+1][0], profile[i+1][1], profile[i+1][2], profile[i+1][3], profile[i+1][4]);
    }
  }

  // 2. Delicate continuous sculpted nose bridge + rounded tip + subtle nostrils
  hull() {
    translate([0, -96,  14]) scale([0.70, 0.85, 1.00]) sphere(r=11);
    translate([0, -108, -4]) scale([0.74, 0.85, 0.90]) sphere(r=11);
    translate([0, -114,-18]) scale([0.92, 0.88, 0.78]) sphere(r=12);
    translate([0, -100,-24]) scale([1.15, 0.78, 0.65]) sphere(r=11);
  }
  for (s = [-1, 1]) {
    translate([s * 10, -103, -22]) scale([0.82, 0.82, 0.68]) sphere(r=7.8);
  }
}
