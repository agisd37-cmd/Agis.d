import {
  AREA7_STORES,
  PERIOD_SCALE,
  ROLE_LIST,
  SALES_ID_TEAM,
  registerLivePeriodTotalsProvider,
  type AppSettings,
  type CustomDateRange,
  type PeriodKey,
  type RoleCode,
  type SalesIdMember,
  type StoreRecord,
} from './area7Data';

export const DEFAULT_GAS_URL =
  'https://script.google.com/macros/s/AKfycby9xFDTt4q6xE9f-8-tfIkIBDPm2uLKgfnqKIuxqobrt-LHQD6jFnxlzNRGeIdBv4s/exec';

export const GAS_URL_STORAGE_KEY = 'azko_area7_gas_url_v1';
export const GAS_BUNDLE_STORAGE_KEY = 'azko_area7_gas_bundle_v1';

export interface GasStoreMeta {
  id: string;
  name: string;
  city?: string;
  type?: 'I' | 'M';
  size?: number;
  tg?: Record<string, number>;
}

export interface GasBundle {
  boot?: {
    meta?: {
      baseYear: number;
      nday: number;
      lastDn: number;
      built?: string;
      dailyBuilt?: string;
      stores: GasStoreMeta[];
      closed?: Array<{id: string; name: string}>;
    };
    settings?: Record<string, unknown>;
    photos?: Record<string, string>;
  };
  daily?: {
    stores: Record<string, Record<string, number[]>>;
  };
  core?: {
    stores: Record<string, Record<string, number[]>>;
  };
  dept?: {
    zones: string[];
    depts: Array<[string, string]>;
    stores: Record<string, Record<string, {s: number[]; t: number[]}>>;
  };
  upt?: {
    stores: Record<string, Record<string, number[]>>;
  };
  seg?: {
    edges: number[];
    stores: Record<string, number[][]>;
  };
  sid?: {
    emps: Record<string, [string, string?, string?]>;
    stores: Record<string, Array<[number, string, number, number, number, number?, number?]>>;
  };
  inc?: {
    rules?: unknown[];
    adhoc?: {rows?: Array<Record<string, unknown>>};
    stores?: Record<string, Record<string, unknown>>;
  };
  xm?: {
    names?: Record<string, [string, string?]>;
    stores?: Record<string, Array<[number, number, string, number, number]>>;
  };
  inv?: {
    asof?: string;
    soldDays?: number;
    stores: Array<Record<string, unknown>>;
    disc?: {batch?: Record<string, Record<string, [number, number, number]>>};
  };
  hx?: Record<string, unknown>;
}

export interface MissingStoreEntry {
  id: string;
  name: string;
  days: number[];
  daysCount: number;
  datesLabel: string;
}

export interface MissingScanResult {
  sales: MissingStoreEntry[];
  sid: MissingStoreEntry[];
  periodLabel: string;
}

const MON_SHORT_ID = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
const BASE_STORE_MAP = new Map<string, StoreRecord>(
  AREA7_STORES.map((s) => [s.id, {...s, stratPct: [...s.stratPct] as StoreRecord['stratPct']}]),
);

let activeGasBundle: GasBundle | null = null;

export function getActiveGasBundle(): GasBundle | null {
  return activeGasBundle;
}

export function getStoredGasUrl(): string {
  try {
    const v = localStorage.getItem(GAS_URL_STORAGE_KEY);
    if (v && v.startsWith('https://script.google.com/')) return v;
  } catch {
    // ignore storage errors
  }
  return DEFAULT_GAS_URL;
}

export function setStoredGasUrl(url: string): string {
  const trimmed = url.trim();
  try {
    localStorage.setItem(GAS_URL_STORAGE_KEY, trimmed);
  } catch {
    // ignore storage errors
  }
  return trimmed;
}

export function ymdToDn(baseYear: number, y: number, m: number, d: number): number {
  const baseMs = Date.UTC(baseYear, 0, 1);
  return Math.round((Date.UTC(y, m - 1, d) - baseMs) / 86400000);
}

export function dnToYmd(baseYear: number, dn: number): [number, number, number] {
  const baseMs = Date.UTC(baseYear, 0, 1);
  const dt = new Date(baseMs + dn * 86400000);
  return [dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate()];
}

export function formatDnShort(baseYear: number, dn: number): string {
  const [, m, d] = dnToYmd(baseYear, dn);
  return `${d} ${MON_SHORT_ID[m - 1] ?? ''}`.trim();
}

export function formatDnFull(baseYear: number, dn: number): string {
  const [y, m, d] = dnToYmd(baseYear, dn);
  return `${d} ${MON_SHORT_ID[m - 1] ?? ''} ${y}`.trim();
}

export function getTodayWibDn(baseYear: number): number {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  })
    .format(new Date())
    .split('-');
  return ymdToDn(baseYear, Number(parts[0]), Number(parts[1]), Number(parts[2]));
}

export function monStartDn(baseYear: number, dn: number): number {
  const [y, m] = dnToYmd(baseYear, dn);
  return ymdToDn(baseYear, y, m, 1);
}

export function monEndDn(baseYear: number, dn: number): number {
  const [y, m] = dnToYmd(baseYear, dn);
  return ymdToDn(baseYear, y, m + 1, 0);
}

export function yrStartDn(baseYear: number, dn: number): number {
  const [y] = dnToYmd(baseYear, dn);
  return ymdToDn(baseYear, y, 1, 1);
}

// Exact port of gapRange(dns) from Google Apps Script
export function formatGapRange(baseYear: number, dns: number[]): string {
  if (!dns.length) return '';
  const out: string[] = [];
  let i = 0;
  while (i < dns.length) {
    let j = i;
    while (j + 1 < dns.length && dns[j + 1] === dns[j] + 1) j++;
    const [, m1, d1] = dnToYmd(baseYear, dns[i]);
    const [, m2, d2] = dnToYmd(baseYear, dns[j]);
    if (i === j) {
      out.push(`${d1} ${MON_SHORT_ID[m1 - 1]}`);
    } else if (m1 === m2) {
      out.push(`${d1}–${d2} ${MON_SHORT_ID[m1 - 1]}`);
    } else {
      out.push(`${d1} ${MON_SHORT_ID[m1 - 1]} – ${d2} ${MON_SHORT_ID[m2 - 1]}`);
    }
    i = j + 1;
  }
  return out.join(', ');
}

function sumRange(arr: number[] | undefined, a: number, b: number): number {
  if (!arr || !arr.length) return 0;
  let total = 0;
  const start = Math.max(0, a);
  const end = Math.min(arr.length - 1, b);
  for (let i = start; i <= end; i++) {
    total += arr[i] || 0;
  }
  return total;
}

export function getPeriodBounds(
  bundle: GasBundle,
  period: PeriodKey,
  customRange?: CustomDateRange,
): {a: number; b: number; baseYear: number} {
  const meta = bundle.boot?.meta;
  const baseYear = meta?.baseYear ?? new Date().getFullYear();
  const t = meta?.lastDn ?? getTodayWibDn(baseYear) - 1;
  if (period === 'DAY') return {a: t, b: t, baseYear};
  if (period === 'MTD') return {a: monStartDn(baseYear, t), b: t, baseYear};
  if (period === '7D') return {a: Math.max(0, t - 6), b: t, baseYear};
  if (period === 'LM') {
    const end = Math.max(0, monStartDn(baseYear, t) - 1);
    return {a: monStartDn(baseYear, end), b: end, baseYear};
  }
  if (period === 'CUSTOM' && customRange?.from && customRange?.to) {
    const parseYmd = (iso: string): number | null => {
      const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
      if (!m) return null;
      return ymdToDn(baseYear, Number(m[1]), Number(m[2]), Number(m[3]));
    };
    const dnA = parseYmd(customRange.from);
    const dnB = parseYmd(customRange.to);
    if (dnA !== null && dnB !== null) {
      const a = Math.max(0, Math.min(dnA, dnB));
      const b = Math.max(a, Math.min(t, Math.max(dnA, dnB)));
      return {a, b, baseYear};
    }
  }
  return {a: yrStartDn(baseYear, t), b: t, baseYear};
}

// Exact port of gapScan() from Google Apps Script
export function scanMissingInputs(bundle: GasBundle | null, stores: StoreRecord[]): MissingScanResult {
  const meta = bundle?.boot?.meta;
  const daily = bundle?.daily?.stores;

  if (meta && daily) {
    const baseYear = meta.baseYear;
    const y = Math.min(getTodayWibDn(baseYear) - 1, meta.lastDn || getTodayWibDn(baseYear) - 1);
    const a = monStartDn(baseYear, y);
    const sales: MissingStoreEntry[] = [];
    const sid: MissingStoreEntry[] = [];

    for (const metaStore of meta.stores) {
      const o = daily[metaStore.id];
      if (!o) continue;
      const ds: number[] = [];
      const ss: number[] = [];
      for (let n = a; n <= y; n++) {
        const sv = o.sv?.[n] ?? 0;
        const fl = o.fl?.[n] ?? 0;
        const uV = o.uV?.[n] ?? 0;
        if (!(sv > 0) || fl) {
          ds.push(n);
        } else if (!(uV > 0)) {
          ss.push(n);
        }
      }
      if (ds.length > 0) {
        sales.push({
          id: metaStore.id,
          name: metaStore.name,
          days: ds,
          daysCount: ds.length,
          datesLabel: formatGapRange(baseYear, ds),
        });
      }
      if (ss.length > 0) {
        sid.push({
          id: metaStore.id,
          name: metaStore.name,
          days: ss,
          daysCount: ss.length,
          datesLabel: formatGapRange(baseYear, ss),
        });
      }
    }

    return {
      sales,
      sid,
      periodLabel: `${formatDnShort(baseYear, a)} – ${formatDnShort(baseYear, y)}`,
    };
  }

  // Fallback baseline anchored dynamically to WIB yesterday so date labels stay realistic
  const nowYear = new Date().getFullYear();
  const y = getTodayWibDn(nowYear) - 1;
  const a = monStartDn(nowYear, y);
  const sales: MissingStoreEntry[] = [];
  const sid: MissingStoreEntry[] = [];

  for (const st of stores) {
    if (st.dailyInputMissing > 0) {
      const days: number[] = [];
      for (let k = st.dailyInputMissing - 1; k >= 0; k--) {
        days.push(Math.max(a, y - k));
      }
      sales.push({
        id: st.id,
        name: st.name,
        days,
        daysCount: days.length,
        datesLabel: formatGapRange(nowYear, days),
      });
    }
    if (st.salesIdMissing > 0) {
      const days: number[] = [];
      for (let k = st.salesIdMissing - 1; k >= 0; k--) {
        days.push(Math.max(a, y - k));
      }
      sid.push({
        id: st.id,
        name: st.name,
        days,
        daysCount: days.length,
        datesLabel: formatGapRange(nowYear, days),
      });
    }
  }

  return {
    sales,
    sid,
    periodLabel: `${formatDnShort(nowYear, a)} – ${formatDnShort(nowYear, y)}`,
  };
}

export function applyGasBundleToApp(bundle: GasBundle): {
  stores: StoreRecord[];
  employees: SalesIdMember[];
  settingsPatch: Partial<AppSettings>;
  missing: MissingScanResult;
  lastBuilt: string;
  dataAsOf: string;
} {
  activeGasBundle = bundle;

  const meta = bundle.boot?.meta;
  const baseYear = meta?.baseYear ?? new Date().getFullYear();
  const lastDn = meta?.lastDn ?? getTodayWibDn(baseYear) - 1;
  const mtdStart = monStartDn(baseYear, lastDn);
  const lmEnd = Math.max(0, mtdStart - 1);
  const lmStart = monStartDn(baseYear, lmEnd);
  const w7Start = Math.max(0, lastDn - 6);
  const pwStart = Math.max(0, w7Start - 7);
  const pwEnd = Math.max(0, w7Start - 1);
  const lyOffset = 365;
  const lyA = Math.max(0, mtdStart - lyOffset);
  const lyB = Math.max(0, lastDn - lyOffset);

  const settings = (bundle.boot?.settings ?? {}) as Record<string, unknown>;
  const rawGeo = (settings.geo ?? {}) as Record<string, [number, number]>;
  const rawPhotos = (bundle.boot?.photos ?? {}) as Record<string, string>;

  const metaStores = meta?.stores ?? [];
  const nextStores: StoreRecord[] = metaStores.map((ms) => {
    const base = BASE_STORE_MAP.get(ms.id);
    const dStore = bundle.daily?.stores?.[ms.id] ?? {};
    const cStore = bundle.core?.stores?.[ms.id] ?? {};
    const invRow = bundle.inv?.stores?.find((r) => String(r.id) === ms.id);

    const salesMtd = sumRange(dStore.sv, mtdStart, lastDn) || (base?.salesMtd ?? 0);
    const targetMtd = sumRange(dStore.tg, mtdStart, lastDn) || (base?.targetMtd ?? 0);
    const salesLm = sumRange(dStore.sv, lmStart, lmEnd);
    const salesLy = sumRange(dStore.sv, lyA, lyB);
    const salesW = sumRange(dStore.sv, w7Start, lastDn);
    const salesPw = sumRange(dStore.sv, pwStart, pwEnd);

    const lyGrowth = salesLy > 0 ? ((salesMtd - salesLy) / salesLy) * 100 : (base?.lyGrowth ?? 0);
    const lmGrowth = salesLm > 0 ? ((salesMtd - salesLm) / salesLm) * 100 : (base?.lmGrowth ?? 0);
    const lwGrowth = salesPw > 0 ? ((salesW - salesPw) / salesPw) * 100 : (base?.lwGrowth ?? 0);

    const traffic = Math.round(sumRange(dStore.tr, mtdStart, lastDn)) || (base?.traffic ?? 0);
    const trafficTarget = Math.round(sumRange(dStore.trT, mtdStart, lastDn)) || (base?.trafficTarget ?? 0);
    const trx = Math.round(sumRange(dStore.x, mtdStart, lastDn)) || (base?.trx ?? 0);
    const trxTarget = Math.round(sumRange(dStore.xT, mtdStart, lastDn)) || (base?.trxTarget ?? 0);

    const uN = sumRange(dStore.uN, mtdStart, lastDn);
    const uQ = sumRange(dStore.uQ, mtdStart, lastDn);
    const uV = sumRange(dStore.uV, mtdStart, lastDn);
    const upt = uN > 0 ? uQ / uN : (base?.upt ?? 2.4);
    const aur = uQ > 0 ? uV / uQ : (base?.aur ?? 115000);

    const onV = sumRange(dStore.onV, mtdStart, lastDn);
    const pjV = sumRange(dStore.pjV, mtdStart, lastDn);
    const onlinePct = salesMtd > 0 && onV > 0 ? (onV / salesMtd) * 100 : (base?.onlinePct ?? 10);
    const projectPct = salesMtd > 0 && pjV > 0 ? (pjV / salesMtd) * 100 : (base?.projectPct ?? 4);

    // 3 Dunia achievements from live dept section
    const zoneAch = (zoneCode: string, fallback: number): number => {
      const deptSection = bundle.dept;
      const storeDepts = deptSection?.stores?.[ms.id];
      if (!deptSection || !storeDepts) return fallback;
      let zs = 0;
      let zt = 0;
      deptSection.depts.forEach(([deptName, zone]) => {
        if (zone === zoneCode && storeDepts[deptName]) {
          zs += sumRange(storeDepts[deptName].s, mtdStart, lastDn);
          zt += sumRange(storeDepts[deptName].t, mtdStart, lastDn);
        }
      });
      return zt > 0 ? (zs / zt) * 100 : fallback;
    };

    // 5 Strategi contributions from core
    const coreSales = sumRange(cStore.s, mtdStart, lastDn) || salesMtd;
    const stratPct = [0, 1, 2, 3, 4].map((k) => {
      const v = sumRange(cStore[`st${k}v`] || cStore[`s${k}`], mtdStart, lastDn);
      return coreSales > 0 && v > 0 ? (v / coreSales) * 100 : (base?.stratPct[k] ?? 3);
    }) as [number, number, number, number, number];

    const xmasSales = sumRange(cStore.x0s, mtdStart, lastDn) || (base?.xmasSales ?? 0);
    const syncSales = sumRange(cStore.x1s, mtdStart, lastDn) || (base?.syncSales ?? 0);
    const noriumSales = sumRange(cStore.x2s, mtdStart, lastDn) || (base?.noriumSales ?? 0);
    const discSales = sumRange(cStore.x3s, mtdStart, lastDn) || (base?.discSales ?? 0);

    const stockValue = Number(invRow?.val ?? base?.stockValue ?? 0);
    const avgInv = Number(invRow?.avg ?? 0);
    const mos = avgInv > 0 ? stockValue / avgInv : Number(invRow?.mos ?? base?.mos ?? 2.6);
    const deadStockValue = Number(invRow?.deadVal ?? invRow?.dead ?? base?.deadStockValue ?? 0);
    const minusSkuCount = Number(invRow?.minN ?? base?.minusSkuCount ?? 0);
    const minusValue = Number(invRow?.minVal ?? base?.minusValue ?? 0);
    const skuCount = Number(invRow?.sku ?? base?.skuCount ?? 3500);
    const slocVal = Number(invRow?.s1000 ?? 0);
    const sloc1000Pct = stockValue > 0 && slocVal > 0 ? (slocVal / stockValue) * 100 : (base?.sloc1000Pct ?? 84);

    // Gap counts for MTD up to yesterday
    const scanEnd = Math.min(getTodayWibDn(baseYear) - 1, lastDn);
    let dailyInputMissing = 0;
    let salesIdMissing = 0;
    if (bundle.daily?.stores?.[ms.id]) {
      for (let n = mtdStart; n <= scanEnd; n++) {
        const sv = dStore.sv?.[n] ?? 0;
        const fl = dStore.fl?.[n] ?? 0;
        const uVn = dStore.uV?.[n] ?? 0;
        if (!(sv > 0) || fl) dailyInputMissing++;
        else if (!(uVn > 0)) salesIdMissing++;
      }
    } else {
      dailyInputMissing = base?.dailyInputMissing ?? 0;
      salesIdMissing = base?.salesIdMissing ?? 0;
    }

    const geoEntry = rawGeo[ms.id];
    const lat = Array.isArray(geoEntry) && Number.isFinite(Number(geoEntry[0])) ? Number(geoEntry[0]) : (base?.lat ?? -6.26);
    const lon = Array.isArray(geoEntry) && Number.isFinite(Number(geoEntry[1])) ? Number(geoEntry[1]) : (base?.lon ?? 106.8);

    return {
      id: ms.id,
      name: ms.name || base?.name || ms.id,
      city: ms.city || base?.city || 'Jakarta Selatan',
      district: base?.district || ms.city || 'Area 7',
      address: base?.address || `${ms.name} · Area 7`,
      type: ms.type === 'I' || ms.type === 'M' ? ms.type : (base?.type ?? 'M'),
      size: (ms.size && ms.size >= 1 && ms.size <= 5 ? ms.size : base?.size ?? 3) as StoreRecord['size'],
      lat,
      lon,
      salesMtd,
      targetMtd,
      lyGrowth,
      lwGrowth,
      lmGrowth,
      traffic,
      trafficTarget,
      trx,
      trxTarget,
      upt,
      aur,
      onlinePct,
      projectPct,
      duniaHomeLivingAch: zoneAch('HL', base?.duniaHomeLivingAch ?? 100),
      duniaHobbiesAch: zoneAch('HB', base?.duniaHobbiesAch ?? 100),
      duniaImprovementAch: zoneAch('HI', base?.duniaImprovementAch ?? 100),
      stratPct,
      incentiveEst: base?.incentiveEst ?? 8500000,
      incentivePotential: base?.incentivePotential ?? 1500000,
      articlesOk: base?.articlesOk ?? 30,
      articlesNo: base?.articlesNo ?? 8,
      xmasSales,
      syncSales,
      noriumSales,
      discSales,
      stockValue,
      sloc1000Pct,
      mos,
      skuCount,
      deadStockValue,
      minusSkuCount,
      minusValue,
      dailyInputMissing,
      salesIdMissing,
    };
  });

  if (nextStores.length > 0) {
    AREA7_STORES.splice(0, AREA7_STORES.length, ...nextStores);
  }

  // Transform live Sales ID employees if sid section is available
  const nextEmployees: SalesIdMember[] = [];
  if (bundle.sid?.emps && bundle.sid?.stores) {
    const empTotals = new Map<
      string,
      {s: number; rc: number; q: number; pq: number; storeTotals: Record<string, number>}
    >();

    Object.entries(bundle.sid.stores).forEach(([stId, rows]) => {
      rows.forEach((r) => {
        const [dn, empId, rc, s, q, pq] = r;
        if (dn < mtdStart || dn > lastDn) return;
        const cur = empTotals.get(empId) ?? {s: 0, rc: 0, q: 0, pq: 0, storeTotals: {}};
        cur.s += s || 0;
        cur.rc += rc || 0;
        cur.q += q || 0;
        cur.pq += pq || 0;
        cur.storeTotals[stId] = (cur.storeTotals[stId] || 0) + (s || 0);
        empTotals.set(empId, cur);
      });
    });

    const roleMap = new Map(ROLE_LIST.map((r) => [r.code, r.name]));
    const activeSidShare = (settings.sidShare ?? {}) as Record<string, number>;

    empTotals.forEach((agg, empId) => {
      if (agg.s <= 0) return;
      const empMeta = bundle.sid?.emps?.[empId];
      const rawRole = (empMeta?.[1] || 'ADV') as RoleCode;
      const role: SalesIdMember['role'] =
        rawRole === 'SPV' || rawRole === 'CS' || rawRole === 'CSH' || rawRole === 'SPC'
          ? rawRole
          : 'ADV';
      const topStoreId =
        Object.entries(agg.storeTotals).sort((x, y) => y[1] - x[1])[0]?.[0] ||
        nextStores[0]?.id ||
        'A313';
      const stRec = nextStores.find((s) => s.id === topStoreId);
      const rolePct = Number(activeSidShare[role] ?? 15) / 100;
      const sameRoleCount = Math.max(
        1,
        Array.from(empTotals.keys()).filter((id) => (bundle.sid?.emps?.[id]?.[1] || 'ADV') === role && empTotals.get(id)?.storeTotals[topStoreId]).length,
      );
      const targetMtd = stRec ? (stRec.targetMtd * rolePct) / sameRoleCount : 150000000;
      const protCfg = ((settings.protTarget as Record<string, Record<string, number>> | undefined)?.[topStoreId] ?? {})[role];

      nextEmployees.push({
        empId,
        name: empMeta?.[0] || `Karyawan ${empId}`,
        role,
        roleLabel: empMeta?.[2] || roleMap.get(role) || role,
        storeId: topStoreId,
        salesMtd: agg.s,
        targetMtd,
        trx: agg.rc,
        upt: agg.rc > 0 ? agg.q / agg.rc : 0,
        protectionQty: agg.pq,
        protectionTarget: Number(protCfg || 10),
        incentiveEst: Math.round(agg.s * 0.0095),
      });
    });

    nextEmployees.sort((a, b) => b.salesMtd - a.salesMtd);
    if (nextEmployees.length > 0) {
      SALES_ID_TEAM.splice(0, SALES_ID_TEAM.length, ...nextEmployees.slice(0, 120));
    }
  }

  // Update dynamic PERIOD_SCALE labels from live lastDn
  const [yAsOf, mAsOf] = dnToYmd(baseYear, lastDn);
  const asOfShort = formatDnShort(baseYear, lastDn);
  const lmEndYmd = dnToYmd(baseYear, lmEnd);
  PERIOD_SCALE.DAY.label = `Harian (${asOfShort})`;
  PERIOD_SCALE.MTD.label = `MTD ${MON_SHORT_ID[mAsOf - 1]} ${yAsOf}`;
  PERIOD_SCALE.MTD.days = Math.max(1, lastDn - mtdStart + 1);
  PERIOD_SCALE.LM.label = `Bulan Lalu (${MON_SHORT_ID[lmEndYmd[1] - 1]} ${lmEndYmd[0]})`;
  PERIOD_SCALE.LM.days = Math.max(1, lmEnd - lmStart + 1);
  PERIOD_SCALE.YTD.label = `YTD ${yAsOf}`;
  PERIOD_SCALE.YTD.days = Math.max(1, lastDn - yrStartDn(baseYear, lastDn) + 1);

  const builtRaw = (meta?.dailyBuilt && meta.dailyBuilt > (meta.built || '') ? meta.dailyBuilt : meta?.built) || '';
  const lastBuilt = builtRaw ? `${builtRaw.replace('T', ' ').slice(0, 16)} WIB` : new Date().toLocaleString('id-ID');
  const dataAsOf = formatDnFull(baseYear, lastDn);

  const settingsPatch: Partial<AppSettings> = {
    lastBuilt,
    dataAsOf,
    photos: rawPhotos,
  };

  // Tema & huruf tetap disimpan lokal per perangkat agar tidak menimpa pilihan masing-masing pengguna
  if (Array.isArray(settings.seg)) settingsPatch.seg = settings.seg.map(Number);
  if (settings.onlineCode !== undefined) settingsPatch.onlineCode = String(settings.onlineCode);
  if (settings.projectMin !== undefined) settingsPatch.projectMin = Number(settings.projectMin);
  if (settings.basketTarget !== undefined) settingsPatch.basketTarget = Number(settings.basketTarget);
  if (settings.sidShare && typeof settings.sidShare === 'object') {
    settingsPatch.sidShare = settings.sidShare as AppSettings['sidShare'];
  }
  if (settings.sidShareStore && typeof settings.sidShareStore === 'object') {
    settingsPatch.sidShareStore = settings.sidShareStore as AppSettings['sidShareStore'];
  }
  if (settings.protTarget && typeof settings.protTarget === 'object') {
    settingsPatch.protTarget = settings.protTarget as AppSettings['protTarget'];
  }
  if (Array.isArray(settings.stratTarget) && settings.stratTarget.length === 5) {
    settingsPatch.stratTarget = settings.stratTarget.map(Number) as AppSettings['stratTarget'];
  }
  if (settings.chanTarget && typeof settings.chanTarget === 'object') {
    settingsPatch.chanTarget = settings.chanTarget as AppSettings['chanTarget'];
  }
  if (settings.convTarget && typeof settings.convTarget === 'object') {
    settingsPatch.convTarget = settings.convTarget as AppSettings['convTarget'];
  }
  if (Object.keys(rawGeo).length > 0) {
    settingsPatch.geo = rawGeo;
  }

  const finalStores = nextStores.length > 0 ? nextStores : AREA7_STORES;
  const missing = scanMissingInputs(bundle, finalStores);

  return {
    stores: finalStores,
    employees: nextEmployees.length > 0 ? nextEmployees : SALES_ID_TEAM,
    settingsPatch,
    missing,
    lastBuilt,
    dataAsOf,
  };
}

export function getLivePeriodTotalsFromBundle(
  period: PeriodKey,
  storeIds: string[],
  customRange?: CustomDateRange,
): {
  sales: number;
  target: number;
  traffic: number;
  trafficTarget: number;
  trx: number;
  trxTarget: number;
  upt: number;
  aur: number;
  onlineSales: number;
  offlineSales: number;
  projectSales: number;
} | null {
  const bundle = activeGasBundle;
  const daily = bundle?.daily?.stores;
  if (!bundle || !daily) return null;

  const {a, b} = getPeriodBounds(bundle, period, customRange);
  let sales = 0;
  let target = 0;
  let traffic = 0;
  let trafficTarget = 0;
  let trx = 0;
  let trxTarget = 0;
  let uN = 0;
  let uQ = 0;
  let uV = 0;
  let onV = 0;
  let ofV = 0;
  let pjV = 0;

  storeIds.forEach((id) => {
    const o = daily[id];
    if (!o) return;
    sales += sumRange(o.sv, a, b);
    target += sumRange(o.tg, a, b);
    traffic += sumRange(o.tr, a, b);
    trafficTarget += sumRange(o.trT, a, b);
    trx += sumRange(o.x, a, b);
    trxTarget += sumRange(o.xT, a, b);
    uN += sumRange(o.uN, a, b);
    uQ += sumRange(o.uQ, a, b);
    uV += sumRange(o.uV, a, b);
    onV += sumRange(o.onV, a, b);
    ofV += sumRange(o.ofV, a, b);
    pjV += sumRange(o.pjV, a, b);
  });

  if (sales <= 0 && target <= 0) return null;

  return {
    sales,
    target,
    traffic: Math.round(traffic),
    trafficTarget: Math.round(trafficTarget),
    trx: Math.round(trx),
    trxTarget: Math.round(trxTarget),
    upt: uN > 0 ? uQ / uN : 2.4,
    aur: uQ > 0 ? uV / uQ : 115000,
    onlineSales: onV,
    offlineSales: ofV > 0 ? ofV : Math.max(0, sales - onV - pjV),
    projectSales: pjV,
  };
}

registerLivePeriodTotalsProvider(getLivePeriodTotalsFromBundle);

export const GAS_BRIDGE_CODE = `// Tempel di bagian paling atas fungsi doGet(e) pada Code.gs Apps Script Anda:
function doGet(e) {
  var api = e && e.parameter ? e.parameter.api : '';
  if (api) {
    var payload = {};
    if (api === 'bundle') {
      var names = ['daily','core','dept','upt','seg','sid','inc','xm','inv'];
      payload = { boot: getBoot() };
      names.forEach(function(n) {
        try { var raw = getSection(n); if (raw) payload[n] = JSON.parse(raw); } catch (err) {}
      });
    } else if (api === 'boot') {
      payload = getBoot();
    } else if (api === 'section') {
      var sec = getSection(e.parameter.name || 'daily');
      payload = sec ? JSON.parse(sec) : {};
    } else if (api === 'hx') {
      payload = typeof hxGet === 'function' ? hxGet(false) : {};
    }
    return ContentService
      .createTextOutput(JSON.stringify(payload))
      .setMimeType(ContentService.MimeType.JSON);
  }
  // Kode HTML bawaan Anda tetap berjalan seperti biasa di bawah ini:
  return HtmlService.createTemplateFromFile('Index')
    .evaluate()
    .setTitle('AZKO Area 7');
}`;
