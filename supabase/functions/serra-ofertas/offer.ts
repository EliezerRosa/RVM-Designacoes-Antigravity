type Offer = Record<string, unknown>;
const shops = [
  "mercadolivre.com.br",
  "magazineluiza.com.br",
  "amazon.com.br",
  "casasbahia.com.br",
  "fastshop.com.br",
  "leroymerlin.com.br",
  "midea.com.br",
  "lg.com",
  "philco.com.br",
  "hisense.com.br",
  "lojatcl.com.br",
  "brastemp.com.br",
  "electrolux.com.br",
  "panasonic.com.br",
  "samsung.com",
  "pontofrio.com.br",
  "extra.com.br",
  "gazin.com.br",
  "magazinevoce.com.br",
];
function safe(value: unknown, shop = false) {
  if (typeof value !== "string" || value.length > 400 || /[\s<>]/.test(value)) {
    return false;
  }
  try {
    const u = new URL(value);
    return u.protocol === "https:" && !u.username && !u.password && !u.port &&
      (!shop ||
        shops.some((s) => u.hostname === s || u.hostname.endsWith("." + s)));
  } catch {
    return false;
  }
}
export function build(o: Offer, expectedCep: string) {
  const {
    model,
    url,
    manual,
    support,
    price,
    shipping,
    installments,
    height,
    clearance,
    width,
    side,
    days,
    cep,
    checked,
  } = o;
  if (
    typeof model !== "string" || !/^\p{L}[\p{L}0-9 -]{2,50}$/u.test(model) ||
    typeof url !== "string" || !safe(url, true) || !safe(manual) ||
    !safe(support)
  ) return null;
  if (
    typeof cep !== "string" || cep !== expectedCep ||
    typeof checked !== "string" ||
    !(Math.abs(Date.now() - Date.parse(checked)) < 3600000)
  ) return null;
  if (
    ![
      "new",
      "inverse",
      "inverter",
      "voltage127",
      "stock",
      "delivery",
      "authorizedService",
      "nubankBlack",
      "interestFree",
      "shippingIncluded",
      "doorFits",
      "ventilationVerified",
    ].every((k) => o[k] === true)
  ) return null;
  const values = [
    price,
    shipping,
    installments,
    height,
    clearance,
    width,
    side,
    days,
  ];
  if (
    !values.every((n) =>
      typeof n === "number" && Number.isSafeInteger(n) && n >= 0
    )
  ) return null;
  const [p, f, n, h, c, w, s, d] = values as number[];
  if (
    !p || p + f > 463096 || n < 2 || n > 10 || !h || !w || h + c > 1900 ||
    w + s > 950 || d > 90
  ) return null;
  const money = (x: number) =>
    (x / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  const key = [
    model.toUpperCase().replace(/[ -]/g, ""),
    new URL(url).hostname.replace(/^www\./, ""),
    p + f,
    n,
  ].join("|");
  const message = [
    model + " • " + money(p + f) + " com frete",
    n + "x sem juros no Nubank Black. Frete: " + money(f) + ".",
    "Entrega em Serra em até " + d + " dias. Sobra acima com ventilação: " +
    (1900 - h - c) + " mm.",
    "Assistência autorizada confirmada. Confira preço e estoque antes de comprar.",
    url,
  ].join("\n");
  return { key, message };
}
