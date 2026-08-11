// ruralClap — Nashik seed data. Idempotent upserts; safe to run on every boot.
import { query } from "./db.mjs";
import { hashPassword } from "./auth.mjs";
import { coverageContainsPoint, ringAround } from "./lib/geo.mjs";

const CATEGORY_KEYWORDS = {
  salon: "salon haircut barber beauty parlor cutting grooming",
  cleaning: "cleaning safai deep clean housekeeping maid",
  plumbing: "plumber plumbing nali tap pipe leakage fitting",
  electrician: "electrician electric wiring bijli fan light switch board",
  "ac-repair": "ac air conditioner cooling gas refill technician split window",
  "appliance-repair": "appliance repair fridge washing machine microwave ro purifier",
  "pest-control": "pest cockroach ant termite insect treatment spray",
  painting: "painter paint painting waterproofing wall color interior",
  carpentry: "carpenter carpentry furniture wood door cabinet assembly",
  beauty: "beauty mehndi makeup bridal waxing threading spa salon",
};

const CATEGORIES = [
  { slug: "salon", name: "Salon at Home", marathi: "सलून अँड ग्रूमिंग", tagline: "Haircut, beard & facial at your doorstep", icon: "scissors", color: "#2c714b", sort: 1 },
  { slug: "cleaning", name: "Home Cleaning", marathi: "घर स्वच्छता", tagline: "Deep cleaning, sofa shampoo & more", icon: "sparkles", color: "#0e7490", sort: 2 },
  { slug: "plumbing", name: "Plumbing", marathi: "प्लंबिंग", tagline: "Taps, pipes & bathroom fittings", icon: "wrench", color: "#0369a1", sort: 3 },
  { slug: "electrician", name: "Electricians", marathi: "इलेक्ट्रिशियन", tagline: "Wiring, fans, lights & geysers", icon: "zap", color: "#b45309", sort: 4 },
  { slug: "ac-repair", name: "AC Repair & Service", marathi: "एसी रिपेअर अँड सर्व्हिस", tagline: "Service, repair & gas refill", icon: "snowflake", color: "#1d4ed8", sort: 5 },
  { slug: "appliance-repair", name: "Appliance Repair", marathi: "उपकरण रिपेअर", tagline: "Fridge, washing machine & microwave", icon: "refrigerator", color: "#7c3aed", sort: 6 },
  { slug: "pest-control", name: "Pest Control", marathi: "कीटक नियंत्रण", tagline: "Cockroach, ant & termite control", icon: "bug", color: "#15803d", sort: 7 },
  { slug: "painting", name: "Painting & Waterproofing", marathi: "पेंटिंग", tagline: "Interior, exterior & waterproofing", icon: "paintbrush", color: "#be185d", sort: 8 },
  { slug: "carpentry", name: "Carpentry", marathi: "सुतारकाम", tagline: "Doors, furniture & cabinets", icon: "hammer", color: "#92400e", sort: 9 },
  { slug: "beauty", name: "Beauty & Mehndi", marathi: "ब्युटी व मेहंदी", tagline: "Bridal makeup, mehndi & spa", icon: "flower", color: "#be123c", sort: 10 },
];

// Service areas the platform covers, with Nashik pincodes. The seed upsert
// refreshes pincode/sort on every boot but never touches `active`, so admin
// deactivations survive restarts (same convention as categories).
// Approximate centre points (lat/lng) let the server resolve a booking's
// locality to a map point for coverage enforcement.
const LOCALITIES = [
  { name: "Ambad", pincode: "422010", sort: 1, lat: 20.0035, lng: 73.816 },
  { name: "Satpur MIDC", pincode: "422007", sort: 2, lat: 19.98, lng: 73.775 },
  { name: "Cidco", pincode: "422008", sort: 3, lat: 19.962, lng: 73.8 },
  { name: "Indira Nagar", pincode: "422009", sort: 4, lat: 20.015, lng: 73.8 },
  { name: "Pathardi Phata", pincode: "422010", sort: 5, lat: 19.97, lng: 73.765 },
  { name: "College Road", pincode: "422005", sort: 6, lat: 19.994, lng: 73.768 },
  { name: "Gangapur Road", pincode: "422013", sort: 7, lat: 19.998, lng: 73.758 },
  { name: "Mahatma Nagar", pincode: "422011", sort: 8, lat: 20.005, lng: 73.79 },
  { name: "Canada Corner", pincode: "422005", sort: 9, lat: 20.008, lng: 73.776 },
  { name: "Bytco Point", pincode: "422004", sort: 10, lat: 19.992, lng: 73.772 },
  { name: "Govind Nagar", pincode: "422009", sort: 11, lat: 19.99, lng: 73.79 },
  { name: "Panchavati", pincode: "422001", sort: 12, lat: 20.032, lng: 73.786 },
  { name: "Nashik Road", pincode: "422101", sort: 13, lat: 19.957, lng: 73.826 },
  { name: "Sharanpur Road", pincode: "422002", sort: 14, lat: 20.02, lng: 73.794 },
  { name: "Mhasrul", pincode: "422004", sort: 15, lat: 20.025, lng: 73.772 },
  { name: "Wadala Naka", pincode: "422001", sort: 16, lat: 19.983, lng: 73.806 },
  { name: "Adgaon", pincode: "422003", sort: 17, lat: 20.012, lng: 73.762 },
  { name: "Pimpalgaon", pincode: "422209", sort: 18, lat: 20.01, lng: 73.88 },
  { name: "Dindori Road", pincode: "422004", sort: 19, lat: 20.008, lng: 73.752 },
  { name: "Trimbak Road", pincode: "422212", sort: 20, lat: 20.04, lng: 73.76 },
  { name: "Upnagar", pincode: "422008", sort: 21, lat: 19.975, lng: 73.79 },
  { name: "CBS / Old Nashik", pincode: "422001", sort: 22, lat: 19.996, lng: 73.782 },
];

// Demo coverage: each pro draws a box around their home base. Rahul (the demo
// pro) gets a wider east-Nashik box so his seeded job queue stays plausible.
const COVERAGE_BOX = { lat: 20.0, lng: 73.8, d: 0.042 }; // Rahul Wagh
const DEFAULT_BOX_D = 0.02;

const SERVICES = [
  // Salon
  { cat: "salon", slug: "mens-haircut", name: "Men's Haircut at Home", marathi: "घरपर्यंत पुरुष कटिंग", price: 199, unit: "per visit", dur: 45, popular: true, desc: "Fresh haircut with beard trim by a trained stylist, using hygienic single-use tools. Includes shampoo and styling." },
  { cat: "salon", slug: "womens-haircut", name: "Women's Haircut & Styling", marathi: "महिला हेअरकट व स्टाइलिंग", price: 349, unit: "per visit", dur: 60, popular: false, desc: "Consultation-led haircut, layered styling and blow-dry finish, done comfortably at home." },
  { cat: "salon", slug: "full-salon-men", name: "Full Salon Package (Men)", marathi: "पूर्ण सलून पॅकेज", price: 699, unit: "per visit", dur: 90, popular: true, desc: "Haircut + beard + facial + head massage. The complete groom, delivered to your door." },
  { cat: "salon", slug: "facial-cleanup", name: "Facial & Cleanup", marathi: "फेशियल व क्लीनअप", price: 599, unit: "per visit", dur: 60, popular: false, desc: "Deep cleanse, exfoliation and brightening facial using dermat-approved products." },
  // Cleaning
  { cat: "cleaning", slug: "deep-cleaning", name: "Full Home Deep Cleaning", marathi: "संपूर्ण घर डीप क्लीनिंग", price: 1499, unit: "per visit (up to 2BHK)", dur: 180, popular: true, desc: "Every room vacuumed, dusted and mopped; kitchen chimneys, fans, switchboards and windows degreased." },
  { cat: "cleaning", slug: "bath-kitchen-clean", name: "Bathroom & Kitchen Deep Clean", marathi: "स्नानगृह व स्वयंपाकघर स्वच्छता", price: 999, unit: "per visit", dur: 120, popular: false, desc: "Tile scrubbing, tap polishing, chimney degreasing and stain removal for high-traffic zones." },
  { cat: "cleaning", slug: "sofa-shampooing", name: "Sofa Shampooing (2 Seater)", marathi: "सोफा शॅम्पू", price: 999, unit: "per 2-seater", dur: 90, popular: false, desc: "Foam-shampoo clean that lifts dust mites and stains from fabric sofas. Dries fast, smells fresh." },
  { cat: "cleaning", slug: "move-in-clean", name: "Move-in / Move-out Cleaning", marathi: "घर हलवणी स्वच्छता", price: 2499, unit: "per visit", dur: 240, popular: false, desc: "Complete pre/post-move cleaning — cupboards, walls, fittings and floors, ready for new owners." },
  // Plumbing
  { cat: "plumbing", slug: "tap-mixer-repair", name: "Tap & Mixer Repair", marathi: "नळ व मिक्सर दुरुस्ती", price: 249, unit: "per visit + parts", dur: 45, popular: false, desc: "Leaking taps, jammed mixers and wall-mounted taps fixed with branded spares billed transparently." },
  { cat: "plumbing", slug: "bathroom-fittings", name: "Bathroom Fitting & Installation", marathi: "स्नानगृह फिटिंग", price: 499, unit: "per visit + parts", dur: 90, popular: true, desc: "Install or replace showers, geyser connections, toilet seats and washbasin fittings." },
  { cat: "plumbing", slug: "leakage-repair", name: "Leakage & Pipeline Repair", marathi: "गळती दुरुस्ती", price: 399, unit: "per visit + parts", dur: 60, popular: false, desc: "Locate and fix pipe leaks, joint seepage and damp walls with pressure testing." },
  { cat: "plumbing", slug: "geyser-install", name: "Water Heater Installation", marathi: "वॉटर हीटर बसवणी", price: 599, unit: "per unit + parts", dur: 120, popular: false, desc: "Safe, ISI-compliant geyser installation with earth leakage protection and leak testing." },
  // Electrician
  { cat: "electrician", slug: "fan-light-install", name: "Fan & Light Installation", marathi: "पंखा व दिवे बसवणी", price: 249, unit: "per visit", dur: 60, popular: false, desc: "Ceiling fans, tube lights, LED panels and chandeliers installed and tested by licensed electricians." },
  { cat: "electrician", slug: "switchboard-wiring", name: "Switchboard & Wiring", marathi: "स्विचबोर्ड व वायरिंग", price: 499, unit: "per visit + material", dur: 90, popular: true, desc: "Complete switchboard repair, MCB replacement and point wiring with branded copper wires." },
  { cat: "electrician", slug: "geyser-install-e", name: "Geyser Installation", marathi: "गिझर बसवणी", price: 449, unit: "per unit + parts", dur: 90, popular: false, desc: "Electrical geyser mounting, wiring and safety check by a certified electrician." },
  { cat: "electrician", slug: "inverter-setup", name: "Inverter & Backup Setup", marathi: "इन्व्हर्टर सेटअप", price: 899, unit: "per setup", dur: 120, popular: false, desc: "Inverter, battery and changeover switch installation with load balancing for your home." },
  // AC
  { cat: "ac-repair", slug: "ac-service", name: "AC Service & Cleaning", marathi: "एसी सर्व्हिस व क्लीनिंग", price: 449, unit: "per AC", dur: 90, popular: true, desc: "Indoor coil cleaning, filter wash, condenser blow and coolant-level check. Includes 30-day service warranty." },
  { cat: "ac-repair", slug: "ac-gas-refill", name: "AC Gas Refilling", marathi: "एसी गॅस रिफिलिंग", price: 1499, unit: "per AC", dur: 120, popular: false, desc: "Leak check, pressure test and R32/R410A gas refill by trained technicians." },
  { cat: "ac-repair", slug: "ac-repair", name: "AC Repair (Any Issue)", marathi: "एसी रिपेअर", price: 549, unit: "per visit + parts", dur: 60, popular: true, desc: "Compressor, PCB, sensor or fan issues diagnosed and repaired with genuine spares." },
  { cat: "ac-repair", slug: "window-ac-install", name: "Window AC Installation", marathi: "विंडो एसी बसवणी", price: 899, unit: "per unit", dur: 120, popular: false, desc: "Mounting, sealing and electrical connection for window ACs up to 2 ton." },
  // Appliances
  { cat: "appliance-repair", slug: "washing-machine-service", name: "Washing Machine Service", marathi: "वॉशिंग मशीन सर्व्हिस", price: 449, unit: "per visit + parts", dur: 90, popular: true, desc: "Semi/full-auto machines serviced — drum cleaning, drain pump, belt and PCB checks with 30-day warranty." },
  { cat: "appliance-repair", slug: "fridge-service", name: "Refrigerator Service", marathi: "रेफ्रिजरेटर सर्व्हिस", price: 499, unit: "per visit + parts", dur: 90, popular: false, desc: "Cooling issues, gas leaks and thermostat faults fixed. 30-day warranty on repairs." },
  { cat: "appliance-repair", slug: "microwave-repair", name: "Microwave Repair", marathi: "मायक्रोवेव्ह रिपेअर", price: 399, unit: "per visit + parts", dur: 60, popular: false, desc: "Heating issues, turntable and magnetron checks by appliance specialists." },
  { cat: "appliance-repair", slug: "ro-service", name: "RO / Water Purifier Service", marathi: "आरओ सर्व्हिस", price: 499, unit: "per visit + parts", dur: 90, popular: false, desc: "Filter replacement, membrane check and TDS testing for all RO brands." },
  // Pest control
  { cat: "pest-control", slug: "general-pest", name: "General Pest Control (2BHK)", marathi: "सामान्य कीटक नियंत्रण", price: 999, unit: "per visit (up to 2BHK)", dur: 120, popular: true, desc: "Full-home spray treatment for cockroaches, ants and spiders with child-and-pet safe chemicals." },
  { cat: "pest-control", slug: "cockroach-ant", name: "Cockroach & Ant Treatment", marathi: "झुरळ व मुंगी उपचार", price: 749, unit: "per visit", dur: 90, popular: false, desc: "Targeted gel baiting and perimeter spray that keeps kitchens pest-free for months." },
  { cat: "pest-control", slug: "termite-treatment", name: "Termite Treatment", marathi: "वाळवी उपचार", price: 1999, unit: "per visit", dur: 180, popular: false, desc: "Anti-termite chemical treatment for wooden frames, skirting and soil with 6-month guarantee." },
  // Painting
  { cat: "painting", slug: "room-painting", name: "Single Room Painting", marathi: "एका खोलीची पेंटिंग", price: 3999, unit: "per room", dur: 480, popular: false, desc: "One room painted with premium interior emulsion — includes putty touch-ups and neat finish." },
  { cat: "painting", slug: "1bhk-painting", name: "1BHK Full Painting", marathi: "१BHK पूर्ण पेंटिंग", price: 5999, unit: "per home", dur: 960, popular: true, desc: "Complete 1BHK interior repaint with ceiling, walls and woodwork. 1-year warranty on workmanship." },
  { cat: "painting", slug: "waterproofing", name: "Waterproofing (Balcony/Terrace)", marathi: "वॉटरप्रूफिंग", price: 4999, unit: "per area", dur: 600, popular: false, desc: "Crack filling and elastomeric waterproof coating for balconies and terraces. 2-year guarantee." },
  // Carpentry
  { cat: "carpentry", slug: "door-lock-repair", name: "Door & Lock Repair", marathi: "दरवाजा व कुलूप दुरुस्ती", price: 299, unit: "per visit + parts", dur: 60, popular: false, desc: "Jam-free door alignment, hinge replacement and lock fixing by skilled carpenters." },
  { cat: "carpentry", slug: "furniture-assembly", name: "Furniture Assembly", marathi: "फर्निचर असेंब्ली", price: 499, unit: "per item", dur: 90, popular: true, desc: "Wardrobes, beds, study tables and TV units assembled neatly with tools and drills." },
  { cat: "carpentry", slug: "kitchen-cabinet", name: "Kitchen Cabinet Repair", marathi: "स्वयंपाकघर कॅबिनेट", price: 899, unit: "per visit + parts", dur: 120, popular: false, desc: "Damaged shutters, drawers and hinges restored with ply and laminate matching." },
  // Beauty
  { cat: "beauty", slug: "mehndi-bridal", name: "Bridal Mehndi Design", marathi: "ब्रायडल मेहंदी", price: 1499, unit: "per design", dur: 180, popular: false, desc: "Intricate bridal mehndi with premium henna cones by award-winning artists." },
  { cat: "beauty", slug: "bridal-makeup", name: "Bridal Makeup", marathi: "ब्रायडल मेकअप", price: 4999, unit: "per session", dur: 180, popular: true, desc: "HD bridal makeup with trial, touch-ups and product consultation at home." },
  { cat: "beauty", slug: "hair-spa", name: "Hair Spa & Smoothening", marathi: "हेअर स्पा", price: 899, unit: "per visit", dur: 90, popular: false, desc: "Therapeutic hair spa with keratin-rich masks and scalp massage for damage repair." },
  { cat: "beauty", slug: "waxing-threading", name: "Waxing & Threading", marathi: "वॅक्सिंग व थ्रेडिंग", price: 499, unit: "per visit", dur: 60, popular: false, desc: "Full or partial waxing and expert threading using hygienic, disposable products." },
];

const PROVIDERS = [
  { name: "Rahul Wagh", phone: "9876512340", email: "rahul.wagh@ruralclap.in", bio: "Licensed electrician from Ambad with 9+ years in residential and shop wiring. Known for neat, MCB-safe work.", exp: 9, rating: 4.9, reviews: 342, locality: "Ambad", jobs: 2140, services: ["switchboard-wiring", "fan-light-install", "inverter-setup"] },
  { name: "Suresh Patil", phone: "9876523451", email: "suresh.patil@ruralclap.in", bio: "Master plumber on College Road. Honest pricing, branded spares, leak-free guarantee on every fitting.", exp: 12, rating: 4.8, reviews: 521, locality: "College Road", jobs: 3400, services: ["tap-mixer-repair", "bathroom-fittings", "leakage-repair"] },
  { name: "Amit Deshmukh", phone: "9876534562", email: "amit.deshmukh@ruralclap.in", bio: "AC specialist with 10 summers of Nashik heat behind him. Certified for R32 gas handling and PCB repairs.", exp: 10, rating: 4.7, reviews: 618, locality: "Gangapur Road", jobs: 2810, services: ["ac-service", "ac-gas-refill", "ac-repair", "window-ac-install"] },
  { name: "Kiran Jadhav", phone: "9876545673", email: "kiran.jadhav@ruralclap.in", bio: "Carpenter from Indira Nagar. Custom furniture, wardrobe fitting and fine wood finishes.", exp: 9, rating: 4.6, reviews: 287, locality: "Indira Nagar", jobs: 1530, services: ["door-lock-repair", "furniture-assembly", "kitchen-cabinet"] },
  { name: "Priya Pawar", phone: "9876556784", email: "priya.pawar@ruralclap.in", bio: "Bridal makeup artist and beautician in Mahatma Nagar. HD makeup specialist with a portfolio of 300+ brides.", exp: 7, rating: 4.9, reviews: 452, locality: "Mahatma Nagar", jobs: 980, services: ["bridal-makeup", "mehndi-bridal", "hair-spa"] },
  { name: "Santosh Shinde", phone: "9876567895", email: "santosh.shinde@ruralclap.in", bio: "Painter with 15 years of interior/exterior experience on Nashik Road. Dust-free techniques, premium emulsions.", exp: 15, rating: 4.5, reviews: 193, locality: "Nashik Road", jobs: 760, services: ["room-painting", "1bhk-painting", "waterproofing"] },
  { name: "Mahesh Ahire", phone: "9876578906", email: "mahesh.ahire@ruralclap.in", bio: "Pest control specialist serving Cidco and Wadala. Eco-friendly, child-and-pet-safe treatments.", exp: 6, rating: 4.6, reviews: 224, locality: "Cidco", jobs: 1250, services: ["general-pest", "cockroach-ant", "termite-treatment"] },
  { name: "Nikita More", phone: "9876589017", email: "nikita.more@ruralclap.in", bio: "Salon stylist from Satpur. Expert in haircuts, hair spa and keratin for all hair types.", exp: 5, rating: 4.8, reviews: 308, locality: "Satpur", jobs: 940, services: ["womens-haircut", "hair-spa", "facial-cleanup", "mens-haircut"] },
  { name: "Deepak Kale", phone: "9876590128", email: "deepak.kale@ruralclap.in", bio: "Appliance repair engineer at Pathardi Phata. Fixes washing machines, fridges and microwaves with 30-day warranty.", exp: 11, rating: 4.7, reviews: 486, locality: "Pathardi Phata", jobs: 3100, services: ["washing-machine-service", "fridge-service", "microwave-repair", "ro-service"] },
  { name: "Ramesh Bankar", phone: "9876501239", email: "ramesh.bankar@ruralclap.in", bio: "Cleaning captain in Govind Nagar. Leads deep-cleaning crews with 5-star hotel hygiene standards.", exp: 8, rating: 4.7, reviews: 356, locality: "Govind Nagar", jobs: 1920, services: ["deep-cleaning", "bath-kitchen-clean", "sofa-shampooing", "move-in-clean"] },
  { name: "Vijay Gavit", phone: "9876512341", email: "vijay.gavit@ruralclap.in", bio: "AC + appliance technician covering Mhasrul. Fast diagnosis, genuine spares, tidy workmanship.", exp: 9, rating: 4.6, reviews: 264, locality: "Mhasrul", jobs: 1460, services: ["ac-service", "ac-repair", "fridge-service", "washing-machine-service"] },
  { name: "Sneha Chaudhari", phone: "9876523452", email: "sneha.chaudhari@ruralclap.in", bio: "Mehndi artist & beautician at Canada Corner. Bridal mehndi and makeup for Nashik's big weddings.", exp: 6, rating: 4.9, reviews: 515, locality: "Canada Corner", jobs: 1120, services: ["mehndi-bridal", "bridal-makeup", "waxing-threading"] },
  { name: "Dnyaneshwar Bhosale", phone: "9876534563", email: "dnyaneshwar.bhosale@ruralclap.in", bio: "Electrician serving Panchavati and Sharanpur. Quick response, tidy wiring, fair rates.", exp: 7, rating: 4.5, reviews: 152, locality: "Panchavati", jobs: 890, services: ["fan-light-install", "switchboard-wiring"] },
  { name: "Amol Nikam", phone: "9876545674", email: "amol.nikam@ruralclap.in", bio: "Plumber at Wadala Naka. Expert in fittings, geysers and bathroom renovations.", exp: 10, rating: 4.8, reviews: 393, locality: "Wadala Naka", jobs: 2700, services: ["tap-mixer-repair", "geyser-install", "bathroom-fittings"] },
];

const REVIEWS = [
  { provider: "Amit Deshmukh", rating: 5, comment: "Booked AC service at 10 am, done by 11:30. Coil cleaned, gas checked. Very professional!" },
  { provider: "Sneha Chaudhari", rating: 5, comment: "Best bridal mehndi in Nashik, hands down. Stayed for 3 hours, didn't rush once." },
  { provider: "Rahul Wagh", rating: 5, comment: "Fixed all our switchboard issues in one visit. Left the place cleaner than he found it." },
  { provider: "Deepak Kale", rating: 4, comment: "Washing machine was making noise, sorted in 45 mins. Reasonable spare pricing." },
  { provider: "Suresh Patil", rating: 5, comment: "Very honest plumber. Explained everything before charging. Would recommend." },
  { provider: "Priya Pawar", rating: 5, comment: "My bridal makeup was flawless and lasted the whole day. Thank you Priya!" },
];

function futureDate(days) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

async function getIds(slugs, table) {
  const res = await query(`SELECT id, slug FROM ${table} WHERE slug = ANY($1::text[])`, [slugs]);
  const map = {};
  for (const r of res.rows) map[r.slug] = r.id;
  return map;
}

export async function seed() {
  const counts = { categories: 0, services: 0, localities: 0, providers: 0, users: 0, bookings: 0, reviews: 0 };

  // Categories
  for (const c of CATEGORIES) {
    const keywords = CATEGORY_KEYWORDS[c.slug] || c.name.toLowerCase();
    await query(
      `INSERT INTO categories (slug, name, name_marathi, tagline, icon, color, keywords, sort_order)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
       ON CONFLICT (slug) DO UPDATE SET name=EXCLUDED.name, name_marathi=EXCLUDED.name_marathi,
         tagline=EXCLUDED.tagline, icon=EXCLUDED.icon, color=EXCLUDED.color,
         keywords=EXCLUDED.keywords, sort_order=EXCLUDED.sort_order`,
      [c.slug, c.name, c.marathi, c.tagline, c.icon, c.color, keywords, c.sort]
    );
    counts.categories++;
  }

  // Service areas (localities)
  for (const l of LOCALITIES) {
    await query(
      `INSERT INTO localities (name, pincode, sort_order, lat, lng) VALUES ($1,$2,$3,$4,$5)
       ON CONFLICT (name) DO UPDATE SET pincode=EXCLUDED.pincode, sort_order=EXCLUDED.sort_order,
         lat=EXCLUDED.lat, lng=EXCLUDED.lng`,
      [l.name, l.pincode, l.sort, l.lat ?? null, l.lng ?? null]
    );
    counts.localities++;
  }

  const catIds = await getIds(CATEGORIES.map((c) => c.slug), "categories");

  // Services
  for (const s of SERVICES) {
    const keywords = `${s.name} ${s.marathi || ""} ${CATEGORY_KEYWORDS[s.cat] || ""}`.toLowerCase();
    await query(
      `INSERT INTO services (category_id, slug, name, name_marathi, description, price, unit, duration_minutes, popular, keywords, sort_order)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
       ON CONFLICT (slug) DO UPDATE SET category_id=EXCLUDED.category_id, name=EXCLUDED.name,
         name_marathi=EXCLUDED.name_marathi, description=EXCLUDED.description, price=EXCLUDED.price,
         unit=EXCLUDED.unit, duration_minutes=EXCLUDED.duration_minutes, popular=EXCLUDED.popular,
         keywords=EXCLUDED.keywords`,
      [catIds[s.cat], s.slug, s.name, s.marathi, s.desc, s.price, s.unit, s.dur, s.popular, keywords, 0]
    );
    counts.services++;
  }

  const svcIds = await getIds(SERVICES.map((s) => s.slug), "services");

  // Providers (upsert on phone so re-seeding is idempotent). Each pro gets a
  // demo coverage polygon around their home base + the derived service areas.
  const locBy = new Map(
    LOCALITIES.filter((l) => l.lat !== undefined && l.lng !== undefined).map((l) => [
      l.name.toLowerCase(),
      { lat: l.lat, lng: l.lng },
    ])
  );
  const coverageFor = (pro) => {
    const home = locBy.get(String(pro.locality || "").toLowerCase());
    if (!home) return [];
    const box =
      pro.name === "Rahul Wagh"
        ? COVERAGE_BOX
        : { lat: home.lat, lng: home.lng, d: DEFAULT_BOX_D };
    return [{ type: "Polygon", coordinates: [ringAround(box.lat, box.lng, box.d)] }];
  };
  const areasFor = (coverage) =>
    LOCALITIES.filter(
      (l) => l.lat !== undefined && l.lng !== undefined && coverageContainsPoint(coverage, l.lat, l.lng)
    ).map((l) => l.name.toLowerCase());

  for (const p of PROVIDERS) {
    const ids = p.services.map((s) => svcIds[s]).filter(Boolean);
    const coverage = coverageFor(p);
    const areas = areasFor(coverage);
    await query(
      `INSERT INTO providers (name, phone, email, bio, experience_years, rating, reviews_count, verified, locality, service_ids, jobs_done, coverage_geo, service_areas)
       VALUES ($1,$2,$3,$4,$5,$6,$7,true,$8,$9,$10,$11,$12)
       ON CONFLICT (phone) DO UPDATE SET name=EXCLUDED.name, email=EXCLUDED.email, bio=EXCLUDED.bio,
         experience_years=EXCLUDED.experience_years, rating=EXCLUDED.rating, reviews_count=EXCLUDED.reviews_count,
         verified=true, locality=EXCLUDED.locality, service_ids=EXCLUDED.service_ids, jobs_done=EXCLUDED.jobs_done,
         coverage_geo=EXCLUDED.coverage_geo, service_areas=EXCLUDED.service_areas`,
      [p.name, p.phone, p.email, p.bio, p.exp, p.rating, p.reviews, p.locality, ids, p.jobs, JSON.stringify(coverage), areas]
    );
    counts.providers++;
  }

  // Platform commission slabs per category (Urban Company style) + backfill the
  // frozen platform fee on existing bookings so admin earnings are complete.
  // Only fills services still at the default 15% so admin edits survive restarts.
  await query(`UPDATE services s SET commission_percent = v.comm
    FROM (VALUES ('salon',15),('beauty',12),('cleaning',10),('plumbing',18),('electrician',18),
                 ('ac-repair',15),('appliance-repair',15),('pest-control',10),('painting',12),('carpentry',15))
         AS v(slug, comm)
    WHERE s.category_id = (SELECT id FROM categories WHERE slug = v.slug)
      AND s.commission_percent = 15`);
  await query(`UPDATE bookings b SET platform_fee = round(b.total_price * COALESCE(s.commission_percent, 15) / 100)
    FROM services s WHERE s.id = b.service_id AND b.platform_fee IS NULL`);

  const total = await query(`SELECT (SELECT count(*) FROM categories) categories,
    (SELECT count(*) FROM services) services, (SELECT count(*) FROM providers) providers,
    (SELECT count(*) FROM users) users, (SELECT count(*) FROM bookings) bookings,
    (SELECT count(*) FROM reviews) reviews`);
  return { ...counts, ...total.rows[0] };
}

/* ---------- demo data (dev/staging only) ----------
 * Known-password demo accounts, sample bookings, payouts and reviews. ensureDb()
 * runs this only outside production (see SEED_DEMO) so demo credentials never
 * land in a real database.
 */
export async function seedDemo() {
  const counts = { users: 0, bookings: 0, reviews: 0 };

  // Demo users: customer, professional, admin
  const pwHash = hashPassword("password123");
  await query(
    `INSERT INTO users (name, email, phone, password_hash, role)
     VALUES ('Aarav Deshmukh', 'customer@ruralclap.in', '9876543210', $1, 'customer'),
            ('Rahul Wagh', 'pro@ruralclap.in', '9876512340', $1, 'professional'),
            ('Nashik Ops', 'admin@ruralclap.in', '9876500000', $1, 'admin')
     ON CONFLICT (email) DO NOTHING`,
    [pwHash]
  );
  counts.users += 3;

  // Services id map (the catalog is seeded by seed()) used by the demo bookings.
  const svcIds = await getIds(SERVICES.map((s) => s.slug), "services");

  const userRow = await query(`SELECT id FROM users WHERE email='customer@ruralclap.in'`);
  const customerId = userRow.rows[0].id;

  // Link the demo pro account (Rahul Wagh) to his provider profile so his dashboard works.
  const proUserRow = await query(`SELECT id FROM users WHERE email='pro@ruralclap.in'`);
  const rahulRow = await query(`SELECT id FROM providers WHERE phone='9876512340'`);
  if (proUserRow.rowCount > 0 && rahulRow.rowCount > 0) {
    await query(`UPDATE providers SET user_id = $1 WHERE id = $2`, [proUserRow.rows[0].id, rahulRow.rows[0].id]);
  }
  const rahulId = rahulRow.rows[0]?.id ?? null;

  // Sample bookings for the demo customer (slot dates refresh on every boot so the demo stays live)
  const amitRow = await query(`SELECT id FROM providers WHERE name='Amit Deshmukh'`);
  const amitId = amitRow.rows[0]?.id ?? null;

  const b1 = await query(
    `INSERT INTO bookings (booking_code, user_id, service_id, provider_id, slot_date, slot_time, locality, address, status, total_price)
     VALUES ($1,$2,$3,$4,$5,'10:00','College Road','Flat 302, Sai Residency, College Road','completed',$6)
     ON CONFLICT (booking_code) DO UPDATE SET slot_date=EXCLUDED.slot_date, provider_id=EXCLUDED.provider_id
     RETURNING id`,
    ["RC-DEMO-AC01", customerId, svcIds["ac-service"], amitId, futureDate(-2), 449]
  );

  const b2 = await query(
    `INSERT INTO bookings (booking_code, user_id, service_id, provider_id, slot_date, slot_time, locality, address, status, total_price)
     VALUES ($1,$2,$3,$4,$5,'15:00','Govind Nagar','B-12, Shree Apartments, Govind Nagar','confirmed',$6)
     ON CONFLICT (booking_code) DO UPDATE SET slot_date=EXCLUDED.slot_date
     RETURNING id`,
    ["RC-DEMO-DC02", customerId, svcIds["deep-cleaning"], null, futureDate(2), 1499]
  );

  const b3 = await query(
    `INSERT INTO bookings (booking_code, user_id, service_id, provider_id, slot_date, slot_time, locality, address, status, total_price)
     VALUES ($1,$2,$3,$4,$5,'18:30','Satpur','Plot 7, Shree Krupa CHS, Satpur','confirmed',$6)
     ON CONFLICT (booking_code) DO UPDATE SET slot_date=EXCLUDED.slot_date
     RETURNING id`,
    ["RC-DEMO-HC03", customerId, svcIds["mens-haircut"], null, futureDate(1), 199]
  );

  const b4 = await query(
    `INSERT INTO bookings (booking_code, user_id, service_id, provider_id, slot_date, slot_time, locality, address, status, total_price)
     VALUES ($1,$2,$3,$4,$5,'11:00','Indira Nagar','A-4, Om Heights, Indira Nagar','cancelled',$6)
     ON CONFLICT (booking_code) DO UPDATE SET slot_date=EXCLUDED.slot_date
     RETURNING id`,
    ["RC-DEMO-SS04", customerId, svcIds["sofa-shampooing"], null, futureDate(4), 999]
  );

  // Job queue for the demo professional (Rahul Wagh, electrician) so his dashboard has live jobs.
  const proJobs = [
    { code: "RC-DEMO-E01", svc: "switchboard-wiring", days: 1, time: "11:00", locality: "Ambad", address: "Flat 12, Vishwakarma Heights, Ambad", status: "confirmed", price: 499 },
    { code: "RC-DEMO-E02", svc: "fan-light-install", days: 2, time: "16:00", locality: "Cidco", address: "C-4, Ganesh Enclave, Cidco", status: "confirmed", price: 249 },
    { code: "RC-DEMO-E03", svc: "switchboard-wiring", days: 0, time: "14:00", locality: "Satpur MIDC", address: "Plot 22, Udyog Bhavan, Satpur MIDC", status: "in_progress", price: 499 },
  ];
  for (const job of proJobs) {
    await query(
      `INSERT INTO bookings (booking_code, user_id, service_id, provider_id, slot_date, slot_time, locality, address, status, total_price)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
       ON CONFLICT (booking_code) DO UPDATE
         SET slot_date=EXCLUDED.slot_date, provider_id=EXCLUDED.provider_id, status=EXCLUDED.status`,
      [job.code, customerId, svcIds[job.svc], rahulId, futureDate(job.days), job.time, job.locality, job.address, job.status, job.price]
    );
  }

  // Completed job history for the demo pro so his ledger is coherent with the
  // payout history below (earnings must cover withdrawals).
  if (rahulId) {
    const completedJobs = [
      { code: "RC-DEMO-H01", svc: "fan-light-install", daysAgo: 48, time: "10:00", price: 249 },
      { code: "RC-DEMO-H02", svc: "switchboard-wiring", daysAgo: 41, time: "12:00", price: 499 },
      { code: "RC-DEMO-H03", svc: "inverter-setup", daysAgo: 34, time: "16:00", price: 1099 },
      { code: "RC-DEMO-H04", svc: "switchboard-wiring", daysAgo: 27, time: "15:00", price: 499 },
      { code: "RC-DEMO-H05", svc: "fan-light-install", daysAgo: 21, time: "11:30", price: 249 },
      { code: "RC-DEMO-H06", svc: "inverter-setup", daysAgo: 18, time: "09:00", price: 1099 },
      { code: "RC-DEMO-H07", svc: "switchboard-wiring", daysAgo: 13, time: "14:00", price: 499 },
      { code: "RC-DEMO-H08", svc: "fan-light-install", daysAgo: 8, time: "10:30", price: 249 },
      { code: "RC-DEMO-H09", svc: "switchboard-wiring", daysAgo: 5, time: "16:30", price: 499 },
      { code: "RC-DEMO-H10", svc: "inverter-setup", daysAgo: 2, time: "12:30", price: 1099 },
      { code: "RC-DEMO-H11", svc: "inverter-setup", daysAgo: 70, time: "10:00", price: 1099 },
      { code: "RC-DEMO-H12", svc: "switchboard-wiring", daysAgo: 63, time: "11:00", price: 499 },
      { code: "RC-DEMO-H13", svc: "inverter-setup", daysAgo: 56, time: "15:00", price: 1099 },
      { code: "RC-DEMO-H14", svc: "switchboard-wiring", daysAgo: 31, time: "09:30", price: 499 },
    ];
    for (const j of completedJobs) {
      await query(
        `INSERT INTO bookings (booking_code, user_id, service_id, provider_id, slot_date, slot_time, locality, address, status, total_price, platform_fee, payment_status, payment_method, created_at)
         VALUES ($1,$2,$3,$4, (now() - ($5::text || ' days')::interval)::date, $6, 'Ambad', '12, Vishwakarma Heights, Ambad', $7, $8::int, round($8::int * 0.18), 'paid', 'cod', now() - ($5::text || ' days')::interval)
         ON CONFLICT (booking_code) DO NOTHING`,
        [j.code, customerId, svcIds[j.svc], rahulId, j.daysAgo, j.time, 'completed', j.price]
      );
    }
  }

  // One online-paid (card) booking so the admin refund flow has a demo row.
  // The gateway ids are fake — with Razorpay keys configured, the admin refund
  // endpoint will reject them at the gateway (expected for demo data).
  if (customerId && rahulId) {
    await query(
      `INSERT INTO bookings (booking_code, user_id, service_id, provider_id, slot_date, slot_time, locality, address, status, total_price, platform_fee, payment_status, payment_method, razorpay_order_id, razorpay_payment_id, created_at)
       VALUES ('RC-DEMO-PAY1', $1, $2, $3, (now() - interval '4 days')::date, '11:00', 'College Road', '304, Green Park, College Road', 'completed', 499, 90, 'paid', 'card', 'order_demo_rc1', 'pay_demo_rc1', now() - interval '4 days')
       ON CONFLICT (booking_code) DO NOTHING`,
      [customerId, svcIds["switchboard-wiring"], rahulId]
    );
  }

  // Payout history for the demo pro (Rahul Wagh) so his earnings tab is alive.
  if (rahulId) {
    const payoutCodes = [
      { amount: 2400, status: "paid", daysAgo: 21, note: "Weekly settlement — week 28" },
      { amount: 3100, status: "paid", daysAgo: 14, note: "Weekly settlement — week 29" },
      // Week-30 settlement sized so the demo ledger reconciles: 14 completed
      // jobs + the paid demo booking leave Rahul a positive available balance
      // (earnings must cover withdrawals — the invariant the file promises).
      { amount: 2300, status: "paid", daysAgo: 7, note: "Weekly settlement — week 30" },
      { amount: 1500, status: "requested", daysAgo: 2, note: null },
    ];
    for (const p of payoutCodes) {
      const exists = await query(
        `SELECT 1 FROM payouts WHERE provider_id = $1 AND amount = $2 AND status = $3 AND admin_note IS NOT DISTINCT FROM $4 LIMIT 1`,
        [rahulId, p.amount, p.status, p.note]
      );
      if (exists.rowCount > 0) continue;
      const created = new Date(Date.now() - p.daysAgo * 86400000);
      const processed =
        p.status === "paid" || p.status === "rejected"
          ? new Date(Date.now() - (p.daysAgo - 1) * 86400000)
          : null;
      await query(
        `INSERT INTO payouts (provider_id, amount, status, admin_note, created_at, processed_at)
         VALUES ($1,$2,$3,$4,$5,$6)`,
        [rahulId, p.amount, p.status, p.note, created, processed]
      );
    }
  }

  // Reviews (sample providers + completed booking)
  const provRes = await query(`SELECT id, name FROM providers WHERE name = ANY($1::text[])`, [PROVIDERS.map((p) => p.name)]);
  const provMap = {};
  for (const r of provRes.rows) provMap[r.name] = r.id;

  for (const rv of REVIEWS) {
    const pid = provMap[rv.provider];
    if (!pid) continue;
    const res = await query(
      `INSERT INTO reviews (booking_id, provider_id, user_id, rating, comment)
       SELECT NULL, $1, $2, $3, $4
       WHERE NOT EXISTS (SELECT 1 FROM reviews WHERE user_id = $2 AND provider_id = $1 AND comment = $4)`,
      [pid, customerId, rv.rating, rv.comment]
    );
    if (res.rowCount > 0) counts.reviews++;
  }
  // review for the completed demo booking
  if (b1.rowCount > 0 && provMap["Amit Deshmukh"]) {
    const res = await query(
      `INSERT INTO reviews (booking_id, provider_id, user_id, rating, comment)
       SELECT $1, $2, $3, 5, 'AC service was thorough and on time. Cooling is perfect now.'
       WHERE NOT EXISTS (SELECT 1 FROM reviews WHERE booking_id = $1)`,
      [b1.rows[0].id, provMap["Amit Deshmukh"], customerId]
    );
    if (res.rowCount > 0) counts.reviews++;
  }

  // Re-count after the demo inserts so ensureDb() logs accurate final totals.
  const total = await query(`SELECT (SELECT count(*) FROM users) users,
    (SELECT count(*) FROM bookings) bookings, (SELECT count(*) FROM reviews) reviews`);
  return { ...counts, ...total.rows[0] };
}
