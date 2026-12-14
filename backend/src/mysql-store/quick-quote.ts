// === CUSTOM: Quick Quote MySQL Schema, Loader & Persistence ===
import type mysql from "mysql2/promise";
import type { QuickQuoteLineItem, QuickQuoteRecord } from "../types.js";
import { rows } from "./schema/helpers.js";
import { mysqlDate } from "./sync/provider.js";

export function parseJsonObjectSafe<T>(value: unknown, fallback: T): T {
  if (value && typeof value === "object") return value as T;
  if (typeof value === "string" && value.trim()) {
    try {
      return JSON.parse(value) as T;
    } catch {
      return fallback;
    }
  }
  return fallback;
}

export function parseJsonNumberArray(value: unknown): number[] | undefined {
  let raw: unknown[] | null = null;
  if (Array.isArray(value)) {
    raw = value;
  } else if (typeof value === "string" && value.trim()) {
    try {
      const parsed = JSON.parse(value);
      if (Array.isArray(parsed)) raw = parsed;
    } catch {
      raw = value.split(/[,/，\s]+/).filter(Boolean);
    }
  }
  if (!raw || !raw.length) return undefined;
  const nums = raw.map((item) => Number(item)).filter((n) => Number.isFinite(n) && n >= 0);
  return nums.length ? nums : undefined;
}

export async function ensureQuickQuoteSchema(pool: mysql.Pool): Promise<void> {
  await pool.query(`CREATE TABLE IF NOT EXISTS quick_quote_records (
    id VARCHAR(64) PRIMARY KEY,
    quote_code VARCHAR(64) NOT NULL DEFAULT '',
    order_type VARCHAR(16) NOT NULL DEFAULT 'SAMPLE',
    status VARCHAR(32) NOT NULL DEFAULT 'quoted',
    source_sample_code VARCHAR(64) NOT NULL DEFAULT '',
    converted_bulk_code VARCHAR(64) NOT NULL DEFAULT '',
    customer_id VARCHAR(64) NOT NULL DEFAULT '',
    lead_id VARCHAR(64) NOT NULL DEFAULT '',
    company VARCHAR(200) NOT NULL DEFAULT '',
    contact VARCHAR(120) NOT NULL DEFAULT '',
    email VARCHAR(160) NOT NULL DEFAULT '',
    phone VARCHAR(64) NOT NULL DEFAULT '',
    country_code VARCHAR(32) NOT NULL DEFAULT '',
    country_name VARCHAR(120) NOT NULL DEFAULT '',
    dest_detail VARCHAR(200) NOT NULL DEFAULT '',
    mode_id VARCHAR(24) NOT NULL DEFAULT 'FOB',
    currency VARCHAR(12) NOT NULL DEFAULT 'USD',
    fx_rate DECIMAL(14,4) NOT NULL DEFAULT 7.0000,
    margin_pct DECIMAL(8,2) NOT NULL DEFAULT 25,
    discount_pct DECIMAL(8,2) NOT NULL DEFAULT 0,
    use_rebate BOOLEAN NOT NULL DEFAULT TRUE,
    total_qty INT NOT NULL DEFAULT 0,
    total_gross_kg DECIMAL(14,3) NOT NULL DEFAULT 0,
    total_cbm DECIMAL(14,4) NOT NULL DEFAULT 0,
    total_cartons INT NOT NULL DEFAULT 0,
    quote_total_cur DECIMAL(18,2) NOT NULL DEFAULT 0,
    quote_total_rmb DECIMAL(18,2) NOT NULL DEFAULT 0,
    profit_rmb DECIMAL(18,2) NOT NULL DEFAULT 0,
    margin_real_pct DECIMAL(8,2) NOT NULL DEFAULT 0,
    items_json JSON,
    logistics_snapshot_json JSON,
    quote_text_snapshot MEDIUMTEXT,
    remark TEXT,
    owner_id VARCHAR(64) NOT NULL,
    owner_name VARCHAR(100) NOT NULL DEFAULT '',
    team_id VARCHAR(64) NOT NULL,
    created_at DATETIME(3) NOT NULL,
    updated_at DATETIME(3) NOT NULL,
    INDEX idx_qq_team_updated(team_id, updated_at),
    INDEX idx_qq_code(quote_code),
    INDEX idx_qq_customer(customer_id)
  )`);
}

export const QUICK_QUOTE_SQL_COLUMNS =
  "(id,quote_code,order_type,status,source_sample_code,converted_bulk_code,customer_id,lead_id,company,contact,email,phone,country_code,country_name,dest_detail,mode_id,currency,fx_rate,margin_pct,discount_pct,use_rebate,total_qty,total_gross_kg,total_cbm,total_cartons,quote_total_cur,quote_total_rmb,profit_rmb,margin_real_pct,items_json,logistics_snapshot_json,quote_text_snapshot,remark,owner_id,owner_name,team_id,created_at,updated_at)";

export function mapQuickQuoteRecordRow(item: QuickQuoteRecord): unknown[] {
  return [
    item.id,
    item.quoteCode || "",
    item.orderType || "SAMPLE",
    item.status || "quoted",
    item.sourceSampleCode || "",
    item.convertedBulkCode || "",
    item.customerId || "",
    item.leadId || "",
    item.company || "",
    item.contact || "",
    item.email || "",
    item.phone || "",
    item.countryCode || "",
    item.countryName || "",
    item.destDetail || "",
    item.modeId || "FOB",
    item.currency || "USD",
    Number(item.fxRate || 7),
    Number(item.marginPct || 0),
    Number(item.discountPct || 0),
    Boolean(item.useRebate),
    Math.round(Number(item.totalQty || 0)),
    Number(item.totalGrossKg || 0),
    Number(item.totalCbm || 0),
    Math.round(Number(item.totalCartons || 0)),
    Number(item.quoteTotalCur || 0),
    Number(item.quoteTotalRmb || 0),
    Number(item.profitRmb || 0),
    Number(item.marginRealPct || 0),
    JSON.stringify(item.items || []),
    item.logisticsSnapshot ? JSON.stringify(item.logisticsSnapshot) : null,
    item.quoteTextSnapshot || "",
    item.remark || "",
    item.ownerId,
    item.ownerName || "",
    item.teamId,
    mysqlDate(item.createdAt),
    mysqlDate(item.updatedAt)
  ];
}

export async function loadQuickQuoteRecords(pool: mysql.Pool): Promise<QuickQuoteRecord[]> {
  const storedRows = await rows<Record<string, any>>(pool, "SELECT * FROM quick_quote_records ORDER BY updated_at DESC");
  return storedRows.map((row) => ({
    id: row.id,
    quoteCode: row.quote_code || "",
    orderType: row.order_type === "BULK" ? "BULK" : "SAMPLE",
    status: (row.status || "quoted") as QuickQuoteRecord["status"],
    sourceSampleCode: row.source_sample_code || "",
    convertedBulkCode: row.converted_bulk_code || "",
    customerId: row.customer_id || "",
    leadId: row.lead_id || "",
    company: row.company || "",
    contact: row.contact || "",
    email: row.email || "",
    phone: row.phone || "",
    countryCode: row.country_code || "",
    countryName: row.country_name || "",
    destDetail: row.dest_detail || "",
    modeId: row.mode_id || "FOB",
    currency: row.currency || "USD",
    fxRate: Number(row.fx_rate ?? 7),
    marginPct: Number(row.margin_pct ?? 25),
    discountPct: Number(row.discount_pct ?? 0),
    useRebate: Boolean(row.use_rebate),
    totalQty: Number(row.total_qty ?? 0),
    totalGrossKg: Number(row.total_gross_kg ?? 0),
    totalCbm: Number(row.total_cbm ?? 0),
    totalCartons: Number(row.total_cartons ?? 0),
    quoteTotalCur: Number(row.quote_total_cur ?? 0),
    quoteTotalRmb: Number(row.quote_total_rmb ?? 0),
    profitRmb: Number(row.profit_rmb ?? 0),
    marginRealPct: Number(row.margin_real_pct ?? 0),
    items: parseJsonObjectSafe<QuickQuoteLineItem[]>(row.items_json, []),
    logisticsSnapshot: row.logistics_snapshot_json ? parseJsonObjectSafe<Record<string, number>>(row.logistics_snapshot_json, {}) : undefined,
    quoteTextSnapshot: row.quote_text_snapshot || "",
    remark: row.remark || "",
    ownerId: row.owner_id,
    ownerName: row.owner_name || "",
    teamId: row.team_id,
    createdAt: row.created_at instanceof Date ? row.created_at.toISOString() : row.created_at,
    updatedAt: row.updated_at instanceof Date ? row.updated_at.toISOString() : row.updated_at
  }));
}
