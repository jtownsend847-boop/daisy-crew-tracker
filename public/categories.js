// Shared category list for the tracker and the map.
// Totals from the GTABase GTA 6 interactive map (found-able categories), December 2026.
(() => {
  const GROUPS = [
    ["Personal", [["Garages",21],["Safehouses",5]]],
    ["Robberies", [["Banks",22],["Fences",14],["Illegal Operations",40],["Kitty Litter Labs",20],["Payday Loans",7],["Safes",309],["Smash 'n' Grabs",35],["Towable ATMs",127]]],
    ["Activities", [["Arcade Machines",31],["BASE Jumps",25],["Basketball",100],["Car Meet",3],["Drone Races",42],["Fishing Spots",36],["Gang Compound",2],["Golf",3],["Gym",9],["Hunting Spots",32],["Knife Flights",40],["Meditations",11],["Mini Golf",3],["Pool",17],["Race Challenges",13],["Races",41],["Random Events",564],["Shooting Range",15],["Stunt Jumps",130],["Under the Bridge",202]]],
    ["Collectibles", [["1010 Murals",5],["Ahol Street Art",113],["Book Swaps",7],["Cocaine Flamingos",114],["Comics",6],["Hidden Package",196],["Luxury Watches",37],["Magazines & Books",46],["Messages in a Bottle",6],["Meteorites",154],["SCOOP Containers",208],["Shipwrecks",8],["Style Magazines",45],["Treasures",53],["Underwater Discoveries",33],["Unique Playlists",7],["Waink: Curiosities",36],["Waink: Landmarks",31],["Waink: No Flusher Tags",17],["Waink: Peewees Billboards",4],["Waink: Sculptures",23],["Yellow Loot Boxes",723]]],
    ["Collectible Cards", [["America's Next Top Hooker",25],["Backyard Wrestling",13],["Delights Dancers",20],["Ed Comics Universe",36],["Jack of Hearts Dancers",36],["Liberty City Penetrators",24],["Liberty City Swingers",25],["Liberty City Wrath",25],["Los Santos Corkers",24],["Los Santos Panic",24],["Los Santos Pounders",24],["Nine1Nine Dancers",36],["Right Wing: America's Hero",36],["The Legends of Ratface",36],["Vice City Club De Fútbol",30],["Vice City Flamingos",25],["Vice City Manatees",24],["Vice City Narcos",25]]],
    ["Vehicles", [["Airports & Airfields",10],["Car Washes",6],["Ferry Terminals",2],["Helipads",53],["Marinas",18],["Mod Shops",14],["Parking Garages",29],["Pay 'n' Sprays",19],["Standout Vehicles",259],["Train & Metro Stations",31],["Vehicle Rentals",7],["Vehicle Requests",17],["Vehicle Spawns",268],["Wyman's Classic Cars",15]]],
    ["Weapons & Items", [["Ammu-Nations",24],["Parachute Pickups",24],["Unique Weapons",120],["Weapon Pickups",138]]],
    ["Animals", [["Hunting",61],["Fishing",35],["Mammals",18],["Cats & Dogs",34],["Reptiles & Amphibians",6],["Birds",60],["Aquatic",18],["Other Animals",23]]],
    ["Style", [["Casual & Streetwear",18],["Sportswear",11],["Formal Wear",10],["Souvenirs & Swimwear",24],["Thrift Stores",5],["Outfit Pickups",20],["Electronics",18],["Footwear",17],["Hair & Beauty",18],["Phone Store",1],["Tattoos",11]]],
    ["Food & Drink", [["Bars",141],["Cafes & Takeout",115],["Convenience Stores",73],["Fast Food",36],["Liquor Stores",14],["Nightclub",5],["Street Food",164]]],
    ["Local Places", [["Cities & Towns",15],["Easter Eggs",161],["Fire Stations",17],["Hospitals",8],["Landmarks",58],["Police Stations",20]]],
  ];
  const slug = s => s.toLowerCase().replace(/&/g, "and").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  const CATS = [];
  GROUPS.forEach(([g, items]) => items.forEach(([name, total]) => CATS.push({ id: slug(name), name, total, group: g })));
  window.CREW_CATEGORIES = { GROUPS, CATS, CAT: Object.fromEntries(CATS.map(c => [c.id, c])), slug };
})();
