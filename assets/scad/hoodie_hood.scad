// OpenSCAD Parametric CSG: Sculpted Draped Pullover Hoodie Collar & Rear Hood Fold
// Units: mm (+Z up, -Y front). Sits seamlessly atop Tester's torso collar!
$fn = 20;

difference() {
  union() {
    // Plush front-to-back folded hood rim wrapping neck
    for (i = [0 : 15]) {
      a0 = i * 360 / 16;
      a1 = (i + 1) * 360 / 16;
      r0 = 104 + 28 * max(0, sin(a0));
      r1 = 104 + 28 * max(0, sin(a1));
      z0 = 16 + 24 * max(0, sin(a0));
      z1 = 16 + 24 * max(0, sin(a1));
      hull() {
        translate([cos(a0)*r0, sin(a0)*r0, z0]) scale([1.0, 1.0, 1.15]) sphere(r=36);
        translate([cos(a1)*r1, sin(a1)*r1, z1]) scale([1.0, 1.0, 1.15]) sphere(r=36);
      }
    }
    // Draped relaxed hood pouch resting behind upper shoulders (+Y = back!)
    hull() {
      translate([0, 95, 30]) scale([1.28, 0.82, 0.65]) sphere(r=88);
      translate([0, 148, -32]) scale([1.15, 0.72, 0.48]) sphere(r=76);
      translate([0, 132, -88]) scale([0.92, 0.55, 0.35]) sphere(r=56);
    }
  }
  // Clean central neck cutout so collar never clips Tester's neck
  translate([0, 0, -40]) cylinder(h=160, r=66);
}
