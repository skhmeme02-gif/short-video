// OpenSCAD Parametric CSG: Modern Beveled Smartphone with Triple Camera Island (for Maddy)
// Units: mm (+Z height, -Y screen front, +Y camera back).
$fn = 16;

union() {
  // Rounded aluminum chassis via minkowski()
  minkowski() {
    cube([64, 5, 130], center=true);
    sphere(r=4);
  }
  // Raised rear camera island (+Y)
  translate([15, 6, 44])
    minkowski() {
      cube([24, 3, 26], center=true);
      sphere(r=2);
    }
  // Triple camera lenses
  for (p = [[9, 49], [21, 49], [15, 38]]) {
    translate([p[0], 8.5, p[1]])
      rotate([90, 0, 0])
        cylinder(h=3, r=4.2, center=true);
  }
}
