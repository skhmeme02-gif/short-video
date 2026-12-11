// OpenSCAD Parametric CSG: Ceramic Trattoria Pasta Bowl + Twirled Spaghetti Mound
// Units: mm (+Z up, -Y front). Origin at bowl base center (z=0).
$fn = 20;

union() {
  // Wide flared ceramic trattoria bowl
  rotate_extrude()
    polygon([
      [0, 0], [58, 0], [72, 16], [98, 44], [116, 54], [118, 60],
      [104, 60], [84, 46], [56, 12], [0, 10]
    ]);

  // Sculpted dome of twirled spaghetti coils nestled inside bowl
  translate([0, 0, 24])
    scale([1.0, 1.0, 0.52])
      sphere(r=72);
  for (a = [0 : 45 : 315]) {
    rotate([0, 0, a])
      translate([28, 0, 44])
        rotate([18, 12, 0])
          scale([1.3, 0.75, 0.65])
            sphere(r=22);
  }
}
