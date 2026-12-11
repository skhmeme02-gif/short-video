// OpenSCAD Parametric CSG: Sculpted Rounded Palm + Thenar Pad
// Units: mm (+Z up, -Y front). Origin at wrist pivot, extends downward (-Z) to knuckles.
$fn = 14;

union() {
  // Wrist -> beveled palm body -> arched knuckle ridge
  hull() {
    translate([0, 0,  -4]) scale([1.0, 0.65, 0.75]) sphere(r=19);
    translate([0, 0, -28]) scale([1.22, 0.56, 1.0]) sphere(r=23);
    translate([-18, -1, -54]) scale([0.82, 0.52, 0.72]) sphere(r=14);
    translate([ 18, -1, -52]) scale([0.82, 0.52, 0.72]) sphere(r=13);
  }
  // Soft rounded thumb-base mound (thenar eminence)
  hull() {
    translate([-12, -6, -12]) sphere(r=11);
    translate([-24, -8, -28]) sphere(r=10);
  }
}
