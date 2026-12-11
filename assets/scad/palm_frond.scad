// OpenSCAD Parametric CSG: Lean Arched Tropical Copacabana Palm Frond (optimized for WebGL instancing)
// Units: mm (+X outward along frond, +Z up). Length ~2650 mm.
$fn = 5;

function arch_z(u) = 320 * u - 680 * u * u;
function arch_x(u) = 2600 * u;

union() {
  for (i = [0 : 6]) {
    u0 = i / 7;
    u1 = (i + 1) / 7;
    hull() {
      translate([arch_x(u0), 0, arch_z(u0)]) sphere(r = 26 - 16 * u0);
      translate([arch_x(u1), 0, arch_z(u1)]) sphere(r = 26 - 16 * u1);
    }
  }
  for (i = [1 : 9]) {
    u = i / 10;
    px = arch_x(u);
    pz = arch_z(u);
    len_l = 480 * sin(u * 155 + 15) + 120;
    for (s = [-1, 1]) {
      translate([px, 0, pz])
        rotate([s * 24, 10 + 18 * u, s * (58 - 22 * u)])
          hull() {
            sphere(r = 16);
            translate([len_l * 0.48, 0, -25]) scale([1.0, 0.36, 0.14]) sphere(r = 52);
            translate([len_l, 0, -105]) scale([1.0, 0.25, 0.10]) sphere(r = 14);
          }
    }
  }
}
