// DEMO DATA. A one-off snapshot of the first page of Almosafer's hotel results for
// Jeddah, 20-21 Dec 2026, 2 adults, 1 room (ae.almosafer.com, AED per night incl.
// VAT), read from the public results page on 6 Dec 2026. It is not a live feed and
// trip27 does not sell these rooms: every card hands the customer to Almosafer to
// book. Replace this with a licensed source (an Almosafer partner/affiliate feed or
// a hotel supplier API) before using it beyond a demo.

export interface HotelSnapshot {
  id: string;
  name: string;
  type: "Hotel" | "Resort" | "Hotel Apartment" | "Serviced Apartment";
  area: string;
  address: string;
  score: number; // guest rating out of 10
  reviews: number;
  price: number; // AED per night incl. VAT
  was?: number; // struck-through price when Almosafer showed a price drop
  tags: string[]; // simple facets the assistant can filter on
}

export const SNAPSHOT = {
  source: "Almosafer.com",
  takenOn: "2026-12-06",
  city: "Jeddah",
  country: "Saudi Arabia",
  checkin: "2026-12-20",
  checkout: "2026-12-21",
  adults: 2,
  rooms: 1,
  currency: "AED",
  totalFound: 533,
  placeId: "ChIJWX4TsR_QwxUR2xixN5dXWeA",
};

const H = (
  id: string,
  name: string,
  type: HotelSnapshot["type"],
  area: string,
  address: string,
  score: number,
  reviews: number,
  price: number,
  tags: string[],
  was?: number
): HotelSnapshot => ({ id, name, type, area, address, score, reviews, price, tags, ...(was ? { was } : {}) });

export const HOTELS: HotelSnapshot[] = [
  H("clarion-airport", "Clarion Hotel Jeddah Airport", "Hotel", "Airport", "9195 Prince Majid Road", 9.2, 269, 364, ["airport", "midscale"]),
  H("comfort-king-road", "Comfort Hotel Jeddah King Road", "Hotel", "King Road", "9195 King Road", 8.9, 1444, 289, ["budget"]),
  H("hilton", "Jeddah Hilton", "Hotel", "North Corniche", "North Corniche Road", 8.3, 1617, 994, ["sea", "luxury", "family"]),
  H("four-points-corniche", "Four Points by Sheraton Jeddah Corniche", "Hotel", "Obhur", "Corniche Road, South Obhur", 8.3, 932, 585, ["sea", "upscale"]),
  H("voco-gate", "voco Jeddah Gate by IHG", "Hotel", "Al Fayha", "Plot 16, Al Fayha District", 9.0, 571, 402, ["upscale", "business"]),
  H("rixos-obhur", "Rixos Obhur Jeddah Resort & Villas", "Resort", "Obhur", "Abdullah Al Faisal Street, Obhur", 8.6, 524, 1687, ["sea", "resort", "luxury", "family", "pool", "all-inclusive"]),
  H("galleria-curio", "Galleria Jeddah Hotel, Curio Collection by Hilton", "Hotel", "Tahlia", "Prince Mohammed Bin Abdulaziz St", 8.4, 654, 542, ["upscale", "shopping"]),
  H("joudyan-red-sea-mall", "Joudyan Jeddah Red Sea Mall", "Hotel", "Al Shati", "Abdul Aziz Road, Red Sea Mall", 8.6, 21, 554, ["shopping", "upscale"]),
  H("intercontinental", "InterContinental Jeddah by IHG", "Hotel", "Al Hamra Corniche", "Al Hamrah Corniche", 8.0, 227, 457, ["sea", "upscale"]),
  H("ibis-city-center", "ibis Jeddah City Center", "Hotel", "City Centre", "Madinah Branch Road", 8.6, 314, 224, ["budget", "city"]),
  H("centro-shaheen", "Centro Shaheen Jeddah by Rotana", "Hotel", "Madinah Road", "Al Madinah Al Munawarah Road", 8.6, 520, 346, ["midscale", "business"]),
  H("centro-salama", "Centro Salama Jeddah by Rotana", "Hotel", "Al Salamah", "Al Madinah Al Munawarrah Street", 8.4, 379, 404, ["midscale"], 460),
  H("doubletree-andalus", "DoubleTree by Hilton Jeddah Al Andalus Mall", "Hotel", "Al Fayha", "Prince Majid Rd, Al Andalus Mall", 9.0, 44, 468, ["shopping", "upscale", "family"]),
  H("ritz-carlton", "The Ritz-Carlton, Jeddah", "Hotel", "Al Hamra Corniche", "Al Corniche Road, Al Hamra", 9.0, 470, 801, ["sea", "luxury", "pool"]),
  H("shirvan-autograph", "Shirvan Jeddah, Autograph Collection", "Hotel", "Al Rawdah", "8683 Abdul Maqsud Khojah", 9.1, 294, 761, ["luxury", "boutique"]),
  H("assila", "Assila, a Luxury Collection Hotel", "Hotel", "Tahlia", "Prince Mohammed Bin Abdulaziz Street", 9.2, 171, 797, ["luxury", "shopping"]),
  H("ibis-malik-road", "ibis Jeddah Malik Road", "Hotel", "Malik Road", "Malik Road", 8.4, 191, 288, ["budget"]),
  H("sunday-emerald", "Sunday Emerald Hotel", "Hotel", "Al Salamah", "Saeed Ibn Zaqr Street", 8.4, 22, 269, ["budget"], 289),
  H("sheraton", "Sheraton Jeddah Hotel", "Hotel", "North Corniche", "North Corniche", 7.8, 365, 691, ["sea", "upscale", "pool"]),
  H("radisson-corniche", "Radisson Blu Hotel, Jeddah Corniche", "Hotel", "Al Hamra Corniche", "Corniche Road", 8.8, 524, 650, ["sea", "upscale"]),
  H("novotel-tahlia", "Novotel Jeddah Tahlia", "Hotel", "Tahlia", "Prince Mohammed Bin Abdulaziz Street", 8.2, 253, 373, ["midscale", "shopping"]),
  H("venue-corniche", "The Venue Jeddah Corniche", "Hotel", "Al Hamra Corniche", "Corniche Street", 7.4, 39, 644, ["sea"]),
  H("narcissus-hamra", "Narcissus Al Hamra Hotel Jeddah", "Hotel", "Al Hamra Corniche", "Al Kurnaysh Branch Road, Al Hamra", 9.1, 231, 730, ["sea", "luxury"]),
  H("marriott-madinah", "Jeddah Marriott Hotel Madinah Road", "Hotel", "Madinah Road", "6939 Al Madinah Road", 9.4, 46, 531, ["upscale", "business"]),
  H("ertiqaa", "Al Ertiqaa Hotel", "Hotel", "Al Marwa", "Heraa Road, Al Marwa District", 9.1, 295, 280, ["budget"]),
  H("movenpick-tahlia", "Mövenpick Hotel Tahlia Jeddah", "Hotel", "Tahlia", "Hail Street", 9.2, 56, 567, ["upscale", "shopping"]),
  H("radisson-salam", "Radisson Blu Hotel, Jeddah Al Salam", "Hotel", "Al Salamah", "Quraysh Street", 8.8, 279, 552, ["upscale", "pool"]),
  H("joudyan-king-road", "Joudyan Jeddah King Road", "Hotel", "King Road", "King Abdul Aziz Road", 8.3, 141, 856, ["upscale"]),
  H("narcissus-obhur", "Narcissus Resort & Spa Obhur Jeddah", "Resort", "Obhur", "Prince Abdullah Al Faisal Street", 8.2, 200, 2008, ["sea", "resort", "luxury", "pool", "spa", "family"]),
  H("iridium-70", "Iridium 70 Hotel", "Hotel", "Al Rawdah", "2129 As Siyuti", 9.1, 285, 282, ["budget", "boutique"]),
  H("park-inn-madinah", "Park Inn by Radisson, Jeddah Madinah Road", "Hotel", "Madinah Road", "8654 Mohammed Al Hout Street", 8.8, 286, 404, ["midscale"]),
  H("swissotel-living", "Swissôtel Living Jeddah", "Hotel Apartment", "Al Shati", "Prince Saud Al Faisal Street", 9.6, 19, 552, ["apartment", "family", "upscale"]),
  H("shada-shatea", "Shada Hotel Shatea", "Hotel", "Al Shati", "Hira Street, Ash Shati", 8.8, 139, 424, ["midscale", "sea"], 498),
  H("holiday-inn-corniche", "Holiday Inn Jeddah Corniche by IHG", "Hotel", "Al Hamra Corniche", "2748 Al Jazirah", 8.9, 251, 463, ["sea", "midscale", "family"]),
  H("loren-corniche", "Loren Serviced Apartment – Corniche", "Serviced Apartment", "Al Hamra Corniche", "2516 Corniche Street", 8.0, 14, 246, ["apartment", "budget", "family"], 319),
  H("shangri-la", "Shangri-La Jeddah", "Hotel", "Al Hamra Corniche", "Burj Assila, Corniche Road", 8.7, 126, 1726, ["sea", "luxury", "pool", "spa"], 1890),
  H("charli", "Charli Hotel Jeddah", "Hotel", "Al Salamah", "Saqar Qurish Street", 8.7, 182, 341, ["midscale", "boutique"], 363),
  H("city-view", "City View Hotel", "Hotel", "Al Naseem", "Um Al Momeneen Street", 7.7, 230, 182, ["budget"], 270),
  H("boudl-tahlia", "Boudl Al Tahlia Serviced Apartments", "Serviced Apartment", "Tahlia", "Prince Mohammed Bin Abdulaziz Street", 8.4, 226, 388, ["apartment", "family"], 414),
  H("boudl-quraish", "Boudl Quraish Hotel Apartments", "Hotel Apartment", "Al Salamah", "Quraish Street", 8.8, 77, 398, ["apartment", "family"]),
];

const dmy = (ymd: string) => ymd.split("-").reverse().join("-");

/** Almosafer's own results page for the city, dates and guests, where the customer sees live prices and books. */
export function almosaferUrl(p: { checkin: string; checkout: string; adults: number }) {
  const q = new URLSearchParams({ placeId: SNAPSHOT.placeId, destinationSource: "places" });
  return `https://ae.almosafer.com/en/hotels/${SNAPSHOT.city}/${dmy(p.checkin)}/${dmy(p.checkout)}/${Math.max(1, p.adults)}_adult?${q}`;
}
