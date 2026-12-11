// OpenSCAD Parametric CSG: Iconic Retro Italian Vespa Scooter (for Sunny Roman Piazza Background)
// Units: mm (+Z up, -Y front). Origin at ground contact center (z=0), faces -Y.
$fn = 12;

module wheel(y) {
  translate([0, y, 220])
    rotate([0, 90, 0])
      cylinder(h=95, r=220, center=true);
}

union() {
  // Front & rear tires
  wheel(-540);
  wheel(520);

  // Iconic curved steel legshield + front mudguard
  hull() {
    translate([0, -490, 320]) scale([1.0, 0.45, 1.0]) sphere(r=210);
    translate([0, -410, 720]) scale([1.0, 0.35, 0.9]) sphere(r=200);
    translate([0, -340, 960]) scale([0.65, 0.40, 0.6]) sphere(r=150);
  }
  // Front rounded mudguard hood
  translate([0, -560, 340]) scale([0.65, 1.05, 0.72]) sphere(r=180);

  // Flat step-through floorboard
  translate([0, -60, 220]) cube([380, 620, 75], center=true);

  // Iconic plump rounded rear Vespa side cowls (wasp tail!)
  hull() {
    translate([0, 260, 480]) scale([1.15, 1.35, 0.88]) sphere(r=240);
    translate([0, 680, 440]) scale([0.85, 0.95, 0.75]) sphere(r=185);
  }

  // Contoured leather tandem saddle
  hull() {
    translate([0, 140, 760]) scale([0.82, 0.95, 0.42]) sphere(r=165);
    translate([0, 540, 775]) scale([0.85, 0.95, 0.42]) sphere(r=170);
  }

  // Classic Vespa handlebar cowl + round chrome headlamp + twin grips
  translate([0, -355, 1020]) scale([1.35, 0.65, 0.55]) sphere(r=115);
  translate([0, -455, 1025]) rotate([90, 0, 0]) cylinder(h=60, r=78, center=true);
  translate([0, -355, 1025]) rotate([0, 90, 0]) cylinder(h=620, r=24, center=true);
}
