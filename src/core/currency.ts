export const SUPPORTED_CURRENCIES = ['USD', 'EUR', 'UAH'] as const;
export type SupportedCurrency = (typeof SUPPORTED_CURRENCIES)[number];
export const CURRENCY_LABELS: Record<SupportedCurrency, string> = {
  USD: 'USD — доллар США',
  EUR: 'EUR — евро',
  UAH: 'UAH — гривня'
};

const currencyAliases: Record<string, SupportedCurrency> = {
  usd: 'USD', dollar: 'USD', dollars: 'USD', доллар: 'USD', доллара: 'USD', долларов: 'USD',
  eur: 'EUR', euro: 'EUR', euros: 'EUR', евро: 'EUR',
  uah: 'UAH', hryvnia: 'UAH', hryvnias: 'UAH',
  гривна: 'UAH', гривны: 'UAH', гривне: 'UAH', гривну: 'UAH', гривней: 'UAH', гривен: 'UAH', грн: 'UAH',
  гривня: 'UAH', гривень: 'UAH', гривні: 'UAH', гривнею: 'UAH', гривнами: 'UAH', гривнями: 'UAH', гривнях: 'UAH'
};

const rubleAliases = new Set(['rub', 'rur', 'ruble', 'rubles', 'руб', 'рубль', 'рубля', 'рублей', 'рубли', 'рублям', 'рублями', 'рублях']);

export function parseSupportedCurrency(value: string): SupportedCurrency | undefined {
  return currencyAliases[value.normalize('NFKC').trim().toLowerCase()];
}

export function isRubleCurrencyToken(value: string): boolean {
  return rubleAliases.has(value.normalize('NFKC').trim().toLowerCase());
}
