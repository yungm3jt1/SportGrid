/**
 * [v0.5] Jednorazowy konwerter: wyniki researchu (candidates.json + photos.json z Overpass/Commons)
 * → prisma/data/lublin-real-facilities.json (commitowany, deterministyczny).
 *
 *   npx tsx scripts/build-real-fixture.ts <candidates.json> <photos.json> <out.json>
 *
 * Deterministyczny: sortowanie po osmRef, stała kolejność kluczy, brak znaczników czasu zegara, końce linii \n.
 * Decyzje kuracji (PLAN.md §A2) są zapisane jawnie w tabeli CURATION poniżej — nie zgadujemy z nazw OSM.
 * Bez sieci: żadnych zapytań do Nominatim/Commons — tylko pliki wejściowe.
 */
import { readFileSync, writeFileSync } from "node:fs";

type Kind = "POOL" | "PITCH" | "HALL";
type Template = "POOL" | "ORLIK" | "PITCH" | "PITCH_TARTAN" | "HALL";

interface Candidate {
  osm: { type: string; id: number; url: string };
  name: string;
  kind: Kind;
  lat: number;
  lng: number;
  address: { street: string; postcode: string | null; city: string; needs_verification: boolean };
  school: { name: string; osm: string; inside_school_area: boolean; distance_m: number };
  tags: Record<string, string>;
}

interface CommonsFile {
  file: string;
  pageid: number;
  thumb: string;
  width: number;
  height: number;
  descriptionurl: string;
  author: string;
  license: string;
  licenseUrl: string;
  relevance: string;
}

interface PhotoEntry {
  osm: { type: string; id: number };
  status: string;
  files: CommonsFile[];
  recommended: string[];
}

/** Szkoła: skrót do nazw krótkich + forma „przy …” do pełnej nazwy obiektu. */
interface SchoolCuration {
  short: string;
  at: string;
  /** nadpisanie nazwy z OSM (np. nazwa wywiedziona, cudzysłowy) */
  name?: string;
}

const SCHOOLS: Record<string, SchoolCuration> = {
  "way/291677814": { short: "SP 23", at: "Szkole Podstawowej nr 23" },
  "way/190286453": { short: "ZS 5", at: "Zespole Szkół nr 5" },
  "way/190286427": { short: "SP 5", at: "Szkole Podstawowej nr 5" },
  "way/398931785": { short: "SP 51", at: "Szkole Podstawowej nr 51" },
  "way/190299269": { short: "SP 50", at: "Szkole Podstawowej nr 50" },
  // polygon szkoły bez nazwy w OSM — nazwa z obiektu „Basen SP28”
  "way/66676083": { short: "SP 28", at: "Szkole Podstawowej nr 28", name: "Szkoła Podstawowa nr 28" },
  "way/584966942": { short: "SP 30", at: "Szkole Podstawowej nr 30" },
  "way/190286423": { short: "SP 16", at: "Szkole Podstawowej nr 16" },
  "node/1801053609": { short: "SP 22", at: "Szkole Podstawowej nr 22" },
  "way/295179815": { short: "SP 42", at: "Szkole Podstawowej nr 42" },
  "way/178959424": { short: "SP 52", at: "Szkole Podstawowej nr 52" },
  "way/534903619": {
    short: "XXIX LO",
    at: "XXIX Liceum Ogólnokształcącym",
    name: "XXIX Liceum Ogólnokształcące im. cc. mjr. Hieronima Dekutowskiego ps. „Zapora”",
  },
  "way/288449897": { short: "SP 33", at: "Szkole Podstawowej nr 33", name: "Szkoła Podstawowa nr 33 im. 27 Wołyńskiej Dywizji Piechoty Armii Krajowej" },
  "way/294261288": { short: "SP 10", at: "Szkole Podstawowej nr 10" },
  "way/293362869": { short: "II LO", at: "II Liceum Ogólnokształcącym" },
  "way/558057729": { short: "SP 57", at: "Szkole Podstawowej nr 57" },
  "way/291469782": { short: "SP 29", at: "Szkole Podstawowej nr 29" },
  "way/220004372": { short: "ZS Elektronicznych", at: "Zespole Szkół Elektronicznych" },
  "way/364575143": { short: "ZS 1", at: "Zespole Szkół nr 1" },
  "way/289418791": { short: "SP 47", at: "Szkole Podstawowej nr 47" },
  "way/288449269": { short: "V LO", at: "V Liceum Ogólnokształcącym" },
  "way/373295633": { short: "SP 48", at: "Szkole Podstawowej nr 48" },
  "way/173444037": { short: "I LO", at: "I Liceum Ogólnokształcącym" },
  "way/1550787196": { short: "ZSChiPS", at: "Zespole Szkół Chemicznych i Przemysłu Spożywczego" },
};

/** Obiekty pominięte (PLAN §A2): Etat — niepewne przypisanie do szkoły i brak adresu; AQUA — basen miejski. */
const DROP = new Set(["way/1550787217", "way/319495001"]);
/** Słabe przypisanie geometryczne, które zostawiamy z adnotacją. */
const WEAK_LINK = new Set(["way/170420090"]);

const DEMO_NOTE = "Godziny i ceny: dane demonstracyjne (nie pochodzą od szkoły ani MOSiR).";
const WEAK_NOTE = " Przypisanie do szkoły na podstawie odległości (OSM).";
const SCHOOL_CAPTION = "Budynek szkoły (nie sam obiekt)";
const FACILITY_RELEVANCE = new Set(["facility", "facility_probable"]);
const ALLOWED_STATUS = new Set(["trustworthy_facility", "probable_facility", "school_building_only"]);

function kindWord(c: Candidate): { full: string; short: string; template: Template } {
  if (c.kind === "POOL") return { full: "Basen", short: "Basen", template: "POOL" };
  if (c.kind === "HALL") {
    const hala = /^Hala/i.test(c.name);
    return { full: hala ? "Hala sportowa" : "Sala gimnastyczna", short: hala ? "Hala" : "Sala", template: "HALL" };
  }
  if (/orlik/i.test(c.name) || /orlik/i.test(c.tags.name ?? "")) return { full: "Orlik", short: "Orlik", template: "ORLIK" };
  return { full: "Boisko", short: "Boisko", template: c.tags.surface === "tartan" ? "PITCH_TARTAN" : "PITCH" };
}

function addressLabel(c: Candidate): { label: string; verified: boolean } {
  const street = c.address.street.trim();
  if (!street || c.address.needs_verification) return { label: "Lublin", verified: false };
  const prefix = /^(al\.|aleje|aleja|pl\.|plac)/i.test(street) ? "" : "ul. ";
  return { label: `${prefix}${street}, ${c.address.postcode ? `${c.address.postcode} ` : ""}Lublin`, verified: true };
}

/** Tylko tekst: bez znaczników HTML i nadmiarowych spacji (Artist z Commons bywa HTML-em). */
const plain = (s: string) => s.replace(/<[^>]*>/g, "").replace(/\s+/g, " ").trim();

function stripUtm(u: string): string {
  const url = new URL(u);
  for (const k of [...url.searchParams.keys()]) if (k.toLowerCase().startsWith("utm_")) url.searchParams.delete(k);
  return url.toString();
}

/** Wymiary miniatury: szerokość z nazwy „NNNpx-”, wysokość z proporcji oryginału. */
function thumbSize(f: CommonsFile): { width: number; height: number } {
  const m = /\/(\d+)px-[^/]+$/.exec(f.thumb);
  const w = m ? Number(m[1]) : Math.min(1280, f.width);
  return { width: w, height: Math.round((w * f.height) / f.width) };
}

function main() {
  const [candPath, photosPath, outPath] = process.argv.slice(2);
  if (!candPath || !photosPath || !outPath) {
    console.error("Użycie: tsx scripts/build-real-fixture.ts <candidates.json> <photos.json> <out.json>");
    process.exit(2);
  }
  const candidates = JSON.parse(readFileSync(candPath, "utf8")) as Candidate[];
  const photosDoc = JSON.parse(readFileSync(photosPath, "utf8")) as { facilities: PhotoEntry[] };
  const photoByRef = new Map(photosDoc.facilities.map((p) => [`${p.osm.type}/${p.osm.id}`, p]));

  const schools = new Map<string, Record<string, unknown>>();
  const facilities: Record<string, unknown>[] = [];
  const photos: Record<string, unknown>[] = [];

  for (const c of [...candidates].sort((a, b) => `${a.osm.type}/${a.osm.id}`.localeCompare(`${b.osm.type}/${b.osm.id}`))) {
    const osmRef = `${c.osm.type}/${c.osm.id}`;
    if (DROP.has(osmRef)) continue;
    const sc = SCHOOLS[c.school.osm];
    if (!sc) throw new Error(`Brak kuracji szkoły ${c.school.osm} (${c.school.name}) dla ${osmRef}`);
    const schoolId = `osm-school-${c.school.osm.replace("/", "-")}`;
    const addr = addressLabel(c);
    if (!schools.has(schoolId)) {
      schools.set(schoolId, {
        id: schoolId,
        osmRef: c.school.osm,
        name: plain((sc.name ?? c.school.name).replace(/"([^"]+)"/g, "„$1”")),
        shortName: sc.short,
        addressLabel: addr.label,
        district: "Lublin",
      });
    }
    const kw = kindWord(c);
    const id = `osm-${c.osm.type}-${c.osm.id}`;
    const weak = WEAK_LINK.has(osmRef);
    facilities.push({
      id,
      osmRef,
      schoolId,
      name: `${kw.full} przy ${sc.at}`,
      shortName: `${kw.short} ${sc.short}`,
      kind: c.kind,
      lat: c.lat,
      lng: c.lng,
      addressLabel: addr.label,
      addressVerified: addr.verified,
      link: c.school.inside_school_area && !weak ? "inside" : "near",
      dataNote: DEMO_NOTE + (weak ? WEAK_NOTE : ""),
      template: kw.template,
    });

    const p = photoByRef.get(osmRef);
    if (!p || !ALLOWED_STATUS.has(p.status)) continue;
    const files = p.recommended
      .map((name) => p.files.find((f) => f.file === name))
      .filter((f): f is CommonsFile => !!f)
      // zdjęcia samego obiektu przed zdjęciami budynku szkoły; w grupie — kolejność rekomendacji
      .map((f, i) => ({ f, i, facility: FACILITY_RELEVANCE.has(f.relevance) }))
      .sort((a, b) => Number(b.facility) - Number(a.facility) || a.i - b.i);
    files.forEach(({ f, facility }, position) => {
      const size = thumbSize(f);
      photos.push({
        facilityId: id,
        externalKey: `commons:${f.pageid}`,
        source: "WIKIMEDIA",
        url: stripUtm(f.thumb),
        width: size.width,
        height: size.height,
        alt: facility ? `${kw.full} przy ${sc.at} (Lublin)` : `Budynek szkoły: ${sc.short}, Lublin`,
        caption: facility ? null : SCHOOL_CAPTION,
        author: plain(f.author),
        licence: f.license,
        licenceUrl: f.licenseUrl,
        sourceUrl: stripUtm(f.descriptionurl),
        position,
      });
    });
  }

  // Asercje kuracji (PLAN §A2)
  const shortNames = facilities.map((f) => f.shortName as string);
  const dup = shortNames.find((s, i) => shortNames.indexOf(s) !== i);
  if (dup) throw new Error(`Zduplikowana nazwa krótka: ${dup}`);
  // e2e: wyszukiwanie „basen 105” musi dawać dokładnie 1 wynik (pilot ZS 105)
  const texts = [...facilities, ...schools.values()].flatMap((r) => [r.name, r.shortName, r.addressLabel].map(String));
  const with105 = texts.find((t) => t.includes("105"));
  if (with105) throw new Error(`Token „105” w danych: ${with105}`);
  if (facilities.some((f) => f.osmRef === "way/319495001")) throw new Error("AQUA Lublin nie jest obiektem szkolnym");

  const out = {
    version: 1,
    snapshotDate: "2026-12-11",
    dataLicence: { name: "ODbL 1.0", attribution: "© Współtwórcy OpenStreetMap", url: "https://www.openstreetmap.org/copyright" },
    demoNote: DEMO_NOTE,
    schools: [...schools.values()].sort((a, b) => String(a.osmRef).localeCompare(String(b.osmRef))),
    facilities,
    photos: photos.sort(
      (a, b) => String(a.facilityId).localeCompare(String(b.facilityId)) || Number(a.position) - Number(b.position),
    ),
  };
  writeFileSync(outPath, JSON.stringify(out, null, 1).replace(/\r\n/g, "\n") + "\n");
  console.log(`Zapisano ${outPath}: ${out.schools.length} szkół, ${facilities.length} obiektów, ${photos.length} zdjęć`);
}

main();
