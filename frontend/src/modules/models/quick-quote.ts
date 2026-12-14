// === CUSTOM: Quick Quote Frontend Models ===
export interface QuickQuoteTeamRules {
  freeSampleSpools: number;
  sampleRefundBulkSpools: number;
  sampleRefundMaxSpools: number;
  bulkMoqSpools: number;
  oemMoqSpools: number;
  minMarginStdPct: number;
  minMarginSpecPct: number;
  catalogUrl: string;
  customFooterNoteEn: string;
  customFooterNoteZh: string;
}

export type QuickQuoteStatus = "quoted" | "sample_sent" | "converted_bulk" | "won" | "lost";

export interface QuickQuoteLineItem {
  id: string;
  productId?: string;
  sku?: string;
  hsCode: string;
  name: string;
  enName: string;
  specLabel: string;
  diameter: string;
  spoolType: string;
  colorNote: string;
  perBox: number;
  netKg: number;
  grossKg: number;
  cbm: number;
  qty: number;
  unitCost: number;
  oemFee: number;
  isSpecialty?: boolean;
  isPellet?: boolean;
}

export interface QuickQuoteRecord {
  id: string;
  quoteCode: string;
  orderType: "SAMPLE" | "BULK";
  status: QuickQuoteStatus;
  sourceSampleCode: string;
  convertedBulkCode: string;
  customerId: string;
  leadId: string;
  company: string;
  contact: string;
  email: string;
  phone: string;
  countryCode: string;
  countryName: string;
  destDetail: string;
  modeId: string;
  currency: string;
  fxRate: number;
  marginPct: number;
  discountPct: number;
  useRebate: boolean;
  totalQty: number;
  totalGrossKg: number;
  totalCbm: number;
  totalCartons: number;
  quoteTotalCur: number;
  quoteTotalRmb: number;
  profitRmb: number;
  marginRealPct: number;
  items: QuickQuoteLineItem[];
  logisticsSnapshot?: Record<string, number>;
  quoteTextSnapshot?: string;
  remark?: string;
  ownerId: string;
  ownerName: string;
  teamId: string;
  createdAt: string;
  updatedAt: string;
}
