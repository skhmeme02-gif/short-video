// OpenSCAD Parametric CSG: Wood-Fired Neapolitan Pizza Slice with Puffy Cornicione Crust
// Units: mm (+Z up, -Y front). Origin at slice center bottom (z=0).
$fn = 16;

union() {
  // Crisp thin triangular pizza base
  linear_extrude(height=10)
    polygon([[0, -105], [-74, 82], [74, 82]]);

  // Puffy arched wood-fired crust rim (cornicione) along back edge (+Y)
  hull() {
    translate([-74, 82, 13]) sphere(r=14);
    translate([-36, 90, 15]) sphere(r=15);
    translate([  0, 93, 15]) sphere(r=15);
    translate([ 36, 90, 15]) sphere(r=15);
    translate([ 74, 82, 13]) sphere(r=14);
  }

  // Melted mozzarella medallions across slice
  for (p = [[-22, 42], [24, 38], [0, 2], [-18, -32], [16, -26], [0, -64]]) {
    translate([p[0], p[1], 11])
      scale([1.15, 0.95, 0.30])
        sphere(r=16);
  }
}
