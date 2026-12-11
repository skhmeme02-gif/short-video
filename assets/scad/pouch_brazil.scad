// OpenSCAD Parametric CSG: Rounded Toiletry Pouch ("Toothbrush in the bag")
// Uses minkowski() chamfered bevel + difference() recessed zipper track + zipper pull tab!
$fn = 16;

union() {
  difference() {
    // Soft rounded canvas bag body via minkowski()
    minkowski() {
      cube([210, 82, 92], center=true);
      sphere(r=16);
    }
    // Recessed top zipper channel
    translate([0, 0, 56])
      cube([228, 12, 16], center=true);
  }
  // Raised perimeter piping trim
  for (sy = [-1, 1]) {
    translate([0, sy * 54, 0])
      rotate([90, 0, 0])
        minkowski() {
          cube([202, 84, 2], center=true);
          cylinder(r=5, h=2, center=true);
        }
  }
  // Little zipper pull tab at right end
  translate([106, 0, 56])
    rotate([0, 25, 0])
      hull() {
        sphere(r=6);
        translate([18, 0, -6]) sphere(r=5);
      }
}
