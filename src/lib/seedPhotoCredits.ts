/**
 * Kurasi foto produk seed (Model B, Fase 1B): subset item hero yang fotonya
 * diunduh seed dari sumber berlisensi bebas lalu diunggah ke bucket
 * `item-photos`, dan ditampilkan atribusi lisensinya di halaman Bantuan.
 * Sumber yang dilarang: foto pabrikan dan foto seller marketplace.
 * Foto ini ilustrasi generik — teks otoritatif tetap kode/spesifikasi.
 */
export interface SeedPhotoCredit {
  /** Nama item seed yang dipasangkan (`seedItems[].nama`). */
  itemNama: string;
  title: string;
  creator: string;
  creatorUrl: string | null;
  licenseLabel: string;
  licenseUrl: string;
  sourceUrl: string;
  imageUrl: string;
}

export const SEED_PHOTO_CREDITS: SeedPhotoCredit[] = [
  {
    itemNama: "Ball Valve 1/2 inci",
    title: "Brass-Ball-Valve-With-Handle__103635",
    creator: "Public Domain Photos",
    creatorUrl: "https://www.flickr.com/photos/28958738@N06",
    licenseLabel: "CC BY 2.0",
    licenseUrl: "https://creativecommons.org/licenses/by/2.0/",
    sourceUrl: "https://www.flickr.com/photos/28958738@N06/6837287018",
    imageUrl:
      "https://live.staticflickr.com/7190/6837287018_6e71061bf3_b.jpg",
  },
  {
    itemNama: "Ball Valve 3/4 inci",
    title: "Duplex-ball-valves-The-Alloy-Valve-Stockist-side",
    creator: "Heather Smith",
    creatorUrl: null,
    licenseLabel: "CC BY 3.0",
    licenseUrl: "https://creativecommons.org/licenses/by/3.0/",
    sourceUrl: "https://commons.wikimedia.org/w/index.php?curid=9516319",
    imageUrl:
      "https://upload.wikimedia.org/wikipedia/commons/d/dc/Duplex-ball-valves-The-Alloy-Valve-Stockist-side.JPG",
  },
  {
    itemNama: "Pressure Gauge 0-10 bar",
    title: "Pressure Gauge",
    creator: "Tim Sullivan",
    creatorUrl: "https://www.secretagencygroup.com",
    licenseLabel: "CC0 1.0",
    licenseUrl: "https://creativecommons.org/publicdomain/zero/1.0/",
    sourceUrl: "https://stocksnap.io/photo/pressure-gauge-QEODLEPYUO",
    imageUrl: "https://cdn.stocksnap.io/img-thumbs/960w/QEODLEPYUO.jpg",
  },
  {
    itemNama: "Helm Keselamatan",
    title: "Construction Safety Hard Hat Helmet Edited 2020",
    creator: "chimpwithcan",
    creatorUrl: "https://www.flickr.com/photos/188454520@N02",
    licenseLabel: "CC BY 2.0",
    licenseUrl: "https://creativecommons.org/licenses/by/2.0/",
    sourceUrl: "https://www.flickr.com/photos/188454520@N02/49921064556",
    imageUrl:
      "https://live.staticflickr.com/65535/49921064556_fabbcc5d63_b.jpg",
  },
  {
    itemNama: "Wire Rope 10 mm",
    title:
      "Hardware shop packed with steel wire rope coils, chains and chain hoists in Talat Noi, Bangkok",
    creator: "Mussi Katz",
    creatorUrl: "https://www.flickr.com/photos/52775988@N00",
    licenseLabel: "CC0 1.0",
    licenseUrl: "https://creativecommons.org/publicdomain/zero/1.0/",
    sourceUrl: "https://www.flickr.com/photos/52775988@N00/55608017813",
    imageUrl:
      "https://live.staticflickr.com/65535/55608017813_1d26c7721b_b.jpg",
  },
];
