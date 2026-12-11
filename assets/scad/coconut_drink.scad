// OpenSCAD Parametric CSG: Machete-Trimmed Fresh Copacabana Green Coconut
// Units: mm (+Z up). Combines rotate_extrude() organic husk + 6 shaved machete bevels + bored drinking hole!
$fn = 24;

difference() {
  // Organic fresh coconut husk via rotate_extrude()
  rotate_extrude() {
    polygon(points=[
      [0,   0], [56,   4], [84,  24], [102,  62],
      [106, 110], [98, 158], [76, 196], [48, 212], [0, 214]
    ]);
  }
  // 6 authentic machete-shaved angled bevel cuts around the top crown!
  for (a = [0 : 60 : 300]) {
    rotate([0, 0, a])
      translate([78, 0, 206])
        rotate([0, -34, 0])
          cube([70, 140, 80], center=true);
  }
  // Flat shaved crown top
  translate([0, 0, 232]) cube([220, 220, 50], center=true);
  // Hollow bored coconut water drinking hole
  translate([0, 0, 192]) cylinder(h=44, r=24, $fn=18);
}
