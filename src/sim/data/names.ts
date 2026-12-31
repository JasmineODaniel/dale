export const FIRST_F = `Adra Alin Amara Anneth Bela Brisa Calla Carin Cessa Dalia Delphe Edda Elsin Emera Fara Fenna Gwyra Halla Hesta Ilka Imara Isolde Jessa Jorin Kaia Kerra Lenna Liri Lova Maren Mirelle Nadia Neva Nola Odile Oona Perla Petra Quilla Rhea Rosal Sabine Selka Senna Signe Tamsin Tavia Thessa Una Vella Vesna Willa Yara Ysel Zadie Zella Ondine Marisol Corra Ines`.split(' ');
export const FIRST_M = `Aldo Anton Arlen Bastian Benno Bram Caspian Cael Corin Dario Davin Desmond Edric Elio Emeric Fabian Finnic Garrin Gideon Halden Hugo Idris Ivo Jarek Jonas Kellan Kiran Lazar Leif Lorcan Marek Matteo Milo Nestor Niko Oren Oswin Otis Pascal Pavel Quentin Rafe Remy Roland Rune Soren Stellan Tarin Teo Tobin Ulric Vance Viktor Wendel Xander Yorick Zane Zeno Ansel Dov`.split(' ');
export const LAST = `Abelard Ashgrove Astor Barrow Belling Bravane Brisk Calloway Carrow Castell Corvane Dallimore Darrow Delacourt Dunmarsh Ellery Emberley Fairlock Farrant Fennimore Galbrand Garnet Grenlock Hallowell Harrick Hartwyn Holloway Ingram Jessamy Kestrel Kittering Lanyard Larkin Lorne Lovelace Maddern Marlowe Merriden Mossfield Nettleby Norwood Oakes Orrin Ostrander Palliser Penrose Pellam Quarrie Quill Ravenel Redfern Rosswald Sablon Selwyn Sorrel Stroud Tallis Tarrant Thornby Trevane Umberly Vantreese Varley Wakelin Westerby Wexcombe Winslade Wren Yarrow Zellner Achterberg Montrose Okoro Adeyra Sen Bassari Cordova Imani Tanaro Nakume Haldar Rezan`.split(' ');

export const PROPERTY_ROADS = `Alder Beacon Bellwether Candle Chapel Clover Cooper Coral Crescent Drover Ferry Finch Garland Glebe Granary Hazel Heron Ivy Juniper Kiln Lantern Larch Mallow Market Meridian Mill Nightingale Orchard Paper Pilgrim Quarry Rose Rowan Sailcloth Silver Station Tanner Thistle Weaver Willow`.split(' ');

export const FIRM_WORDS: Record<string, { front: string[]; back: string[] }> = {
  farming: { front: ['Greenacre', 'Longfield', 'Barley Hill', 'Sunrow', 'Old Furrow', 'Brookside'], back: ['Farms', 'Growers', 'Dairy', 'Orchards'] },
  food: { front: ['The Copper Pot', 'Marlow’s', 'Blue Plate', 'The Hungry Heron', 'Saffron House', 'Two Spoons', 'Noon & Night', 'The Tin Kettle', 'Ember', 'Little Bakehouse'], back: ['Kitchen', 'Café', 'Diner', 'Grill', 'Bakery'] },
  retail: { front: ['Cornerstone', 'Bright & Daily', 'Penny Lane', 'Harper’s', 'Threadneedle', 'Fairprice', 'Lark', 'Homeward'], back: ['Stores', 'Grocers', 'Outfitters', 'Market', 'Supplies'] },
  care: { front: ['Silver Comb', 'Halo', 'Fresh Start', 'Velvet', 'Still Water', 'The Mirror'], back: ['Salon', 'Barbers', 'Wellness', 'Laundry'] },
  repair: { front: ['Fixwell', 'Torque', 'Handy', 'Spanner & Son', 'Second Life', 'Brightspark'], back: ['Garage', 'Repairs', 'Electrical', 'Plumbing'] },
  construction: { front: ['Keystone', 'Ridgeline', 'Plumb & True', 'Highbeam', 'Solid Ground'], back: ['Builders', 'Construction', 'Contractors'] },
  manufacturing: { front: ['Ironvale', 'Tessel', 'Northgate', 'Halcyon', 'Anvil', 'Corda'], back: ['Works', 'Textiles', 'Fabrication', 'Packaging'] },
  transport: { front: ['Swiftline', 'Milestone', 'Harbourway', 'Redwheel', 'Crossland'], back: ['Haulage', 'Couriers', 'Coaches', 'Logistics'] },
  technology: { front: ['Lumenary', 'Quietloop', 'Bitfield', 'Northstar', 'Papercrane', 'Kitewire'], back: ['Systems', 'Software', 'Labs', 'Digital'] },
  finance: { front: ['Meridian', 'Harbour', 'First Column', 'Tallis', 'Sterling Oak'], back: ['Capital', 'Assurance', 'Mutual', 'Accountants'] },
  media: { front: ['Daybreak', 'The Lantern', 'Longshot', 'Open Sky', 'Wavelength'], back: ['Press', 'Studios', 'Radio', 'Pictures'] },
  energy: { front: ['Corrie', 'Gridstone', 'Tidewater', 'Sunward'], back: ['Power', 'Energy', 'Utilities'] },
  clinics: { front: ['Evergreen', 'Willowbank', 'Clearview', 'St Alder'], back: ['Dental', 'Practice', 'Pharmacy', 'Physiotherapy'] },
  law: { front: ['Penrose & Quill', 'Darrow', 'Farrant Lorne', 'Castell'], back: ['Solicitors', 'Chambers', 'Associates'] },
};

export const CLIENTS = ['a hotel group', 'the city council', 'a chain of cafés', 'an export broker', 'a housing association', 'a festival organiser', 'a hospital trust', 'a national retailer', 'a film company', 'a rail operator'];

export const PARTIES: { party: string; stance: 'welfare' | 'market' | 'centre' }[] = [
  { party: 'Common Table', stance: 'welfare' },
  { party: 'Open Harbour', stance: 'market' },
  { party: 'Steady Union', stance: 'centre' },
];
