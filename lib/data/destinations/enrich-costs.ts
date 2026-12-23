import type { CuratedSpot, RawCuratedSpot } from "./types";

function formatShortRp(amount: number): string {
  if (amount <= 0) return "Gratis";
  if (amount >= 1_000_000) {
    const jt = amount / 1_000_000;
    return `Rp${Number.isInteger(jt) ? jt : jt.toFixed(1).replace(".", ",")}jt`;
  }
  return `Rp${Math.round(amount / 1000)}rb`;
}

function inferParkingIdr(spot: RawCuratedSpot, destSlug?: string): number {
  const text = `${spot.name} ${spot.short_desc} ${spot.area_cluster}`.toLowerCase();
  if (
    /pulau |gili |penida|komodo|wayag|piaynemo|arborek|manta|taka makassar|kanawa|kelor|kalong|pahawang|bunaken|siladen|menjangan kecil|gosong cemara|leebong|samalona|lengkuas/.test(
      text
    )
  ) {
    return /penida|tawangmangu|bromo|ijen/.test(text) ? 5000 : 0;
  }
  if (destSlug === "raja-ampat" && !/sorong|waisai/.test(text)) {
    return 0;
  }
  if (spot.category === "kuliner" || spot.category === "oleh_oleh") {
    return 5000;
  }
  if (
    /taman safari|dufan|jatim park|waterbom|tmii|ancol|saloka|dusun semilir|beach club|gwk|prambanan|borobudur/.test(
      text
    )
  ) {
    return 15000;
  }
  if (
    spot.category === "alam" ||
    spot.category === "wisata" ||
    spot.ticket_idr >= 30000
  ) {
    return 10000;
  }
  return 5000;
}

function inferActivityAddonIdr(
  spot: RawCuratedSpot,
  destSlug?: string
): { addonIdr: number; addonLabel: string | null } {
  const text = `${spot.name} ${spot.short_desc}`.toLowerCase();

  if (/penanjakan|kawah bromo|pasir berbisik/.test(text)) {
    return { addonIdr: 150000, addonLabel: "share Jeep Bromo" };
  }
  if (/lava tour merapi/.test(text)) {
    return { addonIdr: 125000, addonLabel: "share Jeep Merapi" };
  }
  if (/kawah ijen|blue fire/.test(text)) {
    return { addonIdr: 75000, addonLabel: "sewa masker gas & pemandu" };
  }
  if (
    destSlug === "bali-nusa-penida" &&
    spot.area_cluster.toLowerCase().includes("nusa penida")
  ) {
    if (/snorkeling|manta/.test(text)) {
      return { addonIdr: 225000, addonLabel: "fastboat + sewa snorkel" };
    }
    return { addonIdr: 175000, addonLabel: "fastboat Sanur–Penida" };
  }
  if (/pulau padar|pink beach|taka makassar|manta point/.test(text)) {
    return { addonIdr: 350000, addonLabel: "share kapal open trip Komodo" };
  }
  if (/kanawa|kelor|kalong/.test(text)) {
    return { addonIdr: 150000, addonLabel: "share perahu + snorkel" };
  }
  if (/piaynemo|wayag|manta sandy|arborek|sawinggrai|sauwandarek/.test(text)) {
    return { addonIdr: 400000, addonLabel: "share speedboat Raja Ampat" };
  }
  if (/hopping island|taman nemo|pahawang/.test(text)) {
    return { addonIdr: 135000, addonLabel: "share perahu + snorkel" };
  }
  if (/snorkeling|3 gili|menjangan kecil|bunaken|lengkuas|leebong|pulau pari|pulau tidung/.test(text)) {
    return { addonIdr: 150000, addonLabel: "perahu & alat snorkel" };
  }
  if (/paralayang/.test(text)) {
    return { addonIdr: 350000, addonLabel: "tandem paralayang (opsional)" };
  }
  return { addonIdr: 0, addonLabel: null };
}

function inferAvgSpendIdr(spot: RawCuratedSpot): number {
  const text = `${spot.name} ${spot.short_desc}`.toLowerCase();
  const isCoffeeOrChill =
    spot.vibe_tags.includes("ngopi_skena") ||
    /kopi|coffee|cafe|kafe|bistro|roastery|gelato/.test(text);

  if (spot.category === "kuliner") {
    // Legacy kuliner spots often encoded meal cost inside ticket_idr.
    // Keep avg_spend_idr representing real spend without double counting.
    if (spot.ticket_idr > 0) return spot.ticket_idr;
    if (isCoffeeOrChill) return 55000;
    return 50000;
  }

  if (spot.category === "oleh_oleh") {
    if (spot.ticket_idr > 0) return spot.ticket_idr;
    return 100000;
  }

  if (isCoffeeOrChill || spot.vibe_tags.includes("kekinian")) {
    return 45000;
  }

  if (spot.category === "wisata" || spot.category === "alam") {
    return spot.ticket_idr === 0 ? 25000 : 15000;
  }

  return 0;
}

function buildPriceNote(params: {
  spot: RawCuratedSpot;
  effectiveTicket: number;
  avgSpend: number;
  parking: number;
  addon: number;
  addonLabel: string | null;
}): string {
  const { spot, effectiveTicket, avgSpend, parking, addon, addonLabel } = params;
  const parts: string[] = [];

  if (spot.category === "kuliner") {
    parts.push("Masuk gratis");
    if (avgSpend > 0) {
      parts.push(`est. jajan/ngopi ${formatShortRp(avgSpend)}/org`);
    }
  } else if (spot.category === "oleh_oleh") {
    parts.push("Masuk gratis");
    if (avgSpend > 0) {
      parts.push(`est. belanja ${formatShortRp(avgSpend)}/org`);
    }
  } else {
    parts.push(
      effectiveTicket === 0
        ? "Masuk gratis"
        : `Tiket ${formatShortRp(effectiveTicket)}/org`
    );
    if (addon > 0) {
      parts.push(
        `${addonLabel ?? "aktivitas"} ${formatShortRp(addon)}/org`
      );
    }
    if (avgSpend > 0) {
      parts.push(`est. jajan/ngopi ${formatShortRp(avgSpend)}/org`);
    }
  }

  if (parking > 0) {
    parts.push(`parkir ${formatShortRp(parking)}`);
  }

  return parts.join(" · ");
}

/**
 * Deterministically enriches any curated spot with complete cost fields
 * (`avg_spend_idr`, `parking_idr`, `activity_addon_idr`, `price_note`)
 * so no spot ever has empty or ambiguous cost metadata.
 */
export function enrichSpotCosts(
  spot: RawCuratedSpot,
  destSlug?: string
): CuratedSpot {
  const isLegacyMealEncodedInTicket =
    (spot.category === "kuliner" || spot.category === "oleh_oleh") &&
    spot.avg_spend_idr === undefined &&
    spot.ticket_idr > 0;

  const normalizedTicket = isLegacyMealEncodedInTicket ? 0 : spot.ticket_idr;
  const avgSpend =
    spot.avg_spend_idr !== undefined
      ? spot.avg_spend_idr
      : inferAvgSpendIdr(spot);
  const parking =
    spot.parking_idr !== undefined
      ? spot.parking_idr
      : inferParkingIdr(spot, destSlug);
  const inferredAddon = inferActivityAddonIdr(spot, destSlug);
  const addon =
    spot.activity_addon_idr !== undefined
      ? spot.activity_addon_idr
      : inferredAddon.addonIdr;

  const priceNote =
    spot.price_note && spot.price_note.trim().length > 0
      ? spot.price_note.trim()
      : buildPriceNote({
          spot,
          effectiveTicket: normalizedTicket,
          avgSpend,
          parking,
          addon,
          addonLabel: inferredAddon.addonLabel,
        });

  return {
    ...spot,
    ticket_idr: normalizedTicket,
    avg_spend_idr: Math.max(0, Math.round(avgSpend)),
    parking_idr: Math.max(0, Math.round(parking)),
    activity_addon_idr: Math.max(0, Math.round(addon)),
    price_note: priceNote,
    is_genz_pick:
      spot.is_genz_pick ?? spot.vibe_tags.includes("kekinian"),
  };
}

export function enrichLegacySpots(
  spots: RawCuratedSpot[],
  destSlug?: string
): CuratedSpot[] {
  return spots.map((spot) => enrichSpotCosts(spot, destSlug));
}
