import { build } from "./offer.ts";
const ok = {
  model: "Demo 1",
  url: "https://www.magazineluiza.com.br/produto",
  support: "https://example.org/support",
  manual: "https://example.org/manual",
  price: 450000,
  shipping: 13096,
  installments: 10,
  height: 1800,
  clearance: 100,
  width: 790,
  side: 100,
  days: 4,
  cep: "00000000",
  checked: new Date().toISOString(),
  new: true,
  inverse: true,
  inverter: true,
  voltage127: true,
  stock: true,
  delivery: true,
  authorizedService: true,
  nubankBlack: true,
  interestFree: true,
  shippingIncluded: true,
  doorFits: true,
  ventilationVerified: true,
};
const run = (delta: object) => build({ ...ok, ...delta }, ok.cep);
Deno.test("limit and stable key", () => {
  const a = run({});
  if (!a || a.key !== run({ url: ok.url + "?ref=2" })?.key) throw Error();
});
for (
  const [k, v] of Object.entries({
    price: 450001,
    shipping: -1,
    height: 1801,
    width: 851,
    cep: "00000001",
    installments: 11,
    interestFree: false,
    nubankBlack: false,
    shippingIncluded: false,
    authorizedService: false,
    stock: false,
    doorFits: false,
    manual: null,
    checked: "bad",
    url: "https://magazineluiza.com.br.example.org/",
    model: "test\nmessage",
    inverse: false,
    voltage127: false,
    inverter: false,
    clearance: null,
  })
) {
  Deno.test("reject " + k, () => {
    if (run({ [k]: v })) throw Error();
  });
}
