export const studios = [
  {
    key: "colombo",
    name: "Colombo Print Studio",
    description:
      "From small-batch packaging to full print runs, our team in Colombo handles design, proofs and finishing in one place.",
    address: "42 Lotus Lane, Colombo 05",
    hours: "Mon–Fri 8.30 am–6 pm · Sat 9 am–2 pm",
    color: "#5d44e8",
    plan: "professional",
    status: "active",
    owner: "Kasun Perera",
    designers: ["Nethmi Silva", "Amila Jayawardena", "Sasha De Mel"],
    production: "Dilan Fernando",
    jobs: 90,
  },
  {
    key: "malabe",
    name: "Malabe Digital Press",
    description:
      "Digital printing and same-week finishing for local cafés, student groups and growing businesses.",
    address: "19 Campus Grove, Malabe",
    hours: "Mon–Sat 8 am–7 pm",
    color: "#ea5822",
    plan: "business",
    status: "active",
    owner: "Tharushi Bandara",
    designers: ["Ravindu Dias", "Hiruni Rajapaksa"],
    production: "Arun Suresh",
    jobs: 33,
  },
  {
    key: "ceylon",
    name: "Ceylon Creative Prints",
    description:
      "A boutique print house in Galle. We specialise in tactile stationery, bespoke invitations and retail labels.",
    address: "8 Cinnamon Walk, Galle",
    hours: "Tue–Sun 9 am–5 pm",
    color: "#00584b",
    plan: "professional",
    status: "trial",
    owner: "Anika Gunasekara",
    designers: ["Naveen Fernando"],
    production: "Fathima Ali",
    jobs: 15,
  },
] as const;

export type Studio = (typeof studios)[number];

export interface Project {
  art: string;
  name: string;
  company: string;
  title: string;
  category: string;
  brief: string;
  material: string;
  dimensions: [number, number];
  quantity: number;
  unitPrice: number;
  feedback: string;
  response: string;
}

export const projects: Project[] = [
  {
    art: "tide",
    name: "Maya Senanayake",
    company: "Morning Tide Coffee",
    title: "Morning Tide coffee labels",
    category: "Labels",
    brief:
      "Design a front label for our new 250 g coffee bags. A sailboat on the south coast and a sunrise would work well. Keep the roast easy to read on a crowded shelf.",
    material: "Matte adhesive paper",
    dimensions: [80, 100],
    quantity: 750,
    unitPrice: 24,
    feedback:
      "Love the boat! This batch is a medium roast. Could we also use a brighter blue for the waves?",
    response:
      "Changed the roast to medium and brightened the sea. Please check the updated line below TIDE.",
  },
  {
    art: "swim",
    name: "Ravi Wickramasinghe",
    company: "The Colombo Sessions",
    title: "Night Swim jazz posters",
    category: "Posters",
    brief:
      "An evening of live jazz on the Lighthouse Terrace. Lead with the event name. The two acts get equal billing. Make sure the date reads from across the street.",
    material: "170 gsm satin",
    dimensions: [400, 500],
    quantity: 150,
    unitPrice: 160,
    feedback:
      "The show moved to 7 June, same time. Can we try lime against electric blue for this edition?",
    response:
      "The date now reads 07 JUN. I used lime for the sound waves, badge and ticket details.",
  },
  {
    art: "kandy",
    name: "Priya Nadarajah",
    company: "Kandy Estate",
    title: "Kandy Estate tea boxes",
    category: "Packaging",
    brief:
      "Create a front panel for the estate’s 100 g loose-leaf range. Show the tea terraces and the founding year. Leave room for the seam at the back.",
    material: "350 gsm ivory board",
    dimensions: [100, 125],
    quantity: 500,
    unitPrice: 78,
    feedback:
      "Please use the green and gold palette for the black tea range. Update the product name too.",
    response:
      "Switched the base to deep green and updated the label to Ceylon Black Tea.",
  },
  {
    art: "palm",
    name: "Amali Weerasinghe",
    company: "",
    title: "Amali & Ruwan invitations",
    category: "Invitations",
    brief:
      "A small wedding at the Palm House. Botanical corners and a classic typeface, with our names taking centre stage. We will supply the envelopes.",
    material: "300 gsm cotton",
    dimensions: [144, 180],
    quantity: 120,
    unitPrice: 155,
    feedback:
      "Please add Galle to the venue line and use green fronds against ivory.",
    response: "Venue updated and the palm motif now uses two shades of green.",
  },
  {
    art: "mira",
    name: "Savini de Silva",
    company: "Mira Studio",
    title: "Mira Studio business cards",
    category: "Business cards",
    brief:
      "Single-sided card for the studio founder. We need a simple monogram, specialty, name and a contact email. Square corners please.",
    material: "400 gsm uncoated",
    dimensions: [90, 50],
    quantity: 250,
    unitPrice: 38,
    feedback:
      "Use Interior Architecture as the specialty. Can we see a pink and oxblood version?",
    response: "New title and pink colourway ready for review.",
  },
  {
    art: "koko",
    name: "Ashan Peris",
    company: "Koko Organics",
    title: "Koko can wrap",
    category: "Packaging",
    brief:
      "Build the hero panel for a 400 ml coconut product. A pair of split coconuts should help shoppers identify the product quickly.",
    material: "Water-resistant vinyl",
    dimensions: [88, 110],
    quantity: 1000,
    unitPrice: 22,
    feedback:
      "This order is for milk, not cream. Use the yellow background from the milk range.",
    response:
      "Updated product name and background to match the coconut milk range.",
  },
  {
    art: "harvest",
    name: "Shanika Peiris",
    company: "Harvest Café",
    title: "Harvest breakfast menus",
    category: "Menus",
    brief:
      "One-page all-day breakfast list with prices in LKR. Leave enough space between dishes and show our kitchen hours at the top.",
    material: "300 gsm waterproof synthetic stock",
    dimensions: [200, 250],
    quantity: 60,
    unitPrice: 195,
    feedback:
      "Curd and honey should be 950. Can we bring back our orange café colours?",
    response: "Repriced the first dish and applied the orange palette.",
  },
  {
    art: "nova",
    name: "Isuru Lakmal",
    company: "Nova Energy",
    title: "Nova annual report cover",
    category: "Booklets",
    brief:
      "A bold financial year cover for our investor report. Use a radial motif to suggest energy. We only need covers for this order.",
    material: "300 gsm matte laminate board",
    dimensions: [208, 260],
    quantity: 300,
    unitPrice: 74,
    feedback:
      "Change the subtitle to Investing in clean energy and use our green palette.",
    response: "Changed the investor subtitle and the graphic to green.",
  },
  {
    art: "naru",
    name: "Sanjay Raman",
    company: "Naru Press",
    title: "Studio Notes launch cards",
    category: "Invitations",
    brief:
      "A landscape insert to launch our first print issue at the independent publishing fair. Include the cover price and editorial themes.",
    material: "250 gsm silk",
    dimensions: [180, 111],
    quantity: 350,
    unitPrice: 46,
    feedback: "Change Art to Type and replace the lilac flower with orange.",
    response: "Updated the three themes and used a tangerine accent.",
  },
  {
    art: "salt",
    name: "Yasmin Faiz",
    company: "Salt Club",
    title: "Salt Club surf stickers",
    category: "Stickers",
    brief:
      "Square souvenir stickers for our surf school. Use a sun, two waves and the beach location. Needs to stand up to salt water.",
    material: "Outdoor vinyl with UV laminate",
    dimensions: [70, 70],
    quantity: 450,
    unitPrice: 35,
    feedback:
      "This batch will go to our Ahangama school. Give it a stronger orange.",
    response: "New beach name and a brighter orange border applied.",
  },
  {
    art: "luna",
    name: "Chathuri Ranasinghe",
    company: "Luna Botanicals",
    title: "Luna facial oil labels",
    category: "Labels",
    brief:
      "Design a minimal carton label for our sandalwood oil. Show the volume and the formula number and keep the flower mark in the centre.",
    material: "Textured self-adhesive stock",
    dimensions: [44, 55],
    quantity: 1200,
    unitPrice: 18,
    feedback:
      "We are releasing formula 02 this month. Please switch to earthy terracotta.",
    response: "Formula 02 and the terracotta colourway are in this proof.",
  },
  {
    art: "bala",
    name: "Kavindi Abeysekara",
    company: "Bala Open Studio",
    title: "Spring Market flyers",
    category: "Flyers",
    brief:
      "Bright handouts for our open studio. Emphasise free admission, opening hours and the date of the market.",
    material: "130 gsm satin",
    dimensions: [120, 150],
    quantity: 800,
    unitPrice: 14,
    feedback:
      "We have moved to Sunday the 7th. Try a yellow background and red flowers.",
    response: "Moved the date to Sunday and matched the requested colours.",
  },
];
