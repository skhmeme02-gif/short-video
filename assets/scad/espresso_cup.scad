// OpenSCAD Parametric CSG: Italian Porcelain Espresso Demitasse Cup + Saucer
// Units: mm (+Z up, -Y front). Origin at saucer bottom center (z=0).
$fn = 20;

union() {
  // Fluted porcelain saucer
  rotate_extrude()
    polygon([[0, 0], [42, 0], [64, 9], [66, 13], [56, 13], [36, 5], [0, 5]]);

  // Thick-walled classic Italian tapered espresso cup (hollowed with difference!)
  translate([0, 0, 5])
  difference() {
    rotate_extrude()
      polygon([[0, 0], [24, 0], [27, 10], [34, 58], [32, 60], [0, 60]]);
    translate([0, 0, 8])
      cylinder(h=56, r1=18, r2=28);
  }

  // Sculpted D-loop porcelain handle (right side +X)
  translate([32, 0, 36])
    rotate([90, 0, 0])
      difference() {
        scale([1.05, 1.25, 1.0])
          rotate_extrude(angle=180)
            translate([16, 0, 0]) circle(r=4.2);
        translate([-20, -25, -10]) cube([20, 50, 20]);
      }
}
