// OpenSCAD Parametric CSG: Chunky Sport Digital Watch (G-Shock style for Brazil guy)
// Units: mm (+Z along forearm). Beveled octagon bezel + recessed watch screen + strap band!
$fn = 20;

difference() {
  union() {
    // Watch strap ring
    cylinder(h=24, r=48, center=true);
    // Chunky beveled watch face case on outer wrist (-Y = front)
    translate([0, -48, 0])
      rotate([90, 0, 0])
        minkowski() {
          cylinder(h=12, r=19, center=true, $fn=8);
          sphere(r=4, $fn=10);
        }
    // Side pusher buttons
    for (s = [-1, 1]) {
      translate([s * 23, -52, 7]) cube([6, 6, 6], center=true);
      translate([s * 23, -52, -7]) cube([6, 6, 6], center=true);
    }
  }
  // Inner wrist hole
  cylinder(h=40, r=41, center=true);
  // Recessed digital screen face
  translate([0, -58, 0])
    cube([24, 8, 20], center=true);
}
